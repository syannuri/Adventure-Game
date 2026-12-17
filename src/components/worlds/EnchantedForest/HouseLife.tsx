/**
 * What Anet can do in her house: sit on the sofa, the dining chairs, the desk chair and the porch
 * bench; turn the TV on and watch a cartoon; go to sleep in her bed (in her pyjamas); take a shower or
 * a bubble bath (in a towel); change clothes at the wardrobe (play clothes, pyjamas, kimono, towel);
 * paint each room's walls and change the bed sheet. She stays put until the button is pressed again
 * or the stick is pushed.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { handsActive, heroHands } from '../../../systems/heroHands';
import { brushStage } from '../../characters/Anett/AnettAnimations';
import { cameraState, player } from '../../../systems/playerState';
import { input } from '../../../systems/input';
import { registerInteractable, rideAction } from '../../gameplay/interaction/interactions';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { writeSave } from '../../../systems/save';
import { tr } from '../../../i18n';
import { OUTFITS, outfitOf, type OutfitId } from '../../characters/Anett/outfits';
import { BED, DEFAULT_WALLS, F2, FENCE_Z, YARD, HOME, HOME_Y, PAINT_SPOTS, SEATS, SHEET_BASKET, SHEET_COLORS, toLocal, VANITY, FIREPLACE, PIANO, F1, HOB, OVEN, BLENDER, DINING, toWorld, toWorldHeading, TV, WALL_COLORS, WARDROBE, type Seat } from './houseLayout';
import { house, type Dish } from './houseState';
import { BEAT, SONGS } from '../../../data/pianoTune';

const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2600) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

function saveHome(patch: Partial<NonNullable<ReturnType<typeof g>['save']['home']>>) {
  const s = { ...g().save, home: { ...g().save.home, ...patch } };
  writeSave(s);
  useGame.setState({ save: s });
}
export function wearOutfit(id: OutfitId) {
  const eq = { ...g().save.equipped };
  if (id === 'main') delete eq.outfit;
  else eq.outfit = id;
  const s = { ...g().save, equipped: eq };
  writeSave(s);
  useGame.setState({ save: s });
}
const currentOutfit = () => outfitOf(g().save.equipped);

/** which floor Anet is on (1 or 2), from her height */
const floorOf = (y: number) => (y - HOME_Y > F2 - 0.6 ? 2 : 1);
const near = (lx: number, lz: number, floor: 1 | 2) => {
  const w = toWorld(lx, lz);
  return { x: w.x, z: w.z, floor };
};

let seat: Seat | null = null;

// the piano tune lives in data/pianoTune (the piano panel shares it)
/** the song on the piano now, with when each note starts and how long it lasts (with a little rest) */
const timings = SONGS.map(({ notes }) => {
  const starts = notes.reduce<number[]>((acc, _n, i) => (acc.push(i ? acc[i - 1] + notes[i - 1][1] * BEAT : 0), acc), []);
  const end = starts[notes.length - 1] + notes[notes.length - 1][1] * BEAT;
  return { notes, starts, end, len: end + 1.2 };
});
const song = () => timings[house.piano.song] ?? timings[0];
/** which note is playing at time t of the song (loops with a little rest): index + how far into it */
function tuneAt(t: number) {
  const { notes, starts, end, len } = song();
  const c = t % len;
  let i = notes.length - 1;
  while (i > 0 && starts[i] > c) i--;
  const f = Math.min(1, (c - starts[i]) / (notes[i][1] * BEAT));
  return { i, f, rest: c > end };
}
let lastNote = -1;
let lastSong = 0;

/** light the living-room fire (with a puff of sparks) or put it out */
function setFire(on: boolean) {
  if (house.fire === on) return;
  house.fire = on;
  const w = toWorld(FIREPLACE.x + 0.3, FIREPLACE.z);
  if (on) {
    spawnBurst(w.x, HOME_Y + F1 + 0.4, w.z, '#ffb347', 18, { speed: 1.4, up: 1.6, life: 0.8 });
    audio.sfx('magic', { volume: 0.5, pitch: 0.7 });
  } else {
    spawnBurst(w.x, HOME_Y + F1 + 0.5, w.z, '#bbbbbb', 10, { speed: 0.6, up: 1.2, life: 1.0 });
    audio.sfx('tap', { volume: 0.5, pitch: 0.7 });
  }
}
/** the outfit she had on before the bath or bed changed it (put back when she gets up) */
let before: OutfitId | null = null;

function sitDown(s: Seat) {
  if (house.act) return;
  seat = s;
  house.act = s.kind;
  house.t = 0;
  // the camera swings round: behind her at the sofa/desk/bath, in front of her (a little to the side)
  // where a wall or the kitchen counter would be behind her
  const front = s.kind === 'bed' || s.kind === 'bench' || s.kind === 'dining' || s.kind === 'stool';
  // at the mirror: from behind, over her shoulder, so her reflection shows beside her
  cameraState.yaw = toWorldHeading(s.facing) + (front ? 0.55 : s.kind === 'brush' || s.kind === 'comb' ? Math.PI - 0.45 : s.kind === 'piano' ? Math.PI - 1.05 : s.kind === 'fireside' ? Math.PI - 0.7 : Math.PI);
  if (s.kind === 'brush' || s.kind === 'comb') cameraState.pitch = 0.26;
  if (s.kind === 'bench') cameraState.pitch = Math.min(cameraState.pitch, 0.22);
  if (s.kind === 'bed') {
    before = currentOutfit();
    if (before !== 'piyama') wearOutfit('piyama');
    toast('🌙', tr().home.sleepStart, '😴', 3200);
    audio.sfx('magic', { volume: 0.5, pitch: 0.8 });
  } else if (s.kind === 'shower' || s.kind === 'tub') {
    before = currentOutfit();
    if (before !== 'handuk') wearOutfit('handuk');
    if (s.kind === 'shower') house.shower = true;
    toast(s.kind === 'shower' ? '🚿' : '🛁', s.kind === 'shower' ? tr().home.showerStart : tr().home.tubStart, '🫧', 3000);
    audio.sfx('splash', { volume: 0.6 });
  } else if (s.kind === 'piano') {
    lastNote = -1;
    Object.assign(house.piano, { song: 0, mode: 'listen', lit: null, queue: [], hits: 0, hitAt: -9, step: 0 });
    toast('🎹', tr().home.pianoStart, '🎵', 3000);
    // the keys panel: listen, follow the glowing keys, or play freely
    house.wantUp = false;
    g().setOverlay('piano');
  } else if (s.kind === 'marsh') {
    house.toast = 0;
    window.setTimeout(() => setFire(true), 300);
    toast('🍡', tr().home.marshStart, '🔥', 3000);
    audio.sfx('pop', { pitch: 1.2 });
  } else if (s.kind === 'bake') {
    Object.assign(house.bake, { stage: 'mix', stir: 0, t0: 0, deco: 0 });
    toast('🎂', tr().home.bakeStart, '🥣', 3000);
    audio.sfx('pop', { pitch: 1.1 });
  } else if (s.kind === 'juice') {
    Object.assign(house.juice, { stage: 'fruit', fruits: [], t0: 0 });
    toast('🧃', tr().home.juiceStart, '🍓', 3000);
    audio.sfx('pop', { pitch: 1.2 });
  } else if (s.kind === 'cook') {
    Object.assign(house.cook, { stage: 'empty', k1: 0, k2: 0, flipAt: 0 });
    toast('🥞', tr().home.cookStart, '🍳', 3000);
    audio.sfx('pop', { pitch: 1.1 });
  } else if (s.kind === 'stool') {
    toast('🍪', tr().home.stoolStart, '🥛', 2600);
    audio.sfx('pop', { pitch: 1.1 });
  } else if (s.kind === 'fireside') {
    audio.sfx('pop', { pitch: 0.9 });
    window.setTimeout(() => setFire(true), 500);
    toast('🔥', tr().home.fireStart, '🧸', 3000);
  } else if (s.kind === 'brush') {
    toast('🪥', tr().home.brushStart, '🫧', 3000);
    audio.sfx('pop', { pitch: 1.3 });
  } else if (s.kind === 'comb') {
    toast('🪮', tr().home.combStart, '💖', 3000);
    audio.sfx('pop', { pitch: 1.5 });
    // the ribbons & clips panel opens beside the mirror
    house.wantUp = false;
    g().setOverlay('hair');
  } else {
    audio.sfx('pop', { pitch: 0.9 });
    if (s.kind === 'sofa' && house.tv) toast('📺', tr().home.tvStart, '😄', 2200);
  }
  if (s.kind === 'cook' || s.kind === 'bake' || s.kind === 'juice') {
    rideAction.current = s.kind === 'cook' ? { label: cookLabel, verb: 'touch', onPress: cookPress } : s.kind === 'bake' ? { label: bakeLabel, verb: 'touch', onPress: bakePress } : { label: juiceLabel, verb: 'touch', onPress: juicePress };
    return;
  }
  rideAction.current = {
    label: () => (s.kind === 'bed' ? tr().home.wakeUp : s.kind === 'brush' || s.kind === 'comb' ? tr().home.brushStop : s.kind === 'shower' || s.kind === 'tub' ? tr().home.getOut : tr().home.standUp),
    verb: 'touch',
    onPress: standUp,
  };
}

function standUp() {
  const s = seat;
  if (!s) return;
  const t = house.t;
  seat = null;
  house.act = null;
  house.shower = false;
  house.wantUp = false;
  if (g().overlay === 'hair' || g().overlay === 'piano') g().setOverlay(null);
  house.piano.lit = null;
  rideAction.current = null;
  player.ride = null;
  const w = toWorld(s.px, s.pz);
  const y = HOME_Y + (s.floor === 2 ? F2 : s.kind === 'bench' ? 0.2 : 0.12);
  player.teleport(w.x, y, w.z, toWorldHeading(s.facing));
  if (s.kind === 'bed') {
    if (t > 3) {
      toast('☀️', tr().home.wake, '🌸', 3000);
      saveHome({ slept: (g().save.home?.slept ?? 0) + 1 });
      audio.sfx('star', { pitch: 1.2 });
    }
    if (before && before !== 'piyama') wearOutfit(before);
  } else if (s.kind === 'shower' || s.kind === 'tub') {
    if (t > 2) {
      toast('✨', tr().home.showerDone, '🌼', 2400);
      spawnBurst(w.x, y + 1, w.z, '#bfe8ff', 14, { speed: 1.2, up: 1.5, life: 0.8 });
    }
    if (before && before !== 'handuk') wearOutfit(before);
  } else if (s.kind === 'brush' && t > 2.5) {
    toast('😁', tr().home.brushDone, '✨', 2600);
    spawnBurst(w.x, y + 1.1, w.z, '#fff7c2', 16, { speed: 1.3, up: 1.4, life: 0.8 });
    audio.sfx('star', { pitch: 1.4 });
    saveHome({ brushed: (g().save.home?.brushed ?? 0) + 1 });
  } else if (s.kind === 'piano' && t > 5) {
    toast('👏', tr().home.pianoDone, '🎵', 2400);
    spawnBurst(w.x, y + 1.3, w.z, '#ffd34d', 14, { speed: 1.2, up: 1.3, life: 0.8 });
    audio.sfx('star', { pitch: 1.2 });
  } else if (s.kind === 'cook' && house.cook.stage !== 'empty') {
    house.cook.stage = 'empty';
  } else if (s.kind === 'comb' && t > 2.5) {
    toast('💖', tr().home.combDone, '✨', 2600);
    spawnBurst(w.x, y + 1.25, w.z, '#ffd6e6', 18, { speed: 1.2, up: 1.2, life: 0.9 });
    audio.sfx('star', { pitch: 1.6 });
  }
  before = null;
}

/** one marshmallow: toast 0-5 s, nibble 5-6.4 s, then a fresh one */
const MARSH_CYCLE = 6.4;

/** the pancake's next step, as the action button's label */
function cookLabel() {
  const c = house.cook;
  const h = tr().home;
  if (c.stage === 'empty') return h.cookPour;
  if (c.stage === 'side1') return c.k1 >= 1 ? h.cookFlip : h.cookWait;
  if (c.stage === 'side2') return c.k2 >= 1 ? h.cookServe : h.cookWait;
  return h.cookWait;
}
/** the action button at the hob: pour, flip when golden, serve onto the stack */
function cookPress() {
  const c = house.cook;
  const p = toWorld(HOB.x, HOB.z - 0.63);
  if (c.stage === 'empty') {
    Object.assign(c, { stage: 'side1', k1: 0, k2: 0 });
    audio.sfx('splash', { volume: 0.35, pitch: 1.6 });
    spawnBurst(p.x, HOME_Y + F1 + 1.1, p.z, '#fff3c4', 6, { speed: 0.4, up: 0.4, life: 0.4 });
  } else if (c.stage === 'side1' && c.k1 >= 1) {
    c.stage = 'flip';
    c.flipAt = house.t;
    audio.sfx('pop', { pitch: 1.4 });
  } else if (c.stage === 'side2' && c.k2 >= 1) {
    c.stage = 'empty';
    c.stack = Math.min(3, c.stack + 1);
    const n = (g().save.home?.pancakes ?? 0) + 1;
    saveHome({ pancakes: n });
    audio.sfx('star', { pitch: 1.2 + c.stack * 0.05 });
    const pl = toWorld(PLATE.x, PLATE.z);
    spawnBurst(pl.x, HOME_Y + F1 + 1.1 + c.stack * 0.04, pl.z, '#ffd34d', 12, { speed: 0.9, up: 1.0, life: 0.7 });
    if (c.stack >= 3) {
      c.stack = 0;
      pickUp('pancake');
    } else toast('🥞', tr().home.cookServed(c.stack), '🍓', 2200);
  } else audio.sfx('tap', { volume: 0.4, pitch: 1.2 });
}
/** the fruits for the juice (the button offers them in turn), with their colours */
export const FRUIT_COLORS = ['#ff4d6d', '#ffe066', '#ff9f1c', '#8bd450'];
const fruitOffered = () => Math.floor(performance.now() / 1400) % FRUIT_COLORS.length;

/** the dish is ready: she picks it up and carries it to the dining table */
function pickUp(d: Dish) {
  house.dish = d;
  standUp();
  player.carry = true;
  audio.sfx('star', { pitch: 1.3 });
  spawnBurst(player.position.x, player.position.y + 1.0, player.position.z, '#ffd34d', 14, { speed: 1.0, up: 1.1, life: 0.7 });
  toast(d === 'cake' ? '🎂' : d === 'juice' ? '🧃' : '🥞', tr().home.carry(tr().home.dishes[d]), '🍽️', 3200);
}
/** set the dish on the dining table */
function serveDish() {
  const d = house.dish;
  if (!d) return;
  house.dish = null;
  player.carry = false;
  if (!house.table.includes(d)) house.table.push(d);
  const sp = toWorld(DINING.x + TABLE_SPOT[d][0], DINING.z + TABLE_SPOT[d][1]);
  spawnBurst(sp.x, HOME_Y + F1 + 1.0, sp.z, '#ffd34d', 18, { speed: 1.1, up: 1.2, life: 0.8 });
  audio.sfx('star', { pitch: 1.5 });
  toast('🍽️', tr().home.served(tr().home.dishes[d]), '😋', 2800);
  saveHome({ served: (g().save.home?.served ?? 0) + 1 });
}
/** where each dish goes on the table (local offsets from its middle) */
export const TABLE_SPOT: Record<Dish, [number, number]> = { pancake: [-0.6, 0.02], cake: [0.6, 0.02], juice: [-0.25, 0.08] };

const BAKE_TIME = 5;
function bakeLabel() {
  const b = house.bake;
  const h = tr().home;
  if (b.stage === 'mix') return h.bakeStir;
  if (b.stage === 'ready') return h.bakeIn;
  if (b.stage === 'baking') return h.bakeWait;
  if (b.stage === 'baked') return h.bakeOut;
  return h.bakeDeco[Math.min(2, b.deco)];
}
function bakePress() {
  const b = house.bake;
  const p = toWorld(OVEN.x - 0.2, OVEN.z - 0.55);
  if (b.stage === 'mix') {
    b.stir++;
    b.t0 = house.t;
    audio.sfx('tap', { volume: 0.5, pitch: 0.9 + b.stir * 0.1 });
    spawnBurst(p.x, HOME_Y + F1 + 1.1, p.z, '#7a4a2a', 4, { speed: 0.4, up: 0.5, life: 0.4 });
    if (b.stir >= 4) b.stage = 'ready';
  } else if (b.stage === 'ready') {
    b.stage = 'baking';
    b.t0 = house.t;
    audio.sfx('magic', { volume: 0.4, pitch: 0.8 });
  } else if (b.stage === 'baked') {
    b.stage = 'deco';
    b.deco = 0;
    audio.sfx('pop', { pitch: 1.2 });
  } else if (b.stage === 'deco') {
    b.deco++;
    const c = toWorld(OVEN.x, OVEN.z - 0.6);
    spawnBurst(c.x, HOME_Y + F1 + 1.15, c.z, ['#ffd6e6', '#ff4d6d', '#ffd34d'][b.deco - 1], 10, { speed: 0.7, up: 0.8, life: 0.6 });
    audio.sfx('pop', { pitch: 1.3 + b.deco * 0.15 });
    if (b.deco >= 3) {
      saveHome({ cakes: (g().save.home?.cakes ?? 0) + 1 });
      pickUp('cake');
    }
  } else audio.sfx('tap', { volume: 0.4, pitch: 1.2 });
}

const BLEND_TIME = 2.6;
function juiceLabel() {
  const j = house.juice;
  const h = tr().home;
  if (j.stage === 'fruit') return h.juiceFruit(h.fruits[fruitOffered()]);
  if (j.stage === 'blend') return j.t0 > 0 ? h.juiceWait : h.juiceBlend;
  if (j.stage === 'pour') return h.juicePour;
  return h.juiceWait;
}
function juicePress() {
  const j = house.juice;
  const p = toWorld(BLENDER.x, BLENDER.z - 0.6);
  if (j.stage === 'fruit') {
    const f = fruitOffered();
    j.fruits.push(f);
    audio.sfx('pop', { pitch: 1.0 + j.fruits.length * 0.15 });
    spawnBurst(p.x, HOME_Y + F1 + 1.35, p.z, FRUIT_COLORS[f], 6, { speed: 0.5, up: 0.6, life: 0.5 });
    if (j.fruits.length >= 3) {
      j.stage = 'blend';
      j.t0 = 0;
    }
  } else if (j.stage === 'blend' && j.t0 === 0) {
    j.t0 = house.t;
    audio.sfx('magic', { volume: 0.5, pitch: 0.6 });
  } else if (j.stage === 'pour') {
    j.stage = 'poured';
    j.t0 = house.t;
    audio.sfx('splash', { volume: 0.4, pitch: 1.5 });
  } else audio.sfx('tap', { volume: 0.4, pitch: 1.2 });
}

/** the roast pose's clock: how toasted (0..1), then 1+ while she nibbles it */
const marshPhase = (t: number) => {
  const c = t % MARSH_CYCLE;
  return c < 5 ? c / 5 : 1 + (c - 5) / 1.4;
};
/** how long a pancake flip takes (s) */
const FLIP = 0.7;
/** where the pancakes are stacked (local, on the counter beside the hob) */
const PLATE = { x: 4.12, z: -6.42 };

/** the toothbrush in her right hand while she brushes, bristles at her mouth */
function Toothbrush() {
  const ref = useRef<THREE.Group>(null!);
  const v = useMemo(() => ({ a: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  useFrame(() => {
    const on = house.act === 'brush';
    ref.current.visible = on;
    if (!on) return;
    const fw = player.facing;
    if (handsActive()) heroHands.R!.getWorldPosition(v.a);
    else v.a.set(player.position.x, player.position.y + 1.0, player.position.z);
    ref.current.position.copy(v.a);
    // the brush lies level, pointing from her fist sideways across to the middle of her mouth
    const fx = Math.sin(fw);
    const fz = Math.cos(fw);
    let dx = player.position.x - v.a.x;
    let dz = player.position.z - v.a.z;
    const along = dx * fx + dz * fz;
    dx -= along * fx;
    dz -= along * fz;
    const n = Math.hypot(dx, dz) || 1;
    v.c.set(v.a.x + (dx / n) * 0.1 + fx * 0.03, v.a.y + 0.01, v.a.z + (dz / n) * 0.1 + fz * 0.03);
    ref.current.lookAt(v.c);
  });
  return (
    <group ref={ref} visible={false}>
      <mesh position={[0, 0, 0.05]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.011, 0.013, 0.17, 8]} />
        <meshStandardMaterial color="#ff6b9a" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.016, 0.12]}>
        <boxGeometry args={[0.02, 0.022, 0.045]} />
        <meshStandardMaterial color="#ffffff" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.03, 0.12]}>
        <boxGeometry args={[0.022, 0.012, 0.04]} />
        <meshStandardMaterial color="#9be3f8" roughness={0.6} />
      </mesh>
    </group>
  );
}

/** the blue rinsing cup in her left hand while she rinses */
function RinseCup() {
  const ref = useRef<THREE.Group>(null!);
  const a = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const on = house.act === 'brush' && brushStage(house.t).stage === 'rinse' && handsActive();
    ref.current.visible = on;
    if (!on) return;
    heroHands.L!.getWorldPosition(a);
    ref.current.position.copy(a);
    ref.current.rotation.set(0, player.facing, 0);
  });
  return (
    <group ref={ref} visible={false}>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.035, 0.03, 0.09, 12]} />
        <meshStandardMaterial color="#4dabf7" roughness={0.35} />
      </mesh>
    </group>
  );
}

/** a pink hairbrush in her right hand while she combs her hair, the bristles toward her head */
function Hairbrush() {
  const ref = useRef<THREE.Group>(null!);
  const v = useMemo(() => ({ a: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  useFrame(() => {
    const on = house.act === 'comb' && handsActive();
    ref.current.visible = on;
    if (!on) return;
    heroHands.R!.getWorldPosition(v.a);
    ref.current.position.copy(v.a);
    v.c.set(player.position.x, player.position.y + 1.08, player.position.z);
    ref.current.lookAt(v.c);
  });
  return (
    <group ref={ref} visible={false}>
      <mesh position={[0, 0, -0.04]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.014, 0.018, 0.12, 8]} />
        <meshStandardMaterial color="#ff8fb1" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.06]} rotation-x={Math.PI / 2} scale={[1, 0.25, 1.35]}>
        <sphereGeometry args={[0.04, 12, 8]} />
        <meshStandardMaterial color="#ff6b9a" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.072]} rotation-x={Math.PI / 2} scale={[0.85, 0.2, 1.15]}>
        <sphereGeometry args={[0.04, 12, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>
    </group>
  );
}

/** the pose's clock at the piano: the note index plus how far into it (rests hold the last note) */
function pianoPhase(t: number) {
  const n = tuneAt(t);
  return n.rest ? song().notes.length + 0.9 : n.i + n.f;
}

/** a cookie in her hand and a glass of milk on the island while she has her snack */
function Snack() {
  const cookie = useRef<THREE.Group>(null!);
  const milk = useRef<THREE.Group>(null!);
  const a = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const on = house.act === 'stool' && !!seat;
    cookie.current.visible = milk.current.visible = on;
    if (!on || !seat) return;
    if (handsActive()) heroHands.R!.getWorldPosition(a);
    else a.set(player.position.x, player.position.y + 0.8, player.position.z);
    cookie.current.position.copy(a);
    cookie.current.rotation.set(Math.PI / 2, 0, player.facing);
    const m = toWorld(seat.x - 0.22, seat.z - 0.62);
    milk.current.position.set(m.x, HOME_Y + F1 + 0.95, m.z);
  });
  return (
    <>
      <group ref={cookie} visible={false}>
        <mesh>
          <cylinderGeometry args={[0.05, 0.05, 0.014, 14]} />
          <meshStandardMaterial color="#d9a066" roughness={0.8} />
        </mesh>
        {[
          [0.02, 0.01],
          [-0.018, 0.015],
          [0.0, -0.022],
        ].map(([x, z], i) => (
          <mesh key={i} position={[x, 0.009, z]}>
            <sphereGeometry args={[0.008, 6, 4]} />
            <meshStandardMaterial color="#5a3018" />
          </mesh>
        ))}
      </group>
      <group ref={milk} visible={false}>
        <mesh position={[0, 0.07, 0]}>
          <cylinderGeometry args={[0.045, 0.04, 0.14, 14]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.55} roughness={0.05} />
        </mesh>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.04, 0.036, 0.1, 14]} />
          <meshStandardMaterial color="#fffaf0" roughness={0.4} />
        </mesh>
        <mesh position={[0.12, 0.008, 0.02]}>
          <cylinderGeometry args={[0.1, 0.09, 0.016, 18]} />
          <meshStandardMaterial color="#ff8fb1" roughness={0.5} />
        </mesh>
        {[0, 1].map((k) => (
          <mesh key={k} position={[0.1 + k * 0.05, 0.022, 0.01 + k * 0.03]}>
            <cylinderGeometry args={[0.045, 0.045, 0.012, 14]} />
            <meshStandardMaterial color="#d9a066" roughness={0.8} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** the marshmallow on its stick in her hand at the hearth, browning as it toasts */
function MarshStick() {
  const ref = useRef<THREE.Group>(null!);
  const puff = useRef<THREE.Mesh>(null!);
  const mat = useRef<THREE.MeshStandardMaterial>(null!);
  const v = useMemo(() => ({ a: new THREE.Vector3(), c0: new THREE.Color('#fffaf0'), c1: new THREE.Color('#d9963d') }), []);
  useFrame(() => {
    const on = house.act === 'marsh';
    ref.current.visible = on;
    if (!on) return;
    if (handsActive()) heroHands.R!.getWorldPosition(v.a);
    else v.a.set(player.position.x, player.position.y + 0.6, player.position.z);
    ref.current.position.copy(v.a);
    const nib = house.toast < 0 || (house.t % 6.4) > 5;
    if (nib) ref.current.lookAt(player.position.x, v.a.y + 0.6, player.position.z);
    else {
      const f = toWorld(FIREPLACE.x + 0.35, FIREPLACE.z);
      ref.current.lookAt(f.x, HOME_Y + F1 + 0.35, f.z);
    }
    puff.current.visible = house.toast >= 0;
    mat.current.color.copy(v.c0).lerp(v.c1, Math.max(0, house.toast));
  });
  return (
    <group ref={ref} visible={false}>
      <mesh position={[0, 0, 0.32]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.008, 0.01, 0.7, 6]} />
        <meshStandardMaterial color="#9a6a3f" roughness={0.9} />
      </mesh>
      <mesh ref={puff} position={[0, 0, 0.66]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.058, 0.058, 0.085, 12]} />
        <meshStandardMaterial ref={mat} color="#fffaf0" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** the pancake in the pan (browning, flipping), the spatula in her hand and the stack on the plate */
function Pancakes() {
  const cake = useRef<THREE.Group>(null!);
  const spat = useRef<THREE.Group>(null!);
  const stack = useRef<THREE.Group>(null!);
  const top = useRef<THREE.Group>(null!);
  const mats = useMemo(() => {
    const m = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 });
    return [m('#e9c98a'), m('#f6e7b8'), m('#f6e7b8')];
  }, []);
  const v = useMemo(() => ({ a: new THREE.Vector3(), raw: new THREE.Color('#f6e7b8'), gold: new THREE.Color('#c97a2a') }), []);
  useEffect(() => {
    const pl = toWorld(PLATE.x, PLATE.z);
    stack.current.position.set(pl.x, HOME_Y + F1 + 0.96, pl.z);
  }, []);
  useFrame(() => {
    const c = house.cook;
    const cooking = house.act === 'cook';
    const stirring = house.act === 'bake' && (house.bake.stage === 'mix' || house.bake.stage === 'deco');
    // the stack on the plate (stays there while she is home)
    stack.current.children.forEach((m, i) => {
      if (m.userData.cake) m.visible = i < c.stack;
    });
    top.current.visible = c.stack > 0;
    top.current.position.y = 0.025 + c.stack * 0.032;
    // the pancake in the pan
    const inPan = cooking && c.stage !== 'empty';
    cake.current.visible = inPan;
    if (inPan) {
      const p = toWorld(HOB.x, HOB.z - 0.63);
      let lift = 0;
      let rot = c.stage === 'side1' ? 0 : Math.PI;
      if (c.stage === 'flip') {
        const u = Math.min(1, (house.t - c.flipAt) / FLIP);
        lift = Math.sin(u * Math.PI) * 0.32;
        rot = u * Math.PI;
      }
      cake.current.position.set(p.x, HOME_Y + F1 + 1.045 + lift, p.z);
      cake.current.rotation.set(rot, 0, 0);
      // grows from a puddle of batter to a round pancake
      const k = c.stage === 'side1' ? Math.min(1, 0.55 + c.k1 * 2.5) : 1;
      cake.current.scale.set(k, 1, k);
      mats[2].color.copy(v.raw).lerp(v.gold, c.k1);
      mats[1].color.copy(v.raw).lerp(v.gold, c.k2);
      mats[0].color.copy(v.raw).lerp(v.gold, Math.max(c.k1, c.k2) * 0.6);
    }
    // the spatula in her right hand, its blade toward the pan
    spat.current.visible = cooking || stirring;
    if (cooking || stirring) {
      if (handsActive()) heroHands.R!.getWorldPosition(v.a);
      else v.a.set(player.position.x, player.position.y + 0.9, player.position.z);
      spat.current.position.copy(v.a);
      const p = cooking ? toWorld(HOB.x, HOB.z - 0.63) : toWorld(BOWL.x, BOWL.z);
      spat.current.lookAt(p.x, HOME_Y + F1 + 1.04, p.z);
    }
  });
  return (
    <>
      <group ref={cake} visible={false}>
        <mesh material={mats}>
          <cylinderGeometry args={[0.13, 0.13, 0.025, 20]} />
        </mesh>
      </group>
      <group ref={spat} visible={false}>
        <mesh position={[0, 0, 0.1]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.009, 0.011, 0.22, 6]} />
          <meshStandardMaterial color="#ff8fb1" roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.01, 0.25]}>
          <boxGeometry args={[0.09, 0.008, 0.1]} />
          <meshStandardMaterial color="#cfd8e0" roughness={0.3} metalness={0.4} />
        </mesh>
      </group>
      <group ref={stack}>
        <mesh position={[0, 0.006, 0]}>
          <cylinderGeometry args={[0.2, 0.17, 0.014, 22]} />
          <meshStandardMaterial color="#ffffff" roughness={0.35} />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} userData={{ cake: true }} position={[Math.sin(i * 2.3) * 0.008, 0.027 + i * 0.032, Math.cos(i * 1.7) * 0.008]} visible={false}>
            <cylinderGeometry args={[0.13, 0.13, 0.03, 20]} />
            <meshStandardMaterial color="#d9963d" roughness={0.75} />
          </mesh>
        ))}
        <group ref={top} visible={false}>
          {/* butter, a honey drizzle and strawberries */}
          <mesh position={[0, 0.015, 0]}>
            <boxGeometry args={[0.05, 0.022, 0.05]} />
            <meshStandardMaterial color="#fff1a8" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.001, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.006, 18]} />
            <meshStandardMaterial color="#e0942a" roughness={0.15} transparent opacity={0.85} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <mesh key={i} position={[Math.cos(i * 2.1 + 0.5) * 0.08, 0.02, Math.sin(i * 2.1 + 0.5) * 0.08]} scale={[1, 1.25, 1]}>
              <sphereGeometry args={[0.022, 10, 8]} />
              <meshStandardMaterial color="#ff4d6d" roughness={0.4} />
            </mesh>
          ))}
        </group>
      </group>
    </>
  );
}

/** where the mixing bowl / the cake stand on the counter, by the oven */
const BOWL = { x: OVEN.x, z: -6.45 };
/** the blender on the counter and the glass beside it */
const JAR = { x: BLENDER.x, z: -6.5 };
const GLASS = { x: BLENDER.x + 0.26, z: -6.4 };
const mixColor = (fr: number[]) => {
  const c = new THREE.Color(0, 0, 0);
  const t = new THREE.Color();
  fr.forEach((f) => c.add(t.set(FRUIT_COLORS[f]).multiplyScalar(1 / Math.max(1, fr.length))));
  return c;
};

/**
 * A finished dish, drawn the same wherever it is (on the counter, on her tray, on the table): a plate
 * of pancakes, the chocolate cake (`deco` 0-3: cream, strawberries, candle) or a glass of juice.
 * `get` is read every frame.
 */
function DishModel({ get }: { get: () => { kind: Dish | null; deco?: number; color?: THREE.Color; fill?: number } }) {
  const pan = useRef<THREE.Group>(null!);
  const cake = useRef<THREE.Group>(null!);
  const cream = useRef<THREE.Group>(null!);
  const berries = useRef<THREE.Group>(null!);
  const candle = useRef<THREE.Group>(null!);
  const flame = useRef<THREE.Mesh>(null!);
  const glass = useRef<THREE.Group>(null!);
  const liquid = useRef<THREE.Mesh>(null!);
  const liqMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8fb1', roughness: 0.3 }), []);
  useFrame(({ clock }) => {
    const d = get();
    pan.current.visible = d.kind === 'pancake';
    cake.current.visible = d.kind === 'cake';
    glass.current.visible = d.kind === 'juice';
    if (d.kind === 'cake') {
      const k = d.deco ?? 3;
      cream.current.visible = k >= 1;
      berries.current.visible = k >= 2;
      candle.current.visible = k >= 3;
      flame.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 18) * 0.15);
    }
    if (d.kind === 'juice') {
      const f = Math.max(0.02, d.fill ?? 1);
      liquid.current.scale.y = f;
      liquid.current.position.y = 0.012 + 0.075 * f;
      if (d.color) liqMat.color.copy(d.color);
    }
  });
  return (
    <>
      <group ref={pan} visible={false}>
        <mesh position={[0, 0.006, 0]}>
          <cylinderGeometry args={[0.2, 0.17, 0.014, 22]} />
          <meshStandardMaterial color="#ffffff" roughness={0.35} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[Math.sin(i * 2.3) * 0.008, 0.027 + i * 0.032, 0]}>
            <cylinderGeometry args={[0.13, 0.13, 0.03, 20]} />
            <meshStandardMaterial color="#d9963d" roughness={0.75} />
          </mesh>
        ))}
        <mesh position={[0, 0.115, 0]}>
          <boxGeometry args={[0.05, 0.022, 0.05]} />
          <meshStandardMaterial color="#fff1a8" />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[Math.cos(i * 2.1 + 0.5) * 0.08, 0.12, Math.sin(i * 2.1 + 0.5) * 0.08]} scale={[1, 1.25, 1]}>
            <sphereGeometry args={[0.022, 10, 8]} />
            <meshStandardMaterial color="#ff4d6d" roughness={0.4} />
          </mesh>
        ))}
      </group>
      <group ref={cake} visible={false}>
        <mesh position={[0, 0.008, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.016, 24]} />
          <meshStandardMaterial color="#ffffff" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.085, 0]}>
          <cylinderGeometry args={[0.15, 0.15, 0.14, 24]} />
          <meshStandardMaterial color="#6b3a1f" roughness={0.8} />
        </mesh>
        <group ref={cream}>
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.155, 0.155, 0.02, 24]} />
            <meshStandardMaterial color="#ffd6e6" roughness={0.5} />
          </mesh>
          {Array.from({ length: 10 }, (_, i) => (
            <mesh key={i} position={[Math.cos((i / 10) * Math.PI * 2) * 0.13, 0.17, Math.sin((i / 10) * Math.PI * 2) * 0.13]}>
              <sphereGeometry args={[0.022, 8, 6]} />
              <meshStandardMaterial color="#fff0f6" roughness={0.5} />
            </mesh>
          ))}
        </group>
        <group ref={berries}>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[Math.cos((i / 5) * Math.PI * 2 + 0.3) * 0.075, 0.19, Math.sin((i / 5) * Math.PI * 2 + 0.3) * 0.075]} scale={[1, 1.25, 1]}>
              <sphereGeometry args={[0.024, 10, 8]} />
              <meshStandardMaterial color="#ff4d6d" roughness={0.4} />
            </mesh>
          ))}
        </group>
        <group ref={candle}>
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.09, 8]} />
            <meshStandardMaterial color="#7cc8f2" />
          </mesh>
          <mesh ref={flame} position={[0, 0.28, 0]} scale={[1, 1.6, 1]}>
            <sphereGeometry args={[0.014, 8, 6]} />
            <meshBasicMaterial color="#ffcf4d" />
          </mesh>
        </group>
      </group>
      <group ref={glass} visible={false}>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.05, 0.042, 0.18, 14, 1, true]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.35} roughness={0.05} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={liquid} material={liqMat} position={[0, 0.087, 0]}>
          <cylinderGeometry args={[0.046, 0.04, 0.15, 14]} />
        </mesh>
        <mesh position={[0.018, 0.17, 0]} rotation-z={-0.2}>
          <cylinderGeometry args={[0.007, 0.007, 0.2, 6]} />
          <meshStandardMaterial color="#ff6b9a" />
        </mesh>
        <mesh position={[-0.045, 0.17, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.02, 0.008, 6, 12, Math.PI]} />
          <meshStandardMaterial color="#ffb347" />
        </mesh>
      </group>
    </>
  );
}

/** the kitchen bits for the cake and the juice, the dish on her tray, and the dishes on the table */
function KitchenProps() {
  const bowl = useRef<THREE.Group>(null!);
  const batter = useRef<THREE.Mesh>(null!);
  const glow = useRef<THREE.MeshBasicMaterial>(null!);
  const glowMesh = useRef<THREE.Mesh>(null!);
  const cakeAt = useRef<THREE.Group>(null!);
  const blender = useRef<THREE.Group>(null!);
  const fruits = useRef<THREE.Group>(null!);
  const jarLiquid = useRef<THREE.Mesh>(null!);
  const glassAt = useRef<THREE.Group>(null!);
  const tray = useRef<THREE.Group>(null!);
  const spots = useRef<THREE.Group[]>([]);
  const jarMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8fb1', roughness: 0.3 }), []);
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), col: new THREE.Color('#ff8fb1') }), []);
  const juiceCol = () => (house.juice.fruits.length ? mixColor(house.juice.fruits) : v.col);
  useEffect(() => {
    const place = (o: THREE.Object3D, lx: number, lz: number, y: number) => {
      const w = toWorld(lx, lz);
      o.position.set(w.x, HOME_Y + y, w.z);
      o.rotation.y = HOME.rot;
    };
    place(bowl.current, BOWL.x, BOWL.z, F1 + 0.96);
    place(cakeAt.current, BOWL.x, BOWL.z, F1 + 0.96);
    place(blender.current, JAR.x, JAR.z, F1 + 0.96);
    blender.current.scale.setScalar(1.45);
    place(glassAt.current, GLASS.x, GLASS.z, F1 + 0.96);
    place(glowMesh.current, OVEN.x, -6.6 + 0.41, F1 + 0.38);
    (['pancake', 'cake', 'juice'] as Dish[]).forEach((d, i) => place(spots.current[i], DINING.x + TABLE_SPOT[d][0], DINING.z + TABLE_SPOT[d][1], F1 + 0.79));
  }, []);
  useFrame(({ clock }) => {
    const b = house.bake;
    const baking = house.act === 'bake';
    bowl.current.visible = baking && (b.stage === 'mix' || b.stage === 'ready');
    batter.current.rotation.y = b.stir * 1.3 + (b.stage === 'mix' ? clock.elapsedTime * 0.5 : 0);
    const hot = baking && b.stage === "baking" ? 0.85 + Math.sin(clock.elapsedTime * 6) * 0.1 : baking && b.stage === "baked" ? 0.45 : 0;
    glow.current.opacity += (hot - glow.current.opacity) * 0.1;
    glowMesh.current.visible = glow.current.opacity > 0.01;
    cakeAt.current.visible = baking && (b.stage === 'baked' || b.stage === 'deco');
    // the blender: fruits drop in, whizz round as it blends, then a jug of juice that pours into the glass
    const j = house.juice;
    const juicing = house.act === 'juice';
    fruits.current.children.forEach((m, i) => {
      const on = juicing && i < j.fruits.length && (j.stage === 'fruit' || (j.stage === 'blend' && (j.t0 === 0 || house.t - j.t0 < 0.8)));
      m.visible = on;
      if (on) {
        ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set(FRUIT_COLORS[j.fruits[i]]);
        const spin = j.stage === 'blend' && j.t0 > 0 ? (house.t - j.t0) * 14 : 0;
        m.position.set(Math.cos(i * 2.1 + spin) * 0.03, 0.12 + i * 0.05, Math.sin(i * 2.1 + spin) * 0.03);
      }
    });
    const blending = juicing && j.stage === 'blend' && j.t0 > 0;
    const level = !juicing ? 0 : j.stage === 'pour' ? 1 : j.stage === 'poured' ? Math.max(0, 1 - (house.t - j.t0)) : blending ? Math.min(1, (house.t - j.t0) / BLEND_TIME) : 0;
    jarLiquid.current.visible = level > 0.02;
    jarLiquid.current.scale.y = Math.max(0.02, level);
    jarLiquid.current.position.y = 0.09 + 0.1 * level;
    jarLiquid.current.rotation.y = clock.elapsedTime * (blending ? 20 : 0);
    jarMat.color.copy(juiceCol());
    blender.current.rotation.z = blending ? Math.sin(clock.elapsedTime * 60) * 0.02 : 0;
    glassAt.current.visible = juicing && (j.stage === 'pour' || j.stage === 'poured');
    // the tray in her hands
    const carrying = !!house.dish && player.carry;
    tray.current.visible = carrying;
    if (carrying) {
      if (handsActive()) {
        heroHands.L!.getWorldPosition(v.a);
        heroHands.R!.getWorldPosition(v.b);
        v.a.add(v.b).multiplyScalar(0.5);
      } else v.a.set(player.position.x + Math.sin(player.facing) * 0.3, player.position.y + 0.7, player.position.z + Math.cos(player.facing) * 0.3);
      tray.current.position.set(v.a.x + Math.sin(player.facing) * 0.08, v.a.y - 0.02, v.a.z + Math.cos(player.facing) * 0.08);
      tray.current.rotation.set(0, player.facing, 0);
    }
    (['pancake', 'cake', 'juice'] as Dish[]).forEach((d, i) => (spots.current[i].visible = house.table.includes(d)));
  });
  return (
    <>
      <group ref={bowl} visible={false}>
        <mesh position={[0, 0.07, 0]}>
          <sphereGeometry args={[0.15, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <meshStandardMaterial color="#9be3f8" roughness={0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={batter} position={[0, 0.045, 0]}>
          <cylinderGeometry args={[0.125, 0.125, 0.01, 18]} />
          <meshStandardMaterial color="#7a4a2a" roughness={0.5} />
        </mesh>
      </group>
      <mesh ref={glowMesh} visible={false}>
        <planeGeometry args={[0.58, 0.34]} />
        <meshBasicMaterial ref={glow} color="#ffbf5e" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <group ref={cakeAt} visible={false}>
        <DishModel get={() => ({ kind: 'cake', deco: house.bake.stage === 'deco' ? house.bake.deco : 0 })} />
      </group>
      <group ref={blender}>
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[0.16, 0.08, 0.16]} />
          <meshStandardMaterial color="#ff8fb1" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.06, 0.082]}>
          <cylinderGeometry args={[0.015, 0.015, 0.01, 10]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
        <mesh position={[0, 0.21, 0]}>
          <cylinderGeometry args={[0.08, 0.065, 0.26, 14, 1, true]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.3} roughness={0.05} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.345, 0]}>
          <cylinderGeometry args={[0.083, 0.083, 0.02, 14]} />
          <meshStandardMaterial color="#ff6b9a" />
        </mesh>
        <mesh ref={jarLiquid} material={jarMat} visible={false}>
          <cylinderGeometry args={[0.072, 0.064, 0.2, 14]} />
        </mesh>
        <group ref={fruits}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} visible={false}>
              <sphereGeometry args={[0.035, 10, 8]} />
              <meshStandardMaterial color="#ff4d6d" roughness={0.4} />
            </mesh>
          ))}
        </group>
      </group>
      <group ref={glassAt} visible={false}>
        <DishModel get={() => ({ kind: 'juice', color: juiceCol(), fill: house.juice.stage === 'poured' ? Math.min(1, house.t - house.juice.t0) : 0 })} />
      </group>
      <group ref={tray} visible={false}>
        <mesh position={[0, -0.01, 0]}>
          <boxGeometry args={[0.46, 0.02, 0.32]} />
          <meshStandardMaterial color="#e8c39a" roughness={0.6} />
        </mesh>
        <DishModel get={() => ({ kind: house.dish, deco: 3, color: juiceCol(), fill: 1 })} />
      </group>
      {(['pancake', 'cake', 'juice'] as Dish[]).map((d, i) => (
        <group key={d} ref={(o) => void (o && (spots.current[i] = o))} visible={false}>
          <DishModel get={() => ({ kind: d, deco: 3, color: juiceCol(), fill: 1 })} />
        </group>
      ))}
    </>
  );
}

/** "Zzz" over the bed while she sleeps */
function Zzz() {
  const ref = useRef<THREE.Group>(null!);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.font = 'bold 52px sans-serif';
    x.textAlign = 'center';
    x.fillText('z', 32, 48);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const mats = useMemo(() => [0, 1, 2].map(() => new THREE.SpriteMaterial({ map: tex, color: '#cfe4ff', transparent: true, depthWrite: false })), [tex]);
  useFrame(({ clock }) => {
    const on = house.act === 'bed' && house.t > 1;
    ref.current.visible = on;
    if (!on) return;
    const w = toWorld(BED.x, BED.z - 0.8);
    ref.current.position.set(w.x, HOME_Y + F2 + 1.1, w.z);
    ref.current.children.forEach((s, i) => {
      const k = (clock.elapsedTime * 0.45 + i / 3) % 1;
      s.position.set(Math.sin(k * 6) * 0.2 + k * 0.4, k * 1.2, 0);
      s.scale.setScalar(0.22 + k * 0.32);
      ((s as THREE.Sprite).material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI);
    });
  });
  return (
    <group ref={ref} visible={false}>
      {mats.map((m, i) => (
        <sprite key={i} material={m} />
      ))}
    </group>
  );
}

export function HouseLife() {
  useEffect(() => {
    const onFloor = (f: 1 | 2) => () => !house.act && !house.dish && !player.ride && floorOf(player.position.y) === f && player.position.y - HOME_Y < 6.5;
    const offs = [
      ...SEATS.map((s) => {
        const p = near(s.px, s.pz, s.floor);
        return registerInteractable({
          id: `home-${s.id}`,
          x: p.x,
          z: p.z,
          radius: s.kind === 'bench' || s.kind === 'bed' || s.kind === 'tub' ? 1.4 : 1.0,
          approach: 0.6,
          label: () => tr().home[s.kind],
          verb: 'touch',
          enabled: onFloor(s.floor),
          onInteract: () => sitDown(s),
        });
      }),
      (() => {
        const p = near(FIREPLACE.x + 1.05, FIREPLACE.z - 1.25, 1);
        return registerInteractable({
          id: 'home-fire',
          x: p.x,
          z: p.z,
          radius: 1.0,
          approach: 0.5,
          label: () => (house.fire ? tr().home.fireOff : tr().home.fireOn),
          verb: 'touch',
          enabled: onFloor(1),
          onInteract: () => {
            const on = !house.fire;
            setFire(on);
            toast('🔥', on ? tr().home.fireLit : tr().home.fireOut, on ? '✨' : '💨', 1800);
          },
        });
      })(),
      (() => {
        // carrying a dish: set it out on the dining table (from anywhere round it)
        const p = near(DINING.x, DINING.z, 1);
        return registerInteractable({
          id: 'home-serve',
          x: p.x,
          z: p.z,
          radius: 2.1,
          approach: 2.1,
          label: () => tr().home.serve,
          verb: 'touch',
          enabled: () => !!house.dish && !house.act && floorOf(player.position.y) === 1,
          onInteract: serveDish,
        });
      })(),
      (() => {
        const p = near(TV.px, TV.pz, 1);
        return registerInteractable({
          id: 'home-tv',
          x: p.x,
          z: p.z,
          radius: 1.3,
          approach: 0.6,
          label: () => (house.tv ? tr().home.tvOff : tr().home.tvOn),
          verb: 'touch',
          enabled: onFloor(1),
          onInteract: () => {
            house.tv = !house.tv;
            audio.sfx(house.tv ? 'magic' : 'tap', { volume: 0.6, pitch: 1.3 });
            if (house.tv) toast('📺', tr().home.tvStart, '🐰', 2200);
          },
        });
      })(),
      (() => {
        const p = near(WARDROBE.px, WARDROBE.pz, 2);
        const next = () => OUTFITS[(OUTFITS.findIndex((o) => o.id === currentOutfit()) + 1) % OUTFITS.length];
        return registerInteractable({
          id: 'home-wardrobe',
          x: p.x,
          z: p.z,
          radius: 1.4,
          approach: 0.6,
          label: () => tr().home.wardrobe(`${next().icon} ${tr().home.outfit[next().id]}`),
          verb: 'open',
          enabled: onFloor(2),
          onInteract: () => {
            const o = next();
            wearOutfit(o.id);
            audio.sfx('star', { pitch: 1.3 });
            spawnBurst(player.position.x, player.position.y + 0.9, player.position.z, o.id === 'kimono' ? '#ff8fb8' : o.id === 'piyama' ? '#8fb6ff' : '#ffd34d', 18, { speed: 1.6, up: 1.4, life: 0.8 });
            toast(o.icon, tr().home.dressed(tr().home.outfit[o.id]), '✨', 2200);
          },
        });
      })(),
      ...PAINT_SPOTS.map((s) => {
        const floor = s.y > 1 ? 2 : 1;
        const p = near(s.x, s.z, floor as 1 | 2);
        return registerInteractable({
          id: `home-paint-${s.room}`,
          x: p.x,
          z: p.z,
          radius: 1.2,
          approach: 0.6,
          label: () => tr().home.paint,
          verb: 'touch',
          enabled: onFloor(floor as 1 | 2),
          onInteract: () => {
            const walls = { ...DEFAULT_WALLS, ...g().save.home?.walls };
            const i = WALL_COLORS.indexOf(walls[s.room]);
            walls[s.room] = WALL_COLORS[(i + 1) % WALL_COLORS.length];
            saveHome({ walls });
            audio.sfx('pop', { pitch: 1.4 });
            spawnBurst(p.x, player.position.y + 1.2, p.z, walls[s.room], 16, { speed: 1.4, up: 1.6, life: 0.8 });
            toast('🎨', tr().home.painted, '🖌️', 1600);
          },
        });
      }),
      (() => {
        const p = near(SHEET_BASKET.px, SHEET_BASKET.pz, 2);
        return registerInteractable({
          id: 'home-sheet',
          x: p.x,
          z: p.z,
          radius: 0.9,
          approach: 0.5,
          label: () => tr().home.sheet,
          verb: 'touch',
          enabled: onFloor(2),
          onInteract: () => {
            const cur = g().save.home?.sheet ?? SHEET_COLORS[0];
            const next = SHEET_COLORS[(SHEET_COLORS.indexOf(cur) + 1) % SHEET_COLORS.length];
            saveHome({ sheet: next });
            audio.sfx('pop', { pitch: 1.2 });
            toast('🛏️', tr().home.sheetDone, '✨', 1600);
          },
        });
      })(),
    ];
    (window as unknown as { __anettHouse: unknown }).__anettHouse = { house, SEATS, sitDown, standUp, cookPress, bakePress, juicePress, serveDish, wearOutfit, toWorld, toLocal, HOME, HOME_Y };
    return () => {
      offs.forEach((o) => o());
      if (house.act) {
        seat = null;
        house.act = null;
        house.shower = false;
        player.ride = null;
        rideAction.current = null;
      }
      house.tv = false;
      house.fire = false;
      house.cook.stack = 0;
      house.cook.stage = 'empty';
      house.dish = null;
      house.table.length = 0;
      player.carry = false;
    };
  }, []);

  const st = useRef({ welcomed: false });
  useFrame((_, raw) => {
    const gs = g();
    // first visit: a little welcome
    if (!st.current.welcomed) {
      const l = toLocal(player.position.x, player.position.z);
      if (Math.abs(l.x) < YARD.x1 && l.z > YARD.z0 && l.z < FENCE_Z) {
        st.current.welcomed = true;
        if (!gs.save.home?.visited) {
          saveHome({ visited: true });
          toast('🏡', tr().home.welcome, '💖', 5200);
          audio.sfx('star', { pitch: 1.1 });
        }
      }
    }
    if (!house.act || !seat) return;
    if (gs.paused || gs.screen !== 'playing') return;
    const dt = Math.min(raw, 1 / 20);
    house.t += dt;
    // pushing the stick gets her up (after a moment, so the press that sat her down does not)
    if (house.wantUp || (house.t > 0.8 && Math.hypot(input.move.x, input.move.y) > 0.5 && !gs.dialogue)) {
      standUp();
      return;
    }
    const w = toWorld(seat.x, seat.z);
    const pose = seat.kind === 'bed' ? 'sleep' : seat.kind === 'shower' ? 'shower' : seat.kind === 'brush' ? 'brush' : seat.kind === 'comb' ? 'comb' : seat.kind === 'piano' ? 'piano' : seat.kind === 'stool' ? 'snack' : seat.kind === 'fireside' ? 'warm' : seat.kind === 'marsh' ? 'roast' : seat.kind === 'cook' || seat.kind === 'bake' || seat.kind === 'juice' ? 'cook' : seat.kind === 'tub' ? 'bathe' : seat.kind === 'sofa' && house.tv ? 'watch' : 'sitChair';
    player.ride = { x: w.x, y: HOME_Y + seat.y, z: w.z, facing: toWorldHeading(seat.facing), pose, phase: seat.kind === 'brush' || seat.kind === 'comb' ? house.t : seat.kind === 'piano' ? (house.piano.mode === 'listen' ? pianoPhase(house.t) : house.piano.hits + Math.min(0.99, (house.t - house.piano.hitAt) / BEAT)) : seat.kind === 'marsh' ? marshPhase(house.t) : seat.kind === 'cook' ? (house.cook.stage === 'flip' ? (house.t - house.cook.flipAt) / FLIP : 0) : seat.kind === 'bake' ? (house.bake.stage === 'mix' && house.bake.stir > 0 ? Math.min(1, (house.t - house.bake.t0) / 0.6) : 0) : seat.kind === 'juice' ? (house.juice.stage === 'poured' ? Math.min(0.99, house.t - house.juice.t0) : 0) : undefined, tilt: seat.kind === 'bed' ? -Math.PI / 2 : undefined };
    if (seat.kind === 'shower' && Math.random() < dt * 4) spawnBurst(w.x, HOME_Y + seat.y + 1.5, w.z, '#ffffff', 2, { speed: 0.5, up: 0.6, life: 0.6 });
    if (seat.kind === 'brush' || seat.kind === 'comb') {
      // keep the view over her shoulder so her reflection stays in the mirror (unless the player looks round)
      if (performance.now() - input.lastLookTime > 1500) {
        const want = toWorldHeading(seat.facing) + Math.PI - 0.45;
        const d = Math.atan2(Math.sin(want - cameraState.yaw), Math.cos(want - cameraState.yaw));
        cameraState.yaw += d * Math.min(1, dt * 3);
        cameraState.pitch += (0.26 - cameraState.pitch) * Math.min(1, dt * 3);
      }
    }
    if (seat.kind === 'piano') {
      const pp = house.piano;
      const noteFx = (semi: number, i: number) => {
        const k = toWorld(PIANO.x + 0.3, PIANO.z + (Math.max(-2, semi) - 4) * 0.06);
        spawnBurst(k.x, HOME_Y + F1 + 1.25, k.z, ['#ff8fb1', '#ffd34d', '#7cc8f2', '#c3a6ff'][i % 4], 2, { speed: 0.35, up: 0.9, life: 1.1 });
      };
      if (pp.mode === 'listen') {
        // the tune plays itself: a note on each new step, and music notes floating up off the piano
        // a new song (or the same one from the top) starts on its first note
        if (pp.song !== lastSong) lastNote = -1;
        lastSong = pp.song;
        const n = tuneAt(house.t);
        const id = n.rest ? -2 : n.i;
        if (id !== lastNote) {
          lastNote = id;
          const notes = song().notes;
          pp.lit = n.rest ? null : notes[n.i][0];
          pp.litAt = performance.now();
          if (!n.rest) {
            audio.sfx('note', { pitch: Math.pow(2, notes[n.i][0] / 12), volume: 0.8 });
            noteFx(notes[n.i][0], n.i);
          }
        }
      } else {
        // the panel played these (it makes the sound): her hands follow and the notes float up
        lastNote = -1;
        while (pp.queue.length) {
          const semi = pp.queue.shift()!;
          pp.hits++;
          pp.hitAt = house.t;
          noteFx(semi, pp.hits);
        }
      }
    }
    if (seat.kind === 'marsh') {
      const c = house.t % MARSH_CYCLE;
      const prev = (house.t - dt) % MARSH_CYCLE;
      house.toast = c >= 5.5 ? -1 : Math.min(1, c / 5);
      const tip = toWorld(FIREPLACE.x + 0.45, FIREPLACE.z + 0.35);
      if (c < 5 && Math.random() < dt * 2.5) spawnBurst(tip.x, HOME_Y + F1 + 0.5, tip.z, '#ffb347', 1, { speed: 0.25, up: 0.8, life: 0.6 });
      if (c >= 5.5 && prev < 5.5) {
        const n = (g().save.marshmallows ?? 0) + 1;
        const sv = { ...g().save, marshmallows: n };
        writeSave(sv);
        useGame.setState({ save: sv });
        audio.sfx('star', { pitch: 1.25 });
        spawnBurst(w.x, HOME_Y + seat.y + 0.9, w.z, '#ffe6a8', 12, { speed: 0.9, up: 1.0, life: 0.7 });
        toast('🍡', tr().home.marshDone(n), '😋', 2400);
      }
    }
    if (seat.kind === 'bake') {
      const b = house.bake;
      if (b.stage === 'baking') {
        const o = toWorld(OVEN.x, OVEN.z - 0.4);
        if (Math.random() < dt * 2) spawnBurst(o.x, HOME_Y + F1 + 0.75, o.z, '#ffe6b0', 1, { speed: 0.2, up: 0.5, life: 0.6 });
        if (house.t - b.t0 > BAKE_TIME) {
          b.stage = 'baked';
          toast('🎂', tr().home.bakeReady, '✨', 2400);
          audio.sfx('magic', { volume: 0.5, pitch: 1.6 });
        }
      }
    }
    if (seat.kind === 'juice') {
      const j = house.juice;
      if (j.stage === 'blend' && j.t0 > 0) {
        if (Math.random() < dt * 6) audio.sfx('tap', { volume: 0.15, pitch: 0.5 + Math.random() * 0.2 });
        if (house.t - j.t0 > BLEND_TIME) {
          j.stage = 'pour';
          audio.sfx('pop', { pitch: 1.5 });
        }
      } else if (j.stage === 'poured' && house.t - j.t0 > 1.1) {
        pickUp('juice');
        return;
      }
    }
    if (seat.kind === 'cook') {
      const c = house.cook;
      const pan = toWorld(HOB.x, HOB.z - 0.63);
      if (c.stage === 'side1') {
        const was = c.k1;
        c.k1 = Math.min(1, c.k1 + dt / 3.2);
        if (was < 1 && c.k1 >= 1) {
          toast('🍳', tr().home.cookReady, '✨', 2200);
          audio.sfx('magic', { volume: 0.4, pitch: 1.5 });
        }
      } else if (c.stage === 'flip' && house.t - c.flipAt > FLIP) {
        c.stage = 'side2';
        audio.sfx('splash', { volume: 0.25, pitch: 2 });
      } else if (c.stage === 'side2') {
        const was = c.k2;
        c.k2 = Math.min(1, c.k2 + dt / 2.6);
        if (was < 1 && c.k2 >= 1) audio.sfx('magic', { volume: 0.4, pitch: 1.7 });
      }
      // sizzle: a little steam off the pan while it cooks
      if ((c.stage === 'side1' || c.stage === 'side2') && Math.random() < dt * 4) spawnBurst(pan.x + (Math.random() - 0.5) * 0.2, HOME_Y + F1 + 1.08, pan.z + (Math.random() - 0.5) * 0.2, '#ffffff', 1, { speed: 0.15, up: 0.6, life: 0.6 });
    }
    if (seat.kind === 'fireside' && house.fire && Math.random() < dt * 1.5) {
      const k = toWorld(FIREPLACE.x + 0.3, FIREPLACE.z);
      spawnBurst(k.x, HOME_Y + F1 + 0.5, k.z, '#ffb347', 1, { speed: 0.3, up: 0.9, life: 0.7 });
    }
    if (seat.kind === 'brush') {
      const fw = toWorldHeading(seat.facing);
      const mx = w.x + Math.sin(fw) * 0.12;
      const mz = w.z + Math.cos(fw) * 0.12;
      const my = HOME_Y + seat.y + 1.02;
      const st = brushStage(house.t);
      const prev = brushStage(house.t - dt);
      const crossed = (stage: string, u: number) => st.stage === stage && st.u >= u && (prev.stage !== stage || prev.u < u);
      // foam while she scrubs; glug-glug bubbles while she gargles; a splash in the basin when she spits
      if (st.stage === 'scrub' && Math.random() < dt * 5) spawnBurst(mx, my, mz, '#ffffff', 1, { speed: 0.25, up: 0.3, life: 0.5 });
      if (st.stage === 'rinse' && st.u > 0.28 && st.u < 0.55 && Math.random() < dt * 8) spawnBurst(mx, my + 0.05, mz, '#bfe8ff', 1, { speed: 0.2, up: 0.5, life: 0.45 });
      if (crossed('rinse', 0.28)) audio.sfx('splash', { volume: 0.25, pitch: 1.8 });
      if (crossed('rinse', 0.66)) {
        const b = toWorld(VANITY.x, VANITY.z + 0.04);
        spawnBurst(b.x, HOME_Y + F2 + 1.0, b.z, '#bfe8ff', 12, { speed: 0.9, up: 0.7, life: 0.5 });
        audio.sfx('splash', { volume: 0.4, pitch: 1.4 });
      }
      if (crossed('grin', 0.3)) spawnBurst(mx, my + 0.03, mz, '#fff7c2', 8, { speed: 0.8, up: 0.6, life: 0.6 });
    }
    if (seat.kind === 'comb') {
      // a sparkle down her hair at the end of each stroke, hearts when she twirls
      const c = house.t % 9;
      const k = (c % 1.6) / 1.6;
      const fw = toWorldHeading(seat.facing);
      if (c < 7.4 && k > 0.9 && Math.random() < dt * 6) spawnBurst(w.x - Math.cos(fw) * 0.18, HOME_Y + seat.y + 0.95, w.z + Math.sin(fw) * 0.18, '#fff7c2', 2, { speed: 0.4, up: 0.4, life: 0.5 });
      if (c > 7.9 && c - dt <= 7.9) spawnBurst(w.x, HOME_Y + seat.y + 1.3, w.z, '#ff8fb1', 10, { speed: 0.9, up: 0.9, life: 0.8 });
    }
    if (seat.kind === 'tub' && Math.random() < dt * 2) spawnBurst(w.x, HOME_Y + F2 + 0.6, w.z + 0.3, '#ffffff', 2, { speed: 0.4, up: 0.8, life: 0.8 });
  });
  return (
    <>
      <Zzz />
      <Toothbrush />
      <RinseCup />
      <Hairbrush />
      <Snack />
      <MarshStick />
      <Pancakes />
      <KitchenProps />
    </>
  );
}
