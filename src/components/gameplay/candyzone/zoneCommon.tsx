/**
 * Shared bits of the Candy Play Zone games: the animal competitors (a bunny, a kitty and a mouse who
 * play every game alongside Anet), MC Mochi's pose, and small helpers.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VillagerModel, type Parts, type Species } from '../../worlds/EnchantedForest/Festival';
import { angleDelta, damp } from '../../../utils/math';
import { tr } from '../../../i18n';

export { frozen, toast } from '../sidequests/wildCommon';

/** MC Mochi's pose: the games make Mochi cheer or turn towards the action */
export const mochiPose: { cheer: boolean; face?: number } = { cheer: false };

export function mochiCheer(ms = 3000) {
  mochiPose.cheer = true;
  window.setTimeout(() => (mochiPose.cheer = false), ms);
}

/** the three rivals, the same in every game */
export const RIVALS: { species: Species; cloth: string; emoji: string }[] = [
  { species: 'bunny', cloth: '#4aa8ff', emoji: '🐰' },
  { species: 'cat', cloth: '#ffd23f', emoji: '🐱' },
  { species: 'mouse', cloth: '#9b6bff', emoji: '🐭' },
];
export const rivalName = (i: number) => tr().candyZone.names[RIVALS[i].species];

export type Mood = 'idle' | 'run' | 'hop' | 'cheer' | 'sad';
/** a rival's state, written by the game each frame and drawn by <Rival> */
export interface RivalState {
  x: number;
  y: number;
  z: number;
  face: number;
  mood: Mood;
  visible: boolean;
}
export const rivalState = (x: number, y: number, z: number, face = 0): RivalState => ({ x, y, z, face, mood: 'idle', visible: true });

/** draws one rival from its state: walks, hops, cheers or droops */
export function Rival({ i, s }: { i: number; s: RivalState }) {
  const parts = useRef<Parts | null>(null);
  const root = useRef<THREE.Group>(null!);
  const v = useMemo(() => ({ species: RIVALS[i].species, x: 0, z: 0, face: 0, act: 'watch' as const, scale: 1.25, cloth: RIVALS[i].cloth, phase: i }), [i]);
  const face = useRef(s.face);
  useFrame(({ clock }, dt) => {
    const p = parts.current;
    const g = root.current;
    if (!p || !g) return;
    g.visible = s.visible;
    if (!s.visible) return;
    const t = clock.elapsedTime + i * 1.3;
    face.current += angleDelta(face.current, s.face) * damp(8, dt);
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = face.current;
    let bob = 0;
    let arm = 0.35;
    let lean = 0;
    if (s.mood === 'run') {
      bob = Math.abs(Math.sin(t * 14)) * 0.08;
      arm = 0.35 + Math.sin(t * 14) * 0.6;
      lean = 0.15;
    } else if (s.mood === 'cheer') {
      bob = Math.abs(Math.sin(t * 9)) * 0.2;
      arm = 2.6 + Math.sin(t * 12) * 0.3;
    } else if (s.mood === 'sad') {
      arm = 0.1;
      lean = -0.1;
    } else if (s.mood === 'hop') {
      arm = 1.6;
    } else {
      bob = Math.abs(Math.sin(t * 2)) * 0.03;
    }
    p.root.position.set(0, bob, 0);
    p.body.rotation.x = lean;
    p.armL.rotation.set(0, 0, arm);
    p.armR.rotation.set(0, 0, -arm);
    p.head.rotation.set(s.mood === 'sad' ? 0.35 : Math.sin(t * 0.9) * 0.06, 0, 0);
  });
  return (
    <group ref={root}>
      <VillagerModel v={v} onParts={(p) => (parts.current = p)} />
    </group>
  );
}

/** a big round candy button on a striped pedestal (starts a game when Anet touches it) */
export function CandyButton({ x, y, z, color }: { x: number; y: number; z: number; color: string }) {
  const top = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    if (top.current) top.current.position.y = 0.95 + Math.sin(clock.elapsedTime * 3) * 0.03;
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.42, 0.84, 18]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} />
      </mesh>
      {[0.2, 0.48, 0.76].map((h) => (
        <mesh key={h} position={[0, h, 0]}>
          <cylinderGeometry args={[0.36 - h * 0.05, 0.38 - h * 0.05, 0.1, 18]} />
          <meshStandardMaterial color="#ff6fae" roughness={0.4} />
        </mesh>
      ))}
      <mesh ref={top} position={[0, 0.95, 0]} castShadow>
        <sphereGeometry args={[0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={color} roughness={0.25} emissive={color} emissiveIntensity={0.35} />
      </mesh>
    </group>
  );
}

