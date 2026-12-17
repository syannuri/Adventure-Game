import { RaceHud } from './RaceHud';
import { MatchHud } from './MatchHud';
import { useEffect, useRef, useState } from 'react';
import { useGame } from '../../systems/store';
import { player } from '../../systems/playerState';
import { cameraState } from '../../systems/playerState';
import { useT } from '../../i18n/useT';
import { worldHud, type WorldHud } from '../../data/worldHud';
import { Icon } from './Icons';
import { useRaceHud } from '../../systems/raceHud';
import { useMatchHud } from '../../systems/matchHud';
import { waypoint } from '../../systems/mapWaypoint';
import { tr } from '../../i18n';
import { audio } from '../audio/audioEngine';

function Counter({ ico, color, value, total, extra }: { ico: string; color: string; value: number; total: number; extra?: string }) {
  const [bump, setBump] = useState(false);
  const prev = useRef(value);
  useEffect(() => {
    if (value !== prev.current) {
      prev.current = value;
      setBump(true);
      const t = setTimeout(() => setBump(false), 400);
      return () => clearTimeout(t);
    }
  }, [value]);
  return (
    <div className={'counter' + (bump ? ' bump' : '')}>
      <span className="ico" style={{ background: color }}>
        {ico}
      </span>
      {value}
      <span style={{ opacity: 0.45, fontSize: '0.8em' }}>/{total}</span>
      {extra && <span className="pouch">{extra}</span>}
    </div>
  );
}

const MAP_R = 42;

function Minimap({ hud }: { hud: WorldHud }) {
  const svg = useRef<SVGSVGElement>(null);
  const playerG = useRef<SVGGElement>(null);
  const target = useRef<SVGCircleElement>(null);
  const marker = useRef<SVGCircleElement>(null);
  const flag = useRef<SVGGElement>(null);
  const t = useT().hud;
  const world = useRef<SVGGElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const obj = hud.objective();
      // map rotates with the camera so "up" is always forward
      const rot = (cameraState.yaw * 180) / Math.PI;
      world.current?.setAttribute('transform', `rotate(${rot}) translate(${-player.position.x} ${-player.position.z})`);
      playerG.current?.setAttribute('transform', `rotate(${rot + 180 - (player.facing * 180) / Math.PI})`);
      if (marker.current) {
        const m = hud.map.marker?.();
        if (m) {
          marker.current.setAttribute('cx', String(m.x));
          marker.current.setAttribute('cy', String(m.z));
          marker.current.style.display = '';
        } else marker.current.style.display = 'none';
      }
      if (flag.current) {
        const w = waypoint.cur;
        if (w && w.world === useGame.getState().worldId) {
          // far away: the flag waits at the edge of the minimap, in the direction to go
          const dx = w.x - player.position.x;
          const dz = w.z - player.position.z;
          const d = Math.hypot(dx, dz);
          const k = d > 17 ? 17 / d : 1;
          flag.current.setAttribute('transform', `translate(${player.position.x + dx * k} ${player.position.z + dz * k}) rotate(${-rot})`);
          flag.current.style.display = '';
          // there! a cheer, and the flag goes away
          if (Math.hypot(w.x - player.position.x, w.z - player.position.z) < 7) {
            waypoint.cur = null;
            const id = Date.now() + Math.random();
            useGame.setState((s) => ({ toasts: [...s.toasts, { id, title: '🗺️', text: tr().hud.mapArrived(w.name()), icon: w.icon }] }));
            audio.sfx('cheer', { volume: 0.6 });
          }
        } else flag.current.style.display = 'none';
      }
      if (target.current) {
        if (obj.target) {
          target.current.setAttribute('cx', String(obj.target.x));
          target.current.setAttribute('cy', String(obj.target.z));
          target.current.style.display = '';
        } else target.current.style.display = 'none';
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [hud]);
  return (
    <div
      className="minimap clickable"
      role="button"
      aria-label={t.map}
      onClick={() => {
        const g = useGame.getState();
        if (g.dialogue || g.cinematic) return;
        audio.sfx('pop');
        g.setPaused(true);
        g.setOverlay('map');
      }}
    >
      <svg ref={svg} viewBox={`${-22} ${-22} 44 44`} width="100%" height="100%">
        <g ref={world}>
          {hud.map.rect && <rect x={hud.map.rect.x0} y={hud.map.rect.z0} width={hud.map.rect.x1 - hud.map.rect.x0} height={hud.map.rect.z1 - hud.map.rect.z0} fill={hud.map.rect.fill} />}
          <circle cx={0} cy={0} r={hud.map.radius ?? MAP_R} fill={hud.map.ground} />
          {hud.map.areas?.map((a, i) => (
            <circle key={'a' + i} cx={a.x} cy={a.z} r={a.r} fill={hud.map.ground} />
          ))}
          {hud.map.lines?.map((l, i) => (
            <polyline key={'l' + i} points={l.pts.map(([x, z]) => `${x},${z}`).join(' ')} fill="none" stroke={l.color} strokeWidth={l.width} strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {hud.map.paths.map((p, i) => (
            <polyline key={i} points={p.map(([x, z]) => `${x},${z}`).join(' ')} fill="none" stroke={hud.map.pathColor} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {hud.map.landmarks.map((m, i) => (
            <circle key={'m' + i} cx={m.x} cy={m.z} r={m.r} fill={m.fill} />
          ))}
          <circle ref={marker} r={2} fill="#ffc23d" stroke="white" strokeWidth={0.8} style={{ display: 'none' }}>
            <animate attributeName="r" values="1.6;2.6;1.6" dur="1.4s" repeatCount="indefinite" />
          </circle>
          <g ref={flag} style={{ display: 'none' }}>
            <circle r={3.2} fill="rgba(255,95,168,0.35)">
              <animate attributeName="r" values="2.4;4.2;2.4" dur="1.3s" repeatCount="indefinite" />
            </circle>
            <path d="M-0.4 1.6 L-0.4 -5 L3.6 -3.6 L-0.4 -2.2" fill="#ff5fa8" stroke="white" strokeWidth={0.6} strokeLinejoin="round" />
          </g>
          <circle ref={target} r={2.2} fill="#ff5fa8" stroke="white" strokeWidth={0.8}>
            <animate attributeName="r" values="1.8;3;1.8" dur="1.2s" repeatCount="indefinite" />
          </circle>
        </g>
        <g ref={playerG}>
          <path d="M0 -3.2 L2.4 2.4 L0 1.2 L-2.4 2.4 Z" fill="#f7a800" stroke="white" strokeWidth={0.7} />
        </g>
      </svg>
      <span className="minimap-badge" aria-hidden>
        🗺️
      </span>
    </div>
  );
}

/** where the map is taking her: the place, how far, an arrow that turns towards it, and ✕ to stop */
function WaypointChip() {
  const t = useT().hud;
  const worldId = useGame((s) => s.worldId);
  const [info, setInfo] = useState<{ icon: string; name: string; m: number; rot: number } | null>(null);
  useEffect(() => {
    const iv = window.setInterval(() => {
      const w = waypoint.cur;
      if (!w || w.world !== worldId) return setInfo(null);
      const dx = w.x - player.position.x;
      const dz = w.z - player.position.z;
      // screen "up" is the way the camera looks (camera yaw + 180°)
      const rot = ((cameraState.yaw + Math.PI - Math.atan2(dx, dz)) * 180) / Math.PI;
      setInfo({ icon: w.icon, name: w.name(), m: Math.round(Math.hypot(dx, dz)), rot });
    }, 150);
    return () => window.clearInterval(iv);
  }, [worldId]);
  if (!info) return null;
  return (
    <div className="waypoint-chip">
      <span className="waypoint-arrow" aria-hidden>
        <svg viewBox="-10 -10 20 20" width="24" height="24" style={{ transform: `rotate(${info.rot}deg)` }}>
          <path d="M0 -8 L7 3 L2 3 L2 8 L-2 8 L-2 3 L-7 3 Z" fill="white" />
        </svg>
      </span>
      <span className="waypoint-text">
        <b>
          {info.icon} {info.name}
        </b>
        <small>{t.mapAway(info.m)}</small>
      </span>
      <button
        className="waypoint-x"
        aria-label={t.mapStop}
        onClick={() => {
          waypoint.cur = null;
          setInfo(null);
        }}
      >
        ✕
      </button>
    </div>
  );
}

export function HUD() {
  const level = useGame((s) => s.level);
  const prompt = useGame((s) => s.prompt);
  const dialogue = useGame((s) => s.dialogue);
  const toasts = useGame((s) => s.toasts);
  const cinematic = useGame((s) => s.cinematic);
  const t = useT();
  const setPaused = useGame((s) => s.setPaused);
  const [objText, setObjText] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [side, setSide] = useState<string[]>([]);
  const worldId = useGame((s) => s.worldId);
  const pouch = useGame((s) => s.save.acorns ?? 0);
  const hud = worldHud(worldId);
  // racing, climbing or playing a match: the screen belongs to the action, so the mission panel,
  // hints and side chips step aside and the rest shrinks
  const raceOn = useRaceHud((s) => !!s.hud);
  const matchOn = useMatchHud((s) => !!s.hud);
  const busy = raceOn || matchOn;
  // notifications: never more than two at once (one while busy), and none stays longer than a few seconds
  const seen = useRef(new Map<number, number>());
  const [, setTick] = useState(0);
  useEffect(() => {
    const iv = window.setInterval(() => {
      const now = performance.now();
      const g = useGame.getState();
      let changed = false;
      for (const t of g.toasts) {
        const at = seen.current.get(t.id);
        if (at === undefined) seen.current.set(t.id, now);
        else if (now - at > (busy ? 2600 : 4200)) {
          g.dismissToast(t.id);
          seen.current.delete(t.id);
          changed = true;
        }
      }
      if (changed) setTick((n) => n + 1);
    }, 250);
    return () => window.clearInterval(iv);
  }, [busy]);
  const shownToasts = toasts.slice(busy ? -1 : -2);
  useEffect(() => {
    document.body.classList.toggle('hud-busy', busy);
    return () => document.body.classList.remove('hud-busy');
  }, [busy]);

  useEffect(() => {
    const iv = setInterval(() => {
      const g = useGame.getState();
      setObjText(hud.objective().text);
      const next = hud.side?.() ?? [];
      setSide((prev) => (prev.join('|') === next.join('|') ? prev : next));
      const idle = performance.now() - g.level.lastProgressAt;
      setHint(!g.dialogue && !g.cinematic && idle > 45000 && g.level.stage !== 'done' ? hud.hint() || null : null);
    }, 300);
    return () => clearInterval(iv);
  }, [hud]);

  const worldReady = useGame((s) => s.worldReady);
  const showIntroBanner = cinematic?.kind === 'intro';
  if (!worldReady)
    return (
      <div className="loading">
        <div style={{ textAlign: 'center' }}>
          <div className="loading-star">★</div>
          {t.hud.loading}
        </div>
      </div>
    );
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

  return (
    <>
      {!showIntroBanner && (
        <div className={busy ? 'hud-top busy' : 'hud-top'}>
          <div className="counters">
            <Counter ico={hud.starIcon} color={hud.starColor} value={level.stars.length} total={hud.stars.length} />
            <Counter ico={hud.coinIcon} color={hud.coinColor} value={level.coins.length} total={hud.coins.length} extra={worldId === 'enchanted-forest' ? `👜 ${pouch}` : undefined} />
            <Counter ico="◆" color="#3fb7e0" value={level.treasures.length} total={hud.treasures.length} />
          </div>
          {!busy && (
            <div className="objective passthrough">
              <small>{t.hud.mission}</small>
              <span className="objective-text">{objText}</span>
            </div>
          )}
          <div className="hud-right">
            <button className="icon-btn photo-btn" aria-label={t.photo.open} title={t.photo.open} onClick={() => useGame.getState().setOverlay('photo')}>
              📷
            </button>
            <button
              className="icon-btn"
              aria-label={t.hud.pause}
              onClick={() => {
                setPaused(true);
              }}
            >
              <Icon name="pause" size={22} />
            </button>
            <Minimap hud={hud} />
            {!busy && <WaypointChip />}
          </div>
        </div>
      )}
      {showIntroBanner && (
        <div className="world-banner passthrough">
          <small>{t.hud.worldN(hud.index)}</small>
          <div>{t.worlds[worldId ?? 'enchanted-forest']?.name}</div>
        </div>
      )}
      {prompt && !dialogue && (
        <div className={busy ? 'prompt mini passthrough' : 'prompt passthrough'}>
          {!isTouch && <span className="key">E</span>}
          {prompt}
        </div>
      )}
      {hint && !busy && <div className="hint passthrough">💡 {hint}</div>}
      {!showIntroBanner && !busy && side.length > 0 && <SideChips items={side} />}
      <RaceHud />
      <MatchHud />
      <div className={busy ? 'toasts busy passthrough' : 'toasts passthrough'}>
        {shownToasts.map((t) => (
          <div key={t.id} className="toast">
            <div className="badge">{t.icon}</div>
            <div>
              <b>{t.title}</b>
              {t.text && <span>{t.text}</span>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/** "🌱 Garden: 3 thirsty plants" -> icon, a short count for the chip, and the full text */
function splitStatus(sx: string) {
  const i = sx.indexOf(' ');
  const icon = i > 0 ? sx.slice(0, i) : sx;
  const text = i > 0 ? sx.slice(i + 1) : '';
  const frac = text.match(/(\d+)\s*\/\s*(\d+)/);
  const num = text.match(/\d+/);
  return { icon, text, short: frac ? `${frac[1]}/${frac[2]}` : num ? num[0] : '' };
}

/**
 * Side activities as small chips on the left (icon + count), so the mission panel stays one short
 * line. Tapping a chip shows its full text for a few seconds.
 */
function SideChips({ items }: { items: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef(0);
  const list = items.map(splitStatus);
  const shown = open ? list.find((x) => x.icon === open) : null;
  return (
    <div className="side-chips">
      {list.map((x) => (
        <button
          key={x.icon}
          className={'side-chip' + (open === x.icon ? ' on' : '')}
          aria-label={x.text}
          onClick={() => {
            setOpen(open === x.icon ? null : x.icon);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setOpen(null), 3500);
          }}
        >
          <span className="ic">{x.icon}</span>
          {x.short && <b>{x.short}</b>}
          {shown && open === x.icon && <span className="side-tip">{x.text}</span>}
        </button>
      ))}
    </div>
  );
}
