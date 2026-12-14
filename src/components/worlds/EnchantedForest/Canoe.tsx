/**
 * The canoe at the campsite pond. Anet climbs in and paddles (a double-bladed paddle, stroke left,
 * stroke right) round the pond and up or down the river: under the arched bridge, all the way to the
 * foot of the waterfall where the spray splashes her. The river's gentle current carries the canoe
 * down towards the pond. Glowing lotus flowers float on the pond and along the river; paddling
 * through all of them earns a badge. She steps out onto the nearest bank, and the canoe waits there.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { input } from '../../../systems/input';
import { registerInteractable, rideAction } from '../../gameplay/interaction/interactions';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { glowTexture } from '../../effects/textures';
import { tr } from '../../../i18n';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { rewardAcorns } from '../../gameplay/shop/KikiShopQuest';
import { angleDelta, damp } from '../../../utils/math';
import { CAMP_FALL, CAMP_POND, CAMP_RIVER, POND_Y, RIVER_HALF, riverLevel, riverQuery, terrainHeight } from './layout';

const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2600) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

/** how far from the middle the canoe may go: on the pond, and in the river */
const POND_LIM = CAMP_POND.r - 2;
const RIVER_LIM = RIVER_HALF - 0.55;
const SPEED = 2.4;
const FAST = 3.4;
/** the river's current (m/s, towards the pond) */
const CURRENT = 0.45;
/** Anet's hips above the seat for the seated pose */
const HIP = 0.5;
const SEAT_Y = 0.14;

const inPond = (x: number, z: number) => Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) < CAMP_POND.r + 1.5;
/** the water surface under the canoe */
export function waterY(x: number, z: number) {
  return inPond(x, z) ? POND_Y : riverLevel(x, z);
}
/** pull a point back onto open water (the pond, or the middle of the river) */
function keepOnWater(p: { x: number; z: number }) {
  const dx = p.x - CAMP_POND.x;
  const dz = p.z - CAMP_POND.z;
  const dp = Math.hypot(dx, dz);
  if (dp <= POND_LIM) return;
  const q = riverQuery(p.x, p.z);
  if (q.d <= RIVER_LIM) return;
  // the nearer of the two: the pond's edge or the river's
  const pond = { x: CAMP_POND.x + (dx / dp) * POND_LIM, z: CAMP_POND.z + (dz / dp) * POND_LIM };
  const k = RIVER_LIM / q.d;
  const river = { x: q.x + (p.x - q.x) * k, z: q.z + (p.z - q.z) * k };
  const a = Math.hypot(pond.x - p.x, pond.z - p.z);
  const b = Math.hypot(river.x - p.x, river.z - p.z);
  Object.assign(p, a < b ? pond : river);
}

/** the glowing lotus flowers to paddle through: three on the pond, five along the river */
const LOTUS = (() => {
  const out: { x: number; z: number }[] = [
    { x: CAMP_POND.x + 2.6, z: CAMP_POND.z + 2.4 },
    { x: CAMP_POND.x - 3.2, z: CAMP_POND.z + 1.2 },
    { x: CAMP_POND.x + 1.0, z: CAMP_POND.z - 3.0 },
  ];
  const n = CAMP_RIVER.length;
  for (const f of [0.14, 0.32, 0.5, 0.66, 0.82]) {
    const [x, z] = CAMP_RIVER[Math.floor(f * (n - 1))];
    out.push({ x, z });
  }
  return out;
})();

/** where the canoe waits at first: on the pond by the path */
const DOCK = { x: CAMP_POND.x + 2.4, z: CAMP_POND.z - 3.6, heading: 2.3 };

export const canoe = {
  x: DOCK.x,
  z: DOCK.z,
  heading: DOCK.heading,
  speed: 0,
  turn: 0,
  on: false,
  /** paddle stroke phase (radians) */
  stroke: 0,
  /** lotus flowers picked this trip (and when each grows back) */
  got: LOTUS.map(() => 0),
  count: 0,
};

function board() {
  if (canoe.on) return;
  canoe.on = true;
  canoe.speed = 0;
  canoe.turn = 0;
  audio.sfx('splash', { volume: 0.5, pitch: 1.1 });
  cameraState.yaw = canoe.heading + Math.PI;
  cameraState.pitch = 0.32;
  rideAction.current = { label: () => tr().camp.canoeOut, verb: 'drive', onPress: getOut };
  toast('🛶', tr().camp.canoeStart, '🪷', 4200);
}

function getOut() {
  if (!canoe.on) return;
  canoe.on = false;
  canoe.speed = 0;
  rideAction.current = null;
  player.ride = null;
  // the nearest bit of dry, flat bank
  let best: { x: number; z: number } | null = null;
  let bestD = Infinity;
  for (let a = 0; a < 16; a++) {
    const an = (a / 16) * Math.PI * 2;
    for (let r = 1.5; r < 7; r += 0.5) {
      const x = canoe.x + Math.sin(an) * r;
      const z = canoe.z + Math.cos(an) * r;
      const h = terrainHeight(x, z);
      const wet = Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) < CAMP_POND.r + 0.3 || riverQuery(x, z).d < RIVER_HALF + 0.4;
      if (wet || h > waterY(canoe.x, canoe.z) + 1.4) continue;
      if (r < bestD) {
        bestD = r;
        best = { x, z };
      }
      break;
    }
  }
  const p = best ?? { x: DOCK.x - 4, z: DOCK.z - 5 };
  player.teleport(p.x, terrainHeight(p.x, p.z), p.z, Math.atan2(p.x - canoe.x, p.z - canoe.z));
  audio.sfx('land', { volume: 0.6 });
}

// ------------------------------------------------------------------ the boat

const WOOD = new THREE.MeshStandardMaterial({ color: '#b07a48', roughness: 0.8 });
const DARK = new THREE.MeshStandardMaterial({ color: '#6e4a2b', roughness: 0.85 });
const HULL = new THREE.MeshStandardMaterial({ color: '#e8584f', roughness: 0.55, side: THREE.DoubleSide });
const STRIPE = new THREE.MeshStandardMaterial({ color: '#fff4dc', roughness: 0.6 });
const BLADE = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.6 });

/** a canoe hull: pointed at both ends, round underneath, open on top */
function hullGeometry(len: number, beam: number, depth: number) {
  const segL = 20;
  const segR = 10;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segL; i++) {
    const f = i / segL;
    const z = (f - 0.5) * len;
    const w = Math.pow(Math.sin(f * Math.PI), 0.7) * beam;
    // the ends sweep up a little
    const sheer = Math.pow(Math.abs(f - 0.5) * 2, 3) * 0.14;
    const d = depth * (0.35 + 0.65 * Math.sin(f * Math.PI));
    for (let j = 0; j <= segR; j++) {
      const a = (j / segR) * Math.PI;
      pos.push(-Math.cos(a) * w, sheer - Math.sin(a) * d, z);
    }
  }
  for (let i = 0; i < segL; i++)
    for (let j = 0; j < segR; j++) {
      const a = i * (segR + 1) + j;
      const b = a + segR + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function Boat({ paddle }: { paddle: React.RefObject<THREE.Group | null> }) {
  const hull = useMemo(() => hullGeometry(2.9, 0.48, 0.36), []);
  const rim = useMemo(() => {
    // the gunwale: a thin band following the top edge
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const f = i / 40;
      const side = f < 0.5 ? 1 : -1;
      const ff = f < 0.5 ? f * 2 : (1 - f) * 2;
      const w = Math.pow(Math.sin(ff * Math.PI), 0.7) * 0.48;
      pts.push(new THREE.Vector3(side * w, Math.pow(Math.abs(ff - 0.5) * 2, 3) * 0.14, (ff - 0.5) * 2.9));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 60, 0.028, 5, true);
  }, []);
  return (
    <>
      <mesh geometry={hull} material={HULL} castShadow />
      <mesh geometry={rim} material={WOOD} />
      {/* a white stripe on each side of the bow */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, -0.08, 1.05 * s]} rotation-y={s > 0 ? 0 : Math.PI} material={STRIPE}>
          <boxGeometry args={[0.7, 0.05, 0.05]} />
        </mesh>
      ))}
      {/* the seats */}
      {[-0.05, 0.85].map((z) => (
        <mesh key={z} position={[0, SEAT_Y - 0.03, z]} material={WOOD}>
          <boxGeometry args={[0.86, 0.04, 0.22]} />
        </mesh>
      ))}
      {/* the floor boards */}
      <mesh position={[0, -0.24, 0]} material={DARK}>
        <boxGeometry args={[0.36, 0.02, 1.9]} />
      </mesh>
      {/* the double paddle (it rolls from side to side as Anet paddles) */}
      <group ref={paddle} position={[0, SEAT_Y + 0.5, 0.36]}>
        <mesh rotation-z={Math.PI / 2} material={DARK}>
          <cylinderGeometry args={[0.022, 0.022, 2.1, 6]} />
        </mesh>
        {[1, -1].map((s) => (
          <mesh key={s} position={[s * 1.12, 0, 0]} material={BLADE}>
            <boxGeometry args={[0.32, 0.03, 0.16]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** a glowing lotus: pink petals round a golden heart, with a soft glow */
function Lotus({ i }: { i: number }) {
  const ref = useRef<THREE.Group>(null!);
  const l = LOTUS[i];
  const glow = useMemo(() => new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffb3e6', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const away = canoe.got[i] > 0;
    // a picked flower grows back after a while
    const k = away ? Math.max(0, Math.min(1, (t - canoe.got[i]) / 1.5)) : 1;
    ref.current.visible = !away || k > 0;
    ref.current.scale.setScalar(away ? k : 1);
    ref.current.position.set(l.x, waterY(l.x, l.z) + 0.03 + Math.sin(t * 1.4 + i) * 0.02, l.z);
    ref.current.rotation.y = t * 0.3 + i;
  });
  return (
    <group ref={ref} name={`lotus-${i}`}>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
        <circleGeometry args={[0.42, 14]} />
        <meshStandardMaterial color="#4fae4a" roughness={0.6} />
      </mesh>
      {Array.from({ length: 8 }, (_, k) => {
        const a = (k / 8) * Math.PI * 2;
        return (
          <mesh key={k} position={[Math.sin(a) * 0.13, 0.08, Math.cos(a) * 0.13]} rotation={[Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6]} scale={[0.07, 0.15, 0.04]}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color="#ff9fd6" emissive="#ff6fbf" emissiveIntensity={0.5} roughness={0.5} />
          </mesh>
        );
      })}
      <mesh position-y={0.1} scale={0.07}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color="#ffe36a" emissive="#ffc93a" emissiveIntensity={0.9} />
      </mesh>
      <sprite material={glow} position-y={0.2} scale={[1.3, 1.3, 1]} />
    </group>
  );
}

/** three ducks paddling round the pond (they swim out of the canoe's way) */
function Ducks() {
  const refs = useRef<THREE.Group[]>([]);
  const ducks = useMemo(() => [0, 2.1, 4.2].map((a, i) => ({ a, r: 4.6 - i * 0.5, push: 0, sp: 0.22 + i * 0.05 })), []);
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05);
    const t = clock.elapsedTime;
    ducks.forEach((d, i) => {
      const m = refs.current[i];
      if (!m) return;
      d.a += d.sp * dt;
      const x = CAMP_POND.x + Math.sin(d.a) * (d.r + d.push);
      const z = CAMP_POND.z + Math.cos(d.a) * (d.r + d.push);
      const near = Math.hypot(x - canoe.x, z - canoe.z);
      d.push += ((near < 2.2 ? (d.r > 3 ? -2.6 : 1.4) : 0) - d.push) * damp(1.5, dt);
      m.position.set(x, POND_Y + Math.sin(t * 3 + i) * 0.015, z);
      m.rotation.y = d.a + Math.PI / 2;
    });
  });
  return (
    <>
      {ducks.map((_, i) => (
        <group key={i} ref={(m) => void (m && (refs.current[i] = m))}>
          <mesh position={[0, 0.07, 0]} scale={[0.13, 0.1, 0.2]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color={i === 0 ? '#ffe14d' : '#ffffff'} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.2, 0.14]} scale={0.075}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color={i === 0 ? '#ffe14d' : i === 1 ? '#2f8a4a' : '#ffffff'} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.19, 0.23]} rotation-x={Math.PI / 2} scale={[0.035, 0.07, 0.02]}>
            <coneGeometry args={[1, 1, 6]} />
            <meshStandardMaterial color="#ff8a2a" roughness={0.5} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.04, 0.23, 0.2]} scale={0.012}>
              <sphereGeometry args={[1, 6, 4]} />
              <meshBasicMaterial color="#222" />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

export function Canoe() {
  const boat = useRef<THREE.Group>(null!);
  const paddle = useRef<THREE.Group | null>(null);
  const reg = useRef<{ x: number; z: number } | null>(null);
  useEffect(() => {
    const it = {
      id: 'camp-canoe',
      x: canoe.x,
      z: canoe.z,
      radius: 3.2,
      approach: 2.4,
      label: () => tr().camp.canoe,
      verb: 'drive' as const,
      enabled: () => !canoe.on && !player.ride,
      onInteract: board,
    };
    reg.current = it;
    const off = registerInteractable(it);
    (window as unknown as { __anettCanoe: unknown }).__anettCanoe = { canoe, board, getOut, LOTUS, keepOnWater, waterY };
    return () => {
      off();
      if (canoe.on) {
        canoe.on = false;
        player.ride = null;
        rideAction.current = null;
      }
    };
  }, []);
  const tmp = useMemo(() => ({ x: 0, z: 0 }), []);
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const t = clock.elapsedTime;
    const gs = g();
    const locked = gs.paused || !!gs.dialogue || !!gs.cinematic || gs.screen !== 'playing';
    if (canoe.on && !locked) {
      // ------------------------------------------------ paddling: steer the way the stick points (from the camera)
      let target = 0;
      let turn = 0;
      const mx = input.move.x;
      const my = input.move.y;
      const mlen = Math.min(1, Math.hypot(mx, my));
      if (mlen > 0.12) {
        const yaw = cameraState.yaw;
        const dx = Math.cos(yaw) * mx - Math.sin(yaw) * my;
        const dz = -Math.sin(yaw) * mx - Math.cos(yaw) * my;
        const diff = angleDelta(canoe.heading, Math.atan2(dx, dz));
        turn = Math.max(-1.6, Math.min(1.6, diff * 2.2));
        target = (input.run ? FAST : SPEED) * mlen * (Math.abs(diff) > 1.7 ? 0.2 : 1 - Math.abs(diff) * 0.3);
      }
      canoe.turn += (turn - canoe.turn) * damp(4, dt);
      canoe.speed += (target - canoe.speed) * damp(target > canoe.speed ? 1.2 : 0.8, dt);
      canoe.heading += canoe.turn * dt * Math.min(1, 0.35 + Math.abs(canoe.speed) * 0.4);
      tmp.x = canoe.x + Math.sin(canoe.heading) * canoe.speed * dt;
      tmp.z = canoe.z + Math.cos(canoe.heading) * canoe.speed * dt;
      // the river carries her gently down to the pond
      if (Math.hypot(tmp.x - CAMP_POND.x, tmp.z - CAMP_POND.z) > CAMP_POND.r - 1) {
        const q = riverQuery(tmp.x, tmp.z);
        tmp.x += q.dx * CURRENT * dt;
        tmp.z += q.dz * CURRENT * dt;
      }
      keepOnWater(tmp);
      const moved = Math.hypot(tmp.x - canoe.x, tmp.z - canoe.z);
      // bumping the bank slows her down
      if (moved < Math.abs(canoe.speed) * dt * 0.5) canoe.speed *= 0.9;
      canoe.x = tmp.x;
      canoe.z = tmp.z;
      // the stroke: faster when she paddles harder, a splash each side
      const work = Math.max(Math.abs(canoe.speed) / SPEED, Math.abs(canoe.turn) * 0.5);
      const prev = canoe.stroke;
      canoe.stroke += dt * (1.2 + work * 4.5) * (work > 0.05 ? 1 : 0.15);
      if (work > 0.15 && Math.floor(prev / Math.PI + 0.5) !== Math.floor(canoe.stroke / Math.PI + 0.5)) {
        const side = Math.sin(canoe.stroke) > 0 ? 1 : -1;
        const c = Math.cos(canoe.heading);
        const s = Math.sin(canoe.heading);
        const bx = canoe.x + c * side * 1.0 + s * 0.2;
        const bz = canoe.z - s * side * 1.0 + c * 0.2;
        spawnBurst(bx, waterY(canoe.x, canoe.z) + 0.05, bz, '#bfeeff', 6, { speed: 0.9, up: 0.8, life: 0.5 });
        audio.sfx('splash', { volume: 0.18, pitch: 1.4 + Math.random() * 0.3 });
      }
      // ------------------------------------------------ the lotus flowers
      LOTUS.forEach((l, i) => {
        if (canoe.got[i] > 0) {
          if (t - canoe.got[i] > 40) canoe.got[i] = 0;
          return;
        }
        if (Math.hypot(l.x - canoe.x, l.z - canoe.z) > 1.4) return;
        canoe.got[i] = t;
        canoe.count++;
        spawnBurst(l.x, waterY(l.x, l.z) + 0.4, l.z, '#ff9fd6', 22, { speed: 1.8, up: 1.4 });
        audio.sfx('star', { pitch: 1.1 + (canoe.count % LOTUS.length) * 0.06 });
        const n = canoe.got.filter((v) => v > 0).length;
        if (n === LOTUS.length) {
          toast('🪷', tr().camp.lotusAll, '🏅', 3800);
          audio.sfx('achievement');
          if (!gs.save.achievements.includes('river_paddler')) {
            gs.unlockAchievement('river_paddler', ACHIEVEMENTS.river_paddler.title, ACHIEVEMENTS.river_paddler.icon);
            window.setTimeout(() => rewardAcorns(3), 1200);
          }
          // and they all bloom again for the next trip
          canoe.got = canoe.got.map(() => t - 38);
        } else toast('🪷', tr().camp.lotus(n, LOTUS.length), '🛶', 1800);
      });
      // ------------------------------------------------ the waterfall's spray
      if (Math.hypot(canoe.x - CAMP_FALL.x, canoe.z - CAMP_FALL.z) < 5 && Math.random() < dt * 4) {
        spawnBurst(canoe.x + (Math.random() - 0.5), waterY(canoe.x, canoe.z) + 1.2, canoe.z + (Math.random() - 0.5), '#e8f8ff', 8, { speed: 1.4, up: 0.4, life: 0.7 });
        if (Math.random() < 0.3) audio.sfx('splash', { volume: 0.3, pitch: 0.8 });
      }
      // the camera swings round behind the canoe when she paddles
      const since = performance.now() - input.lastLookTime;
      if (since > 1300 && Math.abs(canoe.speed) > 0.6) cameraState.yaw += angleDelta(cameraState.yaw, canoe.heading + Math.PI) * damp(1.2, dt);
      cameraState.pitch += (0.3 - cameraState.pitch) * damp(1, dt);
      cameraState.distance += (6.4 - cameraState.distance) * damp(1.5, dt);
    } else if (!canoe.on) {
      canoe.speed = 0;
      canoe.turn *= 0.9;
    }
    // ------------------------------------------------ place the boat (bobbing, leaning into turns)
    const y = waterY(canoe.x, canoe.z) + 0.18 + Math.sin(t * 1.6) * 0.025;
    boat.current.position.set(canoe.x, y, canoe.z);
    boat.current.rotation.set(Math.sin(t * 1.1) * 0.02 - canoe.speed * 0.012, canoe.heading, Math.sin(t * 1.3) * 0.025 - canoe.turn * 0.06, 'YXZ');
    if (paddle.current) {
      const s = Math.sin(canoe.stroke);
      paddle.current.visible = canoe.on;
      paddle.current.rotation.set(0.1 + Math.abs(s) * 0.15, s * 0.35, s * 0.55);
    }
    if (reg.current) {
      reg.current.x = canoe.x;
      reg.current.z = canoe.z;
    }
    if (canoe.on) {
      boat.current.updateMatrixWorld();
      const seat = new THREE.Vector3(0, SEAT_Y, -0.05).applyMatrix4(boat.current.matrixWorld);
      player.ride = { x: seat.x, y: seat.y - HIP, z: seat.z, facing: canoe.heading, pose: 'drive', phase: Math.sin(canoe.stroke) * 0.8 };
    }
  });
  return (
    <>
      <group ref={boat} name="camp-canoe">
        <Boat paddle={paddle} />
      </group>
      {LOTUS.map((_, i) => (
        <Lotus key={i} i={i} />
      ))}
      <Ducks />
    </>
  );
}
