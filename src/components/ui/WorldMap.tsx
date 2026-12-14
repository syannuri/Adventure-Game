/**
 * The big map: the whole world seen from above (north up), with a pin for each named place. Tap a
 * pin (or a name in the list) to see what is there and how far it is, and ask for the way: a flag
 * then waits on the minimap until Anet gets there. Drag to look round, pinch / wheel / buttons to zoom.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../../systems/store';
import { player } from '../../systems/playerState';
import { useT } from '../../i18n/useT';
import { worldHud, type MapPlace, type WorldHud } from '../../data/worldHud';
import { waypoint } from '../../systems/mapWaypoint';
import { audio } from '../audio/audioEngine';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function worldBounds(hud: WorldHud): Box {
  const r = hud.map.rect;
  if (r) return { x: r.x0, y: r.z0, w: r.x1 - r.x0, h: r.z1 - r.z0 };
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const add = (x: number, z: number, m = 0) => {
    x0 = Math.min(x0, x - m);
    x1 = Math.max(x1, x + m);
    z0 = Math.min(z0, z - m);
    z1 = Math.max(z1, z + m);
  };
  const R = hud.map.radius ?? 42;
  add(-R, -R);
  add(R, R);
  hud.map.areas?.forEach((a) => add(a.x, a.z, a.r));
  hud.map.paths.forEach((p) => p.forEach(([x, z]) => add(x, z, 3)));
  hud.map.lines?.forEach((l) => l.pts.forEach(([x, z]) => add(x, z, 3)));
  return { x: x0, y: z0, w: x1 - x0, h: z1 - z0 };
}

/** which names fit without overlapping (the selected one always shows) */
function visibleLabels(places: MapPlace[], vb: Box, font: number, sel: string | null) {
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const out = new Set<string>();
  const order = [...places].sort((a, b) => (a.id === sel ? -1 : b.id === sel ? 1 : 0));
  for (const p of order) {
    if (p.x < vb.x || p.x > vb.x + vb.w || p.z < vb.y || p.z > vb.y + vb.h) continue;
    const w = p.name().length * font * 0.56 + font;
    const b = { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.z + font * 0.9, y1: p.z + font * 2.2 };
    const hit = boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) || places.some((q) => q.id !== p.id && Math.abs(q.x - p.x) < w / 2 && q.z > b.y0 - font * 0.6 && q.z < b.y1 + font * 0.6);
    if (hit && p.id !== sel) continue;
    boxes.push(b);
    out.add(p.id);
  }
  return out;
}

export function WorldMapPanel({ onClose }: { onClose: () => void }) {
  const T = useT();
  const t = T.hud;
  const worldId = useGame((s) => s.worldId);
  const hud = worldHud(worldId);
  const places = useMemo(() => hud.map.places ?? [], [hud]);
  const full = useMemo(() => worldBounds(hud), [hud]);
  const [vb, setVb] = useState<Box>(full);
  const [sel, setSel] = useState<string | null>(waypoint.cur?.world === worldId ? waypoint.cur.id : null);
  const [goal, setGoal] = useState<string | null>(waypoint.cur?.world === worldId ? waypoint.cur.id : null);
  const svg = useRef<SVGSVGElement>(null);
  const me = useRef<SVGGElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: number; vb: Box } | null>(null);
  const pinch = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStart = useRef<{ d: number; vb: Box } | null>(null);

  // Anet's arrow keeps up with her (the game is paused, but she may be on the move when it opens)
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      me.current?.setAttribute('transform', `translate(${player.position.x} ${player.position.z}) rotate(${180 - (player.facing * 180) / Math.PI})`);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const clamp = (b: Box): Box => {
    const w = Math.min(full.w, Math.max(full.w / 6, b.w));
    const h = (w / full.w) * full.h;
    const x = Math.min(full.x + full.w - w, Math.max(full.x, b.x + (b.w - w) / 2));
    const y = Math.min(full.y + full.h - h, Math.max(full.y, b.y + (b.h - h) / 2));
    return { x, y, w, h };
  };
  const zoomAt = (k: number, cx?: number, cy?: number) =>
    setVb((v) => {
      const px = cx ?? v.x + v.w / 2;
      const py = cy ?? v.y + v.h / 2;
      const w = Math.min(full.w, Math.max(full.w / 6, v.w * k));
      const h = (w / full.w) * full.h;
      return clamp({ x: px - ((px - v.x) / v.w) * w, y: py - ((py - v.y) / v.h) * h, w, h });
    });
  const toWorld = (e: { clientX: number; clientY: number }, v = vb) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: v.x + ((e.clientX - r.left) / r.width) * v.w, y: v.y + ((e.clientY - r.top) / r.height) * v.h };
  };
  const select = (p: MapPlace, center = false) => {
    setSel(p.id);
    audio.sfx('pop', { volume: 0.5 });
    if (center)
      setVb((v) => {
        // zoom in on it (a little above the middle, clear of the info card)
        const w = Math.min(v.w, full.w * 0.45);
        const h = (w / full.w) * full.h;
        return clamp({ x: p.x - w / 2, y: p.z - h * 0.4, w, h });
      });
  };

  const font = vb.w * 0.024;
  const pin = vb.w * 0.021;
  const labels = visibleLabels(places, vb, font, sel);
  const cur = places.find((p) => p.id === sel) ?? null;
  const dist = cur ? Math.round(Math.hypot(cur.x - player.position.x, cur.z - player.position.z)) : 0;

  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal panel worldmap-modal">
        <div className="worldmap-head">
          <h2>
            🗺️ {t.mapTitle} {T.worlds[worldId ?? 'enchanted-forest']?.name}
          </h2>
          <div className="worldmap-zoom">
            <button className="icon-btn" aria-label="zoom in" onClick={() => zoomAt(0.7)}>
              +
            </button>
            <button className="icon-btn" aria-label="zoom out" onClick={() => zoomAt(1 / 0.7)}>
              −
            </button>
            <button className="icon-btn" aria-label={t.mapClose} onClick={onClose}>
              ✕
            </button>
          </div>
        </div>
        <div className="worldmap-frame">
          <svg
            ref={svg}
            className="worldmap-svg"
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            preserveAspectRatio="xMidYMid meet"
            onWheel={(e) => {
              const p = toWorld(e);
              zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y);
            }}
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture?.(e.pointerId);
              pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pinch.current.size === 2) {
                const [a, b] = [...pinch.current.values()];
                pinchStart.current = { d: Math.hypot(a.x - b.x, a.y - b.y), vb };
                drag.current = null;
              } else drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, vb };
            }}
            onPointerMove={(e) => {
              if (pinch.current.has(e.pointerId)) pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pinch.current.size === 2 && pinchStart.current) {
                const [a, b] = [...pinch.current.values()];
                const s0 = pinchStart.current;
                const k = s0.d / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
                const w = s0.vb.w * k;
                setVb(clamp({ x: s0.vb.x + (s0.vb.w - w) / 2, y: s0.vb.y + (s0.vb.h - (w / full.w) * full.h) / 2, w, h: (w / full.w) * full.h }));
                return;
              }
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const r = svg.current!.getBoundingClientRect();
              const dx = ((e.clientX - d.x) / r.width) * d.vb.w;
              const dy = ((e.clientY - d.y) / r.height) * d.vb.h;
              d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
              if (d.moved > 6) setVb(clamp({ ...d.vb, x: d.vb.x - dx, y: d.vb.y - dy }));
            }}
            onPointerUp={(e) => {
              pinch.current.delete(e.pointerId);
              if (pinch.current.size < 2) pinchStart.current = null;
              const d = drag.current;
              drag.current = null;
              if (!d || d.moved > 6) return;
              // a tap: the nearest pin (generously sized for small fingers)
              const w = toWorld(e);
              let best: MapPlace | null = null;
              let bd = pin * 2.2;
              for (const p of places) {
                const dd = Math.hypot(p.x - w.x, p.z - w.y);
                if (dd < bd) {
                  bd = dd;
                  best = p;
                }
              }
              if (best) select(best);
              else setSel(null);
            }}
            onPointerCancel={(e) => {
              pinch.current.delete(e.pointerId);
              drag.current = null;
            }}
          >
            <rect x={full.x - 400} y={full.y - 400} width={full.w + 800} height={full.h + 800} fill="#8fc77f" />
            {hud.map.rect && <rect x={hud.map.rect.x0} y={hud.map.rect.z0} width={hud.map.rect.x1 - hud.map.rect.x0} height={hud.map.rect.z1 - hud.map.rect.z0} fill={hud.map.rect.fill} />}
            <circle cx={0} cy={0} r={hud.map.radius ?? 42} fill={hud.map.ground} />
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
            {/* the places: a round pin with the icon, and its name when there is room */}
            {places.map((p) => {
              const on = p.id === sel;
              const r = on ? pin * 1.35 : pin;
              return (
                <g key={p.id} className="worldmap-pin" data-place={p.id}>
                  {goal === p.id && <circle cx={p.x} cy={p.z} r={r * 1.9} fill="none" stroke="#ff5fa8" strokeWidth={pin * 0.25} strokeDasharray={`${pin * 0.6} ${pin * 0.4}`} />}
                  <circle cx={p.x} cy={p.z + r * 0.15} r={r} fill="rgba(0,0,0,0.25)" />
                  <circle cx={p.x} cy={p.z} r={r} fill={on ? '#fff3a8' : 'white'} stroke={p.color} strokeWidth={r * 0.22} />
                  <text x={p.x} y={p.z + r * 0.05} fontSize={r * 1.15} textAnchor="middle" dominantBaseline="central">
                    {p.icon}
                  </text>
                  {labels.has(p.id) && (
                    <text className="worldmap-label" x={p.x} y={p.z + r + font * 0.95} fontSize={on ? font * 1.15 : font} textAnchor="middle" dominantBaseline="central" strokeWidth={font * 0.3}>
                      {p.name()}
                    </text>
                  )}
                </g>
              );
            })}
            <g ref={me} pointerEvents="none">
              <circle r={pin * 1.1} fill="rgba(247,168,0,0.3)">
                <animate attributeName="r" values={`${pin * 0.9};${pin * 1.6};${pin * 0.9}`} dur="1.6s" repeatCount="indefinite" />
              </circle>
              <path d="M0 -3.2 L2.4 2.4 L0 1.2 L-2.4 2.4 Z" transform={`scale(${pin / 2.6})`} fill="#f7a800" stroke="white" strokeWidth={0.7} />
            </g>
          </svg>
          {!cur && <div className="worldmap-tip">👆 {t.mapTap}</div>}
          {cur && (
            <div className="worldmap-card" data-place={cur.id}>
              <span className="worldmap-card-icon" style={{ background: cur.color }}>
                {cur.icon}
              </span>
              <div className="worldmap-card-text">
                <b>{cur.name()}</b>
                <span>{dist < 8 ? t.mapHere : t.mapAway(dist)}</span>
                <small>{cur.desc()}</small>
              </div>
              {dist >= 8 &&
                (goal === cur.id ? (
                  <button
                    className="btn ghost worldmap-go"
                    onClick={() => {
                      waypoint.cur = null;
                      setGoal(null);
                    }}
                  >
                    {t.mapStop}
                  </button>
                ) : (
                  <button
                    className="btn pink worldmap-go"
                    onClick={() => {
                      waypoint.cur = { id: cur.id, x: cur.x, z: cur.z, icon: cur.icon, name: cur.name, world: worldId };
                      setGoal(cur.id);
                      audio.sfx('star');
                      onClose();
                    }}
                  >
                    {t.mapGo}
                  </button>
                ))}
            </div>
          )}
        </div>
        {places.length > 0 && (
          <div className="worldmap-list">
            {places.map((p) => (
              <button key={p.id} className={'worldmap-chip' + (p.id === sel ? ' on' : '')} style={{ borderColor: p.color }} onClick={() => select(p, true)}>
                {p.icon} {p.name()}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
