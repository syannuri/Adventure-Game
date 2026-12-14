/**
 * Anet's little magic jeep (World 1).
 *
 * It waits at the start of the dirt road beside the spawn point. Get in, push the joystick (or WASD)
 * where you want to go (camera-relative, like walking), and the jeep steers there; pull back to
 * reverse. The jump button honks the horn ("tin tin!"), which makes the forest friends cheer.
 * The road runs east through the hills to Happy Valley, where the festival is. Balloons float over
 * the road: drive through them to pop them (a little rally, never a failure).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { input } from '../../../systems/input';
import { getWorldPhysics, resolveCollisions } from '../../../systems/physics';
import { registerInteractable, rideAction } from '../interaction/interactions';
import { ROAD, JEEP_HOME, VALLEY, streamQuery, STREAM_HALF, mudAt, boostAt, inCreek, creekLevel } from '../../worlds/EnchantedForest/layout';
import { angleDelta, clamp, damp } from '../../../utils/math';
import { audio } from '../../audio/audioEngine';
import { spawnBurst, spawnDust } from '../../effects/Bursts';
import { glowTexture } from '../../effects/textures';
import { tr } from '../../../i18n';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { CargoModel, JOB_CARGO } from './Cargo';
import { jeepStyleOf } from '../../../systems/jeepStyle';
import { partById } from '../../../data/jeepParts';
import type { SfxName } from '../../audio/audioEngine';

/** shared with the crowd: when the horn was last honked / when the festival cheered (performance.now ms) */
export const jeepEvents = { honk: -1e9, cheer: -1e9, boost: -1e9, splash: -1e9 };
/** Grumble's kart while it races (the cones on the circuit get knocked by it too) */
export const kartState = { x: 1e4, z: 1e4, speed: 0 };
/** the jeep's live position (the crowd turns to look at it) */
export const jeepState = { x: JEEP_HOME.x, y: 0, z: JEEP_HOME.z, heading: JEEP_HOME.facing, speed: 0, air: false };
/**
 * Lets other gameplay (the race) move the jeep: place it, put Anet in it, hold it still during a
 * countdown, and hear when Anet gets out.
 */
export const jeepControl = {
  place: null as null | ((x: number, z: number, heading: number) => void),
  enter: null as null | (() => void),
  hold: false,
  /** a race is on: no festival welcome in the middle of it */
  busy: false,
  onExit: null as null | (() => void),
};

const HALF_BASE = 1.0; // front / rear axle from the centre
const HALF_TRACK = 0.78;
const WHEEL_R = 0.38;
/** driver's seat (right-hand drive, like in Indonesia), local to the jeep */
const SEAT = new THREE.Vector3(-0.36, 0.78, -0.12);
/** Anet's hips sit this high above her feet */
const HIP = 0.5;
const MAX_FWD = 8.5;
const MAX_TURBO = 11.5;
const MAX_REV = 3.2;
/** top speed on a turbo pad's push */
const MAX_BOOST = 14.5;

// ------------------------------------------------------------------ balloon rally

export function roadPoint(f: number) {
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const l = Math.hypot(ROAD[i + 1][0] - ROAD[i][0], ROAD[i + 1][1] - ROAD[i][1]);
    seg.push(l);
    total += l;
  }
  let d = f * total;
  let i = 0;
  while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
  const t = d / seg[i];
  const [ax, az] = ROAD[i];
  const [bx, bz] = ROAD[i + 1];
  const l = seg[i];
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx: -(bz - az) / l, nz: (bx - ax) / l };
}
/** at night the jeep's headlights shine on the road ahead */
function NightLights() {
  const night = useGame((s) => s.night);
  const spot = useRef<THREE.SpotLight>(null!);
  const target = useRef<THREE.Object3D>(null!);
  const glow = useMemo(() => new THREE.SpriteMaterial({ map: glowTexture(), color: '#fff1b0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), []);
  useEffect(() => {
    if (spot.current && target.current) spot.current.target = target.current;
  }, [night]);
  if (!night) return null;
  return (
    <>
      {[0.52, -0.52].map((x) => (
        <sprite key={x} material={glow} position={[x, 0.84, 1.48]} scale={0.9} />
      ))}
      <object3D ref={target} position={[0, 0, 9]} />
      <spotLight ref={spot} position={[0, 0.9, 1.5]} color="#fff1c4" intensity={60} distance={22} angle={0.55} penumbra={0.6} decay={1.5} />
    </>
  );
}

/** the horn sound Anet chose at Kiki's garage */
export function hornSfx(): SfxName {
  const h = jeepStyleOf(useGame.getState().save).horn;
  return h === 'horn-duck' ? 'hornDuck' : h === 'horn-tune' ? 'hornTune' : h === 'horn-moo' ? 'hornMoo' : 'horn';
}

const decoMats = new Map<string, THREE.MeshStandardMaterial>();
const dmat = (c: string) => {
  let x = decoMats.get(c);
  if (!x) decoMats.set(c, (x = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })));
  return x;
};
function shapeGeo(kind: 'star' | 'heart') {
  const sh = new THREE.Shape();
  if (kind === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.07 : 0.16;
      if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else {
    sh.moveTo(0, -0.12);
    sh.bezierCurveTo(-0.2, 0, -0.14, 0.16, 0, 0.07);
    sh.bezierCurveTo(0.14, 0.16, 0.2, 0, 0, -0.12);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  return g;
}
const STAR_GEO = shapeGeo('star');
const HEART_GEO = shapeGeo('heart');

/** what sits on the bonnet */
function BonnetDeco({ id, m }: { id: string; m: ReturnType<typeof useJeepMaterials> }) {
  if (id === 'none') return null;
  if (id === 'deco-star') return <mesh geometry={STAR_GEO} material={dmat('#ffd23f')} position={[0, 0.0, 0.04]} castShadow />;
  if (id === 'deco-heart') return <mesh geometry={HEART_GEO} material={dmat('#ff5a8a')} position={[0, 0.0, 0.02]} rotation-y={Math.PI} castShadow />;
  if (id === 'deco-paw')
    return (
      <group>
        <mesh material={dmat('#6b3f22')} scale={[0.1, 0.02, 0.085]}>
          <sphereGeometry args={[1, 10, 6]} />
        </mesh>
        {[-0.09, -0.03, 0.03, 0.09].map((x, i) => (
          <mesh key={x} material={dmat('#6b3f22')} position={[x, 0, 0.1 + (i === 1 || i === 2 ? 0.03 : 0)]} scale={[0.035, 0.018, 0.04]}>
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        ))}
      </group>
    );
  if (id === 'deco-rainbow')
    return (
      <group rotation-y={Math.PI / 2}>
        {['#ff5a5a', '#ffd23f', '#4aa8ff'].map((c, i) => (
          <mesh key={c} material={dmat(c)} scale={1}>
            <torusGeometry args={[0.2 - i * 0.045, 0.022, 6, 16, Math.PI]} />
          </mesh>
        ))}
      </group>
    );
  // the flower the jeep came with
  return (
    <>
      {[0, 1, 2, 3, 4].map((k) => (
        <mesh key={k} material={m.pink} position={[Math.cos((k / 5) * Math.PI * 2) * 0.09, 0, Math.sin((k / 5) * Math.PI * 2) * 0.09]} scale={[0.08, 0.02, 0.08]}>
          <sphereGeometry args={[1, 8, 6]} />
        </mesh>
      ))}
      <mesh material={dmat('#ffd23f')} scale={[0.05, 0.03, 0.05]}>
        <sphereGeometry args={[1, 8, 6]} />
      </mesh>
    </>
  );
}

/** the little flag on the antenna */
function FlagCloth({ id }: { id: string }) {
  const box = (c: string, y: number, z: number, h: number, w: number, k: string | number = c) => (
    <mesh key={k} material={dmat(c)} position={[0, y, z]}>
      <boxGeometry args={[0.012, h, w]} />
    </mesh>
  );
  if (id === 'flag-rainbow') return <>{['#ff5a5a', '#ffd23f', '#7be07a', '#4aa8ff'].map((c, i) => box(c, 0.06 - i * 0.04, -0.14, 0.04, 0.28))}</>;
  if (id === 'flag-checker')
    return <>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => box((i + Math.floor(i / 4)) % 2 ? '#ffffff' : '#2b2b33', i < 4 ? 0.04 : -0.04, -0.035 - (i % 4) * 0.07, 0.08, 0.07, i))}</>;
  if (id === 'flag-star')
    return (
      <>
        {box('#ffd23f', 0, -0.14, 0.16, 0.28)}
        <mesh geometry={STAR_GEO} material={dmat('#ffffff')} position={[0.012, 0, -0.14]} rotation-z={Math.PI / 2} scale={0.38} />
      </>
    );
  if (id === 'flag-monster')
    return (
      <>
        {box('#6a3fb0', 0, -0.14, 0.16, 0.28)}
        {[
          ['#ffd23f', 0.035, -0.09, 0.04, 0.04],
          ['#ffd23f', 0.035, -0.19, 0.04, 0.04],
          ['#ffffff', -0.035, -0.14, 0.025, 0.14],
        ].map(([c, y, z, h, w], i) => (
          <mesh key={i} material={dmat(c as string)} position={[0, y as number, z as number]}>
            <boxGeometry args={[0.02, h as number, w as number]} />
          </mesh>
        ))}
      </>
    );
  return box(id === 'flag-blue' ? '#4aa8ff' : '#ff7fb0', 0, -0.14, 0.16, 0.28);
}

const BALLOON_COLORS = ['#ff5a6e', '#ffd23f', '#4aa8ff', '#7be07a', '#c58bff', '#ff9f43'];
export const BALLOONS = Array.from({ length: 12 }, (_, i) => {
  const p = roadPoint(0.12 + (i / 11) * 0.84);
  const side = [0, 0.9, -0.9, 0.5, -0.5, 0][i % 6];
  return { id: `balloon-${i}`, x: p.x + p.nx * side, z: p.z + p.nz * side, color: BALLOON_COLORS[i % BALLOON_COLORS.length] };
});

const jeepLevel = () => useGame.getState().level.jeep;
const setJeep = (p: Partial<ReturnType<typeof jeepLevel>>) => useGame.setState((s) => ({ level: { ...s.level, jeep: { ...s.level.jeep, ...p }, lastProgressAt: performance.now() } }));

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2400);
}

/** HUD chip while the rally is going */
export function jeepStatus() {
  const j = jeepLevel();
  if (j.arrived || (!j.driving && j.balloons.length === 0)) return null;
  return '🎈 ' + tr().jeep.balloonCount(j.balloons.length, BALLOONS.length);
}

/** Reaching Happy Valley: the crowd cheers, Pip and Kiki say hello (the first time gives acorns). */
function arrive() {
  const g = useGame.getState();
  const j = jeepLevel();
  setJeep({ arrived: true });
  jeepEvents.cheer = performance.now();
  audio.sfx('cheer');
  audio.sfx('achievement');
  toast(tr().jeep.welcomeTitle, tr().jeep.welcomeText, '🎪');
  const colors = ['#ff8fb3', '#ffd23f', '#9df07a', '#7fd6ff', '#c9a7ff'];
  let n = 0;
  const iv = window.setInterval(() => {
    const a = Math.random() * Math.PI * 2;
    spawnBurst(VALLEY.x + Math.cos(a) * 6, 3 + Math.random() * 3, VALLEY.z + Math.sin(a) * 6, colors[n % colors.length], 30, { speed: 3 });
    if (++n > 16) window.clearInterval(iv);
  }, 200);
  const save = g.save;
  const best = Math.max(save.balloonBest ?? 0, j.balloons.length);
  if (!save.festivalDone || best !== save.balloonBest) {
    const next = { ...useGame.getState().save, festivalDone: true, balloonBest: best };
    writeSave(next);
    useGame.setState({ save: next });
    if (!save.festivalDone) rewardAcorns(5);
  }
  const lines = [...(tr().jeep.arrive as DialogueLine[])];
  if (j.balloons.length > 0) lines.push({ speaker: 'anett', text: tr().jeep.rallyDone(j.balloons.length) });
  g.openDialogue(lines);
}

// ------------------------------------------------------------------ the jeep model

/** the little number plate on the back */
export function plateTexture(text = 'ANET') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 48;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fffbea';
  g.fillRect(0, 0, 128, 48);
  g.strokeStyle = '#2b2b33';
  g.lineWidth = 4;
  g.strokeRect(3, 3, 122, 42);
  g.fillStyle = '#2b2b33';
  g.font = "900 30px 'Baloo 2', Nunito, sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 26);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export type JeepMaterials = ReturnType<typeof useJeepMaterials>;

export function useJeepMaterials() {
  return useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: '#ffc23d', roughness: 0.45, metalness: 0.05 }),
      trim: new THREE.MeshStandardMaterial({ color: '#2f8f5b', roughness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ color: '#2b2b33', roughness: 0.85 }),
      tyre: new THREE.MeshStandardMaterial({ color: '#26262c', roughness: 0.95 }),
      hub: new THREE.MeshStandardMaterial({ color: '#f4f4f6', roughness: 0.35, metalness: 0.3 }),
      seat: new THREE.MeshStandardMaterial({ color: '#a8582f', roughness: 0.8 }),
      bar: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.2 }),
      glass: new THREE.MeshStandardMaterial({ color: '#bfe8ff', roughness: 0.05, transparent: true, opacity: 0.35 }),
      light: new THREE.MeshStandardMaterial({ color: '#fff6c8', emissive: '#fff1a0', emissiveIntensity: 1.2 }),
      tail: new THREE.MeshStandardMaterial({ color: '#ff5a5a', emissive: '#ff3030', emissiveIntensity: 0.6 }),
      pink: new THREE.MeshStandardMaterial({ color: '#ff7fb0', roughness: 0.6 }),
      white: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }),
      chrome: new THREE.MeshStandardMaterial({ color: '#e8eef4', roughness: 0.18, metalness: 0.85 }),
      amber: new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff9000', emissiveIntensity: 0.5 }),
      hook: new THREE.MeshStandardMaterial({ color: '#e8383d', roughness: 0.45 }),
      mirror: new THREE.MeshStandardMaterial({ color: '#cfe9ff', roughness: 0.05, metalness: 0.9 }),
      stitch: new THREE.MeshStandardMaterial({ color: '#f1c79a', roughness: 0.8 }),
      plate: new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.6 }),
    }),
    [],
  );
}

function Wheel({ m, spinRef }: { m: ReturnType<typeof useJeepMaterials>; spinRef: (g: THREE.Group | null) => void }) {
  return (
    <group ref={spinRef}>
      <mesh material={m.tyre} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[WHEEL_R, WHEEL_R, 0.3, 22]} />
      </mesh>
      {/* rounded tyre shoulders */}
      {[0.15, -0.15].map((x) => (
        <mesh key={x} material={m.tyre} position={[x, 0, 0]} rotation-y={Math.PI / 2}>
          <torusGeometry args={[WHEEL_R - 0.05, 0.05, 6, 22]} />
        </mesh>
      ))}
      {/* dished rim, hub cap and five wheel nuts (outer side) */}
      <mesh material={m.hub} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.22, 0.22, 0.32, 16]} />
      </mesh>
      {[0.165, -0.165].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh material={m.chrome} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.2, 0.025, 6, 18]} />
          </mesh>
          <mesh material={m.body} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.07, 0.07, 0.02, 12]} />
          </mesh>
          {[0, 1, 2, 3, 4].map((k) => (
            <mesh key={k} material={m.dark} position={[Math.sign(x) * 0.005, Math.cos((k / 5) * Math.PI * 2) * 0.12, Math.sin((k / 5) * Math.PI * 2) * 0.12]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.018, 0.018, 0.02, 6]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* chunky tread blocks so the spin shows */}
      {Array.from({ length: 10 }, (_, k) => (
        <mesh key={k} material={m.dark} position={[0, Math.cos((k / 10) * Math.PI * 2) * WHEEL_R, Math.sin((k / 10) * Math.PI * 2) * WHEEL_R]} rotation-x={(k / 10) * Math.PI * 2}>
          <boxGeometry args={[k % 2 ? 0.2 : 0.31, 0.045, 0.09]} />
        </mesh>
      ))}
    </group>
  );
}

function Balloon({ id, x, z, color }: { id: string; x: number; z: number; color: string }) {
  const ref = useRef<THREE.Group>(null!);
  const popped = useGame((s) => s.level.jeep.balloons.includes(id));
  const y = useMemo(() => getWorldPhysics().height(x, z), [x, z]);
  const phase = useMemo(() => Math.random() * 6, []);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime + phase;
    ref.current.position.set(x, y + 1.6 + Math.sin(t * 1.6) * 0.12, z);
    ref.current.rotation.z = Math.sin(t * 1.1) * 0.08;
  });
  if (popped) return null;
  return (
    <group ref={ref} position={[x, y + 1.6, z]}>
      <mesh scale={[0.42, 0.52, 0.42]} castShadow>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color={color} roughness={0.25} metalness={0.05} emissive={color} emissiveIntensity={0.12} />
      </mesh>
      <mesh position={[0, -0.55, 0]}>
        <coneGeometry args={[0.07, 0.1, 8]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, -1.05, 0]}>
        <cylinderGeometry args={[0.008, 0.008, 0.95, 4]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0.13, 0.2, 0.33]} scale={[0.08, 0.12, 0.05]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

/** what the jeep is made of, shared by Anet's jeep and the friends' jeeps online */
export interface JeepRefs {
  body?: React.RefObject<THREE.Group | null>;
  wheel?: React.RefObject<THREE.Group | null>;
  flag?: React.RefObject<THREE.Group | null>;
  spins?: React.RefObject<(THREE.Group | null)[]>;
  steerL?: React.RefObject<THREE.Group | null>;
  steerR?: React.RefObject<THREE.Group | null>;
}
export function JeepShape({ m, style, cargoJob = -1, lights = true, refs = {} }: { m: JeepMaterials; style: { deco: string; flag: string }; cargoJob?: number; lights?: boolean; refs?: JeepRefs }) {
  return (
    <>
    {/* wheels stay on the ground; the body rocks on top */}
    {[
      [HALF_TRACK + 0.08, HALF_BASE, refs.steerL],
      [-HALF_TRACK - 0.08, HALF_BASE, refs.steerR],
      [HALF_TRACK + 0.08, -HALF_BASE, undefined],
      [-HALF_TRACK - 0.08, -HALF_BASE, undefined],
    ].map(([x, z, sref], i) => (
      <group key={i} position={[x as number, WHEEL_R, z as number]} ref={(sref as React.RefObject<THREE.Group> | undefined) ?? undefined}>
        <Wheel m={m} spinRef={(gr) => refs.spins && (refs.spins.current[i] = gr)} />
      </group>
    ))}
    <group ref={refs.body}>
      {/* ---- body: rounded tub and bonnet */}
      <RoundedBox args={[1.62, 0.44, 2.7]} radius={0.09} smoothness={3} material={m.body} position={[0, 0.62, -0.05]} castShadow receiveShadow />
      <RoundedBox args={[1.5, 0.24, 1.02]} radius={0.08} smoothness={3} material={m.body} position={[0, 0.88, 0.86]} castShadow />
      {/* bonnet ridge, hinges and rubber latches */}
      <mesh material={m.body} position={[0, 1.005, 0.86]}>
        <boxGeometry args={[0.5, 0.03, 0.96]} />
      </mesh>
      {[0.66, -0.66].map((x) => (
        <group key={x}>
          <mesh material={m.dark} position={[x + Math.sign(x) * 0.09, 0.9, 1.08]} rotation-z={Math.sign(x) * 0.2}>
            <boxGeometry args={[0.05, 0.12, 0.08]} />
          </mesh>
          <mesh material={m.chrome} position={[x * 0.9, 1.0, 0.37]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.025, 0.025, 0.12, 8]} />
          </mesh>
        </group>
      ))}
      {/* bonnet vents */}
      {[-0.12, 0, 0.12].map((z) => (
        <mesh key={z} material={m.dark} position={[0.5, 1.0, 0.95 + z]}>
          <boxGeometry args={[0.18, 0.012, 0.04]} />
        </mesh>
      ))}
      {/* trim stripe and the open door cut-outs (dark recess on each side) */}
      <mesh material={m.trim} position={[0, 0.74, -0.05]}>
        <boxGeometry args={[1.645, 0.07, 2.4]} />
      </mesh>
      {[0.815, -0.815].map((x) => (
        <mesh key={x} material={m.dark} position={[x, 0.74, -0.18]}>
          <boxGeometry args={[0.01, 0.2, 0.62]} />
        </mesh>
      ))}
      {/* ---- flared wheel arches over each wheel */}
      {[
        [0.86, 1.0],
        [-0.86, 1.0],
        [0.86, -1.0],
        [-0.86, -1.0],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.42, z]} rotation-y={Math.PI / 2}>
          <mesh material={m.trim} scale={[1, 1, 0.34 / 0.12]} castShadow>
            <torusGeometry args={[0.5, 0.06, 6, 16, Math.PI]} />
          </mesh>
        </group>
      ))}
      {/* side steps between the arches */}
      {[0.9, -0.9].map((x) => (
        <group key={x}>
          <mesh material={m.dark} position={[x, 0.4, 0]} castShadow>
            <boxGeometry args={[0.2, 0.06, 0.95]} />
          </mesh>
          {[-0.3, 0, 0.3].map((z) => (
            <mesh key={z} material={m.chrome} position={[x, 0.435, z]}>
              <boxGeometry args={[0.18, 0.012, 0.05]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* ---- front: slotted grille, round lamps with chrome rings, indicators */}
      <RoundedBox args={[1.08, 0.36, 0.08]} radius={0.03} smoothness={2} material={m.body} position={[0, 0.79, 1.36]} />
      <mesh material={m.dark} position={[0, 0.78, 1.385]}>
        <boxGeometry args={[0.62, 0.28, 0.04]} />
      </mesh>
      {[-0.24, -0.12, 0, 0.12, 0.24].map((x) => (
        <mesh key={x} material={m.body} position={[x, 0.78, 1.405]}>
          <boxGeometry args={[0.05, 0.28, 0.03]} />
        </mesh>
      ))}
      {[0.52, -0.52].map((x) => (
        <group key={x}>
          <mesh material={m.light} position={[x, 0.84, 1.39]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.13, 0.13, 0.08, 18]} />
          </mesh>
          <mesh material={m.chrome} position={[x, 0.84, 1.42]}>
            <torusGeometry args={[0.135, 0.025, 8, 20]} />
          </mesh>
          <mesh material={m.amber} position={[x * 0.62, 0.68, 1.41]}>
            <sphereGeometry args={[0.045, 10, 8]} />
          </mesh>
        </group>
      ))}
      {lights && <NightLights />}
      {/* chunky bumpers with red tow hooks, a little winch in front */}
      <RoundedBox args={[1.78, 0.18, 0.2]} radius={0.05} smoothness={2} material={m.dark} position={[0, 0.46, 1.44]} castShadow />
      <RoundedBox args={[1.78, 0.18, 0.2]} radius={0.05} smoothness={2} material={m.dark} position={[0, 0.46, -1.45]} castShadow />
      {[0.6, -0.6].map((x) => (
        <group key={x}>
          <mesh material={m.hook} position={[x, 0.46, 1.56]} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.06, 0.022, 6, 12]} />
          </mesh>
          <mesh material={m.hook} position={[x, 0.46, -1.57]} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.06, 0.022, 6, 12]} />
          </mesh>
        </group>
      ))}
      <mesh material={m.chrome} position={[0, 0.46, 1.56]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.07, 0.07, 0.36, 12]} />
      </mesh>
      <mesh material={m.hook} position={[0, 0.46, 1.64]}>
        <boxGeometry args={[0.08, 0.06, 0.06]} />
      </mesh>
      {/* ---- back: round tail lamps, number plate, fuel cap */}
      {[0.62, -0.62].map((x) => (
        <group key={x}>
          <mesh material={m.tail} position={[x, 0.72, -1.415]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.07, 0.07, 0.04, 14]} />
          </mesh>
          <mesh material={m.amber} position={[x, 0.58, -1.415]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.04, 0.04, 0.04, 12]} />
          </mesh>
        </group>
      ))}
      <mesh material={m.plate} position={[0, 0.585, -1.414]} rotation-y={Math.PI}>
        <planeGeometry args={[0.34, 0.13]} />
      </mesh>
      <mesh material={m.chrome} position={[-0.815, 0.76, -0.95]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.07, 0.07, 0.03, 14]} />
      </mesh>
      {/* a decoration on the bonnet (Kiki's garage) */}
      <group position={[0.35, 1.0, 0.95]}>
        <BonnetDeco id={style.deco} m={m} />
      </group>
      {/* ---- windscreen with frame, wipers and round mirrors */}
      <group position={[0, 1.0, 0.36]} rotation-x={-0.2}>
        <mesh material={m.body} position={[0.72, 0.27, 0]}>
          <boxGeometry args={[0.07, 0.58, 0.07]} />
        </mesh>
        <mesh material={m.body} position={[-0.72, 0.27, 0]}>
          <boxGeometry args={[0.07, 0.58, 0.07]} />
        </mesh>
        <mesh material={m.body} position={[0, 0.55, 0]}>
          <boxGeometry args={[1.51, 0.07, 0.07]} />
        </mesh>
        <mesh material={m.body} position={[0, 0.0, 0]}>
          <boxGeometry args={[1.51, 0.06, 0.07]} />
        </mesh>
        <mesh material={m.glass} position={[0, 0.27, 0]}>
          <boxGeometry args={[1.38, 0.5, 0.02]} />
        </mesh>
        {[0.3, -0.3].map((x) => (
          <mesh key={x} material={m.dark} position={[x, 0.12, 0.03]} rotation-z={x > 0 ? 0.5 : -0.5}>
            <boxGeometry args={[0.36, 0.018, 0.015]} />
          </mesh>
        ))}
        {[0.82, -0.82].map((x) => (
          <group key={x} position={[x, 0.1, 0]}>
            <mesh material={m.dark} position={[Math.sign(x) * 0.07, 0.05, 0]} rotation-z={Math.sign(x) * -0.9}>
              <cylinderGeometry args={[0.012, 0.012, 0.18, 5]} />
            </mesh>
            <mesh material={m.dark} position={[Math.sign(x) * 0.14, 0.13, 0]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.075, 0.075, 0.03, 14]} />
            </mesh>
            <mesh material={m.mirror} position={[Math.sign(x) * 0.14, 0.13, -0.017]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.06, 0.06, 0.005, 14]} />
            </mesh>
          </group>
        ))}
      </group>
      {/* dashboard with two round dials */}
      <RoundedBox args={[1.46, 0.16, 0.2]} radius={0.04} smoothness={2} material={m.dark} position={[0, 0.96, 0.26]} />
      {[-0.5, -0.24].map((x) => (
        <group key={x} position={[x, 1.0, 0.155]} rotation-x={0.25}>
          <mesh material={m.white} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.055, 0.055, 0.01, 14]} />
          </mesh>
          <mesh material={m.hook} position={[0.015, 0.012, -0.007]} rotation-z={-0.8}>
            <boxGeometry args={[0.008, 0.045, 0.004]} />
          </mesh>
        </group>
      ))}
      {/* seats: two buckets with headrests in front, a bench behind */}
      {[0.36, -0.36].map((x) => (
        <group key={x} position={[x, 0, -0.12]}>
          <RoundedBox args={[0.5, 0.13, 0.48]} radius={0.05} smoothness={2} material={m.seat} position={[0, 0.86, 0]} castShadow />
          <RoundedBox args={[0.5, 0.5, 0.11]} radius={0.05} smoothness={2} material={m.seat} position={[0, 1.12, -0.24]} rotation-x={-0.12} castShadow />
          <RoundedBox args={[0.3, 0.16, 0.1]} radius={0.04} smoothness={2} material={m.seat} position={[0, 1.47, -0.28]} rotation-x={-0.12} />
          {[-0.1, 0.1].map((sx) => (
            <mesh key={sx} material={m.chrome} position={[sx, 1.38, -0.28]}>
              <cylinderGeometry args={[0.012, 0.012, 0.1, 5]} />
            </mesh>
          ))}
          <mesh material={m.stitch} position={[0, 1.13, -0.18]} rotation-x={-0.12}>
            <boxGeometry args={[0.36, 0.02, 0.005]} />
          </mesh>
        </group>
      ))}
      <RoundedBox args={[1.3, 0.13, 0.45]} radius={0.05} smoothness={2} material={m.seat} position={[0, 0.86, -0.95]} />
      <RoundedBox args={[1.3, 0.34, 0.1]} radius={0.04} smoothness={2} material={m.seat} position={[0, 1.06, -1.18]} rotation-x={-0.1} />
      {cargoJob >= 0 && (
        <group position={[0, 0.92, -0.97]}>
          <CargoModel kind={JOB_CARGO[cargoJob]} />
        </group>
      )}
      {/* steering wheel (right-hand drive) */}
      <group position={[-0.36, 1.12, 0.3]} rotation-x={-1.05}>
        <group ref={refs.wheel}>
          <mesh material={m.dark}>
            <torusGeometry args={[0.17, 0.03, 8, 20]} />
          </mesh>
          <mesh material={m.dark} rotation-z={Math.PI / 2}>
            <boxGeometry args={[0.03, 0.32, 0.03]} />
          </mesh>
          <mesh material={m.hook}>
            <cylinderGeometry args={[0.045, 0.045, 0.03, 12]} />
          </mesh>
        </group>
        <mesh material={m.dark} position={[0, 0, -0.18]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.025, 0.025, 0.34, 6]} />
        </mesh>
      </group>
      {/* ---- roll cage: hoop behind the seats, bars forward to the windscreen and back to the tail */}
      {[0.74, -0.74].map((x) => (
        <group key={x}>
          <mesh material={m.bar} position={[x, 1.25, -0.55]} castShadow>
            <cylinderGeometry args={[0.045, 0.045, 0.85, 8]} />
          </mesh>
          <mesh material={m.bar} position={[x * 0.99, 1.605, -0.15]} rotation-x={Math.PI / 2 + 0.16} castShadow>
            <cylinderGeometry args={[0.035, 0.035, 0.82, 8]} />
          </mesh>
          <mesh material={m.bar} position={[x, 1.265, -0.95]} rotation-x={0.78}>
            <cylinderGeometry args={[0.035, 0.035, 1.14, 8]} />
          </mesh>
          {/* little round side lamp on the hoop */}
          <mesh material={m.light} position={[x, 1.72, -0.5]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.05, 0.05, 0.05, 10]} />
          </mesh>
        </group>
      ))}
      <mesh material={m.bar} position={[0, 1.67, -0.55]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 1.52, 8]} />
      </mesh>
      <mesh material={m.bar} position={[0, 1.25, -0.55]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.03, 0.03, 1.48, 8]} />
      </mesh>
      {/* spare wheel on the back, with a cover in the body colour */}
      <group position={[0, 1.04, -1.6]} rotation-y={Math.PI / 2}>
        <mesh material={m.tyre} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.3, 0.3, 0.2, 18]} />
        </mesh>
        <mesh material={m.body} rotation-z={Math.PI / 2} position={[0.02, 0, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 0.2, 18]} />
        </mesh>
        <mesh material={m.white} rotation-z={Math.PI / 2} position={[0.125, 0, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.01, 16]} />
        </mesh>
        <mesh material={m.dark} position={[-0.15, 0, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.05, 0.05, 0.12, 8]} />
        </mesh>
      </group>
      {/* antenna with a little pink flag */}
      <group position={[0.74, 1.67, -0.55]}>
        <mesh material={m.dark} position={[0, 0.35, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.7, 4]} />
        </mesh>
        <group ref={refs.flag} position={[0, 0.62, 0]}>
          <FlagCloth id={style.flag} />
        </group>
      </group>
    </group>
    </>
  );
}

export function Jeep() {
  const m = useJeepMaterials();
  const savedStyle = useGame((s) => s.save.jeepStyle);
  const style = useMemo(() => jeepStyleOf({ jeepStyle: savedStyle }), [savedStyle]);
  useEffect(() => {
    m.body.color.set(partById(style.paint)?.color ?? '#ffc23d');
  }, [m, style.paint]);
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const wheel = useRef<THREE.Group>(null!);
  const flag = useRef<THREE.Group>(null!);
  const spins = useRef<(THREE.Group | null)[]>([]);
  const steerL = useRef<THREE.Group>(null!);
  const steerR = useRef<THREE.Group>(null!);
  const st = useRef({ x: JEEP_HOME.x, z: JEEP_HOME.z, y: 0, heading: JEEP_HOME.facing, speed: 0, steer: 0, pitch: 0, roll: 0, spin: 0, bonk: 0, dust: 0, splash: 0, bounce: 0, camDist: 0, introShown: false, vy: 0, air: false, airT: 0, mud: 0, vg: 0, boost: 0, wet: false });
  const seatW = useMemo(() => new THREE.Vector3(), []);
  /** the delivery job whose cargo rides in the back (-1 = empty) */
  const cargoJob = useGame((s) => (s.level.jeep.cargo ? s.level.jeep.job : -1));

  const getOut = () => {
    const s = st.current;
    setJeep({ driving: false });
    rideAction.current = null;
    player.ride = null;
    player.vehicle = null;
    audio.setEngine(0);
    // step out on the driver's side (or the other side if something is in the way)
    const c = Math.cos(s.heading);
    const sn = Math.sin(s.heading);
    for (const side of [-1, 1]) {
      const p = { x: s.x + c * 1.35 * side, y: 0, z: s.z - sn * 1.35 * side };
      const before = { ...p };
      resolveCollisions(p, 0.35);
      if (side === 1 || Math.hypot(p.x - before.x, p.z - before.z) < 0.05) {
        player.teleport(p.x, getWorldPhysics().height(p.x, p.z), p.z, s.heading);
        break;
      }
    }
    if (s.camDist) cameraState.distance = s.camDist;
    jeepControl.hold = false;
    jeepControl.onExit?.();
  };

  const getIn = () => {
    const s = st.current;
    setJeep({ driving: true });
    s.camDist = cameraState.distance;
    rideAction.current = { label: () => tr().jeep.getOut, verb: 'drive', onPress: getOut };
    audio.sfx(hornSfx(), { volume: 0.6 });
    const g = useGame.getState();
    if (!s.introShown && !g.save.festivalDone) {
      s.introShown = true;
      g.openDialogue(tr().jeep.intro as DialogueLine[]);
    }
  };

  useEffect(() => {
    // test hook: the jeep's live state (place it, read its speed)
    (window as unknown as { __anettJeep: unknown }).__anettJeep = { st: st.current, BALLOONS, control: jeepControl };
    jeepControl.place = (x, z, heading) => {
      const s = st.current;
      s.x = x;
      s.z = z;
      s.heading = heading;
      s.speed = 0;
      s.steer = 0;
      s.y = 0;
      s.vy = 0;
      s.air = false;
    };
    jeepControl.enter = () => {
      st.current.introShown = true;
      if (!jeepLevel().driving) getIn();
    };
    const it = {
      id: 'jeep',
      x: JEEP_HOME.x,
      z: JEEP_HOME.z,
      radius: 3.4,
      approach: 1.2,
      label: () => tr().jeep.getIn,
      verb: 'drive' as const,
      enabled: () => !jeepLevel().driving && !useGame.getState().level.picnic.holding && !useGame.getState().level.hasCan,
      onInteract: getIn,
    };
    const off = registerInteractable(it);
    // the prompt follows the jeep wherever it was parked
    const iv = window.setInterval(() => {
      it.x = st.current.x;
      it.z = st.current.z;
    }, 200);
    // the jeep is solid while parked (two circles along its length)
    const w = getWorldPhysics();
    const cols = [
      { x: 0, z: 0, r: 0.95 },
      { x: 0, z: 0, r: 0.95 },
    ];
    w.colliders.push(...cols);
    const place = () => {
      const s = st.current;
      const d = jeepLevel().driving ? 1e4 : 0; // moved far away while driving
      cols[0].x = s.x + Math.sin(s.heading) * 0.7 + d;
      cols[0].z = s.z + Math.cos(s.heading) * 0.7;
      cols[1].x = s.x - Math.sin(s.heading) * 0.7 + d;
      cols[1].z = s.z - Math.cos(s.heading) * 0.7;
    };
    place();
    const iv2 = window.setInterval(place, 100);
    return () => {
      off();
      window.clearInterval(iv);
      window.clearInterval(iv2);
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      if (jeepLevel().driving) {
        player.ride = null;
        rideAction.current = null;
      }
      player.vehicle = null;
      audio.setEngine(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const g = useGame.getState();
    const s = st.current;
    const world = getWorldPhysics();
    const driving = g.level.jeep.driving;
    const locked = g.paused || !!g.dialogue || !!g.cinematic || g.screen !== 'playing';

    // ---------------------------------------------------------------- input -> throttle and steering
    let target = 0;
    let steerTarget = 0;
    if (driving && !locked && !jeepControl.hold) {
      const yaw = cameraState.yaw;
      const mx = input.move.x;
      const my = input.move.y;
      const mlen = Math.min(1, Math.hypot(mx, my));
      if (mlen > 0.1) {
        const dx = Math.cos(yaw) * mx - Math.sin(yaw) * my;
        const dz = -Math.sin(yaw) * mx - Math.cos(yaw) * my;
        const want = Math.atan2(dx, dz);
        const diff = angleDelta(s.heading, want);
        const max = input.run ? MAX_TURBO : MAX_FWD;
        if (Math.abs(diff) > 2.45 && s.speed < 1.5) {
          // pulling back: reverse, swinging the tail toward where the stick points
          const back = angleDelta(s.heading + Math.PI, want);
          steerTarget = clamp(-back * 1.4, -1, 1);
          target = -MAX_REV * mlen;
        } else {
          steerTarget = clamp(diff * 1.6, -1, 1);
          target = max * mlen * (1 - 0.6 * clamp(Math.abs(diff) - 0.7, 0, 1));
        }
      }
      if (player.rideJump) {
        player.rideJump = false;
        jeepEvents.honk = performance.now();
        audio.sfx(hornSfx());
        s.bounce = 1;
      }
    } else if (driving) player.rideJump = false;

    // mud: the wheels sink and slip, so the jeep only crawls through a puddle
    const mudHere = s.air ? 0 : mudAt(s.x, s.z);
    s.mud += (mudHere - s.mud) * damp(8, dt);
    target *= 1 - 0.55 * s.mud;
    // turbo pads: a push forward for a moment, with a whoosh and sparks
    if (!g.paused && driving && !s.air && !jeepControl.hold && boostAt(s.x, s.z)) {
      if (s.boost <= 0.2) {
        audio.sfx('whoosh', { volume: 1, pitch: 1.2 });
        audio.sfx('magic', { pitch: 1.6, volume: 0.45 });
        jeepEvents.boost = performance.now();
      }
      s.boost = 1.5;
    }
    if (!g.paused) s.boost = Math.max(0, s.boost - dt);
    const boosting = s.boost > 0 && driving && !locked && !jeepControl.hold;
    if (boosting) target = Math.max(target, MAX_BOOST * (0.75 + 0.25 * Math.min(1, s.boost)));
    // the creek: wading through slows the jeep (a big splash going in)
    const wet = !s.air && inCreek(s.x, s.z);
    if (wet && !s.wet && driving) {
      const lv = creekLevel(s.x, s.z);
      audio.sfx('splash', { volume: 1.1, pitch: 0.75 });
      jeepEvents.splash = performance.now();
      for (let k = 0; k < 3; k++) spawnBurst(s.x + (Math.random() - 0.5) * 2, lv + 0.2, s.z + (Math.random() - 0.5) * 2, k % 2 ? '#cdefff' : '#8fd3ff', 22, { speed: 3 + Math.abs(s.speed) * 0.25, up: 4, life: 0.8 });
    }
    s.wet = wet;
    if (wet) target *= 0.5;
    if (!g.paused) {
      s.steer += (steerTarget - s.steer) * damp(6, dt);
      if (s.mud > 0.2 && Math.abs(s.speed) > 1) s.heading += Math.sin(clock.elapsedTime * 7.3) * 0.35 * s.mud * dt;
      const accel = boosting && s.speed < target ? 16 : Math.abs(target) > Math.abs(s.speed) && Math.sign(target || 1) === Math.sign(s.speed || target || 1) ? 5.5 : 9;
      const dv = target - s.speed;
      s.speed += clamp(dv, -accel * dt, accel * dt);
      s.heading += s.steer * 2.0 * clamp(s.speed / 2.5, -1, 1) * dt;

      // ---------------------------------------------------------------- move + collide
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      s.x += fx * s.speed * dt;
      s.z += fz * s.speed * dt;
      if (driving) {
        const front = { x: s.x + fx * 0.85, y: world.height(s.x + fx * 0.85, s.z + fz * 0.85), z: s.z + fz * 0.85 };
        const rear = { x: s.x - fx * 0.85, y: world.height(s.x - fx * 0.85, s.z - fz * 0.85), z: s.z - fz * 0.85 };
        const f0 = { ...front };
        const r0 = { ...rear };
        resolveCollisions(front, 0.8);
        resolveCollisions(rear, 0.8);
        const px = (front.x - f0.x + rear.x - r0.x) / 2;
        const pz = (front.z - f0.z + rear.z - r0.z) / 2;
        const push = Math.hypot(px, pz);
        if (push > 0.0005) {
          s.x += px;
          s.z += pz;
          // ran into something: a soft bonk
          if (push > 0.03 && Math.abs(s.speed) > 2.5 && clock.elapsedTime - s.bonk > 0.6) {
            s.bonk = clock.elapsedTime;
            audio.sfx('land', { pitch: 0.7 });
            s.bounce = 1;
          }
          s.speed *= 1 - clamp(push * 4, 0, 0.5);
        }
      }

      // ---------------------------------------------------------------- suspension: follow the ground
      const rx = Math.cos(s.heading);
      const rz = -Math.sin(s.heading);
      const h = (a: number, b: number) => world.height(s.x + fx * a + rx * b, s.z + fz * a + rz * b);
      const fl = h(HALF_BASE, HALF_TRACK);
      const fr = h(HALF_BASE, -HALF_TRACK);
      const bl = h(-HALF_BASE, HALF_TRACK);
      const br = h(-HALF_BASE, -HALF_TRACK);
      const gy = (fl + fr + bl + br) / 4;
      if (s.air) {
        // flying off an earth ramp: fall back down, nose dipping a little
        s.vy -= 22 * dt;
        s.y += s.vy * dt;
        s.airT += dt;
        s.pitch += (Math.min(0.25, -s.vy * 0.03) - s.pitch) * damp(2, dt);
        if (s.y <= gy) {
          s.y = gy;
          s.air = false;
          s.bounce = 1;
          if (s.airT > 0.2) {
            audio.sfx('land', { pitch: 0.65, volume: 1.2 });
            spawnDust(s.x, gy + 0.1, s.z, 12, 1.5);
            if (driving && s.airT > 0.35) audio.sfx('cheer', { volume: 0.35 });
          }
          s.vy = 0;
        }
      } else {
        s.y += (gy - s.y) * (s.y === 0 ? 1 : damp(18, dt));
      }
      // how fast the ground under the jeep rises or falls; when it suddenly falls away faster than
      // gravity could pull the jeep down (over the top of an earth ramp), the jeep flies
      const vg = (((fl + fr) / 2 - (bl + br) / 2) / (HALF_BASE * 2)) * s.speed;
      if (!s.air && driving && s.vg > 1.0 && (vg - s.vg) / dt < -16 && s.speed > 4) {
        s.air = true;
        s.airT = 0;
        s.vy = s.vg;
      }
      s.vg = vg;
      const pitch = -Math.atan2((fl + fr) / 2 - (bl + br) / 2, HALF_BASE * 2);
      const roll = Math.atan2((fl + bl) / 2 - (fr + br) / 2, HALF_TRACK * 2);
      if (!s.air) {
        s.pitch += (pitch - s.pitch) * damp(10, dt);
        s.roll += (roll - s.roll) * damp(10, dt);
      }
      s.spin += (s.speed / WHEEL_R) * dt;
      s.bounce = Math.max(0, s.bounce - dt * 3);

      // dust behind the wheels, splashes in the stream
      const sp = Math.abs(s.speed);
      if (sp > 3) {
        s.dust += dt * sp;
        if (s.dust > 1.6) {
          s.dust = 0;
          spawnDust(s.x - fx * 1.4, s.y + 0.1, s.z - fz * 1.4, 3, Math.min(1.4, sp / 6));
        }
      }
      // turbo: sparks streaming out behind
      if (boosting && sp > 4) {
        s.splash += dt;
        if (s.splash > 0.05) {
          s.splash = 0;
          spawnBurst(s.x - fx * 1.5, s.y + 0.5, s.z - fz * 1.5, Math.random() < 0.5 ? '#7fe3ff' : '#ffd23f', 6, { speed: 1.6, up: 1.2, life: 0.45 });
        }
      }
      // wading the creek: spray from the wheels
      if (s.wet && sp > 1) {
        s.splash += dt;
        if (s.splash > 0.1) {
          s.splash = 0;
          spawnBurst(s.x + (Math.random() - 0.5) * 1.8, s.y + 0.3, s.z + (Math.random() - 0.5) * 1.8, '#cdefff', 10, { speed: 2.4, up: 3.4, life: 0.6 });
          if (Math.random() < 0.3) audio.sfx('splash', { volume: 0.5 });
        }
      }
      // brown mud flying up behind the wheels
      if (s.mud > 0.3 && sp > 1) {
        s.splash += dt;
        if (s.splash > 0.09) {
          s.splash = 0;
          const side = Math.random() < 0.5 ? -1 : 1;
          const rx2 = Math.cos(s.heading);
          const rz2 = -Math.sin(s.heading);
          spawnBurst(s.x - fx * 1.1 + rx2 * 0.8 * side, s.y + 0.3, s.z - fz * 1.1 + rz2 * 0.8 * side, Math.random() < 0.5 ? '#6b4a2b' : '#8a5f38', 10, { speed: 2.2 + sp * 0.2, up: 3.2, life: 0.7 });
          if (Math.random() < 0.25) audio.sfx('splash', { volume: 0.45, pitch: 0.7 + Math.random() * 0.2 });
        }
      }
      const q = streamQuery(s.x, s.z);
      if (q && q.d < STREAM_HALF && sp > 1.5) {
        s.splash += dt;
        if (s.splash > 0.12) {
          s.splash = 0;
          spawnBurst(s.x + (Math.random() - 0.5) * 1.6, q.level + 0.15, s.z + (Math.random() - 0.5) * 1.6, '#cdefff', 8, { speed: 2, up: 3, life: 0.6 });
          if (Math.random() < 0.3) audio.sfx('splash', { volume: 0.4 });
        }
      }

      audio.setEngine(driving ? 1 : 0, clamp(sp / MAX_TURBO, 0, 1));
    }

    // ---------------------------------------------------------------- place the model
    const r = root.current;
    r.position.set(s.x, s.y, s.z);
    r.rotation.set(s.pitch, s.heading, s.roll, 'YXZ');
    const t = clock.elapsedTime;
    const rumble = driving ? Math.sin(t * 38) * 0.008 + Math.sin(t * 11) * 0.004 * Math.min(1, Math.abs(s.speed) / 3) : 0;
    body.current.position.y = rumble + Math.sin(s.bounce * Math.PI) * 0.08;
    body.current.rotation.z = -s.steer * clamp(s.speed / MAX_FWD, -1, 1) * 0.05;
    spins.current.forEach((w) => w && (w.rotation.x = s.spin));
    steerL.current.rotation.y = s.steer * 0.45;
    steerR.current.rotation.y = s.steer * 0.45;
    wheel.current.rotation.z = -s.steer * 1.4;
    flag.current.rotation.y = Math.sin(t * 6) * 0.3 - clamp(s.speed, 0, 10) * 0.05;
    jeepState.x = s.x;
    jeepState.y = s.y;
    jeepState.air = s.air;
    jeepState.z = s.z;
    jeepState.heading = s.heading;
    jeepState.speed = s.speed;

    if (!driving) return;
    // ---------------------------------------------------------------- Anet in the driver's seat
    r.updateMatrixWorld();
    seatW.copy(SEAT).applyMatrix4(r.matrixWorld);
    player.ride = { x: seatW.x, y: seatW.y - HIP, z: seatW.z, facing: s.heading, pose: 'drive', phase: s.steer };
    player.vehicle = { kind: 'jeep', x: r.position.x, y: r.position.y, z: r.position.z, heading: s.heading };

    // camera: a little further back, easing round behind the jeep while it drives
    if (!g.paused && !g.cinematic) {
      const since = performance.now() - input.lastLookTime;
      if (since > 1500 && Math.abs(s.speed) > 1 && !g.dialogue) {
        const behind = s.heading + (s.speed < 0 ? 0 : Math.PI);
        cameraState.yaw += angleDelta(cameraState.yaw, behind) * damp(1.6, dt);
        cameraState.pitch += (0.34 - cameraState.pitch) * damp(1.2, dt);
      }
      cameraState.distance += (Math.max(7.2, Math.min(9.5, 7.2 + Math.abs(s.speed) * 0.2)) - cameraState.distance) * damp(1.5, dt);
    }

    // ---------------------------------------------------------------- balloons and the festival
    if (locked) return;
    const jl = g.level.jeep;
    for (const b of BALLOONS) {
      if (jl.balloons.includes(b.id)) continue;
      if (Math.hypot(b.x - s.x, b.z - s.z) < 1.7) {
        const n = jl.balloons.length + 1;
        setJeep({ balloons: [...jl.balloons, b.id] });
        audio.sfx('pop', { pitch: 1 + n * 0.06 });
        audio.sfx('star', { pitch: 1 + n * 0.05, volume: 0.6 });
        spawnBurst(b.x, world.height(b.x, b.z) + 1.7, b.z, b.color, 34, { speed: 3.2 });
        if (n === BALLOONS.length) toast(tr().jeep.allBalloons, tr().jeep.balloonCount(n, BALLOONS.length), '🎈');
        break;
      }
    }
    if (!jl.arrived && !jeepControl.busy && Math.hypot(s.x - VALLEY.x, s.z - VALLEY.z) < VALLEY.r - 5) arrive();
  });

  return (
    <>
      {BALLOONS.map((b) => (
        <Balloon key={b.id} {...b} />
      ))}
      <group ref={root} position={[JEEP_HOME.x, 0, JEEP_HOME.z]}>
        <JeepShape m={m} style={style} cargoJob={cargoJob} refs={{ body, wheel, flag, spins, steerL, steerR }} />
      </group>
    </>
  );
}
