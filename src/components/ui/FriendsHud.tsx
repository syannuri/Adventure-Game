/**
 * In-game online play bar (right side, under the map): a round badge per friend (tap it to see
 * where she is, then hop next to her or follow her to her world) and the emoji button.
 * Keys 1-4 send the emojis on a keyboard.
 */
import { useEffect, useState } from 'react';
import { useGame } from '../../systems/store';
import { animalInfo, EMOTES, friendName, netHooks, remotes, sendEmote, useNet, worldKey, type Friend } from '../../systems/net/session';
import { player } from '../../systems/playerState';
import { groundHeightAt, resolveCollisions } from '../../systems/physics';
import { audio } from '../audio/audioEngine';
import { useT } from '../../i18n/useT';
import type { Dict } from '../../i18n';

export function worldLabel(t: Dict, key: string | null) {
  if (!key) return t.together.inMenu;
  const [id, variant] = key.split(':');
  const name = t.worlds[id]?.name ?? id;
  return variant === 'night' ? `${name} (${t.together.night})` : name;
}

/** hop next to a friend in the same world (behind her, or beside her jeep) */
export function goToFriend(id: string) {
  const r = remotes.get(id);
  const s = r?.samples[r.samples.length - 1];
  if (!s || player.ride || useGame.getState().dialogue) return false;
  const side = s.jeep ? s.f + Math.PI / 2 : s.f + Math.PI;
  const dist = s.jeep ? 2.4 : 1.6;
  const p = { x: s.x + Math.sin(side) * dist, y: s.y, z: s.z + Math.cos(side) * dist };
  resolveCollisions(p, 0.35);
  const y = groundHeightAt(p.x, p.z, s.y + 2);
  player.teleport(p.x, y, p.z, Math.atan2(s.x - p.x, s.z - p.z));
  audio.sfx('star', { pitch: 1.3, volume: 0.6 });
  return true;
}

export function followFriend(key: string) {
  const [id, variant] = key.split(':');
  useGame.getState().startWorld(id, { night: variant === 'night', kusut: variant === 'kusut' });
}

function FriendBadge({ f, open, onToggle }: { f: Friend; open: boolean; onToggle: () => void }) {
  const t = useT();
  const info = animalInfo(f.animal);
  const mine = worldKey();
  const same = !!f.world && f.world === mine;
  const riding = useGame((s) => s.level.jeep.driving);
  return (
    <div className="fh-row">
      {open && (
        <div className="fh-pop">
          <b>{friendName(f)}</b>
          <small>{same ? t.together.here : worldLabel(t, f.world)}</small>
          {same && (
            <button className="btn teal small" disabled={riding} onClick={() => goToFriend(f.id) && onToggle()}>
              {t.together.goTo}
            </button>
          )}
          {!same && f.world && (
            <button className="btn yellow small" onClick={() => followFriend(f.world!)}>
              {t.together.followTo(worldLabel(t, f.world))}
            </button>
          )}
        </div>
      )}
      <button className={'fh-badge' + (same ? '' : ' away')} style={{ borderColor: info.color }} aria-label={friendName(f)} onClick={onToggle}>
        {info.emoji}
      </button>
    </div>
  );
}

/** "Ani wants a jeep race! [Join!] [Later]" — shown while there's still time to line up */
function RaceInviteCard() {
  const t = useT();
  const invite = useNet((s) => s.invite);
  const friends = useNet((s) => s.friends);
  const dialogue = useGame((s) => !!s.dialogue);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!invite) return;
    audio.sfx('horn');
    const id = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [invite]);
  if (!invite) return null;
  const left = invite.startAt - performance.now();
  const from = friends[invite.from];
  if (left < 1200 || !from || invite.world !== worldKey()) return null;
  const close = () => useNet.setState({ invite: null });
  return (
    <div className="fh-invite">
      <div className="fh-invite-text">
        <span className="fh-invite-ico">🏁</span>
        {t.together.raceInvite(friendName(from))}
        <span className="fh-invite-sec">{Math.ceil(left / 1000)}</span>
      </div>
      <div className="fh-invite-btns">
        <button
          className="btn primary small"
          disabled={dialogue}
          onClick={() => {
            netHooks.joinRace?.(invite);
            close();
          }}
        >
          🚙 {t.together.raceJoin}
        </button>
        <button className="btn small" onClick={close}>
          {t.together.raceLater}
        </button>
      </div>
    </div>
  );
}

export function FriendsHud() {
  const t = useT();
  const online = useNet((s) => s.status === 'online');
  const friends = useNet((s) => s.friends);
  const role = useNet((s) => s.role);
  const code = useNet((s) => s.code);
  const [open, setOpen] = useState<string | null>(null);
  const [tray, setTray] = useState(false);

  useEffect(() => {
    if (!online) return;
    const onKey = (e: KeyboardEvent) => {
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      const g = useGame.getState();
      if (n < 0 || g.paused || g.overlay || g.screen !== 'playing') return;
      sendEmote(EMOTES[n].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [online]);

  if (!online) return null;
  const list = Object.values(friends);
  return (
    <div className="friends-hud">
      <RaceInviteCard />
      {role === 'host' && (
        <div className="fh-code" title={t.together.yourCode}>
          🔑 {code}
        </div>
      )}
      {list.map((f) => (
        <FriendBadge key={f.id} f={f} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} />
      ))}
      <div className="fh-row">
        {tray && (
          <div className="fh-tray">
            {EMOTES.map((e, i) => (
              <button
                key={e.id}
                className="fh-emo"
                aria-label={e.id}
                onClick={() => {
                  sendEmote(e.id);
                  setTray(false);
                }}
              >
                {e.icon}
                <span className="fh-key">{i + 1}</span>
              </button>
            ))}
          </div>
        )}
        <button className={'fh-badge fh-smile' + (tray ? ' on' : '')} aria-label={t.together.emotes} onClick={() => setTray(!tray)}>
          😊
        </button>
      </div>
    </div>
  );
}
