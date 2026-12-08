/**
 * The things Anet delivers with the jeep: a crate of apples, a box of paper lanterns, flower pots.
 * Drawn in the jeep's back while it carries them, and on the ground where they wait to be picked up.
 */
import { useMemo } from 'react';
import * as THREE from 'three';

export type CargoKind = 'apples' | 'lanterns' | 'flowers';
export const JOB_CARGO: CargoKind[] = ['apples', 'lanterns', 'flowers'];

const wood = new THREE.MeshStandardMaterial({ color: '#c98a52', roughness: 0.85 });
const woodDark = new THREE.MeshStandardMaterial({ color: '#9a6233', roughness: 0.85 });

function Crate({ w = 0.55, h = 0.3, d = 0.4 }: { w?: number; h?: number; d?: number }) {
  return (
    <group>
      <mesh material={wood} position={[0, h / 2, 0]} castShadow>
        <boxGeometry args={[w, h, d]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={woodDark} position={[0, h * 0.55, (s * d) / 2]}>
          <boxGeometry args={[w + 0.02, 0.06, 0.02]} />
        </mesh>
      ))}
    </group>
  );
}

export function CargoModel({ kind }: { kind: CargoKind }) {
  const balls = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) out.push([-0.17 + i * 0.17, 0.33, -0.09 + j * 0.18]);
    out.push([-0.08, 0.42, 0], [0.08, 0.42, 0]);
    return out;
  }, []);
  if (kind === 'apples')
    return (
      <group>
        {[-0.32, 0.32].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <Crate />
            {balls.map((p, i) => (
              <mesh key={i} position={p} castShadow>
                <sphereGeometry args={[0.085, 10, 8]} />
                <meshStandardMaterial color={i % 4 === 3 ? '#9fd13a' : '#e8343c'} roughness={0.35} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    );
  if (kind === 'lanterns')
    return (
      <group>
        <Crate w={0.9} h={0.25} d={0.42} />
        {['#ff6f91', '#ffd23f', '#7fd6ff', '#9df07a'].map((c, i) => (
          <group key={c} position={[-0.33 + i * 0.22, 0.42 + (i % 2) * 0.05, 0]}>
            <mesh scale={[1, 1.2, 1]}>
              <sphereGeometry args={[0.12, 12, 10]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.55} roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.16, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.04, 8]} />
              <meshStandardMaterial color="#3b2a20" />
            </mesh>
          </group>
        ))}
      </group>
    );
  return (
    <group>
      {[-0.36, 0, 0.36].map((x, i) => (
        <group key={x} position={[x, 0, (i % 2) * 0.06]}>
          <mesh position={[0, 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.1, 0.24, 12]} />
            <meshStandardMaterial color="#d9774a" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <sphereGeometry args={[0.14, 10, 8]} />
            <meshStandardMaterial color="#4f9e45" roughness={0.8} />
          </mesh>
          {[0, 1, 2, 3].map((k) => (
            <mesh key={k} position={[Math.cos(k * 1.6) * 0.09, 0.4 + (k % 2) * 0.04, Math.sin(k * 1.6) * 0.09]}>
              <sphereGeometry args={[0.05, 8, 6]} />
              <meshStandardMaterial color={['#ff6f91', '#ffd23f', '#c58bff'][i]} emissive={['#ff6f91', '#ffd23f', '#c58bff'][i]} emissiveIntensity={0.2} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
