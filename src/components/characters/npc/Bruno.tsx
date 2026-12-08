/**
 * Pak Bruno, the bear who hosts the Happy Valley festival: a big friendly brown bear in a red jacket,
 * a yellow bow tie and a top hat, holding a microphone. He looks at Anet, talks with his hands, and
 * cheers with both arms up during the champion's ceremony.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { angleDelta, damp } from '../../../utils/math';

const FUR = '#8a5a3a';
const MUZZLE = '#e6c49a';

/** what Bruno is doing: set by the festival host logic */
export const brunoPose = { cheer: false, dx: 0, dz: 0 };

export function Bruno({ x, y, z, rot }: { x: number; y: number; z: number; rot: number }) {
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const armL = useRef<THREE.Group>(null!);
  const armR = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const m = useMemo(
    () => ({
      fur: new THREE.MeshStandardMaterial({ color: FUR, roughness: 0.9 }),
      muzzle: new THREE.MeshStandardMaterial({ color: MUZZLE, roughness: 0.9 }),
      jacket: new THREE.MeshStandardMaterial({ color: '#d9442e', roughness: 0.6 }),
      shirt: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }),
      gold: new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.35, metalness: 0.3 }),
      black: new THREE.MeshStandardMaterial({ color: '#232329', roughness: 0.5 }),
      mic: new THREE.MeshStandardMaterial({ color: '#8a8aa0', roughness: 0.3, metalness: 0.6 }),
      eye: new THREE.MeshStandardMaterial({ color: '#1a0f08', roughness: 0.3 }),
      shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    }),
    [],
  );
  const ball = useMemo(() => new THREE.SphereGeometry(1, 18, 14), []);
  const cyl = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 14), []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const g = useGame.getState();
    const talking = g.dialogue?.lines[g.dialogue.index]?.speaker === 'bruno';
    const cheer = brunoPose.cheer;
    // body bob: a happy bounce while talking or cheering, slow breathing otherwise
    body.current.position.y = cheer ? Math.abs(Math.sin(t * 6)) * 0.12 : talking ? Math.abs(Math.sin(t * 7)) * 0.03 : Math.sin(t * 1.6) * 0.01;
    body.current.rotation.z = talking ? Math.sin(t * 2.4) * 0.05 : 0;
    // right hand: microphone up to the mouth when talking; left hand gestures / waves
    const rTarget = cheer ? -2.6 : talking ? -1.9 : -0.9;
    armR.current.rotation.x += (rTarget - armR.current.rotation.x) * damp(6, dt);
    const lTarget = cheer ? -2.6 + Math.sin(t * 8) * 0.25 : talking ? -0.9 + Math.sin(t * 3.2) * 0.45 : -0.15 + Math.sin(t * 1.3) * 0.05;
    armL.current.rotation.x += (lTarget - armL.current.rotation.x) * damp(6, dt);
    armL.current.rotation.z = cheer ? 0.35 : talking ? 0.25 + Math.sin(t * 2.1) * 0.15 : 0.12;
    armR.current.rotation.z = cheer ? -0.35 : -0.12;
    head.current.rotation.z = Math.sin(t * 1.1) * 0.05 + (talking ? Math.sin(t * 5) * 0.04 : 0);
    // turn to look at Anet when she is near
    const near = Math.hypot(player.position.x - x, player.position.z - z) < 12;
    const want = near ? Math.max(-0.8, Math.min(0.8, angleDelta(rot, Math.atan2(player.position.x - x, player.position.z - z)))) : 0;
    root.current.rotation.y += angleDelta(root.current.rotation.y, rot + want) * damp(3, dt);
    // step aside on the stage for the ceremony
    root.current.position.x += (x + brunoPose.dx - root.current.position.x) * damp(3, dt);
    root.current.position.z += (z + brunoPose.dz - root.current.position.z) * damp(3, dt);
  });

  return (
    <group ref={root} position={[x, y, z]} rotation-y={rot}>
      <group ref={body}>
        {/* legs + feet */}
        {[-0.17, 0.17].map((lx) => (
          <group key={lx}>
            <mesh geometry={cyl} material={m.black} position={[lx, 0.22, 0]} scale={[0.13, 0.44, 0.13]} castShadow />
            <mesh geometry={ball} material={m.fur} position={[lx, 0.07, 0.07]} scale={[0.14, 0.08, 0.2]} castShadow />
          </group>
        ))}
        {/* round body in a red jacket, belly fur showing, white shirt and a bow tie */}
        <mesh geometry={ball} material={m.jacket} position={[0, 0.78, 0]} scale={[0.44, 0.48, 0.38]} castShadow />
        <mesh geometry={ball} material={m.muzzle} position={[0, 0.72, 0.17]} scale={[0.25, 0.3, 0.22]} />
        <mesh geometry={ball} material={m.shirt} position={[0, 1.02, 0.22]} scale={[0.14, 0.14, 0.1]} />
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.08, 1.14, 0.3]} rotation-z={(s * Math.PI) / 2} material={m.gold}>
            <coneGeometry args={[0.065, 0.13, 10]} />
          </mesh>
        ))}
        <mesh geometry={ball} material={m.gold} position={[0, 1.14, 0.31]} scale={0.035} />
        {[0.62, 0.8].map((by) => (
          <mesh key={by} geometry={ball} material={m.gold} position={[0, by, 0.375]} scale={0.03} />
        ))}
        {/* arms (pivot at the shoulder) */}
        <group ref={armL} position={[0.42, 1.0, 0]}>
          <mesh geometry={cyl} material={m.jacket} position={[0, -0.22, 0]} scale={[0.1, 0.44, 0.1]} castShadow />
          <mesh geometry={ball} material={m.fur} position={[0, -0.47, 0]} scale={0.1} />
        </group>
        <group ref={armR} position={[-0.42, 1.0, 0]}>
          <mesh geometry={cyl} material={m.jacket} position={[0, -0.22, 0]} scale={[0.1, 0.44, 0.1]} castShadow />
          <mesh geometry={ball} material={m.fur} position={[0, -0.47, 0]} scale={0.1} />
          {/* microphone in the right paw */}
          <group position={[0, -0.5, 0.06]} rotation-x={Math.PI / 2}>
            <mesh geometry={cyl} material={m.mic} position={[0, 0.1, 0]} scale={[0.025, 0.22, 0.025]} />
            <mesh geometry={ball} material={m.black} position={[0, 0.24, 0]} scale={0.055} />
          </group>
        </group>
        {/* head */}
        <group ref={head} position={[0, 1.42, 0.02]}>
          <mesh geometry={ball} material={m.fur} scale={[0.3, 0.28, 0.28]} castShadow />
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.22, 0.2, -0.02]}>
              <mesh geometry={ball} material={m.fur} scale={[0.1, 0.1, 0.06]} />
              <mesh geometry={ball} material={m.muzzle} position={[0, 0, 0.03]} scale={[0.055, 0.055, 0.04]} />
            </group>
          ))}
          <mesh geometry={ball} material={m.muzzle} position={[0, -0.07, 0.22]} scale={[0.14, 0.1, 0.1]} />
          <mesh geometry={ball} material={m.black} position={[0, -0.02, 0.31]} scale={[0.05, 0.035, 0.035]} />
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.1, 0.06, 0.24]}>
              <mesh geometry={ball} material={m.eye} scale={0.038} />
              <mesh geometry={ball} material={m.shine} position={[0.012, 0.014, 0.03]} scale={0.011} />
            </group>
          ))}
          {/* top hat with a red band */}
          <group position={[0, 0.25, -0.01]} rotation-z={-0.08}>
            <mesh geometry={cyl} material={m.black} position={[0, 0, 0]} scale={[0.26, 0.03, 0.26]} castShadow />
            <mesh geometry={cyl} material={m.black} position={[0, 0.16, 0]} scale={[0.16, 0.3, 0.16]} castShadow />
            <mesh geometry={cyl} material={m.jacket} position={[0, 0.06, 0]} scale={[0.165, 0.06, 0.165]} />
          </group>
        </group>
      </group>
    </group>
  );
}
