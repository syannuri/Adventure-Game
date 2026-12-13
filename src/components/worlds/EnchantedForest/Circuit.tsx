/**
 * The Mud Circuit's scenery (World 1): shiny brown puddles, hay bales round the bends, a welcome
 * arch where the lane leaves the forest road, signs at the ramps and a little crowd of animals on
 * the infield cheering the cars. The road, kerbs and ramps themselves are painted / shaped by the
 * terrain (layout.ts); the gates and the race belong to JeepRace.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BUMPS, CONES, CREEK, HAIRPIN, LOG_TUNNEL, MUD, mudAt, PARK, PARK_LANE, RAMPS, ROAD_HALF, terrainHeight, TRACK_HALF, TRACK_LEN, trackAt, trackQuery } from './layout';
import { CircuitChallenges } from './CircuitChallenges';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { player } from '../../../systems/playerState';
import { CLOTHES, Crowd, SPECIES, type Villager } from './Festival';
import { mulberry32, smoothstep } from '../../../utils/math';
import { useGame } from '../../../systems/store';

/** the circuit's road surface: packed earth with tyre tracks and red-and-white kerbs (a crisp ribbon over the terrain) */
function roadTexture() {
  const W = 256;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b7865a';
  g.fillRect(0, 0, W, H);
  // speckles and clods
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(120,80,45,0.35)' : 'rgba(225,190,140,0.35)';
    g.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  // two pairs of darker tyre tracks
  for (const lx of [0.3, 0.38, 0.62, 0.7]) {
    g.fillStyle = 'rgba(95,62,35,0.28)';
    g.fillRect(lx * W - 7, 0, 14, H);
    for (let y = 0; y < H; y += 10) {
      g.fillStyle = 'rgba(80,52,30,0.3)';
      g.fillRect(lx * W - 6, y, 12, 4);
    }
  }
  // kerbs at both edges: red and white blocks
  const kw = 0.09 * W;
  for (let y = 0; y < H; y += 64) {
    for (const x0 of [0, W - kw]) {
      g.fillStyle = '#e8584f';
      g.fillRect(x0, y, kw, 32);
      g.fillStyle = '#f6efe2';
      g.fillRect(x0, y + 32, kw, 32);
    }
  }
  g.fillStyle = 'rgba(60,40,25,0.25)';
  g.fillRect(kw, 0, 3, H);
  g.fillRect(W - kw - 3, 0, 3, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function Road() {
  const geo = useMemo(() => {
    const STEP = 0.5;
    const n = Math.ceil(TRACK_LEN / STEP);
    const nD = 14;
    const half = TRACK_HALF + 0.65;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * TRACK_LEN;
      const p = trackAt(s);
      for (let j = 0; j <= nD; j++) {
        const f = j / nD;
        const d = -half + f * half * 2;
        const x = p.x + p.nx * d;
        const z = p.z + p.nz * d;
        pos.push(x, terrainHeight(x, z) + 0.04, z);
        uv.push(f, s / 9);
        // mud darkens the earth
        const m = mudAt(x, z);
        const k = 1 - m * 0.55;
        col.push(k * (1 - m * 0.05), k * (1 - m * 0.12), k * (1 - m * 0.2));
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < nD; j++) {
        const a = i * (nD + 1) + j;
        const b = a + nD + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: roadTexture(), vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), []);
  return <mesh geometry={geo} material={mat} receiveShadow name="circuit-road" />;
}

/** a shiny wet surface over each puddle (its edge fades out with the mud) */
function Puddles() {
  const geo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    for (const m of MUD) {
      const nS = 34;
      const nD = 16;
      const len = m.len + 3;
      const half = TRACK_HALF + 1.6;
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= nS; i++) {
        const s = m.s - len / 2 + (i / nS) * len;
        const p = trackAt(s);
        for (let j = 0; j <= nD; j++) {
          const d = -half + (j / nD) * half * 2;
          const x = p.x + p.nx * d;
          const z = p.z + p.nz * d;
          const wet = smoothstep(0.35, 0.75, mudAt(x, z));
          pos.push(x, terrainHeight(x, z) + 0.07, z);
          col.push(1, 1, 1, wet * 0.9);
        }
      }
      for (let i = 0; i < nS; i++)
        for (let j = 0; j < nD; j++) {
          const a = i * (nD + 1) + j;
          const b = a + nD + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      g.setIndex(idx);
      g.computeVertexNormals();
      geos.push(g);
    }
    return geos;
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#4b311d', roughness: 0.12, metalness: 0.05, vertexColors: true, transparent: true, depthWrite: false }), []);
  return (
    <>
      {geo.map((g, i) => (
        <mesh key={i} geometry={g} material={mat} renderOrder={1} name="mud-puddle" />
      ))}
    </>
  );
}

/** round hay bales on the outside of the bends (soft walls) */
function useBales() {
  return useMemo(() => {
    const out: { x: number; z: number; rot: number }[] = [];
    for (let s = 10; s < TRACK_LEN - 10; s += 2.6) {
      const a = trackAt(s - 3);
      const b = trackAt(s + 3);
      const p = trackAt(s);
      // turning left -> the outside is on the right
      const turn = (b.dx - a.dx) * p.nx + (b.dz - a.dz) * p.nz;
      if (Math.abs(turn) < 0.16) continue;
      // the log, the creek and the hairpin's chevron boards need the roadside free
      if ((s > LOG_TUNNEL.s0 - 2 && s < LOG_TUNNEL.s1 + 2) || (s > CREEK.s0 - 4 && s < CREEK.s1 + 3) || (s > HAIRPIN.s0 - 1 && s < HAIRPIN.s1 + 1)) continue;
      const side = turn > 0 ? -1 : 1;
      const x = p.x + p.nx * (TRACK_HALF + 1.5) * side;
      const z = p.z + p.nz * (TRACK_HALF + 1.5) * side;
      // keep the lane into the circuit and the ramps open
      if (PARK_LANE.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 4)) continue;
      const q = trackQuery(x, z, 2);
      if (q && q.d < TRACK_HALF + 1.2) continue; // too close to another part of the road
      out.push({ x, z, rot: Math.atan2(p.dx, p.dz) });
    }
    return out;
  }, []);
}

function Bales() {
  const bales = useBales();
  const ref = useRef<THREE.InstancedMesh>(null!);
  const bands = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    bales.forEach((b, i) => {
      e.set(0, b.rot, Math.PI / 2);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(b.x, terrainHeight(b.x, b.z) + 0.55, b.z), q, new THREE.Vector3(1, 1, 1));
      ref.current.setMatrixAt(i, m);
      bands.current.setMatrixAt(i, m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    bands.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
    bands.current.computeBoundingSphere();
    // bales are solid: the jeep bumps softly off them
    const w = getWorldPhysics();
    const cols: CircleCollider[] = bales.map((b) => ({ x: b.x, z: b.z, r: 0.75 }));
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [bales]);
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, bales.length]} castShadow receiveShadow name="hay-bales">
        <cylinderGeometry args={[0.55, 0.55, 1.2, 16]} />
        <meshStandardMaterial color="#e6c35c" roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={bands} args={[undefined, undefined, bales.length]}>
        <cylinderGeometry args={[0.565, 0.565, 0.12, 16]} />
        <meshStandardMaterial color="#c0392b" roughness={0.8} />
      </instancedMesh>
    </>
  );
}

function textTexture(lines: string[], bg: string, fg: string, w = 512, h = 128) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${Math.round(h * 0.5)}px 'Luckiest Guy', 'Baloo 2', Nunito, sans-serif`;
  lines.forEach((l, i) => g.fillText(l, w / 2, (h * (i + 0.5)) / lines.length + 4));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** the welcome arch over the lane, made of tyres and planks, with the circuit's name */
function WelcomeArch() {
  const lang = useGame((s) => s.save.settings.language);
  const [ax, az] = PARK_LANE[0];
  const [bx, bz] = PARK_LANE[1];
  const l = Math.hypot(bx - ax, bz - az);
  const x = ax + ((bx - ax) / l) * 5.5;
  const z = az + ((bz - az) / l) * 5.5;
  const rot = Math.atan2(bx - ax, bz - az);
  const y = terrainHeight(x, z);
  const tex = useMemo(() => textTexture([lang === 'en' ? 'MUD CIRCUIT' : 'SIRKUIT LUMPUR'], '#7a4a24', '#ffe08a'), [lang]);
  const half = ROAD_HALF + 1.1;
  useEffect(() => {
    const w = getWorldPhysics();
    const cols: CircleCollider[] = [-1, 1].map((s) => ({ x: x + Math.cos(rot) * half * s, z: z - Math.sin(rot) * half * s, r: 0.55 }));
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [x, z, rot, half]);
  return (
    <group position={[x, y, z]} rotation-y={rot} name="circuit-arch">
      {[-1, 1].map((s) => (
        <group key={s} position={[s * half, 0, 0]}>
          {[0.2, 0.55, 0.9, 1.25, 1.6, 1.95, 2.3, 2.65, 3.0].map((yy, k) => (
            <mesh key={yy} position={[0, yy, 0]} rotation-x={Math.PI / 2} castShadow>
              <torusGeometry args={[0.42, 0.17, 8, 16]} />
              <meshStandardMaterial color={k % 3 === 1 ? '#ffd23f' : '#2b2b30'} roughness={0.85} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, 3.55, 0]} castShadow>
        <boxGeometry args={[half * 2 + 1.2, 1.0, 0.2]} />
        <meshStandardMaterial color="#8c5a2e" roughness={0.85} />
      </mesh>
      {[1, -1].map((f) => (
        <mesh key={f} position={[0, 3.55, 0.105 * f]} rotation-y={f > 0 ? Math.PI : 0}>
          <planeGeometry args={[half * 2 + 0.9, 0.82]} />
          <meshStandardMaterial map={tex} roughness={0.9} />
        </mesh>
      ))}
      {/* mud splats and a chequered flag on top */}
      <mesh position={[half + 0.3, 4.5, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 1.4, 6]} />
        <meshStandardMaterial color="#ddd" />
      </mesh>
      <mesh position={[half + 0.75, 4.9, 0]}>
        <planeGeometry args={[0.85, 0.55]} />
        <meshStandardMaterial color="#ffffff" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[-half - 0.3, 4.4, 0]}>
        <sphereGeometry args={[0.32, 12, 10]} />
        <meshStandardMaterial color="#ff6f91" />
      </mesh>
    </group>
  );
}

/** little warning signs before each ramp and puddle (a pictogram on a post) */
function Signs() {
  const tex = useMemo(
    () => ({
      ramp: textTexture(['⛰️'], '#ffd23f', '#3a2a10', 128, 128),
      mud: textTexture(['💦'], '#ffd23f', '#3a2a10', 128, 128),
      creek: textTexture(['🌊'], '#ffd23f', '#3a2a10', 128, 128),
      log: textTexture(['🪵'], '#ffd23f', '#3a2a10', 128, 128),
      bumps: textTexture(['〰'], '#ffd23f', '#3a2a10', 128, 128),
      cones: textTexture(['🔶'], '#ffd23f', '#3a2a10', 128, 128),
      hairpin: textTexture(['↩'], '#ffd23f', '#3a2a10', 128, 128),
    }),
    [],
  );
  type Kind = 'ramp' | 'mud' | 'creek' | 'log' | 'bumps' | 'cones' | 'hairpin';
  const signs = useMemo(() => {
    const list: { x: number; z: number; rot: number; kind: Kind }[] = [];
    const put = (s: number, kind: Kind) => {
      const p = trackAt(s);
      for (const side of [-1, 1]) {
        const x = p.x + p.nx * (TRACK_HALF + 1.3) * side;
        const z = p.z + p.nz * (TRACK_HALF + 1.3) * side;
        const q = trackQuery(x, z, 2);
        if (q && q.d < TRACK_HALF + 0.8) continue;
        list.push({ x, z, rot: Math.atan2(-p.dx, -p.dz), kind });
        break;
      }
    };
    RAMPS.forEach((r) => put(r.s - r.up - 6, r.s < CREEK.s0 && r.s > CREEK.s0 - 2 ? 'creek' : 'ramp'));
    MUD.forEach((m) => put(m.s - m.len / 2 - 6, 'mud'));
    put(LOG_TUNNEL.s0 - 5, 'log');
    put(BUMPS.s0 - 5, 'bumps');
    put(CONES[0].s - 5, 'cones');
    put(HAIRPIN.s0 - 5, 'hairpin');
    return list;
  }, []);
  return (
    <>
      {signs.map((s, i) => (
        <group key={i} position={[s.x, terrainHeight(s.x, s.z), s.z]} rotation-y={s.rot}>
          <mesh position={[0, 0.7, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.06, 1.4, 6]} />
            <meshStandardMaterial color="#8c6a43" />
          </mesh>
          <mesh position={[0, 1.45, 0]} rotation-z={Math.PI / 4} castShadow>
            <boxGeometry args={[0.72, 0.72, 0.05]} />
            <meshStandardMaterial color="#e8584f" />
          </mesh>
          <mesh position={[0, 1.45, 0.03]}>
            <planeGeometry args={[0.6, 0.6]} />
            <meshStandardMaterial map={tex[s.kind]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** a cheering crowd of animals on the infield beside the start straight */
function buildFans(): Villager[] {
  const rnd = mulberry32(77);
  const out: Villager[] = [];
  for (let k = 0; k < 12; k++) {
    const s = 6 + k * 2.1 + rnd() * 0.6;
    const p = trackAt(s);
    const off = TRACK_HALF + 2.6 + (k % 2) * 1.1;
    const x = p.x + p.nx * off;
    const z = p.z + p.nz * off;
    out.push({
      species: SPECIES[Math.floor(rnd() * SPECIES.length)],
      x,
      z,
      face: Math.atan2(-p.nx, -p.nz),
      act: 'cheer',
      scale: 1.05 + rnd() * 0.3,
      cloth: CLOTHES[Math.floor(rnd() * CLOTHES.length)],
      phase: rnd() * 10,
    });
  }
  return out;
}

export function Circuit() {
  const fans = useMemo(buildFans, []);
  const group = useRef<THREE.Group>(null!);
  useFrame(() => {
    if (group.current) group.current.visible = Math.hypot((player.position.x - PARK.x) / 1.6, player.position.z - PARK.z) < 70;
  });
  return (
    <>
      <WelcomeArch />
      <group ref={group}>
        <Road />
        <Puddles />
        <Bales />
        <Signs />
        <CircuitChallenges />
      </group>
      <Crowd list={fans} far={{ x: PARK.x, z: PARK.z, r: 75 }} />
    </>
  );
}
