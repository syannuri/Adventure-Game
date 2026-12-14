/**
 * Life round the canoe:
 *  - Wake: rings of ripples spreading out round the hull (a V of waves off the bow when she paddles,
 *    rings behind the stern, gentle rings when she drifts).
 *  - Fish: little fish leaping out of the pond, the rivers and the lower lake near Anet, with a splash.
 *  - Kwek: a duckling in a life vest who rides on the canoe's front seat. It looks round, flaps and
 *    quacks in the rapids, hops for joy at the lotus flowers and quacks at the leaping fish.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { CAMP_POND, CAMP_RIVER, LOW_POOL, RAPIDS_RIVER } from './layout';

/** what the canoe tells us (filled in by Canoe.tsx so this file needs nothing from it) */
export interface CanoeView {
  x: number;
  z: number;
  heading: number;
  speed: number;
  turn: number;
  on: boolean;
  wild: number;
  count: number;
}

// ------------------------------------------------------------------ ripples (one shared pool)
interface Ripple {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  life: number;
  s0: number;
  grow: number;
  a: number;
  sx: number;
}
const MAX = 48;
const ripples: Ripple[] = [];
let next = 0;
/** a ripple ring on the water: grows from size s0 by `grow` metres a second while it fades */
export function spawnRipple(x: number, y: number, z: number, o: { s0?: number; grow?: number; life?: number; a?: number; vx?: number; vz?: number; sx?: number } = {}) {
  const r: Ripple = { x, y, z, vx: o.vx ?? 0, vz: o.vz ?? 0, age: 0, life: o.life ?? 1.4, s0: o.s0 ?? 0.2, grow: o.grow ?? 0.9, a: o.a ?? 0.55, sx: o.sx ?? 1 };
  if (ripples.length < MAX) ripples.push(r);
  else ripples[next++ % MAX] = r;
}

const RING = new THREE.RingGeometry(0.82, 1, 28, 1).rotateX(-Math.PI / 2);

export function Wake({ c, waterY }: { c: CanoeView; waterY: (x: number, z: number) => number }) {
  const meshes = useRef<THREE.Mesh[]>([]);
  const mats = useMemo(() => Array.from({ length: MAX }, () => new THREE.MeshBasicMaterial({ color: '#f4fdff', transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 })), []);
  const st = useRef({ bow: 0, stern: 0, idle: 0 });
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const gs = useGame.getState();
    const paused = gs.paused || gs.screen !== 'playing';
    if (!paused) {
      const s = st.current;
      const sp = Math.abs(c.speed);
      const fx = Math.sin(c.heading);
      const fz = Math.cos(c.heading);
      // the boat's right-hand side
      const rx = Math.cos(c.heading);
      const rz = -Math.sin(c.heading);
      const near = Math.hypot(player.position.x - c.x, player.position.z - c.z) < 40;
      if (near) {
        const wy = waterY(c.x, c.z) + 0.025;
        if (sp > 0.25 || c.wild > 0.3) {
          // a V of waves off the bow, pushed out sideways
          s.bow -= dt;
          if (s.bow <= 0) {
            s.bow = 0.16 / Math.min(1.6, 0.5 + sp * 0.4);
            for (const side of [1, -1]) {
              const ox = c.x + fx * 1.15 + rx * side * 0.28;
              const oz = c.z + fz * 1.15 + rz * side * 0.28;
              spawnRipple(ox, wy, oz, { s0: 0.12, grow: 0.5 + sp * 0.15, life: 1.6, a: 0.5, vx: rx * side * (0.35 + sp * 0.2), vz: rz * side * (0.35 + sp * 0.2) });
            }
          }
          // and rings behind the stern
          s.stern -= dt;
          if (s.stern <= 0) {
            s.stern = 0.2;
            spawnRipple(c.x - fx * 1.4, wy, c.z - fz * 1.4, { s0: 0.25, grow: 0.7, life: 1.3, a: 0.45 + Math.min(0.2, sp * 0.06) });
          }
        } else {
          // drifting (or waiting at the dock): slow gentle rings round the hull
          s.idle -= dt;
          if (s.idle <= 0) {
            s.idle = 1.6 + Math.random() * 0.8;
            spawnRipple(c.x, wy, c.z, { s0: 1.0, grow: 0.45, life: 2.4, a: 0.3, sx: 0.55 });
          }
        }
      }
      for (const r of ripples) {
        r.age += dt;
        r.x += r.vx * dt;
        r.z += r.vz * dt;
        r.vx *= 1 - dt * 1.2;
        r.vz *= 1 - dt * 1.2;
      }
    }
    for (let i = 0; i < MAX; i++) {
      const m = meshes.current[i];
      if (!m) continue;
      const r = ripples[i];
      if (!r || r.age >= r.life) {
        m.visible = false;
        continue;
      }
      const k = r.age / r.life;
      const sc = r.s0 + r.grow * r.age;
      m.visible = true;
      m.position.set(r.x, r.y, r.z);
      // an oval ring lies along the boat
      m.rotation.y = r.sx !== 1 ? c.heading : 0;
      m.scale.set(sc * r.sx, 1, sc);
      mats[i].opacity = r.a * (1 - k) * Math.min(1, r.age * 8);
    }
  });
  return (
    <>
      {mats.map((mat, i) => (
        <mesh key={i} ref={(m) => void (m && (meshes.current[i] = m))} geometry={RING} material={mat} visible={false} renderOrder={2} name={i === 0 ? 'canoe-wake' : undefined} />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ leaping fish
/** places on the water where a fish can leap: [x, z, flow dx, flow dz] */
const SPOTS: [number, number, number, number][] = (() => {
  const out: [number, number, number, number][] = [];
  for (const line of [CAMP_RIVER, RAPIDS_RIVER]) {
    for (let i = 4; i < line.length - 4; i += 2) {
      const [x0, z0] = line[i - 1];
      const [x1, z1] = line[i + 1];
      const l = Math.hypot(x1 - x0, z1 - z0) || 1;
      out.push([line[i][0], line[i][1], (x1 - x0) / l, (z1 - z0) / l]);
    }
  }
  for (const [p, n] of [
    [CAMP_POND, 14],
    [LOW_POOL, 8],
  ] as const) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = (p.r - 1.8) * (k % 2 ? 0.45 : 0.85);
      out.push([p.x + Math.sin(a) * rr, p.z + Math.cos(a) * rr, Math.cos(a), -Math.sin(a)]);
    }
  }
  return out;
})();

const FISH_COLORS = ['#ff9a3c', '#c9d8e6', '#ffcf3f'];
interface Leap {
  on: boolean;
  wait: number;
  t: number;
  dur: number;
  h: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0: number;
  y1: number;
}

function FishBody({ color }: { color: string }) {
  return (
    <>
      <mesh scale={[0.06, 0.1, 0.2]} castShadow>
        <sphereGeometry args={[1, 10, 8]} />
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.15} />
      </mesh>
      {/* belly */}
      <mesh position={[0, -0.03, 0.01]} scale={[0.045, 0.06, 0.16]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color="#fff6e6" roughness={0.5} />
      </mesh>
      {/* tail */}
      <mesh position={[0, 0, -0.24]} rotation-x={-Math.PI / 2} scale={[0.015, 0.09, 0.12]}>
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      {/* back fin */}
      <mesh position={[0, 0.1, -0.02]} rotation-x={-0.4} scale={[0.012, 0.06, 0.07]}>
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.045, 0.03, 0.13]} scale={0.016}>
          <sphereGeometry args={[1, 6, 4]} />
          <meshBasicMaterial color="#1d1d1d" />
        </mesh>
      ))}
    </>
  );
}

export function Fish({ c, waterY, onLeap }: { c: CanoeView; waterY: (x: number, z: number) => number; onLeap?: (x: number, z: number) => void }) {
  const refs = useRef<THREE.Group[]>([]);
  const leaps = useMemo<Leap[]>(() => [0, 1, 2].map((i) => ({ on: false, wait: 1.5 + i * 1.7, t: 0, dur: 1, h: 0.8, x0: 0, z0: 0, x1: 0, z1: 0, y0: 0, y1: 0 })), []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const gs = useGame.getState();
    if (gs.paused || gs.screen !== 'playing') return;
    const p = player.position;
    leaps.forEach((f, i) => {
      const m = refs.current[i];
      if (!m) return;
      if (!f.on) {
        m.visible = false;
        f.wait -= dt;
        if (f.wait > 0) return;
        f.wait = 2 + Math.random() * 3.5;
        // somewhere on the water near Anet, but not right under the canoe
        const near = SPOTS.filter(([x, z]) => {
          const d = Math.hypot(x - p.x, z - p.z);
          return d < 22 && d > 2.5 && Math.hypot(x - c.x, z - c.z) > 2.2;
        });
        if (!near.length) return;
        const [x, z, dx, dz] = near[Math.floor(Math.random() * near.length)];
        const side = (Math.random() - 0.5) * 0.9;
        const dir = Math.random() < 0.5 ? 1 : -1;
        const len = 0.9 + Math.random() * 0.7;
        f.x0 = x + dz * side - dx * dir * len * 0.5;
        f.z0 = z - dx * side - dz * dir * len * 0.5;
        f.x1 = f.x0 + dx * dir * len;
        f.z1 = f.z0 + dz * dir * len;
        f.y0 = waterY(f.x0, f.z0);
        f.y1 = waterY(f.x1, f.z1);
        f.h = 0.55 + Math.random() * 0.45;
        f.dur = 0.75 + f.h * 0.35;
        f.t = 0;
        f.on = true;
        spawnBurst(f.x0, f.y0 + 0.05, f.z0, '#d8f6ff', 7, { speed: 0.9, up: 1.3, life: 0.5 });
        spawnRipple(f.x0, f.y0 + 0.02, f.z0, { s0: 0.1, grow: 0.8, life: 1.3, a: 0.6 });
        const d = Math.hypot(f.x0 - p.x, f.z0 - p.z);
        if (d < 16) audio.sfx('splash', { volume: 0.32 * (1 - d / 18), pitch: 1.5 + Math.random() * 0.3 });
        onLeap?.(f.x0, f.z0);
      }
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      const x = f.x0 + (f.x1 - f.x0) * k;
      const z = f.z0 + (f.z1 - f.z0) * k;
      const y = f.y0 + (f.y1 - f.y0) * k + 4 * f.h * k * (1 - k);
      m.visible = true;
      m.position.set(x, y, z);
      // nose follows the arc (up out of the water, down back in), tail wiggling
      const slope = (4 * f.h * (1 - 2 * k)) / Math.max(0.3, Math.hypot(f.x1 - f.x0, f.z1 - f.z0));
      m.rotation.set(-Math.atan(slope), Math.atan2(f.x1 - f.x0, f.z1 - f.z0), Math.sin(f.t * 30) * 0.15, 'YXZ');
      if (k >= 1) {
        f.on = false;
        m.visible = false;
        spawnBurst(f.x1, f.y1 + 0.05, f.z1, '#d8f6ff', 9, { speed: 1.1, up: 1.2, life: 0.5 });
        spawnRipple(f.x1, f.y1 + 0.02, f.z1, { s0: 0.12, grow: 0.9, life: 1.5, a: 0.6 });
        spawnRipple(f.x1, f.y1 + 0.02, f.z1, { s0: 0.05, grow: 0.5, life: 1.1, a: 0.45 });
        const d = Math.hypot(f.x1 - p.x, f.z1 - p.z);
        if (d < 16) audio.sfx('splash', { volume: 0.4 * (1 - d / 18), pitch: 1.2 + Math.random() * 0.3 });
      }
    });
  });
  return (
    <>
      {leaps.map((_, i) => (
        <group key={i} ref={(m) => void (m && (refs.current[i] = m))} visible={false} name={`leap-fish-${i}`}>
          <FishBody color={FISH_COLORS[i % FISH_COLORS.length]} />
        </group>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Kwek the duckling
const YELLOW = new THREE.MeshStandardMaterial({ color: '#ffd93b', roughness: 0.65 });
const BEAK = new THREE.MeshStandardMaterial({ color: '#ff8a2a', roughness: 0.5 });
const VEST = new THREE.MeshStandardMaterial({ color: '#ff5a3c', roughness: 0.55 });
const STRAP = new THREE.MeshStandardMaterial({ color: '#fff4dc', roughness: 0.6 });
const EYE = new THREE.MeshBasicMaterial({ color: '#1d1d1d' });

/** sits on the front seat (in the boat's own space: y = top of the seat, z = along the boat) */
export function Kwek({ c, y, z, fishNear }: { c: CanoeView; y: number; z: number; fishNear: { t: number; x: number; z: number } }) {
  const root = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const wings = useRef<THREE.Group[]>([]);
  const st = useRef({ hop: 0, flap: 0, count: c.count, on: c.on, quack: 0, look: 0, lookT: 0, seen: 0 });
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05);
    const t = clock.elapsedTime;
    const s = st.current;
    const near = Math.hypot(player.position.x - c.x, player.position.z - c.z) < 20;
    const quack = (pitch = 1.3) => {
      if (near && s.quack <= 0) {
        audio.sfx('quack', { volume: 0.45, pitch: pitch + Math.random() * 0.2 });
        s.quack = 0.6;
      }
    };
    s.quack -= dt;
    // Anet climbs in: a happy hop and a quack
    if (c.on && !s.on) {
      s.hop = 1;
      s.flap = 1;
      quack(1.4);
    }
    s.on = c.on;
    // a lotus picked: hop for joy
    if (c.count !== s.count) {
      s.count = c.count;
      s.hop = 1;
      s.flap = 1.2;
      quack(1.5);
    }
    // a fish leapt nearby: look at it, and quack
    if (fishNear.t !== s.seen) {
      s.seen = fishNear.t;
      if (Math.hypot(fishNear.x - c.x, fishNear.z - c.z) < 7) {
        s.look = Math.atan2(fishNear.x - c.x, fishNear.z - c.z) - c.heading;
        s.lookT = 1.5;
        s.flap = Math.max(s.flap, 0.6);
        quack(1.6);
      }
    }
    // in the rapids: wings out, flapping, the odd excited quack
    if (c.on && c.wild > 0.45) {
      s.flap = Math.max(s.flap, 0.5);
      if (Math.random() < dt * 0.9) quack(1.7);
    }
    s.hop = Math.max(0, s.hop - dt * 2.2);
    s.flap = Math.max(0, s.flap - dt);
    s.lookT -= dt;
    // looking round now and then (forward while she paddles fast)
    let yaw = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9) * 0.2;
    if (Math.abs(c.speed) > 1) yaw *= 0.3;
    if (s.lookT > 0) yaw = Math.atan2(Math.sin(s.look), Math.cos(s.look));
    const hy = Math.sin(Math.PI * Math.min(1, (1 - s.hop) * 1)) * 0.12 * (s.hop > 0 ? 1 : 0);
    root.current.position.set(0, y + hy, z);
    root.current.rotation.y = Math.max(-1.2, Math.min(1.2, yaw)) * 0.4;
    head.current.rotation.set(Math.sin(t * 2.3) * 0.08 - (Math.abs(c.speed) > 1.5 ? 0.1 : 0), Math.max(-1.2, Math.min(1.2, yaw)) * 0.7, Math.sin(t * 1.1) * 0.08);
    const flap = s.flap > 0 ? Math.sin(t * 28) * 0.55 * Math.min(1, s.flap * 2) + 0.4 : 0.05;
    wings.current.forEach((w, i) => w && (w.rotation.z = (i ? -1 : 1) * flap));
  });
  return (
    <group ref={root} name="kwek">
      {/* body */}
      <mesh position={[0, 0.09, -0.01]} scale={[0.1, 0.085, 0.12]} material={YELLOW} castShadow>
        <sphereGeometry args={[1, 12, 10]} />
      </mesh>
      {/* tail tuft */}
      <mesh position={[0, 0.13, -0.12]} rotation-x={-0.9} scale={[0.04, 0.06, 0.03]} material={YELLOW}>
        <coneGeometry args={[1, 1, 6]} />
      </mesh>
      {/* the little life vest */}
      <mesh position={[0, 0.095, 0.0]} scale={[0.108, 0.07, 0.1]} material={VEST}>
        <cylinderGeometry args={[1, 1, 1, 14, 1, true]} />
      </mesh>
      <mesh position={[0, 0.095, 0.098]} scale={[0.03, 0.07, 0.008]} material={STRAP}>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      {/* wings */}
      {[1, -1].map((sd, i) => (
        <group key={sd} ref={(m) => void (m && (wings.current[i] = m))} position={[sd * 0.095, 0.12, -0.01]}>
          <mesh position={[sd * 0.025, -0.02, 0]} scale={[0.025, 0.05, 0.075]} material={YELLOW}>
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        </group>
      ))}
      {/* head */}
      <group ref={head} position={[0, 0.2, 0.05]}>
        <mesh scale={0.075} material={YELLOW} castShadow>
          <sphereGeometry args={[1, 12, 10]} />
        </mesh>
        {/* a fluffy tuft on top */}
        <mesh position={[0, 0.075, -0.005]} rotation-x={-0.3} scale={[0.012, 0.035, 0.012]} material={YELLOW}>
          <coneGeometry args={[1, 1, 5]} />
        </mesh>
        <mesh position={[0, -0.012, 0.075]} scale={[0.04, 0.016, 0.045]} material={BEAK}>
          <sphereGeometry args={[1, 8, 6]} />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 0.035, 0.018, 0.06]} scale={0.013} material={EYE}>
            <sphereGeometry args={[1, 6, 4]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
