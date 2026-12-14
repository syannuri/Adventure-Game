/**
 * Looking after Kilau at her stable, and how she behaves on her own.
 *
 * The grooming corner (a little wooden box of brushes, carrots and ribbons by the stable door)
 * opens the care panel: Kilau trots home if she is away, Anet stands at her left side and can
 * brush her coat (long strokes, sparkles, Kilau half-closes her eyes and swishes her tail), give
 * her a carrot (held out flat, Kilau reaches round and munches it), braid her mane into little
 * button braids (Kilau lowers her head), and pick the colour of the ribbons and the saddle cloth.
 * Doing all three makes Anet "Kilau's best friend" (a badge and a few acorns, once).
 *
 * Down at the brook behind the stable Anet can give her a bath: Kilau wades into the pool, Anet
 * scrubs her with a sponge until she is covered in foam and bubbles float up, tips buckets of water
 * over her to rinse it off, and Kilau shakes herself dry with a happy neigh (and a spray of drops).
 *
 * On her own Kilau greets Anet when she comes close (a neigh, then a happy nod, head turned to
 * her) and now and then lies down and rolls in the grass, legs kicking at the sky.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';
import { useGame } from '../../../../systems/store';
import { cameraState, player } from '../../../../systems/playerState';
import { registerInteractable } from '../../interaction/interactions';
import { handsActive, heroHands } from '../../../../systems/heroHands';
import { BATH_POOL, BATH_SPOT, brookDist, KILAU_HOME, terrainHeight } from '../../../worlds/EnchantedForest/layout';
import { audio } from '../../../audio/audioEngine';
import { spawnBurst, spawnDust } from '../../../effects/Bursts';
import { tr } from '../../../../i18n';
import { ACHIEVEMENTS } from '../../../../data/achievements';
import { writeSave, type SaveData } from '../../../../systems/save';
import { rewardAcorns } from '../../shop/KikiShopQuest';
import { angleDelta, damp } from '../../../../utils/math';
import { Rope, skinPoint, type HorseAct, type HorseLook, type HorseRig } from './HorseModel';
import { KILAU_LOOK, kilau } from './horseState';

export type CareKind = 'brush' | 'feed' | 'braid' | 'bath';
export const CARE_KINDS: CareKind[] = ['brush', 'feed', 'braid', 'bath'];
export const RIBBONS = ['#ff6fae', '#b07bff', '#4aa8ff', '#3fc79a', '#ffc21f', '#ff5a5a'];
export const CLOTHS = ['#ff6fae', '#a77bff', '#5ab8ff', '#4fd1a5', '#ff9f43', '#ffd23f'];
/** how long each care action takes (s) */
const LEN: Record<CareKind, number> = { brush: 4.2, feed: 4.6, braid: 3.6, bath: 8.2 };
/** the bath: scrubbing (foam) until SCRUB, rinsing until RINSE, then shaking dry until SHAKE */
const SCRUB = 3.6;
const RINSE = 5.4;
const SHAKE = 7.4;
/** Kilau's rig (Kilau sets it), so the foam can sit on her coat */
export const kilauRig = { current: null as HorseRig | null };
/** the grooming corner by the stable door */
export const KIT = { x: 17.6, z: -73.7 };

export interface KilauStyle {
  ribbon: string;
  cloth: string;
  braid: boolean;
}
export const kilauStyleOf = (s: SaveData): KilauStyle => ({ ribbon: s.kilauStyle?.ribbon ?? RIBBONS[0], cloth: s.kilauStyle?.cloth ?? KILAU_LOOK.cloth, braid: !!s.kilauStyle?.braid });
export const kilauLook = (st: KilauStyle): HorseLook => ({ ...KILAU_LOOK, ribbon: st.ribbon, cloth: st.cloth, braid: st.braid });

/** the panel's view of the care: what is happening now */
export const useKilauCare = create<{ busy: CareKind | null }>(() => ({ busy: null }));

/** Kilau's mood and the care session (written here, read by Kilau's pose each frame) */
export const care = {
  open: false,
  act: null as CareKind | null,
  actT: 0,
  camDist: 0,
  /** reactions: seconds left */
  neigh: 0,
  nod: 0,
  happy: 0,
  /** greeting: Anet was far away (so the next approach is greeted), last greeting time */
  far: true,
  lastGreet: -99,
  /** the head turns towards Anet */
  turn: 0,
  /** rolling in the grass: progress 0..1 (-1 = not rolling), which side, time to the next roll */
  roll: -1,
  rollSide: 1,
  nextRoll: 18,
  /** soap foam on her coat 0..1 */
  foam: 0,
  /** walking with Anet on a lead rope; a spot she should go to instead of following (an apple tree) */
  lead: false,
  leadTarget: null as null | { x: number; z: number; heading: number },
  leadSpeed: 0,
  /** stretching up into a tree 0..1, munching an apple (seconds left) */
  reach: 0,
  munchT: 0,
};

const g = () => useGame.getState();
const save = (patch: Partial<SaveData>) => {
  const s = { ...g().save, ...patch };
  writeSave(s);
  useGame.setState({ save: s });
};

/** a point at Kilau's side, in her own frame (+x her left, +z forward) */
function local(lx: number, lz: number) {
  const c = Math.cos(kilau.heading);
  const s = Math.sin(kilau.heading);
  return { x: kilau.x + c * lx + s * lz, z: kilau.z - s * lx + c * lz };
}
/** where Anet stands for each job, and what she looks at (Kilau's frame) */
const SPOT: Record<CareKind | 'idle', { at: [number, number]; look: [number, number] }> = {
  idle: { at: [0.98, 0.1], look: [0, 0.15] },
  brush: { at: [0.92, 0.05], look: [0, 0.0] },
  feed: { at: [0.95, 1.12], look: [0.3, 1.0] },
  braid: { at: [0.78, 0.62], look: [0, 0.6] },
  bath: { at: [1.0, 0.1], look: [0, 0.05] },
};
const stand = { x: 0, z: 0, facing: 0 };
function spotFor(kind: CareKind | 'idle') {
  const s = SPOT[kind];
  const a = local(s.at[0], s.at[1]);
  const b = local(s.look[0], s.look[1]);
  return { x: a.x, z: a.z, facing: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** Kilau trots (well, sparkles) over to a spot */
function placeKilau(x: number, z: number, heading: number) {
  spawnBurst(kilau.x, kilau.y + 1.2, kilau.z, '#ffd6f5', 24, { speed: 2 });
  kilau.x = x;
  kilau.z = z;
  kilau.heading = heading;
  kilau.y = terrainHeight(x, z);
  spawnBurst(kilau.x, kilau.y + 1.2, kilau.z, '#ffd6f5', 24, { speed: 2 });
}
const atBath = () => Math.hypot(kilau.x - BATH_SPOT.x, kilau.z - BATH_SPOT.z) < 1;

export function openCare(bath = false) {
  if (care.open || kilau.riding) return;
  care.open = true;
  care.act = null;
  care.roll = -1;
  stopLead();
  care.camDist = cameraState.distance;
  // Kilau comes home (or down to the brook) if Anet left her somewhere else
  if (bath) {
    if (!atBath()) placeKilau(BATH_SPOT.x, BATH_SPOT.z, BATH_SPOT.heading);
  } else if (Math.hypot(kilau.x - KILAU_HOME.x, kilau.z - KILAU_HOME.z) > 2.5 && !atBath()) placeKilau(KILAU_HOME.x, KILAU_HOME.z, KILAU_HOME.heading);
  kilau.speed = 0;
  const s = spotFor('idle');
  Object.assign(stand, s);
  player.ride = { x: s.x, y: terrainHeight(s.x, s.z), z: s.z, facing: s.facing };
  care.neigh = 1.2;
  care.nod = 1.6;
  care.happy = 2;
  audio.sfx('neigh', { pitch: 1.1 });
  useKilauCare.setState({ busy: null });
  g().setOverlay('kilau');
}

function toast(title: string, text: string, icon: string, ms = 3000) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

/** take Kilau for a walk: she follows Anet on a lead rope (to the flower meadow and its apple trees) */
export function startLead() {
  closeCare();
  care.lead = true;
  care.leadTarget = null;
  care.leadSpeed = 0;
  care.roll = -1;
  care.neigh = 1;
  care.happy = 2;
  audio.sfx('neigh', { pitch: 1.15 });
  toast('🌼', tr().kilauCare.walkToast, '🦄', 4200);
}
export function stopLead() {
  care.lead = false;
  care.leadTarget = null;
  care.leadSpeed = 0;
  care.reach = 0;
}

/**
 * While she is led: walk after Anet (to a spot just behind her), or to her `leadTarget`. Trots to
 * catch up when Anet runs ahead. Returns her speed for the walk animation.
 */
export function leadStep(dt: number, collide: (p: { x: number; y: number; z: number }) => void) {
  if (!care.lead || kilau.riding) return;
  const p = player.position;
  const far = Math.hypot(p.x - kilau.x, p.z - kilau.z);
  if (far > 30) {
    // Anet went somewhere far away (a teleport, the map): Kilau stays where she is
    stopLead();
    return;
  }
  let tx: number;
  let tz: number;
  if (care.leadTarget) {
    tx = care.leadTarget.x;
    tz = care.leadTarget.z;
  } else {
    // a spot behind Anet, a little to her right (so the rope hangs from her hand)
    const f = player.facing;
    tx = p.x - Math.sin(f) * 1.9 - Math.cos(f) * 0.4;
    tz = p.z - Math.cos(f) * 1.9 + Math.sin(f) * 0.4;
  }
  const dx = tx - kilau.x;
  const dz = tz - kilau.z;
  const d = Math.hypot(dx, dz);
  const want = d > 0.35 ? Math.min(6.5, (d - 0.25) * 1.8) : 0;
  care.leadSpeed += (want - care.leadSpeed) * damp(want > care.leadSpeed ? 2.2 : 4, dt);
  if (care.leadSpeed > 0.05) {
    const aim = d > 0.4 ? Math.atan2(dx, dz) : (care.leadTarget?.heading ?? kilau.heading);
    kilau.heading += angleDelta(kilau.heading, aim) * damp(4, dt);
    const pos = { x: kilau.x + Math.sin(kilau.heading) * care.leadSpeed * dt, y: kilau.y, z: kilau.z + Math.cos(kilau.heading) * care.leadSpeed * dt };
    collide(pos);
    kilau.x = pos.x;
    kilau.z = pos.z;
  } else if (care.leadTarget) kilau.heading += angleDelta(kilau.heading, care.leadTarget.heading) * damp(3, dt);
  kilau.speed = care.leadSpeed;
}

export function closeCare() {
  if (!care.open) return;
  care.open = false;
  care.act = null;
  care.foam = 0;
  useKilauCare.setState({ busy: null });
  if (g().overlay === 'kilau') g().setOverlay(null);
  player.ride = null;
  const p = local(1.5, 0.3);
  player.teleport(p.x, terrainHeight(p.x, p.z), p.z, stand.facing);
  if (care.camDist) cameraState.distance = care.camDist;
}

export function doCare(kind: CareKind) {
  if (!care.open || care.act) return;
  care.act = kind;
  care.actT = 0;
  care.foam = 0;
  useKilauCare.setState({ busy: kind });
  if (kind === 'bath' && !atBath()) {
    // down to the brook behind the stable; Anet hops along
    placeKilau(BATH_SPOT.x, BATH_SPOT.z, BATH_SPOT.heading);
    Object.assign(stand, spotFor('bath'));
  }
  audio.sfx(kind === 'feed' ? 'pop' : 'magic', { volume: 0.5, pitch: 1.2 });
}

export function setStyle(patch: Partial<KilauStyle>) {
  const st = { ...kilauStyleOf(g().save), ...patch };
  save({ kilauStyle: st });
  spawnBurst(kilau.x, kilau.y + 1.3, kilau.z, patch.ribbon ?? patch.cloth ?? '#ffffff', 22, { speed: 2 });
  audio.sfx('pop', { pitch: 1.3 });
  care.happy = Math.max(care.happy, 1.5);
}

function finishCare(kind: CareKind) {
  const done = new Set(g().save.kilauCared ?? []);
  done.add(kind);
  if (kind === 'braid') setStyle({ braid: !kilauStyleOf(g().save).braid });
  save({ kilauCared: [...done] });
  care.happy = 3;
  care.nod = 1.6;
  if (kind === 'bath') {
    care.foam = 0;
    spawnBurst(kilau.x, kilau.y + 1.5, kilau.z, '#fff1a8', 40, { speed: 2.6 });
    audio.sfx('magic', { volume: 0.6 });
  } else if (kind !== 'braid') {
    care.neigh = 1.1;
    audio.sfx('neigh', { pitch: 1.2 });
  }
  spawnBurst(kilau.x, kilau.y + 1.9, kilau.z, '#ff8fc8', 18, { speed: 1.6, up: 1.2 });
  if (CARE_KINDS.every((k) => done.has(k)) && !g().save.achievements.includes('kilau_bestie')) {
    g().unlockAchievement('kilau_bestie', ACHIEVEMENTS.kilau_bestie.title, ACHIEVEMENTS.kilau_bestie.icon);
    window.setTimeout(() => rewardAcorns(5), 1200);
  }
}

const act: HorseAct = {};
/**
 * Step Kilau's mood (greeting, rolling, the care session) and say what her pose should show.
 * Called by Kilau every frame; returns null while Anet rides her.
 */
export function kilauMood(dt: number, t: number): HorseAct | null {
  for (const k of ['neigh', 'nod', 'happy'] as const) care[k] = Math.max(0, care[k] - dt);
  if (kilau.riding) {
    care.roll = -1;
    care.far = false;
    return null;
  }
  const dx = player.position.x - kilau.x;
  const dz = player.position.z - kilau.z;
  const d = Math.hypot(dx, dz);
  const locked = g().paused || !!g().cinematic || g().screen !== 'playing';
  // ------------------------------------------------ the care session
  let turn = 0;
  let lower = 0;
  let munch = 0;
  let shake = 0;
  let pose: 'groom' | 'feed' | 'braid' | 'pour' | 'collect' | undefined;
  if (care.open) {
    const kind = care.act;
    if (kind && !locked) {
      care.actT += dt;
      const k = care.actT;
      if (kind === 'brush') {
        care.happy = Math.max(care.happy, 0.8);
        turn = 0.35;
        // a sparkle where the brush strokes
        if (Math.floor(k * 3) !== Math.floor((k - dt) * 3)) {
          const p = local(0.38, 0.1 + Math.sin(k * 6.5) * 0.25);
          spawnBurst(p.x, kilau.y + 1.05 + Math.random() * 0.2, p.z, ['#fff1a8', '#ffd6f5', '#ffffff'][Math.floor(k * 3) % 3], 8, { speed: 0.8, up: 0.6, life: 0.7 });
          audio.sfx('pop', { pitch: 1.8 + Math.random() * 0.3, volume: 0.25 });
        }
      } else if (kind === 'feed') {
        // she reaches round to the carrot, takes it and munches
        turn = 0.8 * Math.min(1, k / 0.8);
        lower = 0.25;
        if (k > 1.3) munch = 1;
        if (k > 1.3 && Math.floor(k * 2.5) !== Math.floor((k - dt) * 2.5)) audio.sfx('pop', { pitch: 0.7 + Math.random() * 0.2, volume: 0.45 });
        if (k > 1.3 && k - dt <= 1.3) {
          const p = local(0.55, 1.05);
          spawnBurst(p.x, kilau.y + 1.3, p.z, '#ff8a2a', 10, { speed: 1.2 });
        }
      } else if (kind === 'bath') {
        const step = (n: number) => Math.floor(k * n) !== Math.floor((k - dt) * n);
        if (k < SCRUB) {
          // scrub, scrub: the foam builds up and bubbles float off her
          care.foam = Math.min(1, care.foam + dt / 2.6);
          care.happy = Math.max(care.happy, 0.8);
          turn = 0.3;
          if (step(3)) audio.sfx('pop', { pitch: 1.6 + Math.random() * 0.5, volume: 0.3 });
        } else if (k < RINSE) {
          // a bucket of water over her back, then another
          care.foam = Math.max(0, care.foam - dt / 1.5);
          lower = 0.25;
          if (step(2.5)) {
            const p = local(0.1, (Math.random() - 0.4) * 0.8);
            spawnBurst(p.x, kilau.y + 1.55, p.z, '#8fdcff', 26, { speed: 2.2, up: 0.5, life: 0.9 });
            audio.sfx('splash', { volume: 0.5, pitch: 1.2 + Math.random() * 0.2 });
          }
        } else if (k < SHAKE) {
          // and a big shake from nose to tail: drops fly everywhere
          care.foam = 0;
          shake = Math.min(1, (k - RINSE) * 4) * Math.min(1, (SHAKE - k) * 3);
          if (k - dt < RINSE) {
            care.neigh = 1.1;
            audio.sfx('neigh', { pitch: 1.25 });
          }
          if (step(6)) {
            const p = local((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.6);
            spawnBurst(p.x, kilau.y + 1.1, p.z, '#bfeeff', 12, { speed: 3.2, up: 1.2, life: 0.8 });
          }
        }
        pose = k < SCRUB ? 'groom' : k < RINSE ? 'pour' : 'collect';
      } else {
        // head right down so Anet can reach her crest
        lower = Math.min(1, k / 0.6);
        turn = 0.2;
        if (Math.floor(k * 2) !== Math.floor((k - dt) * 2)) {
          const p = local(0.15, 0.75);
          spawnBurst(p.x, kilau.y + 1.3, p.z, kilauStyleOf(g().save).ribbon, 8, { speed: 0.9, up: 0.7, life: 0.7 });
        }
      }
      if (k >= LEN[kind]) {
        care.act = null;
        useKilauCare.setState({ busy: null });
        finishCare(kind);
      }
    } else turn = 0.3;
    // Anet steps to the place for the job
    const s = spotFor(care.act ?? 'idle');
    const kk = damp(3, dt);
    stand.x += (s.x - stand.x) * kk;
    stand.z += (s.z - stand.z) * kk;
    stand.facing += angleDelta(stand.facing, s.facing) * kk;
    if (!pose) pose = care.act === 'brush' ? 'groom' : care.act === 'feed' ? 'feed' : care.act === 'braid' ? 'braid' : undefined;
    player.ride = { x: stand.x, y: terrainHeight(stand.x, stand.z), z: stand.z, facing: stand.facing, pose };
  } else if (care.lead) {
    // out for a walk: no rolling, just happy (and busy at the apple trees)
    care.roll = -1;
  } else if (!locked) {
    // ------------------------------------------------ greeting Anet when she comes close
    if (d > 5.5) care.far = true;
    if (care.roll < 0 && care.far && d < 3.8 && t - care.lastGreet > 12 && kilau.speed === 0) {
      care.far = false;
      care.lastGreet = t;
      care.neigh = 1.3;
      care.nod = 3.0;
      care.happy = 3.0;
      audio.sfx('neigh', { pitch: 1.05 + Math.random() * 0.15 });
    }
    // ------------------------------------------------ rolling in the grass now and then
    if (care.roll < 0) {
      care.nextRoll -= dt;
      if (care.nextRoll <= 0) {
        care.nextRoll = 35 + Math.random() * 30;
        // (not in the water)
        if (d < 22 && d > 2.4 && brookDist(kilau.x, kilau.z) > 2.5) startRoll();
      }
    } else {
      const before = care.roll;
      care.roll += dt / 9;
      // dust as she flops down, rolls over and gets up
      for (const m of [0.12, 0.3, 0.5, 0.95])
        if (before < m && care.roll >= m) {
          spawnDust(kilau.x, kilau.y, kilau.z, 12, 1.6);
          if (m === 0.3) spawnBurst(kilau.x, kilau.y + 0.6, kilau.z, '#9df0b4', 14, { speed: 1.4 });
        }
      if (before < 0.4 && care.roll >= 0.4) audio.sfx('neigh', { pitch: 1.3, volume: 0.6 });
      if (care.roll >= 1) {
        care.roll = -1;
        care.happy = 2;
      }
    }
  }
  // the head turns to Anet while she is near (and to her side during the care)
  if (!care.open) {
    // (Anet on her left is a positive turn)
    turn = d < 6 && care.roll < 0 ? Math.max(-0.7, Math.min(0.7, angleDelta(kilau.heading, Math.atan2(dx, dz)))) : 0;
  }
  care.turn += (turn - care.turn) * damp(3, dt);
  act.nod = Math.min(1, care.nod) * (care.neigh > 0 ? 0 : 1);
  act.neigh = Math.min(1, care.neigh * 2);
  act.happy = Math.min(1, care.happy);
  act.turn = care.turn;
  act.lower = lower;
  act.munch = munch;
  act.roll = care.roll > 0 ? care.roll : 0;
  act.rollSide = care.rollSide;
  act.shake = shake;
  care.munchT = Math.max(0, care.munchT - dt);
  if (care.munchT > 0) act.munch = 1;
  act.reach = care.reach;
  return act;
}

export function startRoll() {
  if (kilau.riding || care.open || care.roll >= 0) return;
  care.roll = 0.0001;
  care.rollSide = Math.random() < 0.5 ? 1 : -1;
}

/** the grooming corner: a wooden box of brushes, a carrot bucket and a spool of ribbon */
function Kit() {
  const y = terrainHeight(KIT.x, KIT.z);
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b07a48', roughness: 0.8 }), []);
  const pink = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8fc8', roughness: 0.6 }), []);
  const orange = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8a2a', roughness: 0.6 }), []);
  const green = useMemo(() => new THREE.MeshStandardMaterial({ color: '#4fbf5a', roughness: 0.7 }), []);
  const bristle = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4e2c0', roughness: 0.9 }), []);
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b8c2d6', roughness: 0.35, metalness: 0.6 }), []);
  return (
    <group position={[KIT.x, y, KIT.z]} rotation-y={-Math.PI / 2} name="kilau-kit">
      {/* the box */}
      <mesh material={wood} position={[0, 0.22, 0]} castShadow>
        <boxGeometry args={[0.8, 0.44, 0.5]} />
      </mesh>
      <mesh material={pink} position={[0, 0.45, 0]}>
        <boxGeometry args={[0.84, 0.04, 0.54]} />
      </mesh>
      {/* a heart on the front */}
      {[-1, 1].map((sx) => (
        <mesh key={sx} material={pink} position={[sx * 0.04, 0.27, 0.255]} scale={[0.06, 0.06, 0.02]}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
      ))}
      <mesh material={pink} position={[0, 0.2, 0.255]} rotation-z={Math.PI} scale={[0.09, 0.1, 0.02]}>
        <coneGeometry args={[1, 1, 12]} />
      </mesh>
      {/* two brushes on the lid */}
      {[-0.2, 0.05].map((x, i) => (
        <group key={x} position={[x, 0.5, 0]} rotation-y={i * 0.5}>
          <mesh material={i ? pink : wood}>
            <boxGeometry args={[0.2, 0.06, 0.09]} />
          </mesh>
          <mesh material={bristle} position={[0, -0.03, 0]}>
            <boxGeometry args={[0.18, 0.04, 0.08]} />
          </mesh>
        </group>
      ))}
      {/* a spool of ribbon */}
      <mesh material={pink} position={[0.28, 0.53, 0.05]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.06, 0.06, 0.07, 14]} />
      </mesh>
      {/* the carrot bucket beside it */}
      <group position={[0.65, 0, 0.1]}>
        <mesh material={metal} position={[0, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.16, 0.4, 16]} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <group key={k} position={[Math.cos(k * 1.1) * 0.09, 0.42, Math.sin(k * 1.1) * 0.09]} rotation={[Math.cos(k) * 0.3, 0, Math.sin(k) * 0.3]}>
            <mesh material={orange} rotation-x={Math.PI} position-y={0.04} scale={[0.035, 0.2, 0.035]}>
              <coneGeometry args={[1, 1, 8]} />
            </mesh>
            <mesh material={green} position-y={0.16} scale={[0.03, 0.08, 0.03]}>
              <coneGeometry args={[1, 1, 6]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

const _hl = new THREE.Vector3();
const _hr = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/** the brush or carrot in Anet's hands while she works */
function Props() {
  const brush = useRef<THREE.Group>(null!);
  const carrot = useRef<THREE.Group>(null!);
  const sponge = useRef<THREE.Group>(null!);
  const bucket = useRef<THREE.Group>(null!);
  useFrame(() => {
    const kind = care.open ? care.act : null;
    const scrub = kind === 'bath' && care.actT < SCRUB;
    const pour = kind === 'bath' && care.actT >= SCRUB && care.actT < RINSE;
    brush.current.visible = kind === 'brush';
    sponge.current.visible = scrub;
    bucket.current.visible = pour;
    const eaten = kind === 'feed' && care.actT > 1.3;
    carrot.current.visible = kind === 'feed' && care.actT < 2.4;
    if (!kind) return;
    // the hands (her own HD hands, or in front of her chest)
    if (handsActive()) {
      heroHands.L!.getWorldPosition(_hl);
      heroHands.R!.getWorldPosition(_hr);
    } else {
      const f = player.facing;
      _hr.set(player.position.x + Math.sin(f) * 0.35, player.position.y + 0.8, player.position.z + Math.cos(f) * 0.35);
      _hl.copy(_hr);
    }
    const yaw = player.facing;
    if (kind === 'brush') {
      brush.current.position.copy(_hr);
      brush.current.rotation.set(0, yaw, 0);
    } else if (kind === 'bath') {
      sponge.current.position.copy(_hr);
      sponge.current.rotation.set(0, yaw, 0.3);
      // the bucket between both hands, tipping over Kilau's back
      bucket.current.position.copy(_hl).lerp(_hr, 0.5);
      bucket.current.position.y += 0.05;
      bucket.current.rotation.set(0.6 + Math.sin(care.actT * 2.5) * 0.35, yaw, 0, 'YXZ');
    } else {
      carrot.current.position.copy(_hl).lerp(_hr, 0.5);
      carrot.current.position.y += 0.03;
      // pointing at Kilau's mouth, getting shorter as she munches
      _q.setFromAxisAngle(_up, yaw);
      carrot.current.quaternion.copy(_q);
      carrot.current.scale.setScalar(eaten ? Math.max(0.05, 1 - (care.actT - 1.3) / 1.1) : 1);
    }
  });
  return (
    <>
      <group ref={brush} visible={false}>
        {/* a soft body brush: a wooden back with a strap, the bristles facing Kilau */}
        <mesh position={[0, 0, 0.06]}>
          <boxGeometry args={[0.09, 0.05, 0.16]} />
          <meshStandardMaterial color="#ff8fc8" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.11]} rotation-x={Math.PI / 2}>
          <boxGeometry args={[0.085, 0.05, 0.05]} />
          <meshStandardMaterial color="#f4e2c0" roughness={0.9} />
        </mesh>
      </group>
      <group ref={sponge} visible={false}>
        {/* a fat yellow sponge with soap suds on it */}
        <mesh position={[0, 0, 0.07]}>
          <boxGeometry args={[0.1, 0.07, 0.14]} />
          <meshStandardMaterial color="#ffd84a" roughness={0.9} />
        </mesh>
        {[-0.03, 0.02, 0.04].map((x, i) => (
          <mesh key={i} position={[x, 0.04, 0.05 + i * 0.03]} scale={0.03 + i * 0.006}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
        ))}
      </group>
      <group ref={bucket} visible={false}>
        {/* a little pink bucket brimming with water */}
        <mesh position={[0, 0.08, 0.12]}>
          <cylinderGeometry args={[0.11, 0.08, 0.18, 14, 1, true]} />
          <meshStandardMaterial color="#ff8fc8" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.15, 0.12]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.1, 14]} />
          <meshStandardMaterial color="#8fdcff" roughness={0.1} transparent opacity={0.85} />
        </mesh>
      </group>
      <group ref={carrot} visible={false}>
        <mesh position={[0, 0, 0.1]} rotation-x={Math.PI / 2} scale={[0.028, 0.2, 0.028]}>
          <coneGeometry args={[1, 1, 10]} />
          <meshStandardMaterial color="#ff8a2a" roughness={0.6} />
        </mesh>
        {[-0.4, 0, 0.4].map((a) => (
          <mesh key={a} position={[0, 0.01, -0.02]} rotation={[-Math.PI / 2 - 0.3, a, 0]} scale={[0.012, 0.08, 0.012]}>
            <coneGeometry args={[1, 1, 6]} />
            <meshStandardMaterial color="#4fbf5a" roughness={0.7} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** the grooming corner, the props in Anet's hands, and the camera while the panel is open */
export function KilauCare() {
  useEffect(() => {
    const off = registerInteractable({
      id: 'kilau-care',
      x: KIT.x,
      z: KIT.z,
      radius: 1.9,
      approach: 1.1,
      label: () => tr().kilauCare.open,
      verb: 'touch',
      enabled: () => !kilau.riding && !care.open && !g().level.jeep?.driving,
      onInteract: () => openCare(),
    });
    // at the bank of the bathing pool
    const offBath = registerInteractable({
      id: 'kilau-bath',
      x: BATH_POOL.x - 0.4,
      z: BATH_POOL.z + BATH_POOL.r + 1.0,
      radius: 2.0,
      approach: 1.0,
      label: () => tr().kilauCare.bathOpen,
      verb: 'touch',
      enabled: () => !kilau.riding && !care.open && !g().level.jeep?.driving,
      onInteract: () => {
        openCare(true);
        doCare('bath');
      },
    });
    (window as unknown as { __anettCare: unknown }).__anettCare = { care, openCare, closeCare, doCare, setStyle, startRoll, KIT, startLead, stopLead };
    return () => {
      off();
      offBath();
      care.foam = 0;
      if (care.open) {
        care.open = false;
        player.ride = null;
      }
    };
  }, []);
  useFrame((_, raw) => {
    if (!care.open) return;
    const dt = Math.min(raw, 0.05);
    if (g().overlay !== 'kilau') {
      closeCare();
      return;
    }
    // look across Anet's shoulder at Kilau's side, her head on the left of the picture
    cameraState.distance += (4.4 - cameraState.distance) * damp(2, dt);
    cameraState.pitch += (0.26 - cameraState.pitch) * damp(2, dt);
    cameraState.yaw += angleDelta(cameraState.yaw, kilau.heading + Math.PI / 2 - 0.45) * damp(2, dt);
  });
  return (
    <>
      <Kit />
      <Props />
      <Foam />
      <Bubbles />
      <LeadRope />
    </>
  );
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _h = new THREE.Vector3();
const _lp = Array.from({ length: 5 }, () => new THREE.Vector3());
const _lc = new THREE.CatmullRomCurve3(_lp, false, 'centripetal');
/** the pink lead rope from Kilau's bridle to Anet's hand while they walk together */
function LeadRope() {
  const rope = useMemo(() => new Rope(24, 5, 0.012), []);
  const mesh = useRef<THREE.Mesh>(null!);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff6fae', roughness: 0.55, side: THREE.DoubleSide }), []);
  useEffect(() => () => rope.geo.dispose(), [rope]);
  useFrame(() => {
    const rig = kilauRig.current;
    const on = care.lead && !kilau.riding && !!rig && rig.bits.length >= 2;
    mesh.current.visible = on;
    if (!on) return;
    // under her chin, between the two bit rings
    rig!.bits[0].getWorldPosition(_a);
    rig!.bits[1].getWorldPosition(_b);
    _a.lerp(_b, 0.5);
    _a.y -= 0.04;
    if (handsActive()) heroHands.R!.getWorldPosition(_h);
    else _h.set(player.position.x, player.position.y + 0.75, player.position.z);
    const len = _a.distanceTo(_h);
    // it hangs in a loose curve (tighter when Kilau lags behind)
    const sag = Math.max(0.05, 0.45 - len * 0.12);
    for (let i = 0; i < 5; i++) {
      const k = i / 4;
      _lp[i].lerpVectors(_a, _h, k);
      _lp[i].y -= Math.sin(k * Math.PI) * sag;
    }
    _lc.updateArcLengths();
    rope.update(_lc);
  });
  return <mesh ref={mesh} geometry={rope.geo} material={mat} frustumCulled={false} castShadow visible={false} />;
}

const FOAM_N = 52;
/** soap suds on Kilau's coat: little white puffs that appear while Anet scrubs and rinse away */
function Foam() {
  const group = useRef<THREE.Group>(null!);
  const puffs = useRef<THREE.Mesh[]>([]);
  const spots = useMemo(() => {
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    return Array.from({ length: FOAM_N }, () => {
      const z = -0.7 + rnd() * 1.42;
      const a = -0.35 + rnd() * (Math.PI + 0.7);
      return { p: skinPoint(z, a, 0.015), s: 0.045 + rnd() * 0.05, at: rnd() * 0.85 };
    });
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, emissive: '#e8f6ff', emissiveIntensity: 0.25 }), []);
  useFrame(({ clock }) => {
    const rig = kilauRig.current;
    const on = care.open && care.act === 'bath' && care.foam > 0.001 && !!rig;
    group.current.visible = on;
    if (!on) return;
    rig!.body.matrixWorld.decompose(group.current.position, group.current.quaternion, group.current.scale);
    const t = clock.elapsedTime;
    puffs.current.forEach((m, i) => {
      if (!m) return;
      const k = Math.min(1, Math.max(0, (care.foam - spots[i].at) * 5));
      m.visible = k > 0;
      m.scale.setScalar(spots[i].s * k * (1 + Math.sin(t * 4 + i) * 0.08));
    });
  });
  return (
    <group ref={group} visible={false}>
      {spots.map((sp, i) => (
        <mesh key={i} ref={(m) => void (m && (puffs.current[i] = m))} material={mat} position={sp.p}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
      ))}
    </group>
  );
}

const BUBBLE_N = 30;
/** soap bubbles drifting up off Kilau while she is foamy, shimmering pink and blue */
function Bubbles() {
  const meshes = useRef<THREE.Mesh[]>([]);
  const state = useMemo(() => Array.from({ length: BUBBLE_N }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, s: 0.05 })), []);
  const mats = useMemo(
    () =>
      ['#ffd6f5', '#d6f1ff', '#fff6c8'].map(
        (c) => new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.45, iridescence: 1, iridescenceIOR: 1.3, emissive: c, emissiveIntensity: 0.35, depthWrite: false }),
      ),
    [],
  );
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const rig = kilauRig.current;
    const bathing = care.open && care.act === 'bath' && !!rig;
    const making = bathing && care.actT < RINSE - 0.4;
    state.forEach((b, i) => {
      const m = meshes.current[i];
      if (!m) return;
      if (b.life <= 0 && making && Math.random() < dt * 3) {
        // pop out from a random spot on her back and sides
        skinPoint(-0.6 + Math.random() * 1.25, Math.random() * Math.PI, 0.06, p).applyMatrix4(rig!.body.matrixWorld);
        Object.assign(b, { life: 2.2 + Math.random() * 1.6, x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 0.4, vz: (Math.random() - 0.5) * 0.4, s: 0.04 + Math.random() * 0.07 });
      }
      if (b.life > 0) {
        // once the rinse is done (or the bath stopped) the bubbles left over pop soon
        if (!bathing) b.life = 0;
        else if (care.actT >= RINSE) b.life = Math.min(b.life, 0.25 + (i % 5) * 0.08);
        b.life -= bathing && care.actT >= RINSE ? Math.min(raw, 0.25) : dt;
        b.y += dt * 0.42;
        b.x += b.vx * dt + Math.sin(b.life * 3 + i) * dt * 0.1;
        b.z += b.vz * dt;
        m.position.set(b.x, b.y, b.z);
        m.scale.setScalar(b.s * Math.min(1, b.life * 2) * Math.min(1, (3.8 - b.life) * 3));
        m.visible = true;
        if (b.life <= 0) {
          m.visible = false;
          if (bathing && Math.random() < 0.3) audio.sfx('pop', { pitch: 2.2 + Math.random() * 0.4, volume: 0.12 });
        }
      } else m.visible = false;
    });
  });
  return (
    <>
      {state.map((_, i) => (
        <mesh key={i} ref={(m) => void (m && (meshes.current[i] = m))} material={mats[i % 3]} visible={false}>
          <sphereGeometry args={[1, 14, 10]} />
        </mesh>
      ))}
    </>
  );
}
