/**
 * The Candy Tower (Menara Permen): a six-floor layer-cake tower on the lilac plaza north of the Candy
 * Play Zone. Candy pads spiral round the cake from balcony to balcony, and every floor has its own
 * trick: cookie steps, bouncy jelly, crumbly wafers, sliding donuts, spinning candy canes and rolling
 * gumballs. Climb to the summit and ring the golden bell. Points for floors, striped mints and speed;
 * a fall only puts you back on the last balcony. The hero you are not playing climbs too, as a rival.
 * A cotton-candy cloud on the summit floats you back down.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { getWorldPhysics, type Platform } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { TOWER, terrainHeight } from '../../worlds/CandyVillage/layout';
import { Sign } from '../../worlds/EnchantedForest/Wildwood';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { heroLook } from '../../characters/Anett/AnettController';
import { AnetBody } from '../multiplayer/RemotePlayers';
import { HeroBody } from '../../characters/HeroBody';
import type { BodyMotion } from '../../characters/bodyMotion';
import { CandyButton, frozen, mochiCheer, toast } from './zoneCommon';
import { angleDelta, damp } from '../../../utils/math';

const COUNT = 3;
const FH = 5;
const R = 5.4;
const CORE = 3;
const SUMMIT_R = 4.3;
const BOUNCE = 12.5;
const TH0 = -Math.PI / 2;
/** the angle each floor starts at: the climb winds clockwise (seen from above) round the cake */
const th = (i: number) => TH0 - i * 2.85;
/** the plaza level at the foot of the tower */
export const G0 = terrainHeight(TOWER.x, TOWER.z);
const TOP = G0 + FH * 6;
const at = (a: number, r = R) => ({ x: TOWER.x + Math.cos(a) * r, z: TOWER.z + Math.sin(a) * r });

const FLOOR_COLORS = [
  { pad: '#e3a865', core: '#d99a5a' },
  { pad: '#7be08a', core: '#9fe3b0' },
  { pad: '#ffd08a', core: '#ffe2a8' },
  { pad: '#ff9fcf', core: '#ffb8d9' },
  { pad: '#ff6b6b', core: '#ff9a9a' },
  { pad: '#8fc8ff', core: '#b5dbff' },
];
type Kind = 'cookie' | 'jelly' | 'wafer' | 'donut' | 'bar' | 'ball';
const KINDS: Kind[][] = [
  ['cookie', 'cookie', 'cookie', 'cookie'],
  ['jelly', 'cookie', 'jelly', 'cookie'],
  ['wafer', 'wafer', 'wafer', 'wafer'],
  ['donut', 'donut', 'donut', 'donut'],
  ['bar', 'bar', 'bar', 'bar'],
  ['ball', 'ball', 'ball', 'ball'],
];

interface Pad {
  kind: Kind;
  floor: number;
  j: number;
  base: number;
  a: number;
  x: number;
  z: number;
  r: number;
  top: number;
  /** wafer: 0 solid, 1 cracking, 2 fallen */
  st: number;
  tm: number;
  dx: number;
  dz: number;
  boing: number;
  plat: Platform;
}
const PADS: Pad[] = [];
KINDS.forEach((ks, f) => {
  const hs = f === 1 ? [0.4, 3.2, 2.8, 4.0] : [1, 2, 3, 4];
  ks.forEach((kind, j) => {
    const a = th(f) - 0.75 - j * 0.55;
    const { x, z } = at(a);
    const r = kind === 'bar' ? 1.25 : kind === 'ball' ? 1.2 : 1.0;
    const top = G0 + f * FH + hs[j];
    PADS.push({ kind, floor: f, j, base: a, a, x, z, r, top, st: 0, tm: 0, dx: 0, dz: 0, boing: 0, plat: { x, z, r, top, bottom: top - 0.5, ...(kind === 'jelly' ? { bounce: BOUNCE } : {}) } });
  });
});

/** the balconies: 0 is the plaza, 1..5 the cream balconies, 6 the summit */
const BALCONIES = Array.from({ length: 7 }, (_, i) => {
  const a = th(i);
  const top = G0 + i * FH;
  const discs = i === 0 || i === 6 ? [] : [-0.32, 0, 0.32].map((d) => ({ ...at(a + d), r: 1.55 }));
  return { i, a, top, discs };
});
const BALC_PLATS: Platform[] = BALCONIES.flatMap((b) => b.discs.map((d) => ({ x: d.x, z: d.z, r: d.r, top: b.top, bottom: b.top - 0.5 })));
const CORE_PLAT: Platform = { x: TOWER.x, z: TOWER.z, r: CORE, top: TOP };
const SUMMIT_PLAT: Platform = { x: TOWER.x, z: TOWER.z, r: SUMMIT_R, top: TOP, bottom: TOP - 0.6 };

/** the striped mints: three a floor, floating between pads */
const MINTS = PADS.filter((p) => p.j < 3).map((p) => ({ ...at(p.a - 0.27), y: p.top + 1.3 }));

const BARS = PADS.filter((p) => p.kind === 'bar').map((p) => ({ p, ang: p.j, sp: (p.j % 2 ? -1 : 1) * (1.25 + p.j * 0.12), L: 1.65 }));
const EMITTERS = PADS.filter((p) => p.kind === 'ball').map((p) => ({ p, t: 0.5 + p.j * 0.8 }));
interface Ball {
  on: boolean;
  live: boolean;
  p: Pad | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: number;
}
const BALL_COLORS = ['#ff5a6e', '#ffcf3a', '#9b6bff', '#2fbf8f'];

/** the route the rival hops along: the plaza start, every pad, each balcony, the summit */
const ROUTE = (() => {
  const out: { x: number; y: number; z: number; pad?: Pad; floor: number }[] = [];
  const s = at(th(0) + 0.15, 6.2);
  out.push({ ...s, y: G0, floor: 0 });
  for (let f = 0; f < 6; f++) {
    PADS.filter((p) => p.floor === f).forEach((p) => out.push({ x: p.x, y: p.top, z: p.z, pad: p, floor: f }));
    if (f < 5) out.push({ ...at(th(f + 1) + 0.15), y: G0 + (f + 1) * FH, floor: f + 1 });
  }
  out.push({ ...at(th(6) + 0.6, 1.6), y: TOP, floor: 6 });
  return out;
})();

type Phase = 'idle' | 'count' | 'run' | 'done';
export const tower = {
  phase: 'idle' as Phase,
  t: 0,
  time: 0,
  floor: 0,
  ck: 0,
  mints: MINTS.map(() => false),
  got: 0,
  hits: 0,
  falls: 0,
  hitCool: 0,
  balls: Array.from({ length: 10 }, (): Ball => ({ on: false, live: false, p: null, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, color: 0 })),
  rival: { k: 0, u: 0, wait: 0, x: 0, y: G0, z: 0, face: 0, sp: 0, air: false, vy: 0, done: false, at: 0, pose: null as string | null, look: 'kusut' as 'anet' | 'kusut' },
  /** set while the player is near the tower, so the camera is restored on leaving */
  cam: null as null | { distance: number },
  invul: false,
};

const score = () => {
  let s = tower.floor * 100 + tower.got * 25;
  if (tower.phase === 'done' && tower.floor >= 6) s += Math.max(0, Math.round(600 - 4 * tower.t)) + (tower.hits + tower.falls === 0 ? 200 : 0);
  return s;
};
const starsOf = (s: number) => (s >= 1500 ? 3 : s >= 1100 ? 2 : 1);
const starStr = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const fmt = (t: number) => (useGame.getState().save.settings.language === 'id' ? t.toFixed(1).replace('.', ',') : t.toFixed(1));
const rivalNameNow = () => (tower.rival.look === 'anet' ? tr().dialogue.speakers.anett : tr().dialogue.speakers.kusut);

if (typeof window !== 'undefined')
  (window as unknown as { __anettTower: unknown }).__anettTower = { tower, start: () => begin(), PADS, BALCONIES, MINTS, ROUTE, G0, TOP, score };

function resetCourse() {
  PADS.forEach((p) => {
    p.st = 0;
    p.tm = 0;
    p.a = p.base;
    p.x = p.plat.x = TOWER.x + Math.cos(p.base) * R;
    p.z = p.plat.z = TOWER.z + Math.sin(p.base) * R;
    p.plat.top = p.top;
  });
  tower.balls.forEach((b) => (b.live = false));
}

function rivalHome() {
  const r = tower.rival;
  r.look = heroLook.current === 'anet' ? 'kusut' : 'anet';
  const s = at(th(0) + 0.45, 7.2);
  Object.assign(r, { k: 0, u: 0, wait: 0, x: s.x, y: G0, z: s.z, sp: 0, air: false, vy: 0, done: false, pose: null });
  r.face = Math.atan2(TOWER.x - s.x, TOWER.z - s.z);
}
rivalHome();

function begin() {
  resetCourse();
  rivalHome();
  Object.assign(tower, { phase: 'count', t: 0, floor: 0, ck: 0, got: 0, hits: 0, falls: 0, hitCool: 0 });
  tower.mints = MINTS.map(() => false);
  const s = at(th(0) + 0.05, 6.4);
  const first = PADS[0];
  player.teleport(s.x, G0, s.z, Math.atan2(first.x - s.x, first.z - s.z));
  const r = tower.rival;
  const rs = ROUTE[0];
  Object.assign(r, { x: rs.x, z: rs.z, y: G0 });
  r.face = Math.atan2(first.x - rs.x, first.z - rs.z);
  audio.sfx('whoosh');
  toast('🍭', tr().candyZone.towerRivalIntro(rivalNameNow()), r.look === 'anet' ? '👧' : '🌿', 2600);
}

function back() {
  const b = BALCONIES[tower.ck];
  const s = tower.ck === 0 ? at(th(0) + 0.05, 6.4) : at(b.a);
  const next = PADS.find((p) => p.floor === tower.ck) ?? PADS[PADS.length - 1];
  player.teleport(s.x, b.top + 0.05, s.z, Math.atan2(next.x - s.x, next.z - s.z));
  tower.falls++;
  tower.hitCool = 1;
  audio.sfx('pop', { pitch: 0.8 });
  toast('🍭', tr().candyZone.towerFall, '💫', 1400);
}

function hit(dx: number, dz: number) {
  if (tower.hitCool > 0 || tower.invul) return;
  tower.hitCool = 1;
  tower.hits++;
  player.knock = { vx: dx * 3.2, vy: 4, vz: dz * 3.2 };
  audio.sfx('pop', { pitch: 1.3, volume: 0.9 });
  spawnBurst(player.position.x, player.position.y + 1, player.position.z, '#ffffff', 10, { speed: 2 });
}

function end(kind: 'top' | 'left') {
  const g = useGame.getState();
  if (kind === 'left') {
    tower.phase = 'idle';
    useRaceHud.setState({ hud: null });
    toast('🍭', tr().candyZone.towerLeft, '🚶');
    resetCourse();
    rivalHome();
    return;
  }
  tower.phase = 'done';
  useRaceHud.setState({ hud: null });
  const sc = score();
  const st = starsOf(sc);
  const look = heroLook.current;
  const best = g.save.towerBest?.[look];
  audio.sfx('cheer');
  audio.sfx('achievement');
  g.playEmote('celebrate', 2.5);
  mochiCheer();
  const colors = ['#ff6fae', '#ffcf3a', '#5ab8ff', '#9df07a'];
  for (let i = 0; i < 8; i++) window.setTimeout(() => spawnBurst(TOWER.x + (Math.random() - 0.5) * 5, TOP + 2 + Math.random() * 2, TOWER.z + (Math.random() - 0.5) * 5, colors[i % 4], 26, { speed: 3 }), i * 140);
  const isNew = !best || sc > best.score;
  const rival = tower.rival.done ? tr().candyZone.towerRivalFirst(rivalNameNow()) : tr().candyZone.towerBeatRival(rivalNameNow());
  toast(tr().candyZone.towerTop, tr().candyZone.towerResult(sc, fmt(tower.t), tower.got, tower.hits, tower.falls), '🔔', 4200);
  window.setTimeout(() => toast(tr().candyZone.towerStars(starStr(st)) + (isNew ? ' · ' + tr().candyZone.best : ''), rival, '🏆', 4000), 900);
  if (!g.save.achievements.includes('tower_top')) rewardAcorns(8);
  g.unlockAchievement('tower_top', ACHIEVEMENTS.tower_top.title, ACHIEVEMENTS.tower_top.icon);
  if (tower.hits + tower.falls === 0) g.unlockAchievement('tower_clean', ACHIEVEMENTS.tower_clean.title, ACHIEVEMENTS.tower_clean.icon);
  if (tower.got === MINTS.length) g.unlockAchievement('tower_mints', ACHIEVEMENTS.tower_mints.title, ACHIEVEMENTS.tower_mints.icon);
  if (isNew) patchSave({ towerBest: { ...(g.save.towerBest ?? {}), [look]: { score: sc, stars: st, time: Math.round(tower.t * 10) / 10 } } });
  window.setTimeout(() => {
    if (tower.phase !== 'done') return;
    tower.phase = 'idle';
    resetCourse();
    rivalHome();
  }, 6000);
}

/** the rival hops from route point to route point, pausing to think between hops */
function rivalLogic(dt: number) {
  const r = tower.rival;
  if (r.done) {
    r.sp = 0;
    r.air = false;
    r.pose = 'celebrate';
    return;
  }
  const a = ROUTE[r.k];
  const b = ROUTE[r.k + 1];
  if (!b) {
    r.done = true;
    r.at = tower.t;
    audio.sfx('star', { pitch: 0.8, volume: 0.6 });
    toast('🔔', tr().candyZone.towerRivalFirst(rivalNameNow()), r.look === 'anet' ? '👧' : '🌿', 2200);
    return;
  }
  const ax = a.pad ? a.pad.x : a.x;
  const az = a.pad ? a.pad.z : a.z;
  if (r.wait > 0) {
    r.wait -= dt;
    r.x = ax;
    r.z = az;
    r.y = a.y;
    r.sp = 0;
    r.air = false;
    r.vy = 0;
    return;
  }
  const bx = b.pad ? b.pad.x : b.x;
  const bz = b.pad ? b.pad.z : b.z;
  const dur = 0.62;
  r.u += dt / dur;
  const u = Math.min(1, r.u);
  r.x = ax + (bx - ax) * u;
  r.z = az + (bz - az) * u;
  const lift = (b.pad?.kind === 'jelly' || a.pad?.kind === 'jelly' ? 1.8 : 1.0) + Math.max(0, b.y - a.y) * 0.3;
  const yLin = a.y + (b.y - a.y) * u;
  r.y = yLin + Math.sin(u * Math.PI) * lift;
  r.vy = Math.cos(u * Math.PI) * lift * 4;
  r.air = u > 0.02 && u < 0.98;
  r.sp = Math.hypot(bx - ax, bz - az) / dur;
  r.face += angleDelta(r.face, Math.atan2(bx - ax, bz - az)) * damp(10, dt);
  if (u >= 1) {
    r.k++;
    r.u = 0;
    // pauses add up to about 55 s for the whole climb; a longer think now and then on hard floors
    r.wait = 1.0 + Math.random() * 0.55 + (b.floor >= 2 && Math.random() < 0.12 ? 2.2 : 0);
  }
}

function rivalMotion(): BodyMotion {
  const r = tower.rival;
  return { sp: r.sp, air: r.air, vy: r.vy, pose: r.pose, emote: null };
}

function Rival() {
  const g = useRef<THREE.Group>(null!);
  const [look, setLook] = useState(tower.rival.look);
  const motion = useMemo(() => rivalMotion, []);
  useFrame(() => {
    const r = tower.rival;
    if (r.look !== look) setLook(r.look);
    if (!g.current) return;
    g.current.position.set(r.x, r.y, r.z);
    g.current.rotation.y = r.face;
  });
  const eq = useMemo(() => ({}), []);
  return <group ref={g}>{look === 'anet' ? <AnetBody motion={motion} eq={eq} /> : <HeroBody look="kusut" motion={motion} eq={eq} />}</group>;
}

function stripeTexture(a: string, b: string, n = 8) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? a : b;
    g.save();
    g.translate(0, (i * 256) / n);
    g.transform(1, 0.4, 0, 1, 0, 0);
    g.fillRect(-40, 0, 160, 256 / n);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sector(a0: number, a1: number, rin: number, rout: number, depth: number) {
  const s = new THREE.Shape();
  // three.js shapes live in x/y; after rotating x by +90° the shape's y becomes -z... so mirror angles
  s.absarc(0, 0, rout, -a1, -a0, false);
  s.absarc(0, 0, rin, -a0, -a1, true);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** the cake, the summit with its cherry and bell, the balconies with their flags */
function Cake({ flags, bell }: { flags: React.MutableRefObject<(THREE.MeshStandardMaterial | null)[]>; bell: React.RefObject<THREE.Group | null> }) {
  const sprinkles = useMemo(() => {
    const out: { x: number; y: number; z: number; c: string; a: number }[] = [];
    for (let f = 0; f < 6; f++)
      for (let k = 0; k < 16; k++) {
        const a = k * 0.41 + f;
        out.push({ x: Math.cos(a) * (CORE + 0.03), y: f * FH + 0.8 + (k % 4) * 1.0, z: Math.sin(a) * (CORE + 0.03), c: ['#ff4f98', '#ffd23f', '#5ab8ff', '#2fbf8f'][k % 4], a });
      }
    return out;
  }, []);
  const balcGeo = useMemo(() => BALCONIES.slice(1, 6).map((b) => sector(b.a - 0.45, b.a + 0.45, CORE - 0.1, 7.0, 0.5)), []);
  return (
    <group position={[TOWER.x, G0, TOWER.z]}>
      {FLOOR_COLORS.map((c, f) => (
        <group key={f}>
          <mesh position={[0, f * FH + FH / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[CORE, CORE, FH, 40]} />
            <meshStandardMaterial color={c.core} roughness={0.7} />
          </mesh>
          <mesh position={[0, (f + 1) * FH - 0.1, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[CORE, 0.28, 10, 40]} />
            <meshStandardMaterial color={f % 2 ? '#ffffff' : '#ff8fc8'} roughness={0.35} />
          </mesh>
        </group>
      ))}
      {sprinkles.map((s, i) => (
        <mesh key={i} position={[s.x, s.y, s.z]} rotation-y={-s.a} scale={[0.5, 1, 1]}>
          <sphereGeometry args={[0.16, 8, 6]} />
          <meshStandardMaterial color={s.c} roughness={0.4} />
        </mesh>
      ))}
      {/* the summit */}
      <mesh position={[0, FH * 6 - 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[SUMMIT_R, CORE + 0.2, 0.6, 40]} />
        <meshStandardMaterial color="#ffffff" roughness={0.3} />
      </mesh>
      <mesh position={[0, FH * 6, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[SUMMIT_R, 0.22, 10, 48]} />
        <meshStandardMaterial color="#ff8fc8" roughness={0.35} />
      </mesh>
      <mesh position={[1.6, FH * 6 + 1.0, 1.4]} castShadow>
        <sphereGeometry args={[1.0, 24, 18]} />
        <meshStandardMaterial color="#d61f45" roughness={0.2} />
      </mesh>
      <mesh position={[1.8, FH * 6 + 2.3, 1.4]} rotation-z={-0.4}>
        <cylinderGeometry args={[0.06, 0.06, 1.4, 6]} />
        <meshStandardMaterial color="#2f7a3a" />
      </mesh>
      <mesh position={[-1.4, FH * 6 + 1.7, 0.9]}>
        <cylinderGeometry args={[0.08, 0.08, 3.4, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <mesh position={[-1.4, FH * 6 + 3.4, 0.9]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.06, 0.06, 0.9, 6]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <group ref={bell} position={[-1.4, FH * 6 + 3.4, 0.9]}>
        <mesh position={[0, -0.75, 0]} castShadow>
          <cylinderGeometry args={[0.35, 0.85, 1.1, 24, 1, true]} />
          <meshStandardMaterial color="#ffc21a" metalness={0.5} roughness={0.25} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.25, 0]}>
          <sphereGeometry args={[0.36, 16, 10]} />
          <meshStandardMaterial color="#ffc21a" metalness={0.5} roughness={0.25} />
        </mesh>
        <mesh position={[0, -1.25, 0]}>
          <sphereGeometry args={[0.14, 10, 8]} />
          <meshStandardMaterial color="#b07a10" />
        </mesh>
      </group>
      {/* balconies */}
      {BALCONIES.slice(1, 6).map((b, i) => {
        const f = { x: Math.cos(b.a + 0.38) * 6.5, z: Math.sin(b.a + 0.38) * 6.5 };
        return (
          <group key={b.i}>
            <mesh geometry={balcGeo[i]} position={[0, b.top - G0 - 0.5, 0]} castShadow receiveShadow>
              <meshStandardMaterial color="#fff6ea" roughness={0.4} />
            </mesh>
            <mesh position={[f.x, b.top - G0 + 1.1, f.z]}>
              <cylinderGeometry args={[0.06, 0.06, 2.2, 6]} />
              <meshStandardMaterial color="#5a2a4a" />
            </mesh>
            <mesh position={[f.x + 0.0, b.top - G0 + 1.85, f.z]} rotation-z={-Math.PI / 2}>
              <coneGeometry args={[0.4, 0.9, 3]} />
              <meshStandardMaterial ref={(m) => (flags.current[b.i] = m)} color="#bbbbbb" />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** a cotton-candy cloud on the summit that floats the climber back down */
function Cloud({ refG }: { refG: React.RefObject<THREE.Group | null> }) {
  return (
    <group ref={refG} position={[TOWER.x - 1.2, TOP + 0.5, TOWER.z - 1.9]}>
      {[
        [0, 0, 0, 0.55],
        [0.5, 0.1, 0.1, 0.45],
        [-0.5, 0.05, -0.05, 0.45],
        [0.1, 0.4, 0, 0.4],
      ].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <sphereGeometry args={[r, 16, 12]} />
          <meshStandardMaterial color={i % 2 ? '#ffd3ec' : '#c9e8ff'} roughness={0.9} emissive="#ffb6dd" emissiveIntensity={0.15} />
        </mesh>
      ))}
    </group>
  );
}

export function CandyTower() {
  const lang = useGame((s) => s.save.settings.language);
  const t = useMemo(() => tr().candyZone, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const padRefs = useRef<(THREE.Group | null)[]>([]);
  const barRefs = useRef<(THREE.Group | null)[]>([]);
  const ballRefs = useRef<(THREE.Mesh | null)[]>([]);
  const mintRefs = useRef<(THREE.Group | null)[]>([]);
  const flags = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const bell = useRef<THREE.Group>(null);
  const cloud = useRef<THREE.Group>(null);
  const lastHud = useRef(0);
  const bellSwing = useRef(0);
  const caneTex = useMemo(() => stripeTexture('#ff3b55', '#ffffff'), []);
  const mintTex = useMemo(() => stripeTexture('#ff3b55', '#ffffff', 6), []);
  const ballMats = useMemo(() => BALL_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.2 })), []);
  const btn = at(TH0, 8.6);
  const signP = at(TH0 + 0.17, 8.8);

  useEffect(() => {
    const w = getWorldPhysics();
    const mine = [CORE_PLAT, SUMMIT_PLAT, ...BALC_PLATS, ...PADS.map((p) => p.plat)];
    w.platforms.push(...mine);
    resetCourse();
    const offs = [
      registerInteractable({
        id: 'tower-btn',
        x: btn.x,
        z: btn.z,
        radius: 1.6,
        approach: 1.0,
        verb: 'touch',
        label: () => tr().candyZone.towerTalk,
        enabled: () => tower.phase === 'idle' && player.position.y < G0 + 1.5,
        onInteract: () => {
          const g = useGame.getState();
          g.openDialogue((g.save.towerBest === undefined ? tr().candyZone.towerIntro : tr().candyZone.towerAgain) as DialogueLine[], begin);
        },
      }),
      registerInteractable({
        id: 'tower-cloud',
        x: TOWER.x - 1.2,
        z: TOWER.z - 1.9,
        radius: 2.2,
        approach: 0.9,
        verb: 'touch',
        label: () => tr().candyZone.towerDown,
        enabled: () => player.position.y > TOP - 1 && tower.phase !== 'run' && tower.phase !== 'count',
        onInteract: () => {
          const s = at(TH0 + 0.3, 9.5);
          audio.sfx('whoosh', { pitch: 0.8 });
          spawnBurst(player.position.x, player.position.y + 0.6, player.position.z, '#ffd3ec', 20, { speed: 2 });
          player.teleport(s.x, terrainHeight(s.x, s.z), s.z, Math.atan2(s.x - TOWER.x, s.z - TOWER.z));
        },
      }),
    ];
    return () => {
      offs.forEach((o) => o());
      w.platforms = w.platforms.filter((p) => !mine.includes(p));
      if (tower.phase === 'count' || tower.phase === 'run') useRaceHud.setState({ hud: null });
      tower.phase = 'idle';
      if (tower.cam) {
        cameraState.orbit = null;
        cameraState.distance = tower.cam.distance;
        tower.cam = null;
      }
      rivalHome();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const p = player.position;
    const near = Math.hypot(p.x - TOWER.x, p.z - TOWER.z) < TOWER.r + 2 || tower.phase === 'run' || tower.phase === 'count';
    // the camera swings round to look in at the cake while Anet is at the tower
    if (near && !tower.cam) {
      tower.cam = { distance: cameraState.distance };
      cameraState.orbit = { x: TOWER.x, z: TOWER.z };
      cameraState.distance = Math.max(cameraState.distance, 6.5);
    } else if (!near && tower.cam) {
      cameraState.orbit = null;
      cameraState.distance = tower.cam.distance;
      tower.cam = null;
    }
    if (tower.phase === 'idle' && tower.rival.look === heroLook.current) rivalHome();
    if (frozen()) return;
    tower.time += dt;
    tower.hitCool = Math.max(0, tower.hitCool - dt);

    // ---------------------------------------------------- the course moves
    for (const pad of PADS) {
      if (pad.kind === 'donut') {
        const na = pad.base + Math.sin(tower.time * (1 + pad.floor * 0.05) + pad.j * 1.7) * 0.24;
        const nx = TOWER.x + Math.cos(na) * R;
        const nz = TOWER.z + Math.sin(na) * R;
        pad.dx = nx - pad.x;
        pad.dz = nz - pad.z;
        pad.a = na;
        pad.x = pad.plat.x = nx;
        pad.z = pad.plat.z = nz;
        // carry whoever stands on it
        if (player.grounded && Math.abs(p.y - pad.top) < 0.05 && Math.hypot(p.x - (nx - pad.dx), p.z - (nz - pad.dz)) < pad.r) {
          p.x += pad.dx;
          p.z += pad.dz;
        }
      } else if (pad.kind === 'wafer') {
        const on = player.grounded && Math.abs(p.y - pad.top) < 0.05 && Math.hypot(p.x - pad.x, p.z - pad.z) < pad.r;
        if (pad.st === 0 && on) {
          pad.st = 1;
          pad.tm = 0;
          audio.sfx('tap', { pitch: 0.6, volume: 0.6 });
        } else if (pad.st === 1) {
          pad.tm += dt;
          if (pad.tm > 0.7) {
            pad.st = 2;
            pad.tm = 0;
            pad.plat.top = -99;
            audio.sfx('pop', { pitch: 0.6, volume: 0.7 });
          }
        } else if (pad.st === 2) {
          pad.tm += dt;
          if (pad.tm > 2.6) {
            pad.st = 0;
            pad.tm = 0;
            pad.plat.top = pad.top;
          }
        }
      } else if (pad.kind === 'jelly') pad.boing = Math.max(0, pad.boing - dt * 3);
    }
    for (const b of BARS) b.ang += b.sp * dt;

    // gumballs: rolled across the top floor's pads during a climb
    for (const e of EMITTERS) {
      e.t -= dt;
      if (e.t <= 0 && (tower.phase === 'run' || tower.phase === 'count')) {
        e.t = 2.3 + Math.random() * 0.6;
        const ball = tower.balls.find((b) => !b.live);
        if (ball) {
          const tx = -Math.sin(e.p.a);
          const tz = Math.cos(e.p.a);
          const dir = e.p.j % 2 ? 1 : -1;
          Object.assign(ball, { live: true, p: e.p, on: true, x: e.p.x - tx * dir * 1.2, z: e.p.z - tz * dir * 1.2, y: e.p.top + 0.42, vx: tx * dir * 2.6, vz: tz * dir * 2.6, vy: 0, color: Math.floor(Math.random() * 4) });
        }
      }
    }
    for (const b of tower.balls) {
      if (!b.live) continue;
      if (b.p && (b.x - b.p.x) ** 2 + (b.z - b.p.z) ** 2 > (b.p.r + 0.3) ** 2) b.p = null;
      if (!b.p) {
        b.vy -= 24 * dt;
        b.y += b.vy * dt;
      }
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      if (b.y < G0 + 18) b.live = false;
    }

    // ---------------------------------------------------- the climb
    if (tower.phase === 'count') {
      const before = Math.ceil(COUNT - tower.t);
      tower.t += dt;
      const after = Math.ceil(COUNT - tower.t);
      if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      if (tower.t >= COUNT) {
        tower.phase = 'run';
        tower.t = 0;
        audio.sfx('whoosh', { pitch: 1.2 });
      }
    } else if (tower.phase === 'run') {
      tower.t += dt;
      rivalLogic(dt);
      // balconies reached
      if (player.grounded) {
        for (const b of BALCONIES) {
          if (b.i <= tower.floor || Math.abs(p.y - b.top) > 0.12) continue;
          const onIt = b.i === 6 ? Math.hypot(p.x - TOWER.x, p.z - TOWER.z) < SUMMIT_R + 0.1 : b.discs.some((d) => Math.hypot(p.x - d.x, p.z - d.z) < d.r + 0.1);
          if (!onIt) continue;
          tower.floor = b.i;
          tower.ck = b.i;
          if (b.i === 6) {
            bellSwing.current = 1;
            audio.sfx('star', { pitch: 1.6 });
            audio.sfx('magic', { pitch: 1.2 });
            end('top');
          } else {
            flags.current[b.i]?.color.set('#2fbf8f');
            audio.sfx('star', { pitch: 1 + b.i * 0.08 });
            spawnBurst(p.x, p.y + 1, p.z, '#2fbf8f', 14, { speed: 2 });
            toast('🚩', t.towerFloor(b.i + 1, t.floors[b.i]), '🍭', 1800);
          }
          break;
        }
      }
      if (tower.phase === 'run') {
        // fell too far below the last balcony
        if (p.y < BALCONIES[tower.ck].top - 3.5) back();
        // hazards
        for (const b of BARS) {
          const by = b.p.top + 0.55;
          if (p.y > by + 0.25 || p.y + 1.4 < by) continue;
          const ex = Math.cos(b.ang) * b.L;
          const ez = -Math.sin(b.ang) * b.L;
          const u = Math.max(-1, Math.min(1, ((p.x - b.p.x) * ex + (p.z - b.p.z) * ez) / (b.L * b.L)));
          const cx = b.p.x + ex * u;
          const cz = b.p.z + ez * u;
          if (Math.hypot(p.x - cx, p.z - cz) < 0.5) {
            const s = Math.sign(b.sp) * (u >= 0 ? 1 : -1);
            hit((-ez / b.L) * s, (ex / b.L) * s);
          }
        }
        for (const b of tower.balls)
          if (b.live && Math.hypot(p.x - b.x, p.z - b.z) < 0.8 && p.y < b.y + 0.25 && p.y + 1.2 > b.y - 0.4) {
            const l = Math.hypot(b.vx, b.vz) || 1;
            hit(b.vx / l, b.vz / l);
          }
        MINTS.forEach((m, i) => {
          if (tower.mints[i] || Math.hypot(p.x - m.x, p.z - m.z) > 0.8 || Math.abs(p.y + 0.6 - m.y) > 1) return;
          tower.mints[i] = true;
          tower.got++;
          audio.sfx('coin', { pitch: 1.1 + (tower.got % 3) * 0.1 });
          spawnBurst(m.x, m.y, m.z, '#ff3b55', 10, { speed: 1.6 });
        });
        // walked away from the tower
        if (Math.hypot(p.x - TOWER.x, p.z - TOWER.z) > TOWER.r + 3 && p.y < G0 + 1) end('left');
      }
    } else if (tower.phase === 'done') {
      if (!tower.rival.done) rivalLogic(dt * 2);
    }

    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (tower.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - tower.t), time: '0', n: 0, total: 0, me: 0, duck: 0 } });
      else if (tower.phase === 'run') useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: t.towerHud(score(), fmt(tower.t), Math.min(6, tower.floor + 1), tower.got) } });
    }
  });

  // ------------------------------------------------------ drawing
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const time = clock.elapsedTime;
    PADS.forEach((pad, i) => {
      const g = padRefs.current[i];
      if (!g) return;
      let y = pad.top;
      let x = pad.x;
      if (pad.kind === 'wafer') {
        if (pad.st === 1) x += Math.sin(time * 50) * 0.06;
        else if (pad.st === 2) y -= pad.tm * 6;
        g.visible = !(pad.st === 2 && pad.tm > 0.6);
      }
      g.position.set(x, y, pad.z);
      if (pad.kind === 'jelly') {
        const near = Math.hypot(player.position.x - pad.x, player.position.z - pad.z) < pad.r && Math.abs(player.position.y - pad.top) < 0.3;
        if (near) pad.boing = 1;
        const s = Math.sin(time * 6 + i) * 0.03;
        g.scale.set(1 + pad.boing * 0.25 + s, 1 - pad.boing * 0.4 - s, 1 + pad.boing * 0.25 + s);
      }
    });
    BARS.forEach((b, i) => {
      const g = barRefs.current[i];
      if (g) g.rotation.y = b.ang;
    });
    tower.balls.forEach((b, i) => {
      const m = ballRefs.current[i];
      if (!m) return;
      m.visible = b.live;
      if (!b.live) return;
      m.position.set(b.x, b.y, b.z);
      m.rotation.x += dt * 6;
      m.material = ballMats[b.color];
    });
    const show = tower.phase === 'run' || tower.phase === 'count';
    MINTS.forEach((_, i) => {
      const g = mintRefs.current[i];
      if (!g) return;
      g.visible = show && !tower.mints[i];
      g.rotation.y = time * 2.5 + i;
    });
    if (tower.phase === 'idle') flags.current.forEach((m) => m?.color.set('#bbbbbb'));
    if (bell.current) {
      bellSwing.current = Math.max(0, bellSwing.current - dt * 0.35);
      bell.current.rotation.z = Math.sin(time * 9) * 0.5 * bellSwing.current;
    }
    if (cloud.current) cloud.current.position.y = TOP + 0.6 + Math.sin(time * 1.5) * 0.12;
  });

  return (
    <group name="candy-tower">
      <Cake flags={flags} bell={bell} />
      <Cloud refG={cloud} />
      {PADS.map((pad, i) => {
        const fc = FLOOR_COLORS[pad.floor].pad;
        return (
          <group key={i}>
            {pad.kind !== 'donut' && (
              <mesh position={[TOWER.x + Math.cos(pad.base) * ((CORE + R) / 2), pad.top - 0.35, TOWER.z + Math.sin(pad.base) * ((CORE + R) / 2)]} rotation={[0, -pad.base, Math.PI / 2]}>
                <cylinderGeometry args={[0.1, 0.1, R - CORE, 8]} />
                <meshStandardMaterial color="#ffffff" roughness={0.4} />
              </mesh>
            )}
            <group ref={(g) => (padRefs.current[i] = g)} position={[pad.x, pad.top, pad.z]}>
              {pad.kind === 'jelly' ? (
                <mesh position={[0, -0.27, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[pad.r, pad.r * 1.05, 0.55, 28]} />
                  <meshStandardMaterial color="#5fd35f" roughness={0.15} transparent opacity={0.9} emissive="#2a8a3a" emissiveIntensity={0.25} />
                </mesh>
              ) : pad.kind === 'donut' ? (
                <>
                  <mesh position={[0, -0.3, 0]} rotation-x={Math.PI / 2} castShadow receiveShadow>
                    <torusGeometry args={[pad.r * 0.68, pad.r * 0.34, 14, 28]} />
                    <meshStandardMaterial color="#c98a4b" roughness={0.6} />
                  </mesh>
                  <mesh position={[0, -0.16, 0]} rotation-x={Math.PI / 2} scale={[1, 1, 0.7]}>
                    <torusGeometry args={[pad.r * 0.68, pad.r * 0.3, 14, 28]} />
                    <meshStandardMaterial color="#ff8fc8" roughness={0.35} />
                  </mesh>
                  <mesh position={[0, -0.08, 0]} rotation-x={-Math.PI / 2}>
                    <circleGeometry args={[pad.r * 0.36, 20]} />
                    <meshStandardMaterial color="#ffd23f" roughness={0.5} />
                  </mesh>
                </>
              ) : pad.kind === 'wafer' ? (
                <mesh position={[0, -0.22, 0]} rotation-y={-pad.base} castShadow receiveShadow>
                  <boxGeometry args={[pad.r * 1.8, 0.45, pad.r * 1.8]} />
                  <meshStandardMaterial color={fc} roughness={0.8} />
                </mesh>
              ) : (
                <>
                  <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[pad.r, pad.r * 0.95, 0.45, 28]} />
                    <meshStandardMaterial color={fc} roughness={0.8} />
                  </mesh>
                  {[0, 1, 2, 3, 4, 5].map((c) => (
                    <mesh key={c} position={[Math.cos(c * 1.1) * pad.r * 0.6, 0.01, Math.sin(c * 1.1) * pad.r * 0.6]}>
                      <sphereGeometry args={[0.09, 6, 5]} />
                      <meshStandardMaterial color={pad.kind === 'ball' ? '#ffffff' : '#6b3a1c'} />
                    </mesh>
                  ))}
                </>
              )}
              {pad.kind === 'bar' && (
                <>
                  <mesh position={[0, 0.3, 0]}>
                    <cylinderGeometry args={[0.08, 0.08, 0.6, 8]} />
                    <meshStandardMaterial color="#5a2a4a" />
                  </mesh>
                  <group ref={(g) => (barRefs.current[BARS.findIndex((b) => b.p === pad)] = g)} position={[0, 0.55, 0]}>
                    <mesh rotation-z={Math.PI / 2} castShadow>
                      <cylinderGeometry args={[0.16, 0.16, 3.3, 12]} />
                      <meshStandardMaterial map={caneTex} roughness={0.4} />
                    </mesh>
                  </group>
                </>
              )}
            </group>
          </group>
        );
      })}
      {tower.balls.map((_, i) => (
        <mesh key={i} ref={(m) => (ballRefs.current[i] = m)} visible={false} castShadow>
          <sphereGeometry args={[0.42, 18, 14]} />
          <meshStandardMaterial color="#ff5a6e" roughness={0.2} />
        </mesh>
      ))}
      {MINTS.map((m, i) => (
        <group key={i} ref={(g) => (mintRefs.current[i] = g)} position={[m.x, m.y, m.z]} visible={false}>
          <mesh rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.32, 0.32, 0.12, 20]} />
            <meshStandardMaterial map={mintTex} roughness={0.3} emissive="#ff8fa8" emissiveIntensity={0.15} />
          </mesh>
        </group>
      ))}
      <CandyButton x={btn.x} y={terrainHeight(btn.x, btn.z)} z={btn.z} color="#ffd23f" />
      <Sign
        x={signP.x}
        z={signP.z}
        rot={Math.atan2(signP.x - TOWER.x, signP.z - TOWER.z)}
        lines={[t.tower, t.towerSub]}
        w={2.6}
        h={1.2}
        bg="#ff6fae"
        fg="#ffffff"
        wood="#ffffff"
        frame="#e0458f"
        ground={terrainHeight}
      />
      <Rival />
    </group>
  );
}
