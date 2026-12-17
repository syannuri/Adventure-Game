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
import { BED, DEFAULT_WALLS, F2, FENCE_Z, YARD, HOME, HOME_Y, PAINT_SPOTS, SEATS, SHEET_BASKET, SHEET_COLORS, toLocal, VANITY, FIREPLACE, PIANO, F1, toWorld, toWorldHeading, TV, WALL_COLORS, WARDROBE, type Seat } from './houseLayout';
import { house } from './houseState';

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

/** the piano tune (a traditional twinkle-star melody): semitones above C5 and beats; one beat = 0.42 s */
const TUNE: [number, number][] = (() => {
  const a: [number, number][] = [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2], [5, 1], [5, 1], [4, 1], [4, 1], [2, 1], [2, 1], [0, 2]];
  const b: [number, number][] = [[7, 1], [7, 1], [5, 1], [5, 1], [4, 1], [4, 1], [2, 2]];
  return [...a, ...b, ...b, ...a, [-12, 2]];
})();
const BEAT = 0.42;
const TUNE_STARTS = TUNE.reduce<number[]>((acc, _n, i) => (acc.push(i ? acc[i - 1] + TUNE[i - 1][1] * BEAT : 0), acc), []);
const TUNE_LEN = TUNE_STARTS[TUNE.length - 1] + TUNE[TUNE.length - 1][1] * BEAT + 1.2;
/** which note is playing at time t of the tune (loops with a little rest): index + how far into it */
function tuneAt(t: number) {
  const c = t % TUNE_LEN;
  let i = TUNE.length - 1;
  while (i > 0 && TUNE_STARTS[i] > c) i--;
  const f = Math.min(1, (c - TUNE_STARTS[i]) / (TUNE[i][1] * BEAT));
  return { i, f, rest: c > TUNE_STARTS[TUNE.length - 1] + TUNE[TUNE.length - 1][1] * BEAT };
}
let lastNote = -1;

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
    toast('🎹', tr().home.pianoStart, '🎵', 3000);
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
  if (g().overlay === 'hair') g().setOverlay(null);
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
  } else if (s.kind === 'comb' && t > 2.5) {
    toast('💖', tr().home.combDone, '✨', 2600);
    spawnBurst(w.x, y + 1.25, w.z, '#ffd6e6', 18, { speed: 1.2, up: 1.2, life: 0.9 });
    audio.sfx('star', { pitch: 1.6 });
  }
  before = null;
}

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
  return n.rest ? TUNE.length + 0.9 : n.i + n.f;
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
    const onFloor = (f: 1 | 2) => () => !house.act && !player.ride && floorOf(player.position.y) === f && player.position.y - HOME_Y < 6.5;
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
    (window as unknown as { __anettHouse: unknown }).__anettHouse = { house, SEATS, sitDown, standUp, wearOutfit, toWorld, toLocal, HOME, HOME_Y };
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
    const pose = seat.kind === 'bed' ? 'sleep' : seat.kind === 'shower' ? 'shower' : seat.kind === 'brush' ? 'brush' : seat.kind === 'comb' ? 'comb' : seat.kind === 'piano' ? 'piano' : seat.kind === 'stool' ? 'snack' : seat.kind === 'fireside' ? 'warm' : seat.kind === 'tub' ? 'bathe' : seat.kind === 'sofa' && house.tv ? 'watch' : 'sitChair';
    player.ride = { x: w.x, y: HOME_Y + seat.y, z: w.z, facing: toWorldHeading(seat.facing), pose, phase: seat.kind === 'brush' || seat.kind === 'comb' ? house.t : seat.kind === 'piano' ? pianoPhase(house.t) : undefined, tilt: seat.kind === 'bed' ? -Math.PI / 2 : undefined };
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
      // the tune: a note on each new step, and music notes floating up off the piano
      const n = tuneAt(house.t);
      const id = n.rest ? -2 : n.i;
      if (id !== lastNote) {
        lastNote = id;
        if (!n.rest) {
          audio.sfx('note', { pitch: Math.pow(2, TUNE[n.i][0] / 12), volume: 0.8 });
          const k = toWorld(PIANO.x + 0.3, PIANO.z + (TUNE[n.i][0] - 4) * 0.06);
          spawnBurst(k.x, HOME_Y + F1 + 1.25, k.z, ['#ff8fb1', '#ffd34d', '#7cc8f2', '#c3a6ff'][n.i % 4], 2, { speed: 0.35, up: 0.9, life: 1.1 });
        }
      }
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
    </>
  );
}
