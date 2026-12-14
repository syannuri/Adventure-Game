/**
 * The brook behind Kilau's stable: a spring bubbling out between mossy rocks, a ribbon of clear water
 * running down over a pebbly bed, and a round shallow pool (where Anet washes Kilau) ringed with
 * stones, reeds and flowers. The water's surface scrolls downstream; rings ripple out on the pool.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BATH_POOL, BROOK, BROOK_HALF, brookLevel, terrainHeight } from '../../../worlds/EnchantedForest/layout';

/** a soft streaky texture for running water (it scrolls along the brook) */
function waterTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7fd3ee';
  g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.3})`;
    const x = Math.random() * 64;
    const y = Math.random() * 128;
    g.fillRect(x, y, 2 + Math.random() * 7, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function brookGeometry() {
  const curve = new THREE.CatmullRomCurve3(BROOK.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const N = 60;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const len = curve.getLength();
  const p = new THREE.Vector3();
  const tg = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tg);
    // a little wider where it meets the pool
    const half = BROOK_HALF + 0.12 + u * u * 0.3;
    for (const side of [-1, 1]) {
      const x = p.x - tg.z * half * side;
      const z = p.z + tg.x * half * side;
      pos.push(x, brookLevel(x, z), z);
      uv.push(side < 0 ? 0 : 1, (u * len) / 3);
    }
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const mulberry = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function Brook() {
  const tex = useMemo(waterTexture, []);
  const geo = useMemo(brookGeometry, []);
  const water = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, color: '#bfefff', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82, emissive: '#3aa8d8', emissiveIntensity: 0.12 }), [tex]);
  const poolMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8fdcf2', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.8, emissive: '#3aa8d8', emissiveIntensity: 0.1 }), []);
  const rock = useMemo(() => new THREE.MeshStandardMaterial({ color: '#a7a9b4', roughness: 0.9 }), []);
  const moss = useMemo(() => new THREE.MeshStandardMaterial({ color: '#6fbf5a', roughness: 0.9 }), []);
  const reed = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5fa84a', roughness: 0.8 }), []);
  const ringMats = useMemo(() => [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false })), []);
  const rings = useRef<THREE.Mesh[]>([]);
  const poolY = brookLevel(BATH_POOL.x, BATH_POOL.z);
  const [sx, sz] = BROOK[0];
  const springY = terrainHeight(sx, sz);
  // stones round the pool and along the banks, reeds and flowers between them
  const deco = useMemo(() => {
    const rnd = mulberry(77);
    const stones: { x: number; z: number; s: number; r: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rnd() * 0.2;
      // leave the brook's mouth and Anet's side (towards the stable) open
      if (Math.abs(Math.atan2(Math.sin(a - 0.75), Math.cos(a - 0.75))) < 0.45) continue;
      if (Math.abs(Math.atan2(Math.sin(a - 1.6), Math.cos(a - 1.6))) < 0.5) continue;
      const r = BATH_POOL.r + 0.45 + rnd() * 0.25;
      stones.push({ x: BATH_POOL.x + Math.cos(a) * r, z: BATH_POOL.z + Math.sin(a) * r, s: 0.18 + rnd() * 0.2, r: rnd() * 3 });
    }
    const reeds: { x: number; z: number; h: number; c: string | null }[] = [];
    const flowerC = ['#ff8fc8', '#ffe27a', '#c9a7ff', '#ffffff'];
    for (let i = 0; i < BROOK.length - 1; i++)
      for (let k = 0; k < 4; k++) {
        const [ax, az] = BROOK[i];
        const [bx, bz] = BROOK[i + 1];
        const u = rnd();
        const dx = bx - ax;
        const dz = bz - az;
        const l = Math.hypot(dx, dz);
        const side = rnd() < 0.5 ? -1 : 1;
        const off = BROOK_HALF + 0.5 + rnd() * 0.6;
        reeds.push({ x: ax + dx * u - (dz / l) * off * side, z: az + dz * u + (dx / l) * off * side, h: 0.4 + rnd() * 0.5, c: rnd() < 0.4 ? flowerC[Math.floor(rnd() * 4)] : null });
      }
    return { stones, reeds };
  }, []);
  useFrame(({ clock }, dt) => {
    tex.offset.y -= Math.min(dt, 0.05) * 0.45;
    const t = clock.elapsedTime;
    rings.current.forEach((m, i) => {
      if (!m) return;
      const k = (t * 0.35 + i / 3) % 1;
      m.scale.setScalar(0.3 + k * 2.2);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - k);
    });
  });
  return (
    <group name="brook">
      <mesh geometry={geo} material={water} receiveShadow />
      {/* the pool */}
      <mesh material={poolMat} position={[BATH_POOL.x, poolY + 0.005, BATH_POOL.z]} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[BATH_POOL.r + 0.12, 40]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} material={ringMats[i]} ref={(m) => void (m && (rings.current[i] = m))} position={[BATH_POOL.x + (i - 1) * 0.6, poolY + 0.02, BATH_POOL.z + (i % 2) * 0.5 - 0.3]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.42, 0.5, 28]} />
        </mesh>
      ))}
      {/* the spring: water bubbling out between mossy rocks */}
      <group position={[sx, springY, sz]}>
        {[
          [0.7, 0.35, 0.5, 0.55],
          [-0.2, 0.3, 1.0, 0.5],
          [1.1, 0.25, -0.6, 0.45],
          [0.2, 0.55, 0.3, 0.7],
        ].map(([x, y, z, s], i) => (
          <group key={i} position={[x, y, z]}>
            <mesh material={rock} scale={[s * 1.2, s * 0.8, s]} castShadow>
              <dodecahedronGeometry args={[1, 0]} />
            </mesh>
            <mesh material={moss} position={[0, s * 0.62, 0]} scale={[s * 0.9, s * 0.25, s * 0.8]}>
              <sphereGeometry args={[1, 10, 6]} />
            </mesh>
          </group>
        ))}
        <mesh material={water} position={[0, 0.05, -0.1]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.7, 20]} />
        </mesh>
      </group>
      {deco.stones.map((s, i) => (
        <mesh key={i} material={rock} position={[s.x, terrainHeight(s.x, s.z) + s.s * 0.35, s.z]} rotation={[s.r, s.r * 2, 0]} scale={[s.s * 1.3, s.s * 0.7, s.s]} castShadow>
          <dodecahedronGeometry args={[1, 0]} />
        </mesh>
      ))}
      {deco.reeds.map((r, i) => (
        <group key={i} position={[r.x, terrainHeight(r.x, r.z), r.z]}>
          {[-0.06, 0.05, 0].map((dx, k) => (
            <mesh key={k} material={reed} position={[dx, r.h * (0.45 + k * 0.05), k * 0.04]} rotation-z={dx * 2} scale={[0.02, r.h, 0.02]}>
              <cylinderGeometry args={[1, 1, 1, 5]} />
            </mesh>
          ))}
          {r.c && (
            <mesh position={[0, r.h + 0.05, 0]} scale={0.08}>
              <sphereGeometry args={[1, 8, 6]} />
              <meshStandardMaterial color={r.c} roughness={0.6} emissive={r.c} emissiveIntensity={0.08} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
