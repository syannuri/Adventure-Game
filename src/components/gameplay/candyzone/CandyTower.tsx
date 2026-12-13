/**
 * The Candy Tower (Menara Permen): a six-floor layer-cake tower on the lilac plaza north of the Candy
 * Play Zone, built on the shared climbing engine. Cookie steps, bouncy jelly, crumbly wafers, sliding
 * donuts, spinning candy canes, rolling gumballs and licorice ropes to swing on; ring the golden bell on top. The hero you are not
 * playing climbs as a rival. A cotton-candy cloud floats you back down.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { TOWER, terrainHeight } from '../../worlds/CandyVillage/layout';
import { tr } from '../../../i18n';
import { CandyButton, mochiCheer } from './zoneCommon';
import { createClimb, stripeTexture, type PadInfo } from '../climb/ClimbTower';

const CORE = 3;
const R = 5.4;
const FH = 5;
const SUMMIT_R = 4.3;
const FLOORS = [
  { pad: '#e3a865', core: '#d99a5a' },
  { pad: '#7be08a', core: '#9fe3b0' },
  { pad: '#ffd08a', core: '#ffe2a8' },
  { pad: '#ff9fcf', core: '#ffb8d9' },
  { pad: '#ff6b6b', core: '#ff9a9a' },
  { pad: '#8fc8ff', core: '#b5dbff' },
  { pad: '#c86bff', core: '#e0c2ff' },
];
const BALL_COLORS = ['#ff5a6e', '#ffcf3a', '#9b6bff', '#2fbf8f'];

let caneTex: THREE.Texture | null = null;
let mintTex: THREE.Texture | null = null;
const cane = () => (caneTex ??= stripeTexture('#ff3b55', '#ffffff'));
const mint = () => (mintTex ??= stripeTexture('#ff3b55', '#ffffff', 6));

/** the cake with its icing rings and sprinkles, and the summit with a cherry */
function Cake({ n }: { g0: number; n: number }) {
  const sprinkles = useMemo(() => {
    const out: { x: number; y: number; z: number; c: string; a: number }[] = [];
    for (let f = 0; f < n; f++)
      for (let k = 0; k < 16; k++) {
        const a = k * 0.41 + f;
        out.push({ x: Math.cos(a) * (CORE + 0.03), y: f * FH + 0.8 + (k % 4) * 1.0, z: Math.sin(a) * (CORE + 0.03), c: ['#ff4f98', '#ffd23f', '#5ab8ff', '#2fbf8f'][k % 4], a });
      }
    return out;
  }, [n]);
  return (
    <>
      {FLOORS.map((c, f) => (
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
      <mesh position={[0, FH * n - 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[SUMMIT_R, CORE + 0.2, 0.6, 40]} />
        <meshStandardMaterial color="#ffffff" roughness={0.3} />
      </mesh>
      <mesh position={[0, FH * n, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[SUMMIT_R, 0.22, 10, 48]} />
        <meshStandardMaterial color="#ff8fc8" roughness={0.35} />
      </mesh>
      <mesh position={[1.6, FH * n + 1.0, 1.4]} castShadow>
        <sphereGeometry args={[1.0, 24, 18]} />
        <meshStandardMaterial color="#d61f45" roughness={0.2} />
      </mesh>
      <mesh position={[1.8, FH * n + 2.3, 1.4]} rotation-z={-0.4}>
        <cylinderGeometry args={[0.06, 0.06, 1.4, 6]} />
        <meshStandardMaterial color="#2f7a3a" />
      </mesh>
    </>
  );
}

/** a white lollipop stick from the cake out to the pad */
function Stick({ p }: { p: PadInfo }) {
  return (
    <group rotation-y={-p.base}>
      <mesh position={[(CORE - R) / 2, -0.35, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.1, 0.1, R - CORE, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} />
      </mesh>
    </group>
  );
}

function CandyPad({ p }: { p: PadInfo }) {
  if (p.kind === 'swing') return null;
  if (p.kind === 'bounce')
    return (
      <>
        <Stick p={p} />
        <mesh position={[0, -0.27, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[p.r, p.r * 1.05, 0.55, 28]} />
          <meshStandardMaterial color="#5fd35f" roughness={0.15} transparent opacity={0.9} emissive="#2a8a3a" emissiveIntensity={0.25} />
        </mesh>
      </>
    );
  if (p.kind === 'slide')
    return (
      <>
        <mesh position={[0, -0.3, 0]} rotation-x={Math.PI / 2} castShadow receiveShadow>
          <torusGeometry args={[p.r * 0.68, p.r * 0.34, 14, 28]} />
          <meshStandardMaterial color="#c98a4b" roughness={0.6} />
        </mesh>
        <mesh position={[0, -0.16, 0]} rotation-x={Math.PI / 2} scale={[1, 1, 0.7]}>
          <torusGeometry args={[p.r * 0.68, p.r * 0.3, 14, 28]} />
          <meshStandardMaterial color="#ff8fc8" roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.08, 0]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[p.r * 0.36, 20]} />
          <meshStandardMaterial color="#ffd23f" roughness={0.5} />
        </mesh>
      </>
    );
  if (p.kind === 'crumble')
    return (
      <>
        <Stick p={p} />
        <mesh position={[0, -0.22, 0]} rotation-y={-p.base} castShadow receiveShadow>
          <boxGeometry args={[p.r * 1.8, 0.45, p.r * 1.8]} />
          <meshStandardMaterial color={p.color} roughness={0.8} />
        </mesh>
      </>
    );
  return (
    <>
      <Stick p={p} />
      <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[p.r, p.r * 0.95, 0.45, 28]} />
        <meshStandardMaterial color={p.color} roughness={0.8} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((c) => (
        <mesh key={c} position={[Math.cos(c * 1.1) * p.r * 0.6, 0.01, Math.sin(c * 1.1) * p.r * 0.6]}>
          <sphereGeometry args={[0.09, 6, 5]} />
          <meshStandardMaterial color={p.kind === 'roll' ? '#ffffff' : '#6b3a1c'} />
        </mesh>
      ))}
    </>
  );
}

const climb = createClimb({
  hook: '__anettTower',
  idPrefix: 'candy-tower',
  centre: TOWER,
  ground: terrainHeight,
  floors: [
    { kinds: ['step', 'step', 'step', 'step'], pad: FLOORS[0].pad },
    { kinds: ['bounce', 'step', 'bounce', 'step'], heights: [0.4, 3.2, 2.8, 4.0], pad: FLOORS[1].pad },
    { kinds: ['crumble', 'crumble', 'crumble', 'crumble'], pad: FLOORS[2].pad },
    { kinds: ['slide', 'slide', 'slide', 'slide'], pad: FLOORS[3].pad },
    { kinds: ['sweep', 'sweep', 'sweep', 'sweep'], pad: FLOORS[4].pad },
    { kinds: ['roll', 'roll', 'roll', 'roll'], pad: FLOORS[5].pad },
    { kinds: ['step', 'swing', 'step', 'swing'], pad: FLOORS[6].pad },
  ],
  core: CORE,
  ring: R,
  fh: FH,
  summitR: SUMMIT_R,
  th0: -Math.PI / 2,
  texts: () => tr().candyZone,
  saveKey: 'towerBest',
  badges: { top: 'tower_top', clean: 'tower_clean', mints: 'tower_mints' },
  stars: [1250, 1700],
  timeBonus: 700,
  rope: { color: '#d0306a', arm: '#ffffff' },
  bounce: 12.5,
  balcony: { top: '#fff6ea', flagPole: '#5a2a4a' },
  bell: { x: -1.4, z: 0.9, post: '#ffffff' },
  cloud: { dx: -1.2, dz: -1.9 },
  sign: { bg: '#ff6fae', fg: '#ffffff', wood: '#ffffff', frame: '#e0458f' },
  cheer: () => mochiCheer(),
  Structure: Cake,
  PadBody: CandyPad,
  Sweep: () => (
    <mesh rotation-z={Math.PI / 2} castShadow>
      <cylinderGeometry args={[0.16, 0.16, 3.3, 12]} />
      <meshStandardMaterial map={cane()} roughness={0.4} />
    </mesh>
  ),
  Ball: ({ i }) => (
    <mesh castShadow>
      <sphereGeometry args={[0.42, 18, 14]} />
      <meshStandardMaterial color={BALL_COLORS[i]} roughness={0.2} />
    </mesh>
  ),
  ballColors: BALL_COLORS.length,
  Mint: () => (
    <mesh rotation-x={Math.PI / 2}>
      <cylinderGeometry args={[0.32, 0.32, 0.12, 20]} />
      <meshStandardMaterial map={mint()} roughness={0.3} emissive="#ff8fa8" emissiveIntensity={0.15} />
    </mesh>
  ),
  Cloud: () => (
    <>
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
    </>
  ),
  Button: ({ x, y, z }) => <CandyButton x={x} y={y} z={z} color="#ffd23f" />,
});

export const tower = climb.state;
export const G0 = climb.G0;
export const CandyTower = climb.Climb;
