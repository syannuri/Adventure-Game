/**
 * The little golden crown a race champion wears: it floats just above the head, bobs and turns
 * slowly. Used for the player (after winning a race) and for friends online who won the last
 * friends' race.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { damp } from '../../../utils/math';

const GEMS = ['#ff5d8f', '#5ec8ff', '#7be36b', '#ff5d8f', '#c08bff'];

export function Crown({ show, height, seated = () => false, seatDrop = 0.45 }: { show: () => boolean; height: number; seated?: () => boolean; seatDrop?: number }) {
  const g = useRef<THREE.Group>(null!);
  const st = useRef({ s: 0, y: height });
  const m = useMemo(
    () => ({
      gold: new THREE.MeshStandardMaterial({ color: '#ffcf3a', metalness: 0.55, roughness: 0.28, emissive: '#7a4d00', emissiveIntensity: 0.35 }),
      gems: GEMS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.2, emissive: c, emissiveIntensity: 0.35 })),
    }),
    [],
  );
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const s = st.current;
    const on = show();
    s.s += ((on ? 1 : 0) - s.s) * damp(on ? 6 : 10, dt);
    const t = clock.elapsedTime;
    const target = height - (seated() ? seatDrop : 0);
    s.y += (target - s.y) * damp(8, dt);
    g.current.visible = s.s > 0.02;
    g.current.position.y = s.y + Math.sin(t * 2.2) * 0.035;
    g.current.rotation.y = t * 0.9;
    g.current.rotation.z = Math.sin(t * 1.7) * 0.08;
    g.current.scale.setScalar(Math.max(0.001, s.s) * (1 + Math.sin(t * 4.4) * 0.02));
  });
  return (
    <group ref={g} visible={false} name="crown">
      <mesh material={m.gold} position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.17, 0.15, 0.1, 20, 1, true]} />
      </mesh>
      <mesh material={m.gold} position={[0, 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.155, 0.022, 8, 24]} />
      </mesh>
      {GEMS.map((_, i) => {
        const a = (i / GEMS.length) * Math.PI * 2;
        return (
          <group key={i} rotation-y={a}>
            <mesh material={m.gold} position={[0, 0.15, 0.16]}>
              <coneGeometry args={[0.045, 0.12, 6]} />
            </mesh>
            <mesh material={m.gold} position={[0, 0.22, 0.16]}>
              <sphereGeometry args={[0.022, 8, 6]} />
            </mesh>
            <mesh material={m.gems[i]} position={[0, 0.05, 0.168]}>
              <sphereGeometry args={[0.024, 8, 6]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
