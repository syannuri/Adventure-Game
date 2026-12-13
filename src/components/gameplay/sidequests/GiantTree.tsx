/**
 * The Giant Tree (Pohon Raksasa): the oldest tree in the forest, in a mossy clearing north of Taman
 * Rimba, and the Treetop Climbing Race on the shared climbing engine. Eight floors spiral round the
 * trunk: mushroom steps, bouncy mushrooms, crumbly leaves, springy spider webs, spinning branches,
 * rolling acorns, flying leaves that bob up and down (carried by butterflies) and root ropes to swing on.
 * In the Night Forest it becomes the Night Race: fireflies to catch, glowing lanterns and faster hazards. Kak Dara the deer
 * hosts; Bibo the bunny, Fino the fox, Lompi the frog and the hero you are not playing race you up,
 * a crowd of forest animals cheers under bunting, and birds circle the crown. Ring the golden bell and
 * float back down on a dandelion.
 */
import { useEffect, useMemo, useRef } from 'react';
import { getWorldPhysics, type Platform } from '../../../systems/physics';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DARA, GIANT, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { Host } from '../../worlds/EnchantedForest/Wildwood';
import { VillagerModel, type Parts, type Species } from '../../worlds/EnchantedForest/Festival';
import { player } from '../../../systems/playerState';
import { useGame } from '../../../systems/store';
import { Sparkles } from '@react-three/drei';
import { tr } from '../../../i18n';
import { toast } from './wildCommon';
import { createClimb, type PadInfo } from '../climb/ClimbTower';

const CORE = 3;
const R = 5.4;
const FH = 5;
const SUMMIT_R = 4.3;
const TH0 = -Math.PI / 2;
const BARK = '#7a5232';
const BARK_DARK = '#5c3b22';
const WOOD = '#c48a52';
/** the crown sits this high above the summit deck, out of the camera's way */
const CROWN = 7.5;
/** the upper trunk through the deck is a wall */
const UPPER: Platform = { x: GIANT.x, z: GIANT.z, r: 1.15, top: 999 };
const LEAF = ['#4f9e45', '#5fb84f', '#3f8a3a', '#78c25a'];

const daraPose: { cheer: boolean; face?: number } = { cheer: false };
const cheer = () => {
  daraPose.cheer = true;
  window.setTimeout(() => (daraPose.cheer = false), 3500);
};

/** the trunk with bark ridges, shelf fungus and moss, big roots, and the leafy crown round the deck */
function Tree({ n }: { g0: number; n: number }) {
  const H = FH * n;
  const ridges = useMemo(() => Array.from({ length: 16 }, (_, i) => ({ a: (i / 16) * Math.PI * 2 + (i % 3) * 0.05, w: 0.22 + (i % 3) * 0.06 })), []);
  const fungus = useMemo(() => Array.from({ length: 22 }, (_, i) => ({ a: i * 1.7, y: 2 + ((i * 2.9) % (H - 4)), s: 0.5 + (i % 3) * 0.18 })), [H]);
  const roots = useMemo(() => Array.from({ length: 8 }, (_, i) => ({ a: (i / 8) * Math.PI * 2 + 0.3 + (i % 2) * 0.2, l: 2.6 + (i % 3) * 0.6 })), []);
  const crown = useMemo(
    () =>
      [
        ...Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const r = 5.2 + (i % 3) * 1.1;
          return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: H + CROWN + (i % 4) * 0.5, s: 2.3 + (i % 3) * 0.5, c: LEAF[i % 4] };
        }),
        ...Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2 + 0.4;
          return { x: Math.cos(a) * 2.4, z: Math.sin(a) * 2.4, y: H + CROWN + 1.6, s: 2.6, c: LEAF[(i + 1) % 4] };
        }),
      ],
    [H],
  );
  return (
    <>
      {Array.from({ length: n }, (_, f) => (
        <mesh key={f} position={[0, f * FH + FH / 2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[CORE, CORE + (f === 0 ? 0.25 : 0), FH, 32]} />
          <meshStandardMaterial color={f % 2 ? BARK : '#734d2f'} roughness={0.95} />
        </mesh>
      ))}
      {ridges.map((r, i) => (
        <mesh key={i} position={[Math.cos(r.a) * (CORE + 0.02), H / 2, Math.sin(r.a) * (CORE + 0.02)]} rotation-y={-r.a}>
          <boxGeometry args={[0.12, H, r.w]} />
          <meshStandardMaterial color={BARK_DARK} roughness={1} />
        </mesh>
      ))}
      {fungus.map((f, i) => (
        <mesh key={i} position={[Math.cos(f.a) * (CORE + 0.1), f.y, Math.sin(f.a) * (CORE + 0.1)]} rotation-y={-f.a} scale={[f.s * 0.5, 0.18, f.s]}>
          <sphereGeometry args={[0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={i % 3 ? '#f2d08a' : '#e8784a'} roughness={0.7} />
        </mesh>
      ))}
      {[4.2, 11.5, 19, 27.5].filter((y) => y < H).map((y, i) => (
        <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2} rotation-z={i}>
          <torusGeometry args={[CORE + 0.05, 0.16, 8, 32, 2.2]} />
          <meshStandardMaterial color="#6fbf55" roughness={1} />
        </mesh>
      ))}
      {roots.map((r, i) => (
        <group key={i} rotation-y={-r.a}>
          <mesh position={[CORE + r.l / 2 - 0.4, 0.25, 0]} rotation-z={-0.18} scale={[r.l / 2, 0.45, 0.55]} castShadow>
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color={BARK} roughness={0.95} />
          </mesh>
        </group>
      ))}
      {/* the deck on top, with a rail and a golden acorn */}
      <mesh position={[0, H - 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[SUMMIT_R, CORE + 0.2, 0.6, 32]} />
        <meshStandardMaterial color={WOOD} roughness={0.8} />
      </mesh>
      {[-3, -1.5, 0, 1.5, 3].map((x) => (
        <mesh key={x} position={[x, H + 0.005, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.05, Math.sqrt(SUMMIT_R ** 2 - x * x) * 2]} />
          <meshBasicMaterial color="#8a5a33" />
        </mesh>
      ))}
      <mesh position={[0, H, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[SUMMIT_R, 0.18, 8, 40]} />
        <meshStandardMaterial color="#8a5a33" roughness={0.8} />
      </mesh>
      <group position={[1.6, H, 1.4]}>
        <mesh position={[0, 0.9, 0]} scale={[1, 1.2, 1]} castShadow>
          <sphereGeometry args={[0.8, 20, 16]} />
          <meshStandardMaterial color="#ffc21a" metalness={0.45} roughness={0.3} emissive="#ffb000" emissiveIntensity={0.15} />
        </mesh>
        <mesh position={[0, 1.65, 0]}>
          <sphereGeometry args={[0.85, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#8a5a33" roughness={0.9} />
        </mesh>
        <mesh position={[0, 2.25, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.5, 6]} />
          <meshStandardMaterial color="#5c3b22" />
        </mesh>
      </group>
      {/* the trunk goes on up through the deck to a leafy crown high above it */}
      <mesh position={[0, H + CROWN / 2, 0]} castShadow>
        <cylinderGeometry args={[0.9, 1.2, CROWN, 14]} />
        <meshStandardMaterial color={BARK} roughness={0.95} />
      </mesh>
      {[0, 2.1, 4.2].map((a) => (
        <mesh key={a} position={[Math.cos(a) * 2.2, H + CROWN - 0.6, Math.sin(a) * 2.2]} rotation={[0, -a, Math.PI / 2 - 0.5]}>
          <cylinderGeometry args={[0.2, 0.32, 4.6, 8]} />
          <meshStandardMaterial color={BARK} roughness={0.95} />
        </mesh>
      ))}
      {crown.map((c, i) => (
        <mesh key={i} position={[c.x, c.y, c.z]} scale={[c.s, c.s * 0.75, c.s]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={c.c} roughness={0.9} flatShading />
        </mesh>
      ))}
    </>
  );
}

/** a branch from the trunk out to the pad */
function Branch({ p }: { p: PadInfo }) {
  return (
    <group rotation-y={-p.base}>
      <mesh position={[(CORE - R) / 2, -0.5, 0]} rotation-z={Math.PI / 2 - 0.12}>
        <cylinderGeometry args={[0.12, 0.2, R - CORE + 0.3, 8]} />
        <meshStandardMaterial color={BARK} roughness={0.95} />
      </mesh>
    </group>
  );
}

function Dots({ r, color, y = 0.01 }: { r: number; color: string; y?: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((c) => (
        <mesh key={c} position={[Math.cos(c * 1.26) * r * 0.55, y, Math.sin(c * 1.26) * r * 0.55]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.13 + (c % 2) * 0.05, 10]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
    </>
  );
}

/** two butterflies flapping over a flying leaf */
function Butterflies() {
  const wings = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    wings.current.forEach((w, i) => {
      if (w) w.rotation.z = (i % 2 ? -1 : 1) * (0.3 + Math.abs(Math.sin(clock.elapsedTime * 14 + (i >> 1))) * 1.0);
    });
  });
  return (
    <>
      {[-0.55, 0.55].map((x, k) => (
        <group key={x} position={[x, 0.9 + k * 0.15, 0]}>
          {[0, 1].map((s) => (
            <group key={s} ref={(g) => (wings.current[k * 2 + s] = g)}>
              <mesh position={[s ? -0.16 : 0.16, 0, 0]} rotation-x={-Math.PI / 2}>
                <circleGeometry args={[0.17, 10]} />
                <meshStandardMaterial color={k ? '#ffb13b' : '#7ab8ff'} side={THREE.DoubleSide} emissive={k ? '#ff8a00' : '#3a7fff'} emissiveIntensity={0.25} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </>
  );
}

/** a springy spider web stretched between twigs */
function Web({ p }: { p: PadInfo }) {
  return (
    <>
      <Branch p={p} />
      <mesh position={[0, -0.04, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[p.r, 24]} />
        <meshStandardMaterial color="#e8f2ff" transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>
      {Array.from({ length: 8 }, (_, k) => (
        <mesh key={k} position={[0, -0.02, 0]} rotation-y={(k / 8) * Math.PI}>
          <boxGeometry args={[p.r * 2, 0.03, 0.03]} />
          <meshStandardMaterial color="#ffffff" emissive="#cfe4ff" emissiveIntensity={0.4} />
        </mesh>
      ))}
      {[0.35, 0.65, 0.95].map((k) => (
        <mesh key={k} position={[0, -0.02, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[p.r * k, 0.018, 4, 24]} />
          <meshStandardMaterial color="#ffffff" emissive="#cfe4ff" emissiveIntensity={0.4} />
        </mesh>
      ))}
      <mesh position={[0, -0.05, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[p.r, 0.06, 6, 24]} />
        <meshStandardMaterial color={BARK} roughness={0.95} />
      </mesh>
    </>
  );
}

function ForestPad({ p }: { p: PadInfo }) {
  switch (p.kind) {
    case 'swing':
      return null;
    case 'web':
      return <Web p={p} />;
    case 'step':
      return (
        <>
          <Branch p={p} />
          <mesh position={[0, -0.18, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[p.r, p.r * 0.9, 0.36, 24]} />
            <meshStandardMaterial color="#e0453a" roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.7, 0]}>
            <cylinderGeometry args={[0.28, 0.34, 0.8, 10]} />
            <meshStandardMaterial color="#fff3dc" roughness={0.8} />
          </mesh>
          <Dots r={p.r} color="#ffffff" />
        </>
      );
    case 'bounce':
      return (
        <>
          <Branch p={p} />
          <mesh position={[0, -0.25, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[p.r, p.r * 1.05, 0.5, 24]} />
            <meshStandardMaterial color="#8a6bff" roughness={0.3} emissive="#5a3fd8" emissiveIntensity={0.3} />
          </mesh>
          <mesh position={[0, -0.02, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[p.r * 0.95, 0.08, 8, 28]} />
            <meshStandardMaterial color="#c9b8ff" emissive="#9b84ff" emissiveIntensity={0.3} />
          </mesh>
          <Dots r={p.r} color="#e8e0ff" />
        </>
      );
    case 'crumble':
      return (
        <>
          <Branch p={p} />
          <group rotation-y={-p.base + Math.PI / 2}>
            <mesh position={[0, -0.12, 0]} scale={[0.85, 1, 1.2]} castShadow receiveShadow>
              <cylinderGeometry args={[p.r, p.r, 0.24, 20]} />
              <meshStandardMaterial color="#f2a33a" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.005, 0]} rotation-x={-Math.PI / 2}>
              <planeGeometry args={[0.07, p.r * 2.3]} />
              <meshBasicMaterial color="#b8641c" />
            </mesh>
          </group>
        </>
      );
    case 'slide':
      return (
        <>
          <mesh position={[0, -0.25, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[p.r, p.r, 0.5, 24]} />
            <meshStandardMaterial color={BARK} roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.005, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[p.r * 0.92, 24]} />
            <meshStandardMaterial color="#e8c48e" roughness={0.8} />
          </mesh>
          {[0.3, 0.55, 0.78].map((k) => (
            <mesh key={k} position={[0, 0.01, 0]} rotation-x={-Math.PI / 2}>
              <ringGeometry args={[p.r * k - 0.03, p.r * k, 24]} />
              <meshBasicMaterial color="#b88a52" />
            </mesh>
          ))}
        </>
      );
    case 'lift':
      return (
        <>
          <group rotation-y={-p.base}>
            <mesh position={[0, -0.1, 0]} scale={[1.25, 1, 0.9]} castShadow receiveShadow>
              <cylinderGeometry args={[p.r, p.r * 0.92, 0.2, 20]} />
              <meshStandardMaterial color="#5fb84f" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.005, 0]} rotation-x={-Math.PI / 2}>
              <planeGeometry args={[p.r * 2.4, 0.07]} />
              <meshBasicMaterial color="#3f8a3a" />
            </mesh>
          </group>
          <Butterflies />
        </>
      );
    default:
      // sweep and roll floors: plain wooden stump tops on branches
      return (
        <>
          <Branch p={p} />
          <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[p.r, p.r * 0.95, 0.45, 24]} />
            <meshStandardMaterial color={p.color} roughness={0.85} />
          </mesh>
          {[0.45, 0.75].map((k) => (
            <mesh key={k} position={[0, 0.01, 0]} rotation-x={-Math.PI / 2}>
              <ringGeometry args={[p.r * k - 0.03, p.r * k, 24]} />
              <meshBasicMaterial color="#8a5a33" />
            </mesh>
          ))}
        </>
      );
  }
}

/** three red berries on a leaf (the day race's bonus points) */
function Berry() {
  return (
    <>
      {[
        [0, 0.08, 0],
        [-0.17, -0.08, 0.05],
        [0.17, -0.08, -0.05],
      ].map(([x, y, z], k) => (
        <mesh key={k} position={[x, y, z]}>
          <sphereGeometry args={[0.16, 12, 10]} />
          <meshStandardMaterial color="#e0233a" roughness={0.25} emissive="#ff3b55" emissiveIntensity={0.25} />
        </mesh>
      ))}
      <mesh position={[0, 0.28, 0]} rotation-z={0.5} scale={[0.22, 0.05, 0.12]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color="#4f9e45" />
      </mesh>
    </>
  );
}

/** a glowing firefly with fluttering wings (the night race's bonus points) */
function Firefly() {
  const wings = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (wings.current) wings.current.rotation.z = Math.sin(clock.elapsedTime * 30) * 0.5;
  });
  return (
    <>
      <mesh>
        <sphereGeometry args={[0.2, 12, 10]} />
        <meshBasicMaterial color="#eaff7a" />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.42, 12, 10]} />
        <meshBasicMaterial color="#d6ff5a" transparent opacity={0.25} depthWrite={false} />
      </mesh>
      <group ref={wings} position={[0, 0.16, 0]}>
        {[-1, 1].map((sx) => (
          <mesh key={sx} position={[sx * 0.16, 0, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[0.13, 8]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.6} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** at night: lanterns glowing on every balcony, warm lights up the trunk and fireflies all round */
function NightGlow({ g0 }: { g0: number }) {
  const lanterns = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const a = climb.th(i + 1) - 0.4;
        return { x: GIANT.x + Math.cos(a) * 6.6, y: g0 + (i + 1) * FH + 2.3, z: GIANT.z + Math.sin(a) * 6.6 };
      }),
    [g0],
  );
  return (
    <>
      {lanterns.map((l, i) => (
        <group key={i} position={[l.x, l.y, l.z]}>
          <mesh>
            <sphereGeometry args={[0.28, 12, 10]} />
            <meshBasicMaterial color={i % 2 ? '#ffb347' : '#ffd86b'} />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.1, 0.16, 0.12, 8]} />
            <meshStandardMaterial color="#5c3b22" />
          </mesh>
        </group>
      ))}
      {[8, 20, 32].map((h) => (
        <pointLight key={h} position={[GIANT.x, g0 + h, GIANT.z - 6]} color="#ffcf7a" intensity={30} distance={16} decay={1.6} />
      ))}
      <Sparkles count={160} scale={[16, 42, 16]} position={[GIANT.x, g0 + 20, GIANT.z]} size={7} speed={0.35} color="#d6ff7a" opacity={0.95} />
    </>
  );
}

/** the forest crowd: animals cheering round the clearing (wilder while a race is on) */
const CROWD: { species: Species; cloth: string }[] = [
  { species: 'bear', cloth: '#e0625a' },
  { species: 'hedgehog', cloth: '#ffd23f' },
  { species: 'cat', cloth: '#9b6bff' },
  { species: 'mouse', cloth: '#4aa8ff' },
  { species: 'deer', cloth: '#ff9f43' },
  { species: 'bunny', cloth: '#5fd35f' },
  { species: 'fox', cloth: '#ff6fae' },
  { species: 'frog', cloth: '#4aa8ff' },
  { species: 'hedgehog', cloth: '#e0625a' },
  { species: 'mouse', cloth: '#ffd23f' },
];

function Fan({ i, x, z, species, cloth, race }: { i: number; x: number; z: number; species: Species; cloth: string; race: () => boolean }) {
  const parts = useRef<Parts | null>(null);
  const v = useMemo(() => ({ species, x: 0, z: 0, face: 0, act: 'cheer' as const, scale: 1.05, cloth, phase: i }), [species, cloth, i]);
  const face = Math.atan2(GIANT.x - x, GIANT.z - z);
  useFrame(({ clock }) => {
    const p = parts.current;
    if (!p) return;
    const t = clock.elapsedTime * (race() ? 1.6 : 0.7) + i * 0.9;
    const wild = race() ? 1 : 0.45;
    p.root.position.set(0, Math.abs(Math.sin(t * 5)) * 0.2 * wild, 0);
    p.armL.rotation.set(0, 0, 1.4 + Math.sin(t * 6) * 0.9 * wild);
    p.armR.rotation.set(0, 0, -1.4 - Math.sin(t * 6 + 1) * 0.9 * wild);
    p.head.rotation.set(-0.25 + Math.sin(t * 2) * 0.08, 0, Math.sin(t * 3) * 0.1);
  });
  return (
    <group position={[x, terrainHeight(x, z), z]} rotation-y={face}>
      <VillagerModel v={v} onParts={(p) => (parts.current = p)} />
    </group>
  );
}

/** birds circling the crown */
function Birds({ top }: { top: number }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const wings = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    refs.current.forEach((g, i) => {
      if (!g) return;
      const a = t * (0.35 + i * 0.04) + i * 1.3;
      const r = 9 + (i % 3) * 2.5;
      g.position.set(GIANT.x + Math.cos(a) * r, top + 4 + (i % 3) * 2 + Math.sin(t * 1.3 + i) * 0.6, GIANT.z + Math.sin(a) * r);
      g.rotation.y = -a;
    });
    wings.current.forEach((w, i) => {
      if (w) w.rotation.x = (i % 2 ? -1 : 1) * Math.sin(t * 10 + (i >> 1)) * 0.7;
    });
  });
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <group key={i} ref={(g) => (refs.current[i] = g)}>
          <mesh scale={[0.25, 0.22, 0.45]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color={['#ff7a59', '#4aa8ff', '#ffd23f'][i % 3]} />
          </mesh>
          {[1, -1].map((s, k) => (
            <mesh key={s} ref={(m) => (wings.current[i * 2 + k] = m)} position={[0, 0.05, 0]}>
              <boxGeometry args={[0.04, 0.02, 1.0 * s]} />
              <meshStandardMaterial color="#ffffff" />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

/** bunting on posts round the race ring, with a gap at the entrance */
function Bunting() {
  const posts = useMemo(() => {
    const out: { x: number; z: number; a: number }[] = [];
    for (let k = 0; k < 13; k++) {
      const a = TH0 + 0.55 + (k / 12) * (Math.PI * 2 - 1.45);
      out.push({ x: GIANT.x + Math.cos(a) * 9.8, z: GIANT.z + Math.sin(a) * 9.8, a });
    }
    return out;
  }, []);
  const flags = useMemo(() => {
    const out: { x: number; y: number; z: number; rot: number; c: string }[] = [];
    const colors = ['#ff5a6e', '#ffd23f', '#4aa8ff', '#5fd35f', '#9b6bff', '#ff9f43'];
    for (let k = 0; k < posts.length - 1; k++) {
      const a = posts[k];
      const b = posts[k + 1];
      const ya = terrainHeight(a.x, a.z) + 2.6;
      const yb = terrainHeight(b.x, b.z) + 2.6;
      for (let s = 1; s < 6; s++) {
        const u = s / 6;
        out.push({ x: a.x + (b.x - a.x) * u, y: ya + (yb - ya) * u - Math.sin(u * Math.PI) * 0.45, z: a.z + (b.z - a.z) * u, rot: Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, c: colors[(k * 5 + s) % colors.length] });
      }
    }
    return out;
  }, [posts]);
  return (
    <>
      {posts.map((p, i) => (
        <mesh key={i} position={[p.x, terrainHeight(p.x, p.z) + 1.35, p.z]} castShadow>
          <cylinderGeometry args={[0.07, 0.09, 2.7, 6]} />
          <meshStandardMaterial color="#8a5a33" />
        </mesh>
      ))}
      {flags.map((f, i) => (
        <mesh key={i} position={[f.x, f.y - 0.22, f.z]} rotation={[0, f.rot, Math.PI]}>
          <coneGeometry args={[0.2, 0.42, 3]} />
          <meshStandardMaterial color={f.c} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

function Welcome() {
  const shown = useRef(false);
  useFrame(() => {
    if (shown.current || Math.hypot(player.position.x - GIANT.x, player.position.z - GIANT.z) > GIANT.r + 1) return;
    shown.current = true;
    toast(tr().giantTree.arrive, tr().giantTree.arriveText, '🌳', 3200);
  });
  return null;
}

function Extra({ g0 }: { g0: number }) {
  const fans = useMemo(
    () =>
      CROWD.map((c, i) => {
        const a = TH0 + 0.85 + (i / (CROWD.length - 1)) * (Math.PI * 2 - 2.0);
        const r = 10.6 + (i % 2) * 0.8;
        return { ...c, i, x: GIANT.x + Math.cos(a) * r, z: GIANT.z + Math.sin(a) * r };
      }),
    [],
  );
  const night = useGame((s) => s.night);
  const race = () => climb.state.phase === 'run' || climb.state.phase === 'count';
  useEffect(() => {
    const w = getWorldPhysics();
    w.platforms.push(UPPER);
    return () => {
      w.platforms = w.platforms.filter((p) => p !== UPPER);
    };
  }, []);
  return (
    <>
      <Welcome />
      <Bunting />
      {night ? <NightGlow g0={g0} /> : <Birds top={g0 + FH * 8} />}
      {fans.map((f) => (
        <Fan key={f.i} {...f} race={race} />
      ))}
      <Host pose={daraPose} species="deer" cloth="#4fae6a" x={DARA.x} z={DARA.z} face={Math.atan2(GIANT.x - DARA.x, GIANT.z - DARA.z) + 0.9} />
    </>
  );
}

const climb = createClimb({
  hook: '__anettTree',
  idPrefix: 'giant-tree',
  centre: GIANT,
  ground: terrainHeight,
  floors: [
    { kinds: ['step', 'step', 'step', 'step'], pad: '#e0453a' },
    { kinds: ['bounce', 'step', 'bounce', 'step'], heights: [0.4, 3.2, 2.8, 4.0], pad: '#c48a52' },
    { kinds: ['crumble', 'crumble', 'crumble', 'crumble'], pad: '#f2a33a' },
    { kinds: ['web', 'web', 'web', 'web'], heights: [0.5, 2.2, 3.4, 4.2], pad: '#ffffff' },
    { kinds: ['sweep', 'sweep', 'sweep', 'sweep'], pad: '#c9955e' },
    { kinds: ['roll', 'roll', 'roll', 'roll'], pad: '#b88250' },
    { kinds: ['lift', 'lift', 'lift', 'lift'], pad: '#5fb84f' },
    { kinds: ['step', 'swing', 'step', 'swing'], pad: '#c48a52' },
  ],
  core: CORE,
  ring: R,
  fh: FH,
  summitR: SUMMIT_R,
  th0: TH0,
  texts: () => tr().giantTree,
  saveKey: 'treeBest',
  badges: { top: 'tree_top', mints: 'tree_berries', champ: 'tree_champ' },
  stars: [1400, 1900],
  timeBonus: 800,
  bounce: 12.5,
  webBounce: 10.5,
  rope: { color: '#a0703a', arm: BARK },
  night: { active: () => useGame.getState().night, hazard: 1.35, rivals: 1.2, saveKey: 'treeNightBest', texts: () => tr().giantTree.night, champ: 'tree_night' },
  heroSpeed: 0.85,
  animals: [
    { species: 'bunny', cloth: '#ff9f43', emoji: '🐰', name: () => tr().giantTree.names.bibo, speed: 0.92 },
    { species: 'fox', cloth: '#4aa8ff', emoji: '🦊', name: () => tr().giantTree.names.fino, speed: 0.82 },
    { species: 'frog', cloth: '#ffd23f', emoji: '🐸', name: () => tr().giantTree.names.lompi, speed: 0.75 },
  ],
  balcony: { top: WOOD, flagPole: '#5c3b22' },
  bell: { x: -1.4, z: 0.9, post: '#8a5a33' },
  cloud: { dx: -1.2, dz: -1.9 },
  sign: { bg: '#8a5a33', fg: '#fff3d6', wood: '#6b4423', frame: '#4a2e16' },
  cheer,
  Structure: Tree,
  PadBody: ForestPad,
  Sweep: () => (
    <>
      <mesh rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.13, 0.17, 3.3, 8]} />
        <meshStandardMaterial color={BARK} roughness={0.95} />
      </mesh>
      {[-1.5, -0.7, 0.7, 1.5].map((x, i) => (
        <mesh key={x} position={[x, 0.15, (i % 2 ? 1 : -1) * 0.15]} scale={[0.35, 0.22, 0.35]}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={LEAF[i % 4]} flatShading />
        </mesh>
      ))}
    </>
  ),
  Ball: ({ i }) =>
    i === 0 ? (
      <>
        <mesh castShadow scale={[1, 1.1, 1]}>
          <sphereGeometry args={[0.4, 16, 12]} />
          <meshStandardMaterial color="#c98a45" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <sphereGeometry args={[0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#6b4628" roughness={0.9} />
        </mesh>
      </>
    ) : (
      <mesh castShadow scale={[0.85, 1.15, 0.85]}>
        <icosahedronGeometry args={[0.45, 1]} />
        <meshStandardMaterial color="#8a5a33" roughness={0.9} flatShading />
      </mesh>
    ),
  ballColors: 2,
  Mint: () => (useGame.getState().night ? <Firefly /> : <Berry />),
  Cloud: () => (
    <>
      <mesh position={[0, -0.3, 0]}>
        <cylinderGeometry args={[0.04, 0.05, 1.1, 6]} />
        <meshStandardMaterial color="#6fbf55" />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <sphereGeometry args={[0.6, 18, 14]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.75} roughness={1} emissive="#ffffff" emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <sphereGeometry args={[0.18, 10, 8]} />
        <meshStandardMaterial color="#d9c48a" />
      </mesh>
    </>
  ),
  Button: ({ x, y, z }) => (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.35, 0]} castShadow>
        <cylinderGeometry args={[0.42, 0.5, 0.7, 14]} />
        <meshStandardMaterial color={BARK} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.705, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.4, 18]} />
        <meshStandardMaterial color="#e8c48e" />
      </mesh>
      <mesh position={[0, 0.72, 0]}>
        <sphereGeometry args={[0.26, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#5fd35f" emissive="#5fd35f" emissiveIntensity={0.4} roughness={0.3} />
      </mesh>
    </group>
  ),
  Extra,
});

export const giantTree = climb.state;
export const GiantTree = climb.Climb;
