/**
 * "Main Bersama" (Play Together): pick an animal badge, then make a room code or type a friend's
 * code on a big number pad. Shows who is in the room and where they are playing.
 */
import { useState } from 'react';
import { useGame } from '../../systems/store';
import { LOOKS, playerLook, ANIMALS, animalInfo, friendName, hostRoom, joinRoom, leaveRoom, myAnimal, setMyAnimal, setMyLook, useNet, type Animal, type Look } from '../../systems/net/session';
import { useT } from '../../i18n/useT';
import { netLog } from '../../systems/net/transport';
import { followFriend, worldLabel } from './FriendsHud';

/** the full web version, where the browser may talk to the meeting server freely */
const WEB_URL = 'https://syannuri.github.io/Adventure-Game/';
/** running inside another page (such as a preview in Claude) that can block Play Together */
const EMBEDDED = (() => {
  try {
    return window.self !== window.top || !/github\.io$|localhost$|127\.0\.0\.1$/.test(location.hostname);
  } catch {
    return true;
  }
})();

function WebLink({ note }: { note?: string }) {
  const tt = useT().together;
  if (!EMBEDDED) return null;
  return (
    <div className="tg-web">
      {note && <p className="tg-hint">{note}</p>}
      <a className="btn pink" href={WEB_URL} target="_blank" rel="noopener noreferrer">
        {tt.openWeb}
      </a>
    </div>
  );
}

const PORTRAIT = (look: Look) => `${import.meta.env.BASE_URL}portraits/${LOOKS.includes(look) ? look : 'kusut'}.webp`;

/** Anet or Greg: how friends (and the player, while in a room) see you */
function LookPicker() {
  const tt = useT().together;
  const look = useGame((s) => playerLook(s.save.mpChar, true));
  return (
    <>
      <div className="tg-pick-label">{tt.lookPick}</div>
      <div className="tg-looks">
        {LOOKS.map((l) => (
          <button key={l} className={'tg-look' + (look === l ? ' on' : '')} onClick={() => setMyLook(l)}>
            <img src={PORTRAIT(l)} alt="" draggable={false} />
            <b>{tt.looks[l]}</b>
          </button>
        ))}
      </div>
    </>
  );
}

export function TogetherPanel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const tt = t.together;
  const net = useNet();
  const [mode, setMode] = useState<'start' | 'join'>('start');
  const [digits, setDigits] = useState('');
  const animal = useGame((s) => (s.save.mpAnimal as Animal) ?? 'kelinci');
  const myLookNow = useGame((s) => playerLook(s.save.mpChar, true));
  const inWorld = useGame((s) => s.screen === 'playing');
  const list = Object.values(net.friends);
  const host = net.friends.h;

  const close = () => {
    onClose();
  };

  let body: React.ReactNode;
  if (net.status === 'connecting') {
    body = (
      <div className="tg-wait">
        <div className="tg-spin" aria-hidden>
          ★
        </div>
        <p>{tt.connecting}</p>
        {net.role === 'guest' && <p className="tg-hint">{tt.connectingHint}</p>}
        <button className="btn ghost" onClick={() => leaveRoom()}>
          {tt.back}
        </button>
      </div>
    );
  } else if (net.status === 'error') {
    body = (
      <div className="tg-wait">
        <div className="tg-sad" aria-hidden>
          🙈
        </div>
        <p className="tg-err">{tt.errors[net.error ?? 'network']}</p>
        {(net.error === 'server' || net.error === 'network') && <WebLink />}
        <p className="tg-diag">{(net.error ?? '?') + ' · ' + netLog.slice(-4).map((l) => l.replace(/^[\d.]+ /, '')).join(' › ')}</p>
        <button
          className="btn yellow"
          onClick={() => {
            leaveRoom();
            setMode('start');
          }}
        >
          {tt.tryAgain}
        </button>
      </div>
    );
  } else if (net.status === 'online') {
    body = (
      <>
        {net.role === 'host' ? (
          <div className="tg-code-box">
            <small>{tt.yourCode}</small>
            <div className="tg-code">
              {(net.code ?? '').split('').map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <p>{tt.tellFriend}</p>
          </div>
        ) : (
          <div className="tg-connected">✅ {tt.connected}</div>
        )}
        <div className="tg-friends">
          <div className="tg-friend me" style={{ borderColor: animalInfo(myAnimal()).color }}>
            <span className="tg-emoji">
              <img className="tg-mini" src={PORTRAIT(myLookNow)} alt="" />
              {animalInfo(myAnimal()).emoji}
            </span>
            <b>{tt.you}</b>
          </div>
          {list.map((f) => (
            <div key={f.id} className="tg-friend" style={{ borderColor: animalInfo(f.animal).color }}>
              <span className="tg-emoji">
                <img className="tg-mini" src={PORTRAIT(f.char ?? 'kusut')} alt="" />
                {animalInfo(f.animal).emoji}
              </span>
              <b>{friendName(f)}</b>
              <small>{f.id === 'h' ? tt.host : worldLabel(t, f.world)}</small>
            </div>
          ))}
          {list.length === 0 && <div className="tg-waiting">{tt.waiting}</div>}
        </div>
        <LookPicker />
        <div className="tg-actions">
          {!inWorld && host?.world ? (
            <button
              className="btn big yellow"
              onClick={() => {
                onClose();
                followFriend(host.world!);
              }}
            >
              {tt.followTo(worldLabel(t, host.world))}
            </button>
          ) : (
            <button className="btn big yellow" onClick={close}>
              {tt.play}
            </button>
          )}
          <button className="btn pink" onClick={() => leaveRoom()}>
            {tt.leave}
          </button>
        </div>
      </>
    );
  } else if (mode === 'join') {
    const press = (d: string) => setDigits((v) => (v.length < 4 ? v + d : v));
    body = (
      <>
        <p className="tg-intro">{tt.joinTitle}</p>
        <div className="tg-code entry">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={digits[i] ? '' : 'empty'}>
              {digits[i] ?? ''}
            </span>
          ))}
        </div>
        <div className="tg-pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} className="tg-key" onClick={() => press(d)}>
              {d}
            </button>
          ))}
          <button className="tg-key del" aria-label="hapus" onClick={() => setDigits((v) => v.slice(0, -1))}>
            ⌫
          </button>
          <button className="tg-key" onClick={() => press('0')}>
            0
          </button>
          <button className="tg-key go" disabled={digits.length !== 4} onClick={() => joinRoom(digits)}>
            ✓
          </button>
        </div>
        <div className="tg-actions">
          <button className="btn yellow" disabled={digits.length !== 4} onClick={() => joinRoom(digits)}>
            {tt.go}
          </button>
          <button className="btn ghost" onClick={() => setMode('start')}>
            {tt.back}
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className="tg-intro">{tt.intro}</p>
        <WebLink note={tt.embedNote} />
        <LookPicker />
        <div className="tg-pick-label">{tt.pick}</div>
        <div className="tg-animals">
          {ANIMALS.map((a) => (
            <button
              key={a.id}
              className={'tg-animal' + (animal === a.id ? ' on' : '')}
              style={{ borderColor: animal === a.id ? a.color : undefined, background: animal === a.id ? a.color + '33' : undefined }}
              onClick={() => setMyAnimal(a.id)}
            >
              <span className="tg-emoji">{a.emoji}</span>
              <small>{tt.animals[a.id]}</small>
            </button>
          ))}
        </div>
        <div className="tg-choices">
          <button className="tg-choice make" onClick={() => hostRoom()}>
            <span className="tg-choice-ic">🔑</span>
            <b>{tt.make}</b>
            <small>{tt.makeHint}</small>
          </button>
          <button
            className="tg-choice join"
            onClick={() => {
              setDigits('');
              setMode('join');
            }}
          >
            <span className="tg-choice-ic">🔢</span>
            <b>{tt.join}</b>
            <small>{tt.joinHint}</small>
          </button>
        </div>
        <p className="tg-safety">🛡️ {tt.safety}</p>
      </>
    );
  }

  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal panel tg-modal">
        <button className="tg-x" aria-label={tt.close} onClick={close}>
          ✕
        </button>
        <h2>🤝 {tt.title}</h2>
        {body}
      </div>
    </div>
  );
}
