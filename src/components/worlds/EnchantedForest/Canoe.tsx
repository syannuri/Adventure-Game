/**
 * The canoe at the campsite pond. Anet climbs in and paddles (a double-bladed paddle, stroke left,
 * stroke right) round the pond and up or down the river: under the arched bridge, all the way to the
 * foot of the waterfall where the spray splashes her. The river's gentle current carries the canoe
 * down towards the pond. Glowing lotus flowers float on the pond and along the river; paddling
 * through all of them earns a badge. She steps out onto the nearest bank, and the canoe waits there.
 *
 * Out of the pond's far side runs Sungai Jeram, the rapids river: four rapids of white water with
 * boulders to dodge (the canoe bucks and splashes, and bumps off the rocks) down to the lower lake.
 * Running it from the pond to the lake is timed, and the first run earns a badge.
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
import { writeSave } from '../../../systems/save';
import { Fish, Kwek, Wake } from './CanoeLife';
import { CAMP_FALL, CAMP_POND, CAMP_RIVER, LOW_POOL, LOW_POOL_Y, POND_Y, RAPID_ROCKS, RAPIDS, RAPIDS_LEN, RAPIDS_RIVER, RIVER_HALF, rapidsLevel, rapidsQuery, rapidsWild, riverLevel, riverQuery, terrainHeight } from './layout';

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

const inPond = (x: number, z: number) => Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) < CAMP_POND.r + 1.5;
const inLowPool = (x: number, z: number) => Math.hypot(x - LOW_POOL.x, z - LOW_POOL.z) < LOW_POOL.r + 1.5;
const LOW_LIM = LOW_POOL.r - 1.6;
/** which water the canoe is on: the pond, the lower lake, the upper river or the rapids river */
function waterAt(x: number, z: number): 'pond' | 'low' | 'river' | 'rapids' {
  if (inPond(x, z)) return 'pond';
  if (inLowPool(x, z)) return 'low';
  return riverQuery(x, z).d <= rapidsQuery(x, z).d ? 'river' : 'rapids';
}
/** the water surface under the canoe */
export function waterY(x: number, z: number) {
  const w = waterAt(x, z);
  return w === 'pond' ? POND_Y : w === 'low' ? LOW_POOL_Y : w === 'river' ? riverLevel(x, z) : rapidsLevel(rapidsQuery(x, z).s);
}
/** pull a point back onto open water (the pond, or the middle of the river) */
function keepOnWater(p: { x: number; z: number }) {
  const dx = p.x - CAMP_POND.x;
  const dz = p.z - CAMP_POND.z;
  const dp = Math.hypot(dx, dz);
  if (dp <= POND_LIM) return;
  const q = riverQuery(p.x, p.z);
  if (q.d <= RIVER_LIM) return;
  const r = rapidsQuery(p.x, p.z);
  if (r.d <= RIVER_LIM) return;
  const lx = p.x - LOW_POOL.x;
  const lz = p.z - LOW_POOL.z;
  const dl = Math.hypot(lx, lz);
  if (dl <= LOW_LIM) return;
  // the nearest bit of open water: the pond's edge, either river's, or the lower lake's
  const opts = [
    { x: CAMP_POND.x + (dx / dp) * POND_LIM, z: CAMP_POND.z + (dz / dp) * POND_LIM },
    { x: q.x + (p.x - q.x) * (RIVER_LIM / q.d), z: q.z + (p.z - q.z) * (RIVER_LIM / q.d) },
    { x: r.x + (p.x - r.x) * (RIVER_LIM / r.d), z: r.z + (p.z - r.z) * (RIVER_LIM / r.d) },
    { x: LOW_POOL.x + (lx / dl) * LOW_LIM, z: LOW_POOL.z + (lz / dl) * LOW_LIM },
  ];
  let best = opts[0];
  for (const o of opts) if (Math.hypot(o.x - p.x, o.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z)) best = o;
  Object.assign(p, best);
}

/** the glowing lotus flowers to paddle through: on the pond, along both rivers and on the lower lake */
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
  // the calm stretches of the rapids river, and the lower lake
  const m = RAPIDS_RIVER.length;
  for (const f of [0.28, 0.53, 0.76]) {
    const [x, z] = RAPIDS_RIVER[Math.floor(f * (m - 1))];
    out.push({ x, z });
  }
  out.push({ x: LOW_POOL.x - 1.5, z: LOW_POOL.z + 1.2 });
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
  /** how wild the water under the canoe is (0 calm .. 1 rapids), and the run down the rapids */
  wild: 0,
  bump: 0,
  run: null as null | { t0: number },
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
    for (let r = 1.5; r < 9; r += 0.5) {
      const x = canoe.x + Math.sin(an) * r;
      const z = canoe.z + Math.cos(an) * r;
      const h = terrainHeight(x, z);
      const wet = Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) < CAMP_POND.r + 0.3 || Math.hypot(x - LOW_POOL.x, z - LOW_POOL.z) < LOW_POOL.r + 0.3 || riverQuery(x, z).d < RIVER_HALF + 0.4 || rapidsQuery(x, z).d < RIVER_HALF + 0.4;
      const wy = waterY(canoe.x, canoe.z);
      // dry ground (above the water), not up a steep bank
      if (wet || h < wy + 0.15 || h > wy + 3) continue;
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

/** down the rapids to the lower lake: a time, the best time, and a badge the first time */
function finishRun(time: number) {
  const gs = g();
  const best = gs.save.rapidsBest;
  const record = !best || time < best;
  if (record) {
    const s = { ...gs.save, rapidsBest: time };
    writeSave(s);
    useGame.setState({ save: s });
  }
  audio.sfx('cheer', { volume: 0.7 });
  spawnBurst(canoe.x, waterY(canoe.x, canoe.z) + 1.2, canoe.z, '#ffd23f', 30, { speed: 2.4, up: 1.6 });
  toast(tr().camp.rapidsTitle, tr().camp.rapidsDone(time.toFixed(1), record && !!best), '🌊', 4200);
  if (!gs.save.achievements.includes('rapids_rider')) {
    window.setTimeout(() => {
      g().unlockAchievement('rapids_rider', ACHIEVEMENTS.rapids_rider.title, ACHIEVEMENTS.rapids_rider.icon);
      rewardAcorns(3);
    }, 1400);
  }
}

// ------------------------------------------------------------------ the boat

const RED = new THREE.MeshStandardMaterial({ color: '#e8584f', roughness: 0.5 });
const LINING = new THREE.MeshStandardMaterial({ color: '#c99561', roughness: 0.8 });
const WOOD = new THREE.MeshStandardMaterial({ color: '#b07a48', roughness: 0.75 });
const DARK = new THREE.MeshStandardMaterial({ color: '#6e4a2b', roughness: 0.85 });
const CREAM = new THREE.MeshStandardMaterial({ color: '#fff4dc', roughness: 0.6 });
const BLADE = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.6 });

/**
 * The canoe's shape. f runs 0 (stern) .. 1 (bow); a runs round the hull from the left gunwale
 * (0) under the keel (pi/2) to the right gunwale (pi). The hull is a solid shell: a red outside,
 * a wooden lining inside THICK further in, and the top edge closed between them.
 */
const LEN = 2.9;
const BEAM = 0.5;
const DEPTH = 0.48;
const THICK = 0.03;
const halfW = (f: number) => BEAM * Math.pow(Math.max(0, Math.sin(Math.PI * f)), 0.6);
const depthAt = (f: number) => DEPTH * (0.62 + 0.38 * Math.sin(Math.PI * f));
const sheer = (f: number) => 0.17 * Math.pow(Math.abs(2 * f - 1), 2.4);
function hullPoint(f: number, a: number, inset: number, out = new THREE.Vector3()) {
  const w = Math.max(0, halfW(f) - inset);
  const d = Math.max(0, depthAt(f) - inset);
  return out.set(-Math.cos(a) * w, sheer(f) - Math.pow(Math.sin(a), 0.75) * d, (f - 0.5) * LEN);
}
/** a grid surface over (f, a), facing outwards (or inwards for the lining) */
function surface(f0: number, f1: number, a0: number, a1: number, inset: number, inward: boolean, nf = 28, na = 14) {
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= nf; i++)
    for (let j = 0; j <= na; j++) {
      hullPoint(f0 + ((f1 - f0) * i) / nf, a0 + ((a1 - a0) * j) / na, inset, v);
      pos.push(v.x, v.y, v.z);
    }
  for (let i = 0; i < nf; i++)
    for (let j = 0; j < na; j++) {
      const p = i * (na + 1) + j;
      const q = p + na + 1;
      idx.push(p, q, p + 1, p + 1, q, q + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure it faces the right way: the outside's normal under the keel points down, the lining's up
  const mid = Math.floor(nf / 2) * (na + 1) + Math.floor(na / 2);
  const ny = g.attributes.normal.getY(mid);
  if ((ny > 0) !== inward) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}
/** the flat strip along the top edge between the outside and the lining (one side) */
function rimStrip(a: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    hullPoint(f, a, 0, v);
    pos.push(v.x, v.y, v.z);
    hullPoint(f, a, THICK, v);
    pos.push(v.x, v.y, v.z);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a tube along a curve of hull points */
function hullTube(pts: THREE.Vector3[], r: number, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), pts.length * 3, r, 6, closed);
}
/** the floor boards: a flat strip that follows the lining's width at that height */
function floorGeometry(y: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 30;
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const f = 0.12 + (0.76 * i) / n;
    const d = depthAt(f) - THICK;
    const r = (sheer(f) - y) / d;
    if (r >= 1) continue;
    const a = Math.asin(Math.pow(Math.max(0, r), 1 / 0.75));
    const w = Math.cos(a) * (halfW(f) - THICK) * 0.92;
    const z = (f - 0.5) * LEN;
    pos.push(-w, y, z, w, y, z);
    if (k > 0) idx.push((k - 1) * 2, k * 2, (k - 1) * 2 + 1, (k - 1) * 2 + 1, k * 2, k * 2 + 1);
    k++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    for (let q = 0; q < idx.length; q += 3) [idx[q + 1], idx[q + 2]] = [idx[q + 2], idx[q + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}
/** the little decks that close the hull at bow and stern */
function deckGeometry(bow: boolean) {
  const f0 = bow ? 1 : 0;
  const f1 = bow ? 0.9 : 0.1;
  const tip = hullPoint(f0, Math.PI / 2, 0);
  const l = hullPoint(f1, 0, 0);
  const r = hullPoint(f1, Math.PI, 0);
  const lift = 0.006;
  const pts = [new THREE.Vector3(0, sheer(f0) + lift, tip.z), new THREE.Vector3(l.x, l.y + lift, l.z), new THREE.Vector3(r.x, r.y + lift, r.z)];
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  g.setIndex(bow ? [0, 2, 1] : [0, 1, 2]);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) g.setIndex(bow ? [0, 1, 2] : [0, 2, 1]);
  g.computeVertexNormals();
  return g;
}

/** where Anet sits: the middle seat's top, and how far her hips are above her feet */
const SEAT_TOP = 0.035;
const SEAT_Z = -0.1;
const HIP = 0.5;
const FRONT_SEAT = 0.9;

function Boat({ paddle }: { paddle: React.RefObject<THREE.Group | null> }) {
  const parts = useMemo(() => {
    const outer = surface(0, 1, 0, Math.PI, 0, false);
    const lining = surface(0, 1, 0, Math.PI, THICK, true);
    const rims = [rimStrip(0), rimStrip(Math.PI)];
    // the gunwale: a rounded wooden rail all along the top edge
    const top: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) top.push(hullPoint(i / 24, 0, THICK * 0.5).add(new THREE.Vector3(0, 0.012, 0)));
    for (let i = 23; i >= 1; i--) top.push(hullPoint(i / 24, Math.PI, THICK * 0.5).add(new THREE.Vector3(0, 0.012, 0)));
    const gunwale = hullTube(top, 0.026, true);
    // the keel strip under the hull
    const keel = hullTube(Array.from({ length: 21 }, (_, i) => hullPoint(0.02 + (0.96 * i) / 20, Math.PI / 2, -0.012)), 0.02);
    // ribs inside the lining
    const ribs = [0.22, 0.32, 0.42, 0.58, 0.68, 0.78].map((f) => hullTube(Array.from({ length: 13 }, (_, j) => hullPoint(f, 0.12 + ((Math.PI - 0.24) * j) / 12, THICK + 0.01)), 0.012));
    // a cream band near the top of each side (painted on, just proud of the hull)
    const bands = [surface(0.03, 0.97, 0.16, 0.3, -0.003, false, 40, 2), surface(0.03, 0.97, Math.PI - 0.3, Math.PI - 0.16, -0.003, false, 40, 2)];
    const floor = floorGeometry(-DEPTH + 0.06);
    const decks = [deckGeometry(true), deckGeometry(false)];
    // seats: planks resting across the gunwales, exactly as wide as the hull there
    const seats = [SEAT_Z, FRONT_SEAT].map((z) => {
      const f = z / LEN + 0.5;
      return { z, w: halfW(f) * 2 - 0.02, y: sheer(f) + SEAT_TOP - 0.02 };
    });
    return { outer, lining, rims, gunwale, keel, ribs, bands, floor, decks, seats };
  }, []);
  return (
    <>
      <mesh geometry={parts.outer} material={RED} castShadow />
      <mesh geometry={parts.lining} material={LINING} />
      {parts.rims.map((g, i) => (
        <mesh key={'rim' + i} geometry={g} material={WOOD} />
      ))}
      <mesh geometry={parts.gunwale} material={WOOD} castShadow />
      <mesh geometry={parts.keel} material={DARK} />
      {parts.ribs.map((g, i) => (
        <mesh key={'rib' + i} geometry={g} material={WOOD} />
      ))}
      {parts.bands.map((g, i) => (
        <mesh key={'band' + i} geometry={g} material={CREAM} />
      ))}
      <mesh geometry={parts.floor} material={DARK} />
      {parts.decks.map((g, i) => (
        <mesh key={'deck' + i} geometry={g} material={WOOD} />
      ))}
      {parts.seats.map((st) => (
        <mesh key={st.z} position={[0, st.y, st.z]} material={WOOD} castShadow>
          <boxGeometry args={[st.w, 0.035, 0.24]} />
        </mesh>
      ))}
      {/* the double paddle (it rolls from side to side as Anet paddles) */}
      <group ref={paddle} position={[0, SEAT_TOP + 0.48, SEAT_Z + 0.4]}>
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
    (window as unknown as { __anettCanoe: unknown }).__anettCanoe = { canoe, board, getOut, LOTUS, keepOnWater, waterY, waterAt, RAPIDS_LEN };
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
  // Kwek sits on the front seat; it watches the leaping fish
  const kwek = useMemo(() => {
    const f = FRONT_SEAT / LEN + 0.5;
    return { y: sheer(f) + SEAT_TOP - 0.02 + 0.0175, fish: { t: 0, x: 0, z: 0 } };
  }, []);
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
      // the rivers carry her: the upper one gently down to the pond, the rapids river fast down to the lake
      const on = waterAt(tmp.x, tmp.z);
      let wild = 0;
      if (on === 'river' && Math.hypot(tmp.x - CAMP_POND.x, tmp.z - CAMP_POND.z) > CAMP_POND.r - 1) {
        const q = riverQuery(tmp.x, tmp.z);
        tmp.x += q.dx * CURRENT * dt;
        tmp.z += q.dz * CURRENT * dt;
      } else if (on === 'rapids') {
        const q = rapidsQuery(tmp.x, tmp.z);
        wild = rapidsWild(q.s);
        const cur = 0.55 + wild * 1.7;
        tmp.x += q.dx * cur * dt;
        tmp.z += q.dz * cur * dt;
        // the run down the rapids starts as she leaves the pond
        if (q.s < RAPIDS[0].s0 - 2 && !canoe.run) canoe.run = { t0: t };
      }
      keepOnWater(tmp);
      // boulders: she bumps off them (and gets splashed)
      for (const r of RAPID_ROCKS) {
        const bx = tmp.x - r.x;
        const bz = tmp.z - r.z;
        const bd = Math.hypot(bx, bz);
        const min = r.r + 0.42;
        if (bd < min && bd > 1e-4) {
          tmp.x = r.x + (bx / bd) * min;
          tmp.z = r.z + (bz / bd) * min;
          if (canoe.bump <= 0) {
            canoe.bump = 0.6;
            canoe.speed *= 0.6;
            canoe.turn += (Math.random() - 0.5) * 2;
            spawnBurst(r.x, r.y + 0.3, r.z, '#ffffff', 16, { speed: 2, up: 1.4, life: 0.6 });
            audio.sfx('land', { volume: 0.5, pitch: 0.8 });
            audio.sfx('splash', { volume: 0.4 });
          }
        }
      }
      canoe.bump = Math.max(0, canoe.bump - dt);
      // into a rapid: whoosh! (and a giggle)
      if (wild > 0.5 && canoe.wild <= 0.5) {
        audio.sfx('whoosh', { volume: 0.6 });
        if (Math.random() < 0.6) audio.sfx('giggle', { volume: 0.5 });
      }
      canoe.wild += (wild - canoe.wild) * damp(4, dt);
      if (canoe.wild > 0.3 && Math.random() < dt * 6 * canoe.wild) {
        const c = Math.cos(canoe.heading);
        const sn = Math.sin(canoe.heading);
        const side = Math.random() < 0.5 ? 1 : -1;
        spawnBurst(canoe.x + c * side * 0.6 + sn * 1.2, waterY(canoe.x, canoe.z) + 0.2, canoe.z - sn * side * 0.6 + c * 1.2, '#f2fbff', 8, { speed: 1.6, up: 1.5, life: 0.5 });
      }
      // ... and out into the lower lake: the end of the run
      if (on === 'low' && canoe.run) {
        const time = t - canoe.run.t0;
        canoe.run = null;
        finishRun(time);
      }
      if (on === 'pond') canoe.run = null;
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
      canoe.run = null;
      // left far from the pond: once Anet has walked away it is back at its dock (for the next trip)
      const p = player.position;
      if (Math.hypot(canoe.x - DOCK.x, canoe.z - DOCK.z) > 12 && Math.hypot(p.x - canoe.x, p.z - canoe.z) > 22) {
        canoe.x = DOCK.x;
        canoe.z = DOCK.z;
        canoe.heading = DOCK.heading;
      }
    }
    // ------------------------------------------------ place the boat (bobbing, leaning into turns)
    // in the rapids she bucks over the waves (nose down the slope)
    const w = canoe.on ? canoe.wild : 0;
    const y = waterY(canoe.x, canoe.z) + 0.27 + Math.sin(t * 1.6) * 0.025 + w * (Math.sin(t * 9) * 0.05 + Math.sin(t * 13.7) * 0.03);
    boat.current.position.set(canoe.x, y, canoe.z);
    boat.current.rotation.set(Math.sin(t * 1.1) * 0.02 - canoe.speed * 0.012 + w * (0.08 + Math.sin(t * 8.3) * 0.07), canoe.heading, Math.sin(t * 1.3) * 0.025 - canoe.turn * 0.06 + w * Math.sin(t * 6.1) * 0.08 + canoe.bump * Math.sin(t * 30) * 0.15, 'YXZ');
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
      const seat = new THREE.Vector3(0, SEAT_TOP + 0.03, SEAT_Z).applyMatrix4(boat.current.matrixWorld);
      player.ride = { x: seat.x, y: seat.y - HIP, z: seat.z, facing: canoe.heading, pose: 'drive', phase: Math.sin(canoe.stroke) * 0.8 };
    }
  });
  return (
    <>
      <group ref={boat} name="camp-canoe">
        <Boat paddle={paddle} />
        <Kwek c={canoe} y={kwek.y} z={FRONT_SEAT} fishNear={kwek.fish} />
      </group>
      <Wake c={canoe} waterY={waterY} />
      <Fish c={canoe} waterY={waterY} onLeap={(x, z) => Object.assign(kwek.fish, { t: performance.now(), x, z })} />
      {LOTUS.map((_, i) => (
        <Lotus key={i} i={i} />
      ))}
      <Ducks />
    </>
  );
}
