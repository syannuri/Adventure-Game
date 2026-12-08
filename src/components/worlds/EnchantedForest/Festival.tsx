/**
 * Happy Valley festival (World 1, beyond the eastern hills) and the crowd of forest friends.
 *
 * The festival square has a ferris wheel, a stage with a drum band, snack stalls, bunting and a
 * balloon arch at the road's end. Little animal villagers fill it: some dance in a ring, some watch
 * the band, some queue at the stalls, others stroll about. More of them line the road and wait near
 * the jeep to wave Anet off. They turn to look at Anet when she comes close and wave; when the jeep
 * honks or Anet arrives they all jump and cheer.
 *
 * Everything here is cheap primitives with shared materials; the valley group is hidden while Anet is
 * far away in the forest.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Sparkles } from '@react-three/drei';
import { PLAZA, ROAD, VALLEY, JEEP_HOME, terrainHeight } from './layout';
import { player } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { jeepEvents, jeepState } from '../../gameplay/vehicles/Jeep';
import { angleDelta, damp, mulberry32 } from '../../../utils/math';
import { useEffect } from 'react';
import { useGame } from '../../../systems/store';

// ------------------------------------------------------------------ shared geometry + materials

const GEO = {
  ball: new THREE.SphereGeometry(1, 14, 10),
  lowBall: new THREE.SphereGeometry(1, 8, 6),
  cone: new THREE.ConeGeometry(1, 1, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  tri: (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0, -0.75, 0]), 3));
    g.computeVertexNormals();
    return g;
  })(),
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, opts: { emissive?: number; double?: boolean } = {}) {
  const key = color + (opts.emissive ?? 0) + (opts.double ? 'd' : '');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, emissive: opts.emissive ? color : '#000000', emissiveIntensity: opts.emissive ?? 0, side: opts.double ? THREE.DoubleSide : THREE.FrontSide });
    matCache.set(key, m);
  }
  return m;
}

// ------------------------------------------------------------------ villagers

type Species = 'bunny' | 'bear' | 'fox' | 'deer' | 'hedgehog' | 'cat' | 'frog' | 'mouse';
type Act = 'dance' | 'watch' | 'stroll' | 'cheer' | 'shop' | 'drum';
interface Villager {
  species: Species;
  x: number;
  z: number;
  face: number;
  act: Act;
  scale: number;
  /** clothes colour (scarf / dress) */
  cloth: string;
  /** dance ring / stroll area centre and radius */
  cx?: number;
  cz?: number;
  cr?: number;
  phase: number;
}

const FUR: Record<Species, { fur: string; belly: string }> = {
  bunny: { fur: '#f4eee6', belly: '#ffd6e2' },
  bear: { fur: '#a0683f', belly: '#d9a877' },
  fox: { fur: '#ee8a3c', belly: '#fff2e0' },
  deer: { fur: '#c38a55', belly: '#f3dcc0' },
  hedgehog: { fur: '#8a6a52', belly: '#f0d4b4' },
  cat: { fur: '#9aa3b5', belly: '#f2f2f6' },
  frog: { fur: '#7fcf5a', belly: '#e6f7b0' },
  mouse: { fur: '#b9aaa0', belly: '#f6e3e0' },
};
const CLOTHES = ['#ff6f91', '#ffd23f', '#4aa8ff', '#9b6bff', '#2fbf8f', '#ff9f43', '#ffffff'];
const SPECIES: Species[] = ['bunny', 'bear', 'fox', 'deer', 'hedgehog', 'cat', 'frog', 'mouse'];

interface Parts {
  root: THREE.Group;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
}

function Ears({ species, fur, belly }: { species: Species; fur: THREE.Material; belly: THREE.Material }) {
  switch (species) {
    case 'bunny':
      return (
        <>
          {[0.09, -0.09].map((x) => (
            <group key={x} position={[x, 0.2, -0.02]} rotation={[0, 0, x > 0 ? -0.15 : 0.15]}>
              <mesh geometry={GEO.lowBall} material={fur} position={[0, 0.14, 0]} scale={[0.05, 0.16, 0.035]} />
              <mesh geometry={GEO.lowBall} material={belly} position={[0, 0.14, 0.02]} scale={[0.03, 0.12, 0.02]} />
            </group>
          ))}
        </>
      );
    case 'bear':
    case 'mouse':
      return (
        <>
          {[0.13, -0.13].map((x) => (
            <mesh key={x} geometry={GEO.lowBall} material={fur} position={[x, 0.16, -0.02]} scale={species === 'mouse' ? [0.1, 0.1, 0.03] : [0.06, 0.06, 0.04]} />
          ))}
        </>
      );
    case 'fox':
    case 'cat':
      return (
        <>
          {[0.1, -0.1].map((x) => (
            <mesh key={x} geometry={GEO.cone} material={fur} position={[x, 0.22, 0]} scale={[0.06, 0.13, 0.04]} rotation-z={x > 0 ? -0.25 : 0.25} />
          ))}
        </>
      );
    case 'deer':
      return (
        <>
          {[0.1, -0.1].map((x) => (
            <group key={x}>
              <mesh geometry={GEO.lowBall} material={fur} position={[x * 1.6, 0.1, -0.02]} scale={[0.07, 0.035, 0.03]} />
              <mesh geometry={GEO.cyl} material={mat('#e9d2a8')} position={[x * 0.8, 0.28, -0.03]} scale={[0.015, 0.18, 0.015]} rotation-z={x > 0 ? -0.3 : 0.3} />
              <mesh geometry={GEO.cyl} material={mat('#e9d2a8')} position={[x * 1.1, 0.33, -0.03]} scale={[0.012, 0.08, 0.012]} rotation-z={x > 0 ? 0.6 : -0.6} />
            </group>
          ))}
        </>
      );
    case 'hedgehog':
      return (
        <>
          {Array.from({ length: 9 }, (_, k) => {
            const a = (k / 9) * Math.PI * 1.6 - Math.PI * 0.8;
            return <mesh key={k} geometry={GEO.cone} material={mat('#5d4434')} position={[Math.sin(a) * 0.15, 0.08 + Math.cos(a) * 0.1, -0.1]} rotation={[-0.9, 0, -a * 0.8]} scale={[0.045, 0.14, 0.045]} />;
          })}
        </>
      );
    case 'frog':
      return (
        <>
          {[0.09, -0.09].map((x) => (
            <mesh key={x} geometry={GEO.lowBall} material={fur} position={[x, 0.14, 0.04]} scale={0.07} />
          ))}
        </>
      );
  }
}

function VillagerModel({ v, onParts }: { v: Villager; onParts: (p: Parts) => void }) {
  const refs = { root: useRef<THREE.Group>(null!), body: useRef<THREE.Group>(null!), armL: useRef<THREE.Group>(null!), armR: useRef<THREE.Group>(null!), head: useRef<THREE.Group>(null!) };
  useEffect(() => {
    onParts({ root: refs.root.current, body: refs.body.current, armL: refs.armL.current, armR: refs.armR.current, head: refs.head.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const c = FUR[v.species];
  const fur = mat(c.fur);
  const belly = mat(c.belly);
  const cloth = mat(v.cloth);
  const dark = mat('#2a1c18');
  const big = v.species === 'bear' ? 1.2 : v.species === 'mouse' || v.species === 'hedgehog' ? 0.85 : 1;
  const eyeY = v.species === 'frog' ? 0.14 : 0.03;
  return (
    <group ref={refs.root} position={[v.x, 0, v.z]} rotation-y={v.face} scale={v.scale * big}>
      <group ref={refs.body}>
        {/* legs */}
        {[0.08, -0.08].map((x) => (
          <mesh key={x} geometry={GEO.cyl} material={fur} position={[x, 0.1, 0]} scale={[0.05, 0.2, 0.05]} />
        ))}
        {/* body + dress / scarf */}
        <mesh geometry={GEO.ball} material={cloth} position={[0, 0.3, 0]} scale={[0.19, 0.22, 0.17]} castShadow />
        <mesh geometry={GEO.ball} material={belly} position={[0, 0.34, 0.08]} scale={[0.12, 0.13, 0.1]} />
        {/* arms */}
        <group ref={refs.armL} position={[0.17, 0.4, 0]}>
          <mesh geometry={GEO.lowBall} material={fur} position={[0, -0.1, 0]} scale={[0.045, 0.12, 0.045]} />
        </group>
        <group ref={refs.armR} position={[-0.17, 0.4, 0]}>
          <mesh geometry={GEO.lowBall} material={fur} position={[0, -0.1, 0]} scale={[0.045, 0.12, 0.045]} />
        </group>
        {/* head */}
        <group ref={refs.head} position={[0, 0.66, 0]}>
          <mesh geometry={GEO.ball} material={fur} scale={[0.19, 0.17, 0.17]} castShadow />
          {/* muzzle */}
          {v.species === 'fox' || v.species === 'deer' || v.species === 'mouse' ? (
            <mesh geometry={GEO.cone} material={belly} position={[0, -0.03, 0.17]} rotation-x={Math.PI / 2} scale={[0.07, 0.12, 0.06]} />
          ) : (
            <mesh geometry={GEO.lowBall} material={belly} position={[0, -0.04, 0.13]} scale={[0.09, 0.065, 0.06]} />
          )}
          <mesh geometry={GEO.lowBall} material={v.species === 'frog' ? mat('#e05a6a') : dark} position={[0, v.species === 'frog' ? -0.07 : -0.01, v.species === 'fox' || v.species === 'deer' || v.species === 'mouse' ? 0.29 : 0.19]} scale={v.species === 'frog' ? [0.08, 0.012, 0.02] : 0.025} />
          {[0.07, -0.07].map((x) => (
            <mesh key={x} geometry={GEO.lowBall} material={dark} position={[x, eyeY, v.species === 'frog' ? 0.09 : 0.145]} scale={[0.025, 0.032, 0.02]} />
          ))}
          {/* rosy cheeks */}
          {[0.11, -0.11].map((x) => (
            <mesh key={x} geometry={GEO.lowBall} material={mat('#ff9fb0')} position={[x, -0.04, 0.12]} scale={[0.03, 0.018, 0.01]} />
          ))}
          <Ears species={v.species} fur={fur} belly={belly} />
          {/* a party hat for some */}
          {v.phase % 1 > 0.6 && (
            <mesh geometry={GEO.cone} material={cloth} position={[0.04, v.species === 'bunny' ? 0.2 : 0.22, 0]} rotation-z={-0.2} scale={[0.07, 0.16, 0.07]} />
          )}
        </group>
      </group>
    </group>
  );
}

/** the crowd layout: deterministic so it looks the same each visit */
function buildCrowd(): { festival: Villager[]; road: Villager[] } {
  const rnd = mulberry32(2024);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const mk = (x: number, z: number, face: number, act: Act, extra: Partial<Villager> = {}): Villager => ({
    species: pick(SPECIES),
    x,
    z,
    face,
    act,
    scale: 1.05 + rnd() * 0.35,
    cloth: pick(CLOTHES),
    phase: rnd() * 10,
    ...extra,
  });
  const festival: Villager[] = [];
  // a dancing ring round the maypole in the middle of the square
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    festival.push(mk(PLAZA.x + Math.cos(a) * 3, PLAZA.z + Math.sin(a) * 3, 0, 'dance', { cx: PLAZA.x, cz: PLAZA.z, cr: 3, phase: a }));
  }
  // the audience in front of the stage
  const stage = STAGE;
  for (let k = 0; k < 9; k++) {
    const row = Math.floor(k / 5);
    const col = (k % 5) - 2 + row * 0.5;
    const x = stage.x + col * 0.9;
    const z = stage.z + 3.2 + row * 0.9;
    festival.push(mk(x, z, Math.PI, 'watch'));
  }
  // the band on stage
  festival.push(mk(stage.x - 0.9, stage.z, 0, 'drum', { species: 'bear', cloth: '#ff6f91' }));
  festival.push(mk(stage.x + 0.9, stage.z, 0, 'drum', { species: 'frog', cloth: '#ffd23f' }));
  // customers at the stalls
  for (const s of STALLS) {
    if (s.game) continue; // the ring-toss stall is kept free for Anet
    for (let k = 0; k < 2; k++) {
      const off = (k - 0.5) * 0.9;
      const fx = Math.sin(s.rot);
      const fz = Math.cos(s.rot);
      festival.push(mk(s.x + fx * 1.7 + fz * off, s.z + fz * 1.7 - fx * off, s.rot + Math.PI, 'shop'));
    }
  }
  // strolling about the square
  for (let k = 0; k < 9; k++) {
    const a = rnd() * Math.PI * 2;
    const r = 5.5 + rnd() * 3;
    festival.push(mk(PLAZA.x + Math.cos(a) * r, PLAZA.z + Math.sin(a) * r, rnd() * 6, 'stroll', { cx: PLAZA.x, cz: PLAZA.z, cr: r }));
  }
  // welcome crowd at the arch
  const end = ROAD[ROAD.length - 1];
  for (let k = 0; k < 6; k++) {
    const side = k % 2 ? 1 : -1;
    festival.push(mk(end[0] - 3 + Math.floor(k / 2) * 1.4, end[1] + side * 3.3, side > 0 ? Math.PI : 0, 'cheer'));
  }

  // road: cheering friends along the way, and a send-off crowd at the jeep
  const road: Villager[] = [];
  const along = [
    [12, 21.4, 1],
    [21, 21.6, -1],
    [30, 20.6, 1],
    [38, 20.3, -1],
    [46, 21.8, 1],
  ];
  for (const [x, z, side] of along) {
    for (let k = 0; k < 2; k++) road.push(mk(x + k * 1.1, z + side * 3.4, side > 0 ? Math.PI : 0, 'cheer'));
  }
  for (let k = 0; k < 4; k++) road.push(mk(JEEP_HOME.x - 1.2 + k * 1.05, JEEP_HOME.z - 2.9, 0.1, 'cheer'));
  return { festival, road };
}

// ------------------------------------------------------------------ festival props

export const STAGE = { x: VALLEY.x - 1, z: VALLEY.z - 11.5 };
export const WHEEL = { x: VALLEY.x + 12.5, z: VALLEY.z - 6, r: 4.6, rotY: -0.5, hub: 4.6 + 2.25, cars: 8 };
/** the ferris wheel's live turn (radians) and speed: the ride speeds it up while Anet is aboard */
export const ferris = { rot: 0, speed: 0.22 };
/** where gondola k hangs right now: its pivot in world space */
export function gondolaPivot(k: number) {
  const a = (k / WHEEL.cars) * Math.PI * 2 + Math.PI / WHEEL.cars + ferris.rot;
  const lx = Math.cos(a) * WHEEL.r;
  const ly = Math.sin(a) * WHEEL.r + WHEEL.hub;
  const c = Math.cos(WHEEL.rotY);
  const sn = Math.sin(WHEEL.rotY);
  return { x: WHEEL.x + lx * c, y: terrainHeight(WHEEL.x, WHEEL.z) + ly, z: WHEEL.z - lx * sn, a };
}
export const STALLS = [
  { x: VALLEY.x - 7, z: VALLEY.z - 7.5, rot: Math.atan2(7, 7.5), color: '#ff6f91' },
  { x: VALLEY.x - 7.5, z: VALLEY.z + 8.5, rot: Math.PI * 0.75, color: '#4aa8ff' },
  { x: VALLEY.x + 3, z: VALLEY.z + 10.8, rot: Math.PI, color: '#ffd23f', game: true },
  { x: VALLEY.x + 10, z: VALLEY.z + 6, rot: -Math.PI * 0.7, color: '#2fbf8f' },
];

function Stall({ x, z, rot, color, game }: (typeof STALLS)[number]) {
  const y = terrainHeight(x, z);
  const goods = ['#ff5a6e', '#ffd23f', '#9df07a', '#c58bff', '#ff9f43'];
  return (
    <group position={[x, y, z]} rotation-y={rot}>
      {/* counter */}
      <mesh geometry={GEO.box} material={mat('#c98a52')} position={[0, 0.45, 0.4]} scale={[2.1, 0.9, 0.5]} castShadow receiveShadow />
      <mesh geometry={GEO.box} material={mat('#fff4e0')} position={[0, 0.92, 0.4]} scale={[2.2, 0.06, 0.6]} />
      {/* goods on the counter */}
      {!game &&
        goods.map((c, i) => (
        <mesh key={i} geometry={GEO.lowBall} material={mat(c)} position={[-0.8 + i * 0.4, 1.02, 0.4]} scale={0.09} />
      ))}
      {/* posts + striped roof */}
      {[-1, 1].map((sx) =>
        [-0.5, 0.6].map((sz) => <mesh key={`${sx}${sz}`} geometry={GEO.cyl} material={mat('#ffffff')} position={[sx * 1.0, 1.1, sz]} scale={[0.05, 2.2, 0.05]} />),
      )}
      {Array.from({ length: 6 }, (_, k) => (
        <mesh key={k} geometry={GEO.box} material={mat(k % 2 ? '#ffffff' : color)} position={[-0.92 + k * 0.37, 2.32 - 0.0, 0.05]} rotation-x={-0.25} scale={[0.37, 0.06, 1.6]} castShadow />
      ))}
      {/* scalloped edge */}
      {Array.from({ length: 6 }, (_, k) => (
        <mesh key={k} geometry={GEO.lowBall} material={mat(k % 2 ? '#ffffff' : color)} position={[-0.92 + k * 0.37, 2.1, 0.86]} scale={[0.18, 0.12, 0.05]} />
      ))}
    </group>
  );
}

/** night: a ring of chasing light bulbs on each rim of the ferris wheel */
const BULBS = 40;
function WheelLights() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const geo = useMemo(() => new THREE.SphereGeometry(0.11, 8, 6), []);
  const matl = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const cols = useMemo(() => ['#ff5a6e', '#ffd23f', '#7fe8ff', '#7be07a', '#ff7fc0'].map((c) => new THREE.Color(c)), []);
  useEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < BULBS * 2; i++) {
      const a = ((i % BULBS) / BULBS) * Math.PI * 2;
      m.makeTranslation(Math.cos(a) * (WHEEL.r + 0.02), Math.sin(a) * (WHEEL.r + 0.02), i < BULBS ? 0.52 : -0.52);
      ref.current.setMatrixAt(i, m);
      ref.current.setColorAt(i, cols[0]);
    }
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [cols]);
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < BULBS * 2; i++) {
      const k = i % BULBS;
      // colour bands chase round the rim; every other bulb twinkles
      const band = Math.floor((k + t * 6) / 4) % cols.length;
      const on = 0.55 + 0.45 * Math.max(0, Math.sin(t * 5 + k * 0.9));
      c.copy(cols[band]).multiplyScalar(on * 1.6);
      ref.current.setColorAt(i, c);
    }
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, matl, BULBS * 2]} />;
}

function FerrisWheel() {
  const night = useGame((s) => s.night);
  const wheel = useRef<THREE.Group>(null!);
  const cars = useRef<THREE.Group[]>([]);
  const y = terrainHeight(WHEEL.x, WHEEL.z);
  const n = 8;
  const colors = ['#ff6f91', '#ffd23f', '#4aa8ff', '#2fbf8f', '#9b6bff', '#ff9f43', '#ff5a6e', '#7fd6ff'];
  useFrame((_, dt) => {
    if (!wheel.current) return;
    ferris.rot += Math.min(dt, 0.05) * ferris.speed;
    wheel.current.rotation.z = ferris.rot;
    // gondolas hang straight down
    cars.current.forEach((c) => c && (c.rotation.z = -wheel.current.rotation.z));
  });
  const hub = WHEEL.hub;
  return (
    <group position={[WHEEL.x, y, WHEEL.z]} rotation-y={WHEEL.rotY}>
      {/* A-frame legs */}
      {[-0.7, 0.7].map((zz) =>
        [-1, 1].map((sx) => (
          <mesh key={`${zz}${sx}`} geometry={GEO.cyl} material={mat('#ffffff')} position={[sx * 1.4, hub / 2, zz]} rotation-z={sx * 0.29} scale={[0.1, hub * 1.05, 0.1]} castShadow />
        )),
      )}
      <mesh geometry={GEO.box} material={mat('#5aa0e0')} position={[0, 0.15, 0]} scale={[4.4, 0.3, 2.2]} receiveShadow />
      <group ref={wheel} position={[0, hub, 0]}>
        <mesh geometry={GEO.cyl} material={mat('#ffd23f', { emissive: night ? 1.2 : 0 })} rotation-x={Math.PI / 2} scale={[0.35, 1.7, 0.35]} />
        {night && <WheelLights />}
        {[-0.45, 0.45].map((zz) => (
          <mesh key={zz} position={[0, 0, zz]} material={mat('#ff6f91')}>
            <torusGeometry args={[WHEEL.r, 0.07, 8, 48]} />
          </mesh>
        ))}
        {Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2;
          return (
            <group key={k} rotation-z={a}>
              {[-0.45, 0.45].map((zz) => (
                <mesh key={zz} geometry={GEO.cyl} material={mat('#ffffff')} position={[0, WHEEL.r / 2, zz]} scale={[0.04, WHEEL.r, 0.04]} />
              ))}
              {/* light bulbs on the rim */}
              <mesh geometry={GEO.lowBall} material={mat('#fff3a0', { emissive: 1.4 })} position={[0, WHEEL.r, 0.52]} scale={0.09} />
            </group>
          );
        })}
        {Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2 + Math.PI / n;
          return (
            <group key={k} position={[Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, 0]} ref={(g) => void (g && (cars.current[k] = g))}>
              {/* an open tub hanging under a little roof: there is room for Anet to sit inside */}
              <mesh geometry={GEO.cone} material={mat(colors[(k + 3) % n])} position={[0, -0.12, 0]} scale={[0.75, 0.3, 0.65]} castShadow />
              {[-0.42, 0.42].map((xx) => (
                <mesh key={xx} geometry={GEO.cyl} material={mat('#ffffff')} position={[xx, -0.78, 0]} scale={[0.03, 1.2, 0.03]} />
              ))}
              <mesh geometry={GEO.box} material={mat(colors[k])} position={[0, -1.6, 0]} scale={[1.0, 0.42, 0.85]} castShadow />
              <mesh geometry={GEO.box} material={mat('#fff4e0')} position={[0, -1.38, 0]} scale={[1.04, 0.05, 0.89]} />
            </group>
          );
        })}
      </group>
    </group>
  );
}

function Stage() {
  const y = terrainHeight(STAGE.x, STAGE.z);
  return (
    <group position={[STAGE.x, y, STAGE.z]}>
      <mesh geometry={GEO.box} material={mat('#c98a52')} position={[0, 0.3, 0]} scale={[4.6, 0.6, 2.6]} castShadow receiveShadow />
      <mesh geometry={GEO.box} material={mat('#9b6bff')} position={[0, 2.1, -1.25]} scale={[4.6, 3.0, 0.12]} castShadow />
      {/* curtains */}
      {[-2.05, 2.05].map((x) => (
        <mesh key={x} geometry={GEO.cyl} material={mat('#e0405a')} position={[x, 1.9, -1.0]} scale={[0.32, 2.6, 0.2]} />
      ))}
      <mesh geometry={GEO.box} material={mat('#e0405a')} position={[0, 3.55, -1.0]} scale={[4.8, 0.4, 0.3]} />
      {/* stars on the back wall */}
      {[-1.2, 0, 1.2].map((x, i) => (
        <mesh key={x} geometry={GEO.cone} material={mat(['#ffd23f', '#ffffff', '#7fd6ff'][i], { emissive: 0.6 })} position={[x, 2.5 + (i % 2) * 0.4, -1.17]} rotation-x={Math.PI / 2} scale={[0.28, 0.06, 0.28]} />
      ))}
      {/* drums for the band */}
      {[-0.9, 0.9].map((x) => (
        <group key={x} position={[x, 0.6, 0.55]}>
          <mesh geometry={GEO.cyl} material={mat('#ff6f91')} position={[0, 0.25, 0]} scale={[0.28, 0.5, 0.28]} />
          <mesh geometry={GEO.cyl} material={mat('#fff4e0')} position={[0, 0.51, 0]} scale={[0.27, 0.02, 0.27]} />
        </group>
      ))}
    </group>
  );
}

/** bunting: little flag triangles on strings between poles round the square */
function Bunting() {
  const night = useGame((s) => s.night);
  const { poles, flags } = useMemo(() => {
    const poles: { x: number; z: number }[] = [];
    const n = 10;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.2;
      poles.push({ x: PLAZA.x + Math.cos(a) * (PLAZA.r + 0.6), z: PLAZA.z + Math.sin(a) * (PLAZA.r + 0.6) });
    }
    const flags: { x: number; y: number; z: number; rot: number; color: string }[] = [];
    const colors = ['#ff6f91', '#ffd23f', '#4aa8ff', '#2fbf8f', '#9b6bff', '#ff9f43'];
    const top = (p: { x: number; z: number }) => terrainHeight(p.x, p.z) + 3.1;
    // strings from each pole to the maypole in the middle and to the next pole
    const mid = { x: PLAZA.x, z: PLAZA.z, y: terrainHeight(PLAZA.x, PLAZA.z) + 5.2 };
    poles.forEach((p, k) => {
      const q = poles[(k + 1) % n];
      type P3 = { x: number; z: number; y: number };
      const segs: [P3, P3][] = [[{ ...p, y: top(p) }, { ...q, y: top(q) }]];
      if (k % 2 === 0) segs.push([{ ...p, y: top(p) }, mid]);
      for (const [a, b] of segs) {
        const m = Math.max(4, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 0.55));
        for (let i = 1; i < m; i++) {
          const t = i / m;
          const sag = Math.sin(t * Math.PI) * 0.45;
          flags.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - sag, z: a.z + (b.z - a.z) * t, rot: Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, color: colors[(i + k) % colors.length] });
        }
      }
    });
    return { poles, flags };
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    flags.forEach((f, i) => {
      e.set(0, f.rot, 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(f.x, f.y, f.z), q, new THREE.Vector3(0.36, 0.36, 0.36));
      ref.current.setMatrixAt(i, m);
      ref.current.setColorAt(i, c.set(f.color));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [flags]);
  const my = terrainHeight(PLAZA.x, PLAZA.z);
  return (
    <>
      {poles.map((p, i) => (
        <group key={i} position={[p.x, terrainHeight(p.x, p.z), p.z]}>
          <mesh geometry={GEO.cyl} material={mat('#ffffff')} position={[0, 1.6, 0]} scale={[0.06, 3.2, 0.06]} castShadow />
          <mesh geometry={GEO.lowBall} material={mat(i % 2 ? '#ffd23f' : '#ff6f91', { emissive: 0.5 })} position={[0, 3.25, 0]} scale={0.14} />
        </group>
      ))}
      {/* maypole */}
      <mesh geometry={GEO.cyl} material={mat('#ffffff')} position={[PLAZA.x, my + 2.7, PLAZA.z]} scale={[0.1, 5.4, 0.1]} castShadow />
      <mesh geometry={GEO.lowBall} material={mat('#ffd23f', { emissive: 0.5 })} position={[PLAZA.x, my + 5.45, PLAZA.z]} scale={0.22} />
      {['#ff6f91', '#4aa8ff', '#2fbf8f', '#9b6bff'].map((c, i) => (
        <mesh key={c} geometry={GEO.cyl} material={mat(c)} position={[PLAZA.x, my + 1.2 + i * 1.0, PLAZA.z]} scale={[0.14, 0.25, 0.14]} />
      ))}
      <instancedMesh ref={ref} args={[GEO.tri, mat('#ffffff', { double: true }), flags.length]} />
      {night && <StringLanterns flags={flags} />}
    </>
  );
}

/** night: little glowing paper lanterns hang between the bunting flags */
function StringLanterns({ flags }: { flags: { x: number; y: number; z: number; color: string }[] }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const list = useMemo(() => flags.filter((_, i) => i % 3 === 1), [flags]);
  const geo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const matl = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const warm = ['#ffb35a', '#ff7a6e', '#ffd27a', '#ff9fd0'];
    list.forEach((f, i) => {
      m.makeScale(0.14, 0.18, 0.14).setPosition(f.x, f.y - 0.32, f.z);
      ref.current.setMatrixAt(i, m);
      ref.current.setColorAt(i, c.set(warm[i % warm.length]).multiplyScalar(1.4));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [list]);
  return <instancedMesh ref={ref} args={[geo, matl, list.length]} />;
}

/** a balloon arch over the road where it enters the valley */
function Arch() {
  const [ex, ez] = ROAD[ROAD.length - 2];
  const [fx, fz] = ROAD[ROAD.length - 1];
  const x = (ex + fx) / 2 + 2;
  const z = (ez + fz) / 2;
  const rot = Math.atan2(fx - ex, fz - ez);
  const y = terrainHeight(x, z);
  const colors = ['#ff6f91', '#ffd23f', '#4aa8ff', '#2fbf8f', '#9b6bff', '#ffffff'];
  const balls = useMemo(() => {
    const out: { x: number; y: number; c: string }[] = [];
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      out.push({ x: Math.cos(a) * 3.2, y: Math.sin(a) * 3.6 + 0.2, c: colors[i % colors.length] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <group position={[x, y, z]} rotation-y={rot}>
      {balls.map((b, i) => (
        <mesh key={i} geometry={GEO.ball} material={mat(b.c)} position={[b.x, b.y, 0]} scale={0.38} castShadow />
      ))}
      {/* the welcome banner */}
      <mesh geometry={GEO.box} material={mat('#fff4e0')} position={[0, 3.0, 0.05]} scale={[3.4, 0.6, 0.06]} />
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} geometry={GEO.lowBall} material={mat(colors[i % 5], { emissive: 0.3 })} position={[-1.35 + i * 0.45, 3.0, 0.1]} scale={0.13} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ the crowd behaviour

function Crowd({ list, far }: { list: Villager[]; far: { x: number; z: number; r: number } | null }) {
  const parts = useRef<(Parts | null)[]>([]);
  const group = useRef<THREE.Group>(null!);
  const st = useMemo(() => list.map((v) => ({ x: v.x, z: v.z, face: v.face, wave: 0, cheer: 0, gx: v.x, gz: v.z, wait: 0 })), [list]);
  const ground = useMemo(() => list.map((v) => terrainHeight(v.x, v.z)), [list]);

  // the crowd is solid so Anet and the jeep go round them
  useEffect(() => {
    const w = getWorldPhysics();
    const cols: CircleCollider[] = list.filter((v) => v.act !== 'dance' && v.act !== 'stroll').map((v) => ({ x: v.x, z: v.z, r: 0.3 * v.scale }));
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [list]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const now = performance.now();
    const p = player.position;
    if (far) {
      const vis = Math.hypot(p.x - far.x, p.z - far.z) < far.r;
      group.current.visible = vis;
      if (!vis) return;
    }
    const honk = (now - jeepEvents.honk) / 1000;
    const cheerAll = (now - jeepEvents.cheer) / 1000;
    for (let i = 0; i < list.length; i++) {
      const pr = parts.current[i];
      if (!pr) continue;
      const v = list[i];
      const s = st[i];
      const ph = v.phase;
      // who is Anet (or her jeep) close to?
      const dA = Math.hypot(p.x - s.x, p.z - s.z);
      const dJ = Math.hypot(jeepState.x - s.x, jeepState.z - s.z);
      const near = dA < 4.5;
      const jeepBy = dJ < 9 && Math.abs(jeepState.speed) > 2;
      const excited = (honk < 1.6 && dJ < 28) || cheerAll < 3 || (v.act === 'cheer' && jeepBy);
      s.cheer += ((excited ? 1 : 0) - s.cheer) * damp(excited ? 10 : 3, dt);
      s.wave += ((near && !excited ? 1 : 0) - s.wave) * damp(5, dt);

      let hop = 0;
      let swayZ = 0;
      let armL = 0.25;
      let armR = -0.25;
      let armLx = 0;
      let armRx = 0;
      let wantFace = s.face;
      switch (v.act) {
        case 'dance': {
          const a = ph + t * 0.45;
          s.x = (v.cx ?? v.x) + Math.cos(a) * (v.cr ?? 3);
          s.z = (v.cz ?? v.z) + Math.sin(a) * (v.cr ?? 3);
          wantFace = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI; // facing along the ring
          hop = Math.abs(Math.sin(t * 5 + ph)) * 0.12;
          armL = 1.6 + Math.sin(t * 5 + ph) * 0.4;
          armR = -1.6 - Math.sin(t * 5 + ph) * 0.4;
          swayZ = Math.sin(t * 2.5 + ph) * 0.12;
          break;
        }
        case 'watch': {
          swayZ = Math.sin(t * 2.4 + ph) * 0.1;
          hop = Math.max(0, Math.sin(t * 4.8 + ph)) * 0.03;
          // clapping
          const clap = Math.sin(t * 9 + ph);
          armLx = -1.1;
          armRx = -1.1;
          armL = 0.15 + clap * 0.18;
          armR = -0.15 - clap * 0.18;
          break;
        }
        case 'drum': {
          const beat = Math.sin(t * 8 + (v.species === 'frog' ? 1.5 : 0));
          armLx = -1.0 + beat * 0.5;
          armRx = -1.0 - beat * 0.5;
          hop = Math.max(0, Math.sin(t * 4)) * 0.04;
          break;
        }
        case 'shop': {
          swayZ = Math.sin(t * 1.3 + ph) * 0.05;
          armRx = -0.6 + Math.sin(t * 1.7 + ph) * 0.3;
          break;
        }
        case 'stroll': {
          // walk to a random point on the square, wait a moment, pick another
          const dx = s.gx - s.x;
          const dz = s.gz - s.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.2) {
            s.wait -= dt;
            if (s.wait <= 0) {
              const a = Math.random() * Math.PI * 2;
              const r = 4.5 + Math.random() * 4.5;
              s.gx = (v.cx ?? v.x) + Math.cos(a) * r;
              s.gz = (v.cz ?? v.z) + Math.sin(a) * r;
              s.wait = 1.5 + Math.random() * 3;
            }
          } else if (!near) {
            const sp = 0.9;
            s.x += (dx / d) * sp * dt;
            s.z += (dz / d) * sp * dt;
            wantFace = Math.atan2(dx, dz);
            hop = Math.abs(Math.sin(t * 7 + ph)) * 0.05;
            armLx = Math.sin(t * 7 + ph) * 0.5;
            armRx = -Math.sin(t * 7 + ph) * 0.5;
          }
          break;
        }
        case 'cheer': {
          swayZ = Math.sin(t * 1.8 + ph) * 0.06;
          break;
        }
      }
      // look at Anet (or the jeep) when she is close
      if (near) wantFace = Math.atan2(p.x - s.x, p.z - s.z);
      else if (jeepBy && v.act === 'cheer') wantFace = Math.atan2(jeepState.x - s.x, jeepState.z - s.z);
      if (v.act !== 'dance' || near) s.face += angleDelta(s.face, wantFace) * damp(near || jeepBy ? 6 : 3, dt);
      else s.face = wantFace;

      // wave at Anet (right arm up, swinging)
      if (s.wave > 0.01) {
        armR = armR * (1 - s.wave) + (-2.5 + Math.sin(t * 9 + ph) * 0.35) * s.wave;
        armRx *= 1 - s.wave;
      }
      // cheer: both arms up and little jumps
      if (s.cheer > 0.01) {
        armL = armL * (1 - s.cheer) + (2.6 + Math.sin(t * 12 + ph) * 0.2) * s.cheer;
        armR = armR * (1 - s.cheer) + (-2.6 - Math.sin(t * 12 + ph) * 0.2) * s.cheer;
        armLx *= 1 - s.cheer;
        armRx *= 1 - s.cheer;
        hop = hop * (1 - s.cheer) + Math.abs(Math.sin(t * 7 + ph)) * 0.28 * s.cheer;
      }

      const gy = v.act === 'drum' || v.act === 'dance' || v.act === 'stroll' ? (v.act === 'drum' ? ground[i] + 0.6 : terrainHeight(s.x, s.z)) : ground[i];
      pr.root.position.set(s.x, gy + hop, s.z);
      pr.root.rotation.y = s.face;
      pr.body.rotation.z = swayZ;
      pr.armL.rotation.set(armLx, 0, armL);
      pr.armR.rotation.set(armRx, 0, armR);
      pr.head.rotation.set(Math.sin(t * 1.1 + ph) * 0.05, Math.sin(t * 0.7 + ph) * 0.15, swayZ * 0.6);
    }
  });

  return (
    <group ref={group}>
      {list.map((v, i) => (
        <VillagerModel key={i} v={v} onParts={(p) => (parts.current[i] = p)} />
      ))}
    </group>
  );
}

export function Festival({ quality }: { quality: 'high' | 'low' }) {
  const crowd = useMemo(buildCrowd, []);
  const valley = useRef<THREE.Group>(null!);
  // the valley is only drawn when Anet can actually see it
  useFrame(() => {
    if (valley.current) valley.current.visible = Math.hypot(player.position.x - VALLEY.x, player.position.z - VALLEY.z) < 90;
  });
  // solid props
  useEffect(() => {
    const w = getWorldPhysics();
    const cols: CircleCollider[] = [
      { x: PLAZA.x, z: PLAZA.z, r: 0.35 },
      { x: STAGE.x, z: STAGE.z, r: 1.9 },
      { x: STAGE.x - 1.6, z: STAGE.z, r: 1.2 },
      { x: STAGE.x + 1.6, z: STAGE.z, r: 1.2 },
      { x: WHEEL.x, z: WHEEL.z, r: 2.0 },
      ...STALLS.flatMap((s) => [-0.7, 0.7].map((o) => ({ x: s.x + Math.cos(s.rot) * o + Math.sin(s.rot) * 0.4, z: s.z - Math.sin(s.rot) * o + Math.cos(s.rot) * 0.4, r: 0.6 }))),
    ];
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, []);
  return (
    <>
      <group ref={valley}>
        <FerrisWheel />
        <Stage />
        {STALLS.map((s, i) => (
          <Stall key={i} {...s} />
        ))}
        <Bunting />
        <Arch />
        <Sparkles count={quality === 'high' ? 60 : 30} scale={[4, 2.5, 2]} position={[STAGE.x, terrainHeight(STAGE.x, STAGE.z) + 2.4, STAGE.z + 1.2]} size={6} speed={0.6} color="#fff3a0" />
        <Sparkles count={quality === 'high' ? 80 : 40} scale={[20, 6, 20]} position={[PLAZA.x, 4, PLAZA.z]} size={4} speed={0.3} color="#ffd6f0" />
        <Crowd list={crowd.festival} far={null} />
      </group>
      <Crowd list={crowd.road} far={{ x: 25, z: 20, r: 70 }} />
    </>
  );
}
