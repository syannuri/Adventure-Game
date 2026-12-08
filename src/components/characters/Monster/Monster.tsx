/**
 * The cute leafy monster (a Krea model) that players can show up as in online play.
 * The model has no skeleton, so it is brought to life by squash, bob, sway and hops: walking,
 * jumping, the four emotes and sitting on a ride (the jeep seat).
 */
import { Suspense, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clamp, smoothstep } from '../../../utils/math';

export const MONSTER_URL = `${import.meta.env.BASE_URL}models/friend-monster.glb`;

/** what the body is doing this frame */
export interface BodyMotion {
  /** horizontal speed (m/s) */
  sp: number;
  air: boolean;
  vy: number;
  /** riding pose (the jeep's 'drive', ...) or null */
  pose: string | null;
  /** the last emote and when it was sent (performance.now ms) */
  emote: { e: string | null; at: number } | null;
}

function MonsterMesh() {
  const gltf = useGLTF(MONSTER_URL);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      // the generated material is marked fully metallic; a furry monster is not
      mat.metalness = 0;
      mat.envMapIntensity = 0.9;
    });
    return o;
  }, [gltf]);
  return <primitive object={obj} />;
}

export function MonsterBody({ motion }: { motion: () => BodyMotion }) {
  const pose = useRef<THREE.Group>(null!);
  const st = useRef({ t: 0, walk: 0, air: false, land: 0 });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const m = motion();
    const s = st.current;
    s.t += dt;
    s.walk += dt * m.sp * 2.3;
    if (s.air && !m.air) s.land = 1;
    s.air = m.air;
    s.land = Math.max(0, s.land - dt * 5);
    const moving = m.pose ? 0 : smoothstep(0.1, 1.5, m.sp);
    let lift = Math.abs(Math.sin(s.walk)) * 0.07 * moving;
    let roll = Math.sin(s.walk) * 0.1 * moving;
    let lean = clamp(m.sp / 6, 0, 1) * 0.12 * moving;
    let yaw = 0;
    let sy = 1 + Math.sin(s.t * 2.2) * 0.018 * (1 - moving); // breathing
    if (m.air && !m.pose) sy = m.vy > 0 ? 1.08 : 0.98;
    sy -= s.land * 0.12;
    const emo = m.emote;
    const age = emo?.e ? (performance.now() - emo.at) / 1000 : 99;
    if (!m.pose && emo?.e && age < (emo.e === 'dance' ? 2.4 : 1.6)) {
      if (emo.e === 'wave') roll = Math.sin(age * 12) * 0.2;
      else if (emo.e === 'dance') {
        yaw = age * Math.PI * 2 * 0.9;
        lift += Math.abs(Math.sin(age * 8)) * 0.12;
        roll = Math.sin(age * 8) * 0.12;
      } else if (emo.e === 'party') {
        const h = Math.abs(Math.sin(age * 6.5));
        lift += h * 0.38;
        sy *= 1 + (h - 0.5) * 0.08;
      } else if (emo.e === 'heart') sy *= 1 + Math.sin(age * 12) * 0.05 * (1 - age / 1.6);
      lean = 0;
    }
    if (m.pose) {
      // sitting in a ride: up on the seat (legs tucked into the body), squashed a bit, gentle bounce
      lift = 0.42 + Math.abs(Math.sin(s.t * 7)) * 0.015;
      sy = 0.9;
      roll = 0;
      lean = -0.05;
    }
    const sxz = 1 / Math.sqrt(sy);
    pose.current.position.y = lift;
    pose.current.rotation.set(lean, yaw, roll, 'YXZ');
    pose.current.scale.set(sxz, sy, sxz);
  });
  return (
    <group ref={pose}>
      <Suspense fallback={null}>
        <MonsterMesh />
      </Suspense>
    </group>
  );
}
