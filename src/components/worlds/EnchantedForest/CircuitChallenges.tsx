/**
 * The long Mud Circuit's challenges (World 1): glowing turbo pads, the creek under the big jump,
 * the hollow log the road runs through, a bumpy stretch of roots, a slalom of cones that get
 * knocked flying, and chevron boards round the tight hairpin. Their shapes on the ground live in
 * layout.ts (heights, turbo pads, the creek); the race and the golden rings belong to JeepRace.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { BOOSTS, BUMPS, CONES, CREEK, creekLevel, HAIRPIN, LOG_TUNNEL, terrainHeight, TRACK_HALF, trackAt } from './layout';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { jeepState, kartState } from '../../gameplay/vehicles/Jeep';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { useGame } from '../../../systems/store';

/** a ribbon laid over the road between s0 and s1 (half = half its width), following the ground */
function ribbon(s0: number, s1: number, half: number, lift: number, flatY?: number) {
  const nS = Math.max(4, Math.ceil((s1 - s0) / 0.5));
  const nD = 12;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= nS; i++) {
    const s = s0 + ((s1 - s0) * i) / nS;
    const p = trackAt(s);
    for (let j = 0; j <= nD; j++) {
      const d = -half + (j / nD) * half * 2;
      const x = p.x + p.nx * d;
      const z = p.z + p.nz * d;
      pos.push(x, flatY ?? terrainHeight(x, z) + lift, z);
      uv.push(j / nD, i / nS);
    }
  }
  for (let i = 0; i < nS; i++)
    for (let j = 0; j < nD; j++) {
      const a = i * (nD + 1) + j;
      const b = a + nD + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ turbo pads

function chevronTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#16365c';
  g.fillRect(0, 0, 128, 128);
  // one chevron per tile, pointing "up" the texture (forward along the road)
  g.strokeStyle = '#7fe3ff';
  g.lineWidth = 20;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(22, 96);
  g.lineTo(64, 40);
  g.lineTo(106, 96);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

function BoostPads() {
  const tex = useMemo(chevronTexture, []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    [tex],
  );
  const geos = useMemo(() => BOOSTS.map((b) => ribbon(b - 1.5, b + 1.5, TRACK_HALF - 0.6, 0.07)), []);
  useFrame(({ clock }, dt) => {
    tex.offset.y -= Math.min(dt, 0.05) * 1.6;
    mat.emissiveIntensity = 0.75 + Math.sin(clock.elapsedTime * 8) * 0.25;
  });
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={mat} renderOrder={2} name="turbo-pad" />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ the creek

function Creek() {
  const mid = trackAt((CREEK.s0 + CREEK.s1) / 2);
  const level = creekLevel(mid.x, mid.z);
  const geo = useMemo(() => ribbon(CREEK.s0 - 1.2, CREEK.s1 + 1.2, TRACK_HALF + 6.5, 0, level), [level]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5cc2f0', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.8, emissive: '#1b6ea0', emissiveIntensity: 0.15 }), []);
  useFrame(({ clock }) => {
    mat.emissiveIntensity = 0.15 + Math.sin(clock.elapsedTime * 2) * 0.06;
  });
  // stones and reeds along both banks, beside the road
  const deco = useMemo(() => {
    const out: { x: number; z: number; kind: 'stone' | 'reed'; s: number; r: number }[] = [];
    let k = 0;
    for (const s of [CREEK.s0 - 0.4, CREEK.s1 + 0.4]) {
      const p = trackAt(s);
      for (const side of [-1, 1])
        for (let j = 0; j < 4; j++) {
          const d = (TRACK_HALF + 1.2 + j * 1.3) * side;
          k++;
          out.push({ x: p.x + p.nx * d, z: p.z + p.nz * d, kind: k % 3 ? 'stone' : 'reed', s: 0.6 + ((k * 37) % 10) / 20, r: k * 1.7 });
        }
    }
    return out;
  }, []);
  return (
    <group name="creek">
      <mesh geometry={geo} material={mat} renderOrder={1} />
      {deco.map((d, i) =>
        d.kind === 'stone' ? (
          <mesh key={i} position={[d.x, terrainHeight(d.x, d.z) + 0.1, d.z]} rotation={[0.3, d.r, 0.2]} scale={[d.s, d.s * 0.6, d.s * 0.8]} castShadow>
            <dodecahedronGeometry args={[0.45, 0]} />
            <meshStandardMaterial color="#9aa3a8" roughness={0.9} flatShading />
          </mesh>
        ) : (
          <group key={i} position={[d.x, terrainHeight(d.x, d.z), d.z]} rotation-y={d.r}>
            {[-0.12, 0, 0.13].map((o, j) => (
              <mesh key={j} position={[o, 0.5 + j * 0.08, o * 0.5]} rotation-z={o * 1.5}>
                <cylinderGeometry args={[0.025, 0.035, 1 + j * 0.15, 5]} />
                <meshStandardMaterial color="#5f8f3a" />
              </mesh>
            ))}
            <mesh position={[0, 1.1, 0]}>
              <capsuleGeometry args={[0.06, 0.22, 4, 8]} />
              <meshStandardMaterial color="#6b4423" />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}

// ------------------------------------------------------------------ the hollow log

function barkTexture(inner: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = inner ? '#c99a63' : '#7a5232';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * 256;
    g.strokeStyle = inner ? 'rgba(150,105,60,0.5)' : Math.random() < 0.5 ? 'rgba(60,38,20,0.6)' : 'rgba(140,100,62,0.5)';
    g.lineWidth = 2 + Math.random() * (inner ? 3 : 6);
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 4);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 4);
  return t;
}

const LOG_LIFT = 1.25;
function HollowLog() {
  const { tube, ends, mush, cols } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let s = LOG_TUNNEL.s0; s <= LOG_TUNNEL.s1 + 0.01; s += 0.5) {
      const p = trackAt(s);
      pts.push(new THREE.Vector3(p.x, terrainHeight(p.x, p.z) + LOG_LIFT, p.z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 48, LOG_TUNNEL.r, 32, false);
    const ends = [LOG_TUNNEL.s0, LOG_TUNNEL.s1].map((s) => {
      const p = trackAt(s);
      return { x: p.x, y: terrainHeight(p.x, p.z) + LOG_LIFT, z: p.z, rot: Math.atan2(p.dx, p.dz) };
    });
    // glowing mushrooms on the inside walls
    const mush: { x: number; y: number; z: number; a: number; c: string }[] = [];
    let k = 0;
    for (let s = LOG_TUNNEL.s0 + 1.5; s < LOG_TUNNEL.s1 - 1; s += 1.6) {
      const p = trackAt(s);
      const side = k % 2 ? 1 : -1;
      const a = side * (0.95 + (k % 3) * 0.12);
      const rr = LOG_TUNNEL.r - 0.25;
      const cy = terrainHeight(p.x, p.z) + LOG_LIFT;
      mush.push({ x: p.x + p.nx * Math.sin(a) * rr, y: cy - Math.cos(a) * rr, z: p.z + p.nz * Math.sin(a) * rr, a, c: ['#7fe3ff', '#ff9ad5', '#c7ff7a'][k % 3] });
      k++;
    }
    // the log's walls are solid from both sides
    const cols: CircleCollider[] = [];
    for (let s = LOG_TUNNEL.s0; s <= LOG_TUNNEL.s1; s += 0.9) {
      const p = trackAt(s);
      for (const side of [-1, 1]) cols.push({ x: p.x + p.nx * (LOG_TUNNEL.r + 0.45) * side, z: p.z + p.nz * (LOG_TUNNEL.r + 0.45) * side, r: 0.6 });
    }
    return { tube, ends, mush, cols };
  }, []);
  useEffect(() => {
    const w = getWorldPhysics();
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [cols]);
  const outer = useMemo(() => new THREE.MeshStandardMaterial({ map: barkTexture(false), roughness: 0.95, side: THREE.FrontSide }), []);
  const inner = useMemo(() => new THREE.MeshStandardMaterial({ map: barkTexture(true), roughness: 0.9, side: THREE.BackSide, emissive: '#3b2410', emissiveIntensity: 0.35 }), []);
  const mid = trackAt((LOG_TUNNEL.s0 + LOG_TUNNEL.s1) / 2);
  const midY = terrainHeight(mid.x, mid.z) + LOG_LIFT;
  return (
    <group name="hollow-log">
      <mesh geometry={tube} material={outer} castShadow receiveShadow />
      <mesh geometry={tube} material={inner} />
      {ends.map((e, i) => (
        <group key={i} position={[e.x, e.y, e.z]} rotation-y={e.rot}>
          <mesh>
            <torusGeometry args={[LOG_TUNNEL.r, 0.32, 10, 40]} />
            <meshStandardMaterial color="#d9b07a" roughness={0.85} />
          </mesh>
          {/* growth rings on the cut end */}
          <mesh position={[0, 0, i ? 0.02 : -0.02]}>
            <torusGeometry args={[LOG_TUNNEL.r - 0.2, 0.05, 6, 40]} />
            <meshStandardMaterial color="#a77b4a" />
          </mesh>
          {/* moss tufts and a mushroom on top */}
          {[-1.4, 0, 1.3].map((o, j) => (
            <mesh key={j} position={[o, LOG_TUNNEL.r + 0.05 - Math.abs(o) * 0.12, 0]} scale={[1.1, 0.45, 0.9]}>
              <sphereGeometry args={[0.7, 10, 8]} />
              <meshStandardMaterial color="#5aa845" roughness={1} />
            </mesh>
          ))}
          <group position={[0.4, LOG_TUNNEL.r + 0.3, 0.3]}>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.12, 0.15, 0.5, 8]} />
              <meshStandardMaterial color="#fff3d6" />
            </mesh>
            <mesh position={[0, 0.55, 0]} scale={[1, 0.6, 1]}>
              <sphereGeometry args={[0.45, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color="#e8584f" />
            </mesh>
          </group>
        </group>
      ))}
      {mush.map((m, i) => (
        <group key={i} position={[m.x, m.y, m.z]}>
          <mesh scale={[1, 0.6, 1]}>
            <sphereGeometry args={[0.32, 12, 8]} />
            <meshStandardMaterial color={m.c} emissive={m.c} emissiveIntensity={1.4} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <Sparkles position={[mid.x, midY + 0.5, mid.z]} count={40} scale={[8, 4, 8]} size={4} speed={0.4} color="#fff2a8" />
    </group>
  );
}

// ------------------------------------------------------------------ roots across the road

function Roots() {
  const list = useMemo(() => {
    const out: { x: number; y: number; z: number; rot: number }[] = [];
    for (let s = BUMPS.s0 + BUMPS.gap / 2; s < BUMPS.s1; s += BUMPS.gap) {
      const p = trackAt(s);
      out.push({ x: p.x, y: terrainHeight(p.x, p.z) - 0.14, z: p.z, rot: Math.atan2(p.dx, p.dz) });
    }
    return out;
  }, []);
  return (
    <group name="root-bumps">
      {list.map((r, i) => (
        <group key={i} position={[r.x, r.y, r.z]} rotation-y={r.rot}>
          <mesh rotation-z={Math.PI / 2} castShadow receiveShadow>
            <cylinderGeometry args={[0.3, 0.34, TRACK_HALF * 2 + 1.6, 10]} />
            <meshStandardMaterial color={i % 2 ? '#6b4a2b' : '#7d5634'} roughness={1} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * (TRACK_HALF + 1.1), 0.05, 0.3 * s]} rotation={[0.4 * s, 0, Math.PI / 2 - 0.5 * s]}>
              <cylinderGeometry args={[0.12, 0.22, 1.2, 7]} />
              <meshStandardMaterial color="#6b4a2b" roughness={1} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ cones to knock over

type Cone = { x: number; z: number; hx: number; hz: number; y: number; vx: number; vy: number; vz: number; rx: number; rz: number; spin: number; down: number; t: number };

function Cones() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const cones = useRef<Cone[]>(
    CONES.map((c) => {
      const p = trackAt(c.s);
      const x = p.x + p.nx * c.d;
      const z = p.z + p.nz * c.d;
      return { x, z, hx: x, hz: z, y: terrainHeight(x, z), vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, spin: 0, down: 0, t: 0 };
    }),
  );
  useEffect(() => {
    // test hook
    (window as unknown as Record<string, unknown>).__anettCones = cones.current;
  }, []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (useGame.getState().paused) return;
    cones.current.forEach((c, i) => {
      const g = refs.current[i];
      if (!g) return;
      const ground = terrainHeight(c.x, c.z);
      if (c.down === 0) {
        // a car drives into it: off it flies, spinning
        for (const car of [
          { x: jeepState.x, z: jeepState.z, sp: Math.abs(jeepState.speed), h: jeepState.heading },
          { x: kartState.x, z: kartState.z, sp: kartState.speed, h: Math.atan2(kartState.x - c.x, kartState.z - c.z) + Math.PI },
        ]) {
          const d = Math.hypot(c.x - car.x, c.z - car.z);
          if (d < 1.35 && car.sp > 1) {
            const ax = (c.x - car.x) / (d || 1);
            const az = (c.z - car.z) / (d || 1);
            c.vx = ax * (2 + car.sp * 0.45) + Math.sin(car.h) * car.sp * 0.5;
            c.vz = az * (2 + car.sp * 0.45) + Math.cos(car.h) * car.sp * 0.5;
            c.vy = 3.2 + car.sp * 0.25;
            c.spin = (Math.random() < 0.5 ? -1 : 1) * (6 + car.sp);
            c.down = 1;
            c.t = 0;
            audio.sfx('pop', { pitch: 0.8 + Math.random() * 0.4, volume: 0.9 });
            audio.sfx('giggle', { pitch: 1.4, volume: 0.25 });
            spawnBurst(c.x, ground + 0.6, c.z, '#ff8a3c', 14, { speed: 2 });
            break;
          }
        }
      } else {
        c.t += dt;
        if (c.down === 1) {
          // flying
          c.vy -= 18 * dt;
          c.x += c.vx * dt;
          c.z += c.vz * dt;
          c.y += c.vy * dt;
          c.rx += c.spin * dt;
          if (c.y <= ground && c.vy < 0) {
            c.y = ground;
            if (Math.abs(c.vy) > 3) {
              c.vy *= -0.35;
              c.vx *= 0.5;
              c.vz *= 0.5;
            } else {
              // lands on its side
              c.down = 2;
              c.rx = Math.PI / 2;
            }
          }
        } else if (c.t > 7 && Math.hypot(jeepState.x - c.hx, jeepState.z - c.hz) > 6 && Math.hypot(kartState.x - c.hx, kartState.z - c.hz) > 6) {
          // back on its spot, with a little sparkle
          c.x = c.hx;
          c.z = c.hz;
          c.y = terrainHeight(c.x, c.z);
          c.rx = 0;
          c.down = 0;
          spawnBurst(c.x, c.y + 0.6, c.z, '#ffffff', 10, { speed: 1.2 });
        }
      }
      if (c.down === 0) c.y = ground;
      g.position.set(c.x, c.y, c.z);
      g.rotation.set(c.rx, Math.atan2(c.vx, c.vz) || 0, 0, 'YXZ');
    });
  });
  return (
    <group name="cones">
      {CONES.map((_, i) => (
        <group key={i} ref={(e) => { refs.current[i] = e; }}>
          <mesh position={[0, 0.05, 0]} castShadow>
            <boxGeometry args={[0.62, 0.1, 0.62]} />
            <meshStandardMaterial color="#e86a1c" />
          </mesh>
          <mesh position={[0, 0.5, 0]} castShadow>
            <coneGeometry args={[0.26, 0.85, 14]} />
            <meshStandardMaterial color="#ff8a3c" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.52, 0]}>
            <cylinderGeometry args={[0.15, 0.185, 0.14, 14, 1, true]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ hairpin chevrons

function chevronBoard(left: boolean) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8584f';
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 12;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const x0 of [38, 82]) {
    g.beginPath();
    const d = left ? -1 : 1;
    g.moveTo(x0 - d * 12, 14);
    g.lineTo(x0 + d * 12, 32);
    g.lineTo(x0 - d * 12, 50);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function Hairpin() {
  const tex = useMemo(() => ({ l: chevronBoard(true), r: chevronBoard(false) }), []);
  const boards = useMemo(() => {
    const out: { x: number; z: number; rot: number; left: boolean }[] = [];
    for (let s = HAIRPIN.s0; s <= HAIRPIN.s1; s += 2.4) {
      const a = trackAt(s - 3);
      const b = trackAt(s + 3);
      const p = trackAt(s);
      const turn = (b.dx - a.dx) * p.nx + (b.dz - a.dz) * p.nz;
      const outside = turn > 0 ? -1 : 1;
      const x = p.x + p.nx * (TRACK_HALF + 1.6) * outside;
      const z = p.z + p.nz * (TRACK_HALF + 1.6) * outside;
      out.push({ x, z, rot: Math.atan2(-p.dx, -p.dz), left: turn > 0 });
    }
    return out;
  }, []);
  useEffect(() => {
    const w = getWorldPhysics();
    const cols: CircleCollider[] = boards.map((b) => ({ x: b.x, z: b.z, r: 0.45 }));
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [boards]);
  return (
    <group name="hairpin-boards">
      {boards.map((b, i) => (
        <group key={i} position={[b.x, terrainHeight(b.x, b.z), b.z]} rotation-y={b.rot}>
          {[-0.45, 0.45].map((o) => (
            <mesh key={o} position={[o, 0.45, -0.03]}>
              <cylinderGeometry args={[0.05, 0.05, 0.9, 6]} />
              <meshStandardMaterial color="#555" />
            </mesh>
          ))}
          <mesh position={[0, 0.95, 0]} castShadow>
            <boxGeometry args={[1.25, 0.62, 0.05]} />
            <meshStandardMaterial color="#e8584f" />
          </mesh>
          <mesh position={[0, 0.95, 0.03]}>
            <planeGeometry args={[1.2, 0.58]} />
            <meshStandardMaterial map={b.left ? tex.l : tex.r} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function CircuitChallenges() {
  return (
    <>
      <BoostPads />
      <Creek />
      <HollowLog />
      <Roots />
      <Cones />
      <Hairpin />
    </>
  );
}
