/**
 * The Rainbow Racecourse's scenery: white rails round the oval, furlong poles, three flowery hedges,
 * the starting gate (its padded doors spring open and it rolls off into the infield), the finish post
 * with the judges' box and a rainbow arch over the line, the grandstand with a striped roof, flags
 * and a cheering crowd of forest animals, a live standings board, the parade ring, Kilau's red
 * stable with hay and a water trough, Pak Sena the starter with his flag, and the rainbow horseshoes.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeColored } from '../../../../utils/mergeColored';
import { HEDGES, HIPPO_LANE, OVAL, OVAL_LEN, ovalAt, PADDOCK, SENA, STABLE, STAND, terrainHeight } from '../../../worlds/EnchantedForest/layout';
import { CLOTHES, SPECIES, VillagerModel, type Parts, type Species } from '../../../worlds/EnchantedForest/Festival';
import { getWorldPhysics, type CircleCollider } from '../../../../systems/physics';
import { player } from '../../../../systems/playerState';
import { useGame } from '../../../../systems/store';
import { tr } from '../../../../i18n';
import { mulberry32 } from '../../../../utils/math';
import { kilau, race, RIVALS, SHOE_BACK, SHOES, STALLS, START_S } from './horseState';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const BALL = new THREE.SphereGeometry(1, 14, 10);
const CONE = new THREE.ConeGeometry(1, 1, 12);
/** little flowers, merged into one mesh per hedge / bed */
const SMALL_BALL = new THREE.SphereGeometry(1, 6, 4);
const STEM = new THREE.CylinderGeometry(1, 1, 1, 4);
const FLOWER_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.06 });
const cache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, rough = 0.6, emissive = 0, metal = 0) {
  const k = `${color}|${rough}|${emissive}|${metal}`;
  let m = cache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive ? color : '#000000', emissiveIntensity: emissive });
    cache.set(k, m);
  }
  return m;
}
const ground = (x: number, z: number) => terrainHeight(x, z);
const RAINBOW = ['#ff5a6e', '#ff9f43', '#ffd23f', '#5fd36a', '#4aa8ff', '#6b6bff', '#b06bff'];

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ rails and poles

/** a closed loop at a fixed offset from the centre line, at height h above the ground */
function loopCurve(off: number, h: number) {
  const pts: THREE.Vector3[] = [];
  const n = 120;
  for (let i = 0; i < n; i++) {
    const p = ovalAt((i / n) * OVAL_LEN);
    const x = p.x + p.nx * off;
    const z = p.z + p.nz * off;
    pts.push(new THREE.Vector3(x, ground(x, z) + h, z));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

function Rails() {
  const { tubes, posts } = useMemo(() => {
    const white = mat('#ffffff', 0.35);
    const outer = OVAL.half + 0.35;
    const inner = -(OVAL.half + 0.35);
    // the outer rail has two bars, the inner a single rounded rail on curved posts
    const tubes = [
      { geo: new THREE.TubeGeometry(loopCurve(-outer, 1.02), 480, 0.06, 8, true), m: white },
      { geo: new THREE.TubeGeometry(loopCurve(-outer, 0.58), 480, 0.045, 8, true), m: white },
      { geo: new THREE.TubeGeometry(loopCurve(-inner, 0.95), 480, 0.08, 8, true), m: white },
    ];
    const list: { x: number; z: number; y: number }[] = [];
    for (let s = 0; s < OVAL_LEN; s += 2.4) {
      const p = ovalAt(s);
      for (const off of [-outer, -inner]) {
        const x = p.x + p.nx * off;
        const z = p.z + p.nz * off;
        list.push({ x, z, y: ground(x, z) });
      }
    }
    const posts = new THREE.InstancedMesh(CYL, white, list.length);
    const m4 = new THREE.Matrix4();
    list.forEach((p, i) => posts.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y + 0.5, p.z), new THREE.Quaternion(), new THREE.Vector3(0.05, 1.0, 0.05))));
    posts.castShadow = true;
    return { tubes, posts };
  }, []);
  return (
    <group>
      {tubes.map((t, i) => (
        <mesh key={i} geometry={t.geo} material={t.m} castShadow />
      ))}
      <primitive object={posts} />
      {/* furlong poles on the inner rail every quarter of the lap, red and white */}
      {[0.25, 0.5, 0.75].map((f) => {
        const p = ovalAt(f * OVAL_LEN);
        const x = p.x - p.nx * -(OVAL.half + 0.7);
        const z = p.z - p.nz * -(OVAL.half + 0.7);
        const y = ground(x, z);
        return (
          <group key={f} position={[x, y, z]}>
            {[0, 1, 2, 3].map((k) => (
              <mesh key={k} geometry={CYL} material={mat(k % 2 ? '#ffffff' : '#e8584f', 0.4)} position={[0, 0.3 + k * 0.5, 0]} scale={[0.07, 0.5, 0.07]} castShadow />
            ))}
            <mesh geometry={BALL} material={mat('#ffd23f', 0.3, 0.2)} position={[0, 2.15, 0]} scale={0.14} />
          </group>
        );
      })}
    </group>
  );
}

// ------------------------------------------------------------------ hedges

function Hedge({ s }: { s: number }) {
  const p = ovalAt(s);
  const y = ground(p.x, p.z);
  const w = OVAL.half * 2 + 0.4;
  const flowers = useMemo(() => {
    const rnd = mulberry32(Math.round(s * 7));
    return mergeColored(
      Array.from({ length: 22 }, () => ({ geo: SMALL_BALL, pos: [(rnd() - 0.5) * (w - 0.3), 0.5 + rnd() * 0.18, (rnd() - 0.5) * 0.5] as [number, number, number], scale: 0.06, color: ['#ff8fc8', '#ffffff', '#ffd23f', '#c9a7ff'][Math.floor(rnd() * 4)] })),
    );
  }, [s, w]);
  return (
    <group position={[p.x, y, p.z]} rotation-y={Math.atan2(p.dx, p.dz)} name="hedge">
      {/* a low brush hedge with a rounded top, on a white wooden frame */}
      <mesh geometry={BOX} material={mat('#3f8f3a', 0.9)} position={[0, 0.28, 0]} scale={[w, 0.5, 0.6]} castShadow receiveShadow />
      <mesh geometry={CYL} material={mat('#4fae4a', 0.9)} position={[0, 0.53, 0]} rotation-z={Math.PI / 2} scale={[0.3, w, 0.3]} castShadow />
      <mesh geometry={BOX} material={mat('#ffffff', 0.4)} position={[0, 0.06, 0.34]} scale={[w, 0.12, 0.06]} />
      <mesh geometry={BOX} material={mat('#ffffff', 0.4)} position={[0, 0.06, -0.34]} scale={[w, 0.12, 0.06]} />
      <mesh geometry={flowers} material={FLOWER_MAT} />
      {/* white wings at both ends guide the horses in */}
      {[1, -1].map((sx) => (
        <group key={sx} position={[sx * (w / 2 + 0.15), 0, 0]}>
          <mesh geometry={BOX} material={mat('#ffffff', 0.4)} position={[0, 0.55, 0]} scale={[0.1, 1.1, 0.1]} castShadow />
          <mesh geometry={BOX} material={mat('#ffffff', 0.4)} position={[sx * 0.35, 0.75, 0]} rotation-z={sx * -0.45} scale={[0.8, 0.08, 0.06]} />
          <mesh geometry={CONE} material={mat('#e8584f', 0.5)} position={[0, 1.2, 0]} scale={[0.09, 0.2, 0.09]} />
        </group>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ starting gate

function StartGate() {
  const p = ovalAt(START_S);
  const y = ground(p.x, p.z);
  const heading = Math.atan2(p.dx, p.dz);
  const root = useRef<THREE.Group>(null!);
  const doors = useRef<(THREE.Group | null)[]>([]);
  const numTex = useMemo(() => [1, 2, 3, 4, 5, 6].map((n) => canvasTex(64, 64, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#2f7a3a';
    g.font = 'bold 46px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 32, 35);
  })), []);
  const order = [...STALLS].map((o, k) => ({ o, k })).sort((a, b) => b.o - a.o);
  const bay = 1.2;
  useFrame(() => {
    // roll off sideways into the infield (the +normal side), then back after the race
    const k = race.gate;
    const e = k * k * (3 - 2 * k);
    root.current.position.set(p.x + p.nx * e * 9.5, y, p.z + p.nz * e * 9.5);
    const d = race.doors;
    doors.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.y = (i % 2 ? -1 : 1) * d * 1.7;
    });
  });
  const green = mat('#2f9e5a', 0.45);
  const pad = mat('#ffffff', 0.7);
  return (
    <group ref={root} rotation-y={heading} name="start-gate">
      {/* frame: posts between the bays, a top beam with a roof board, wheels */}
      {Array.from({ length: 7 }, (_, i) => {
        const x = (i - 3) * bay;
        return (
          <group key={i} position={[x, 0, 0]}>
            <mesh geometry={BOX} material={green} position={[0, 1.2, 0.55]} scale={[0.1, 2.4, 0.1]} castShadow />
            <mesh geometry={BOX} material={green} position={[0, 1.2, -0.95]} scale={[0.1, 2.4, 0.1]} castShadow />
            <mesh geometry={BOX} material={pad} position={[0, 0.9, -0.2]} scale={[0.08, 1.0, 1.3]} />
            <mesh geometry={CYL} material={mat('#2a2a2a', 0.6)} position={[0, 0.18, -0.2]} rotation-z={Math.PI / 2} scale={[0.18, 0.1, 0.18]} />
          </group>
        );
      })}
      <mesh geometry={BOX} material={green} position={[0, 2.45, -0.2]} scale={[bay * 6 + 0.3, 0.16, 1.7]} castShadow />
      <mesh geometry={BOX} material={mat('#ffd23f', 0.4)} position={[0, 2.62, -0.2]} scale={[bay * 6 + 0.1, 0.18, 1.2]} />
      {/* six bays: numbered padded front doors (they swing open on "Go!") */}
      {order.map(({ k }, bi) => {
        const x = (bi - 2.5) * bay;
        return (
          <group key={k} position={[x, 0, 0.55]}>
            <mesh material={new THREE.MeshStandardMaterial({ map: numTex[k] })} position={[0, 2.05, 0.06]}>
              <planeGeometry args={[0.42, 0.42]} />
            </mesh>
            {[1, -1].map((sd, j) => (
              <group key={sd} ref={(e) => { doors.current[k * 2 + j] = e; }} position={[(sd * bay) / 2 - sd * 0.05, 0, 0]}>
                <mesh geometry={BOX} material={mat(RAINBOW[k], 0.5)} position={[-sd * 0.27, 1.0, 0.03]} scale={[0.52, 1.1, 0.06]} castShadow />
                <mesh geometry={BOX} material={pad} position={[-sd * 0.27, 1.0, 0.07]} scale={[0.36, 0.7, 0.02]} />
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

// ------------------------------------------------------------------ finish line

function Finish() {
  const p = ovalAt(0);
  const heading = Math.atan2(p.dx, p.dz);
  const y = ground(p.x, p.z);
  const inner = OVAL.half + 0.7;
  const chequer = useMemo(
    () =>
      canvasTex(256, 64, (g) => {
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 4; j++) {
            g.fillStyle = (i + j) % 2 ? '#222222' : '#ffffff';
            g.fillRect(i * 16, j * 16, 16, 16);
          }
      }),
    [],
  );
  const R = OVAL.half + 1.4;
  return (
    <group position={[p.x, y, p.z]} rotation-y={heading} name="finish">
      {/* a chequered line painted across the turf */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}>
        <planeGeometry args={[OVAL.half * 2, 0.5]} />
        <meshStandardMaterial map={chequer} roughness={0.9} />
      </mesh>
      {/* the winning post on the inner rail: red and white with a round mirror disc */}
      <group position={[-inner, 0, 0]}>
        {[0, 1, 2, 3, 4].map((k) => (
          <mesh key={k} geometry={CYL} material={mat(k % 2 ? '#e8584f' : '#ffffff', 0.4)} position={[0, 0.35 + k * 0.6, 0]} scale={[0.09, 0.6, 0.09]} castShadow />
        ))}
        <mesh geometry={CYL} material={mat('#e8584f', 0.4)} position={[0, 3.2, 0]} rotation-z={Math.PI / 2} scale={[0.45, 0.06, 0.45]} />
        <mesh geometry={CYL} material={mat('#dff4ff', 0.1, 0.25, 0.8)} position={[-0.035, 3.2, 0]} rotation-z={Math.PI / 2} scale={[0.36, 0.02, 0.36]} />
      </group>
      {/* the judges' box on the outer side: a little white tower with a red roof */}
      <group position={[OVAL.half + 1.9, 0, 0]}>
        {[
          [0.55, 0.55],
          [-0.55, 0.55],
          [0.55, -0.55],
          [-0.55, -0.55],
        ].map(([x, z], i) => (
          <mesh key={i} geometry={BOX} material={mat('#ffffff', 0.5)} position={[x, 1.2, z]} scale={[0.1, 2.4, 0.1]} castShadow />
        ))}
        <mesh geometry={BOX} material={mat('#f6efe2', 0.6)} position={[0, 2.4, 0]} scale={[1.4, 0.1, 1.4]} />
        <mesh geometry={BOX} material={mat('#ffffff', 0.5)} position={[0, 2.85, 0]} scale={[1.3, 0.8, 1.3]} castShadow />
        <mesh geometry={BOX} material={mat('#7fd6ff', 0.1, 0.15)} position={[-0.66, 2.9, 0]} scale={[0.02, 0.45, 1.0]} />
        <mesh geometry={CONE} material={mat('#e8584f', 0.5)} position={[0, 3.6, 0]} rotation-y={Math.PI / 4} scale={[1.15, 0.7, 1.15]} castShadow />
        <mesh geometry={BALL} material={mat('#ffd23f', 0.3, 0.3)} position={[0, 4.0, 0]} scale={0.1} />
      </group>
      {/* a rainbow arch over the line */}
      {RAINBOW.map((c, i) => (
        <mesh key={c} position={[0, 0, 0]} castShadow>
          <torusGeometry args={[R + 0.62 - i * 0.18, 0.09, 8, 48, Math.PI]} />
          <meshStandardMaterial color={c} roughness={0.5} emissive={c} emissiveIntensity={0.18} />
        </mesh>
      ))}
      {/* clouds on its feet */}
      {[1, -1].map((sx) => (
        <group key={sx} position={[sx * (R + 0.1), 0.25, 0]}>
          {[
            [0, 0, 0, 0.55],
            [0.4, -0.05, 0.2, 0.42],
            [-0.4, -0.05, -0.15, 0.44],
            [0.1, 0.3, 0, 0.4],
          ].map(([x, yy, z, s], i) => (
            <mesh key={i} geometry={BALL} material={mat('#ffffff', 0.9)} position={[x, yy, z]} scale={s} />
          ))}
        </group>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ grandstand + crowd

const ROWS = 4;
function Grandstand() {
  const sign = useMemo(
    () =>
      canvasTex(512, 96, (g) => {
        const grd = g.createLinearGradient(0, 0, 512, 0);
        RAINBOW.forEach((c, i) => grd.addColorStop(i / (RAINBOW.length - 1), c));
        g.fillStyle = '#fff8ee';
        g.fillRect(0, 0, 512, 96);
        g.fillStyle = grd;
        g.fillRect(0, 84, 512, 12);
        g.fillStyle = '#c0392b';
        g.font = 'bold 44px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(tr().horse.board, 256, 44);
      }),
    [],
  );
  const flags = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    flags.current.children.forEach((f, i) => (f.rotation.y = Math.sin(clock.elapsedTime * 3 + i) * 0.35));
  });
  const { x, z, w, d } = STAND;
  const y = ground(x, z);
  const rowD = d / ROWS;
  return (
    <group position={[x, y, z]} name="grandstand">
      {/* tiers rising toward the back (+z), with candy-coloured benches */}
      {Array.from({ length: ROWS }, (_, r) => (
        <group key={r}>
          <mesh geometry={BOX} material={mat('#e9dcc6', 0.8)} position={[0, (r + 1) * 0.25, -d / 2 + rowD * (r + 0.5)]} scale={[w, (r + 1) * 0.5, rowD]} castShadow receiveShadow />
          <mesh geometry={BOX} material={mat(['#ff8fc8', '#7fd6ff', '#ffd23f', '#9df0b4'][r], 0.6)} position={[0, (r + 1) * 0.5 + 0.12, -d / 2 + rowD * (r + 0.5) + 0.15]} scale={[w - 0.4, 0.12, 0.42]} />
        </group>
      ))}
      {/* the back wall and side walls */}
      <mesh geometry={BOX} material={mat('#ffffff', 0.7)} position={[0, 1.8, d / 2 + 0.1]} scale={[w + 0.4, 3.6, 0.2]} castShadow />
      {[1, -1].map((sx) => (
        <mesh key={sx} geometry={BOX} material={mat('#ffffff', 0.7)} position={[sx * (w / 2 + 0.1), 1.3, 0]} scale={[0.2, 2.6, d]} castShadow />
      ))}
      {/* roof posts and a red-and-white striped canopy sloping down to the front */}
      {[-w / 2 + 0.3, -w / 4, 0, w / 4, w / 2 - 0.3].map((px) => (
        <mesh key={px} geometry={CYL} material={mat('#ffffff', 0.4)} position={[px, 2.3, -d / 2 - 0.2]} scale={[0.09, 4.6, 0.09]} castShadow />
      ))}
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} geometry={BOX} material={mat(i % 2 ? '#ffffff' : '#e8584f', 0.6)} position={[-w / 2 + (w / 12) * (i + 0.5), 4.7, 0]} rotation-x={-0.18} scale={[w / 12 + 0.01, 0.1, d + 1.2]} castShadow />
      ))}
      {/* scalloped valance along the front edge */}
      {Array.from({ length: 22 }, (_, i) => (
        <mesh key={i} geometry={CYL} material={mat(i % 2 ? '#ffffff' : '#e8584f', 0.6)} position={[-w / 2 + (w / 22) * (i + 0.5), 4.42, -d / 2 - 0.62]} rotation-x={Math.PI / 2} scale={[0.5, 0.05, 0.25]} />
      ))}
      {/* the name board on the roof and flags along the top */}
      <mesh position={[0, 5.6, 0.2]} rotation-y={Math.PI}>
        <planeGeometry args={[9, 1.7]} />
        <meshStandardMaterial map={sign} roughness={0.7} side={THREE.DoubleSide} />
      </mesh>
      <group ref={flags}>
        {Array.from({ length: 7 }, (_, i) => (
          <group key={i} position={[-w / 2 + 1 + (i * (w - 2)) / 6, 5.0, d / 2]}>
            <mesh geometry={CYL} material={mat('#ffffff', 0.4)} position={[0, 0.8, 0]} scale={[0.04, 1.6, 0.04]} />
            <mesh geometry={BOX} material={mat(RAINBOW[i], 0.6)} position={[0.3, 1.4, 0]} scale={[0.6, 0.38, 0.02]} />
          </group>
        ))}
      </group>
      {/* bunting along the front */}
      {Array.from({ length: 30 }, (_, i) => (
        <mesh key={i} geometry={CONE} material={mat(RAINBOW[i % 7], 0.6)} position={[-w / 2 + (w / 30) * (i + 0.5), 4.05, -d / 2 - 0.7]} rotation-x={Math.PI} scale={[0.17, 0.32, 0.02]} />
      ))}
    </group>
  );
}

interface Fan {
  species: Species;
  cloth: string;
  x: number;
  y: number;
  z: number;
  face: number;
  phase: number;
}
/** the forest friends on the grandstand and along the rail: they clap, and jump and wave when the horses gallop past or someone wins */
function Spectators() {
  const fans = useMemo(() => {
    const rnd = mulberry32(77);
    const out: Fan[] = [];
    const { x, z, w, d } = STAND;
    const gy = ground(x, z);
    for (let r = 0; r < ROWS; r++)
      for (let k = 0; k < 9; k++) {
        if (rnd() < 0.18) continue;
        const fx = x - w / 2 + 1.2 + (k * (w - 2.4)) / 8 + (rnd() - 0.5) * 0.6;
        out.push({ species: SPECIES[Math.floor(rnd() * SPECIES.length)], cloth: CLOTHES[Math.floor(rnd() * CLOTHES.length)], x: fx, y: gy + (r + 1) * 0.5, z: z - d / 2 + (d / ROWS) * (r + 0.5) - 0.1, face: Math.PI, phase: rnd() * 10 });
      }
    // a few along the outer rail by the finish
    for (let k = 0; k < 7; k++) {
      const p = ovalAt(-2 - k * 1.6 + (k > 3 ? 10 : 0));
      const off = -(OVAL.half + 1.1 + rnd() * 0.5);
      const fx = p.x + p.nx * off;
      const fz = p.z + p.nz * off;
      out.push({ species: SPECIES[Math.floor(rnd() * SPECIES.length)], cloth: CLOTHES[Math.floor(rnd() * CLOTHES.length)], x: fx, y: ground(fx, fz), z: fz, face: Math.PI, phase: rnd() * 10 });
    }
    return out;
  }, []);
  const parts = useRef<(Parts | null)[]>([]);
  const cbs = useMemo(() => fans.map((_, i) => (p: Parts) => (parts.current[i] = p)), [fans]);
  useEffect(() => {
    const w = getWorldPhysics();
    const cols: CircleCollider[] = fans.filter((f) => f.y < ground(f.x, f.z) + 0.1).map((f) => ({ x: f.x, z: f.z, r: 0.32 }));
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [fans]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const now = performance.now();
    const cheerAll = (now - race.cheer) / 1000 < 4;
    const racing = race.phase === 'race';
    // where the nearest horse is (the crowd near it goes wild)
    const horses = racing ? [{ x: kilau.x, z: kilau.z }, ...race.runners.map((r) => { const p = ovalAt(r.s); return { x: p.x + p.nx * r.off, z: p.z + p.nz * r.off }; })] : [];
    fans.forEach((f, i) => {
      const p = parts.current[i];
      if (!p) return;
      const near = horses.some((h) => Math.abs(h.x - f.x) < 9 && Math.abs(h.z - f.z) < 14);
      const ex = cheerAll || near ? 1 : 0;
      const hop = ex ? Math.abs(Math.sin(t * 7 + f.phase)) * 0.18 : Math.max(0, Math.sin(t * 4 + f.phase)) * 0.02;
      p.root.position.y = f.y + hop;
      const clap = Math.sin(t * 9 + f.phase);
      if (ex) {
        p.armL.rotation.set(0, 0, 2.6 + clap * 0.3);
        p.armR.rotation.set(0, 0, -2.6 - clap * 0.3);
      } else {
        p.armL.rotation.set(-1.1, 0, 0.15 + clap * 0.15);
        p.armR.rotation.set(-1.1, 0, -0.15 - clap * 0.15);
      }
      // watch the nearest horse go by (or Anet)
      const look = horses[0] ?? player.position;
      p.root.rotation.y = Math.atan2(look.x - f.x, look.z - f.z) * 0.6 + f.face * 0.4;
    });
  });
  return (
    <group>
      {fans.map((f, i) => (
        <group key={i} position={[0, 0, 0]}>
          <VillagerModel v={{ species: f.species, x: f.x, z: f.z, face: f.face, act: 'watch', scale: 1.05, cloth: f.cloth, phase: f.phase }} onParts={cbs[i]} />
        </group>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ the standings board

function Board() {
  const p = ovalAt(4);
  const x = p.x + p.nx * (OVAL.half + 5.5);
  const z = p.z + p.nz * (OVAL.half + 5.5);
  const y = ground(x, z);
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [canvas]);
  const last = useRef(-1);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (t - last.current < 0.5) return;
    last.current = t;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#20402a';
    g.fillRect(0, 0, 512, 320);
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 8;
    g.strokeRect(6, 6, 500, 308);
    g.fillStyle = '#ffd23f';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.fillText(tr().horse.board, 256, 46);
    g.textAlign = 'left';
    g.font = 'bold 30px sans-serif';
    const names = tr().horse.horses;
    const list = [{ name: 'Kilau', who: 'Anet', s: race.me, fin: race.finished ? race.time : -1, c: '#ff8fc8' }, ...race.runners.map((r, i) => ({ name: names[i], who: tr().horse.riders[i].split(' ')[0], s: r.s, fin: r.finish, c: RIVALS[i].silk }))];
    const active = race.phase !== 'idle' || race.finished;
    if (active) {
      list.sort((a, b) => (a.fin >= 0 && b.fin >= 0 ? a.fin - b.fin : a.fin >= 0 ? -1 : b.fin >= 0 ? 1 : b.s - a.s));
      list.forEach((e, i) => {
        const yy = 92 + i * 38;
        g.fillStyle = e.c;
        g.fillRect(28, yy - 24, 16, 28);
        g.fillStyle = e.name === 'Kilau' ? '#ffe27a' : '#ffffff';
        g.fillText(`${i + 1}. ${e.name} (${e.who})`, 56, yy);
        if (e.fin >= 0) {
          g.textAlign = 'right';
          g.fillText(`${e.fin.toFixed(1)}`, 484, yy);
          g.textAlign = 'left';
        }
      });
    } else {
      g.fillStyle = '#ffffff';
      g.font = 'bold 30px sans-serif';
      const best = useGame.getState().save.horseBest;
      g.fillText('🦄 Kilau', 40, 120);
      g.fillText(best ? tr().horse.best(best.toFixed(1)) : '—', 40, 170);
      g.font = '26px sans-serif';
      g.fillStyle = '#b8e6c0';
      g.fillText(tr().horse.join + ' → Pak Sena', 40, 240);
    }
    tex.needsUpdate = true;
  });
  return (
    <group position={[x, y, z]} rotation-y={Math.atan2(-p.nx, -p.nz)} name="horse-board">
      {[-2.1, 2.1].map((sx) => (
        <mesh key={sx} geometry={CYL} material={mat('#ffffff', 0.4)} position={[sx, 1.6, -0.1]} scale={[0.12, 3.2, 0.12]} castShadow />
      ))}
      <mesh geometry={BOX} material={mat('#2f7a3a', 0.6)} position={[0, 3.3, -0.12]} scale={[4.6, 3.0, 0.2]} castShadow />
      <mesh position={[0, 3.3, 0.0]}>
        <planeGeometry args={[4.3, 2.7]} />
        <meshStandardMaterial map={tex} roughness={0.5} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.25} />
      </mesh>
      <mesh geometry={CONE} material={mat('#e8584f', 0.5)} position={[0, 5.15, -0.12]} rotation-y={Math.PI / 4} scale={[3.4, 0.7, 0.6]} />
    </group>
  );
}

// ------------------------------------------------------------------ stable

function Stable() {
  const { x, z, rot } = STABLE;
  const y = ground(x, z);
  useEffect(() => {
    const w = getWorldPhysics();
    const cols: CircleCollider[] = [-1.9, 0, 1.9].map((f) => ({ x: x + Math.cos(rot) * f, z: z - Math.sin(rot) * f, r: 1.75 }));
    w.colliders.push(...cols);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, [x, z, rot]);
  const red = mat('#c0563f', 0.75);
  const white = mat('#fff8ee', 0.6);
  const roof = mat('#6a4a3a', 0.7);
  const hay = mat('#e8c45a', 0.95);
  const wood = mat('#9a6b42', 0.8);
  return (
    <group position={[x, y, z]} rotation-y={rot} name="stable">
      {/* walls: a red barn, 6 m wide, doors on the front (+z) */}
      <mesh geometry={BOX} material={red} position={[0, 1.4, 0]} scale={[6, 2.8, 3.6]} castShadow receiveShadow />
      {/* gable roof */}
      {[1, -1].map((sz) => (
        <mesh key={sz} geometry={BOX} material={roof} position={[0, 3.45, sz * 1.0]} rotation-x={sz * 0.62} scale={[6.5, 0.14, 2.45]} castShadow />
      ))}
      <mesh geometry={new THREE.CylinderGeometry(1, 1, 1, 3)} material={red} position={[0, 3.25, 0]} rotation={[0, 0, Math.PI / 2]} scale={[1.05, 5.98, 2.05]} />
      {/* white trim on the corners */}
      {[
        [3, 1.8],
        [-3, 1.8],
        [3, -1.8],
        [-3, -1.8],
      ].map(([tx, tz], i) => (
        <mesh key={i} geometry={BOX} material={white} position={[tx, 1.4, tz]} scale={[0.16, 2.8, 0.16]} />
      ))}
      {/* two stall doors with white X braces, top halves open: a hay bale peeks out of one */}
      {[-1.5, 1.5].map((dx, i) => (
        <group key={dx} position={[dx, 0, 1.82]}>
          <mesh geometry={BOX} material={mat('#8a3a2a', 0.75)} position={[0, 0.65, 0]} scale={[1.5, 1.3, 0.08]} />
          <mesh geometry={BOX} material={white} position={[0, 0.65, 0.05]} rotation-z={0.7} scale={[1.8, 0.1, 0.04]} />
          <mesh geometry={BOX} material={white} position={[0, 0.65, 0.05]} rotation-z={-0.7} scale={[1.8, 0.1, 0.04]} />
          <mesh geometry={BOX} material={mat('#3a2418', 0.9)} position={[0, 1.85, -0.02]} scale={[1.5, 1.05, 0.04]} />
          <mesh geometry={BOX} material={white} position={[0, 2.42, 0.04]} scale={[1.7, 0.12, 0.06]} />
          {i === 0 && <mesh geometry={BOX} material={hay} position={[0, 1.55, 0.05]} scale={[0.8, 0.4, 0.4]} />}
          {/* a golden horseshoe over each door, for luck */}
          <mesh position={[0, 2.62, 0.06]} rotation-z={Math.PI}>
            <torusGeometry args={[0.13, 0.03, 6, 16, Math.PI * 1.4]} />
            <meshStandardMaterial color="#ffd23f" metalness={0.6} roughness={0.3} />
          </mesh>
        </group>
      ))}
      {/* the hay loft and a name plate with a horse head */}
      <mesh geometry={BOX} material={mat('#3a2418', 0.9)} position={[0, 3.2, 1.75]} scale={[1.0, 0.8, 0.05]} />
      <mesh geometry={BOX} material={hay} position={[0, 2.95, 1.8]} scale={[0.8, 0.3, 0.15]} />
      {/* flower boxes under the side windows */}
      {[1, -1].map((sx) => (
        <group key={sx} position={[sx * 3.06, 1.5, 0]}>
          <mesh geometry={BOX} material={mat('#bfe8ff', 0.1, 0.1)} scale={[0.04, 0.7, 0.9]} />
          <mesh geometry={BOX} material={white} position={[0, 0, 0]} scale={[0.06, 0.06, 1.0]} />
          <mesh geometry={BOX} material={wood} position={[sx * 0.12, -0.45, 0]} scale={[0.22, 0.2, 1.0]} />
          {[-0.35, -0.1, 0.15, 0.38].map((fz, k) => (
            <mesh key={fz} geometry={BALL} material={mat(RAINBOW[k * 2], 0.6)} position={[sx * 0.14, -0.3, fz]} scale={0.08} />
          ))}
        </group>
      ))}
      {/* a weathervane horse on the ridge */}
      <group position={[0, 4.3, 0]}>
        <mesh geometry={CYL} material={mat('#3a3a3a', 0.4, 0, 0.6)} position={[0, 0.35, 0]} scale={[0.03, 0.7, 0.03]} />
        <mesh geometry={BOX} material={mat('#3a3a3a', 0.4, 0, 0.6)} position={[0, 0.75, 0]} scale={[0.04, 0.22, 0.5]} />
        <mesh geometry={BOX} material={mat('#3a3a3a', 0.4, 0, 0.6)} position={[0, 0.9, 0.24]} rotation-x={-0.6} scale={[0.04, 0.24, 0.12]} />
      </group>
      {/* outside: hay bales, a water trough, a saddle rack, a bucket of carrots */}
      <group position={[3.8, 0, 1.3]}>
        <mesh geometry={BOX} material={hay} position={[0, 0.3, 0]} scale={[1.1, 0.6, 0.7]} castShadow />
        <mesh geometry={BOX} material={hay} position={[0.1, 0.9, 0]} scale={[1.0, 0.6, 0.7]} castShadow />
        <mesh geometry={BOX} material={hay} position={[0, 0.3, 0.8]} scale={[1.1, 0.6, 0.7]} castShadow />
      </group>
      <group position={[-2.3, 0, 3.0]}>
        <mesh geometry={BOX} material={wood} position={[0, 0.35, 0]} scale={[1.6, 0.5, 0.6]} castShadow />
        <mesh geometry={BOX} material={mat('#7fd0e0', 0.1, 0.1)} position={[0, 0.58, 0]} scale={[1.45, 0.04, 0.46]} />
      </group>
      <group position={[2.1, 0, 3.1]}>
        <mesh geometry={CYL} material={mat('#9aa3b5', 0.4, 0, 0.5)} position={[0, 0.25, 0]} scale={[0.25, 0.5, 0.25]} />
        {[0, 1, 2, 3, 4].map((k) => (
          <mesh key={k} geometry={CONE} material={mat('#ff8a2a', 0.6)} position={[Math.cos(k * 1.3) * 0.12, 0.6, Math.sin(k * 1.3) * 0.12]} rotation-x={Math.PI} scale={[0.04, 0.22, 0.04]} />
        ))}
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ the parade ring, Pak Sena, the lane sign

function Paddock() {
  const y = ground(PADDOCK.x, PADDOCK.z);
  const r = PADDOCK.r + 1.2;
  return (
    <group position={[PADDOCK.x, y, PADDOCK.z]} name="paddock">
      {Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return <mesh key={i} geometry={CYL} material={mat('#ffffff', 0.4)} position={[Math.cos(a) * r, 0.45, Math.sin(a) * r]} scale={[0.05, 0.9, 0.05]} />;
      })}
      {[0.5, 0.85].map((h) => (
        <mesh key={h} position={[0, h, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[r, 0.035, 6, 64]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]}>
        <ringGeometry args={[PADDOCK.r - 0.8, PADDOCK.r + 0.8, 48]} />
        <meshStandardMaterial color="#c9a571" roughness={1} />
      </mesh>
      {/* a flower bed in the middle */}
      <mesh geometry={CYL} material={mat('#8a5a33', 0.9)} position={[0, 0.15, 0]} scale={[1.6, 0.3, 1.6]} />
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={i} geometry={BALL} material={mat(RAINBOW[i % 7], 0.6)} position={[Math.cos(i * 0.9) * (0.4 + (i % 3) * 0.4), 0.42, Math.sin(i * 0.9) * (0.4 + (i % 3) * 0.4)]} scale={0.14} />
      ))}
    </group>
  );
}

function Sena() {
  const parts = useRef<Parts | null>(null);
  const v = useMemo(() => ({ species: 'fox' as const, x: SENA.x, z: SENA.z, face: Math.PI, act: 'watch' as const, scale: 1.25, cloth: '#c0392b', phase: 0.2 }), []);
  const onParts = useMemo(
    () => (p: Parts) => {
      parts.current = p;
      // a tall top hat with a rainbow band
      const hat = new THREE.Group();
      const black = new THREE.MeshStandardMaterial({ color: '#2a2238', roughness: 0.5 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 18), black);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.26, 18), black);
      crown.position.y = 0.14;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 18), new THREE.MeshStandardMaterial({ color: '#ff6f91', roughness: 0.5 }));
      band.position.y = 0.05;
      hat.add(brim, crown, band);
      hat.position.set(0, 0.17, -0.01);
      hat.rotation.z = 0.12;
      p.head.add(hat);
      // the starter's flag in the right hand
      const flag = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), new THREE.MeshStandardMaterial({ color: '#8a5a33' }));
      stick.position.y = -0.3;
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.22), new THREE.MeshStandardMaterial({ color: '#ffd23f', side: THREE.DoubleSide }));
      cloth.position.set(0.16, -0.52, 0);
      flag.add(stick, cloth);
      flag.position.set(0, -0.18, 0);
      p.armR.add(flag);
    },
    [],
  );
  useFrame(({ clock }) => {
    const p = parts.current;
    if (!p) return;
    const t = clock.elapsedTime;
    const counting = race.phase === 'count';
    const go = race.phase === 'race' && race.time < 1.2;
    // raises the flag while counting, sweeps it down on "Go!", waves at Anet otherwise
    const near = Math.hypot(player.position.x - SENA.x, player.position.z - SENA.z) < 6;
    p.armR.rotation.set(0, 0, counting ? -2.9 : go ? -0.6 - Math.sin(t * 12) * 0.4 : near ? -2.4 - Math.sin(t * 6) * 0.35 : -0.35);
    p.armL.rotation.set(-0.3, 0, 0.3);
    p.root.rotation.y = Math.atan2(player.position.x - SENA.x, player.position.z - SENA.z);
    p.root.position.y = ground(SENA.x, SENA.z) + (near ? Math.max(0, Math.sin(t * 5)) * 0.04 : 0);
  });
  useEffect(() => {
    const w = getWorldPhysics();
    const c = { x: SENA.x, z: SENA.z, r: 0.45 };
    w.colliders.push(c);
    return () => {
      w.colliders = w.colliders.filter((o) => o !== c);
    };
  }, []);
  return <VillagerModel v={v} onParts={onParts} />;
}

function LaneSign() {
  const [x, z] = HIPPO_LANE[0];
  const y = ground(x + 2.6, z);
  const tex = useMemo(
    () =>
      canvasTex(256, 80, (g) => {
        g.fillStyle = '#f6e3c0';
        g.fillRect(0, 0, 256, 80);
        g.fillStyle = '#6a3a1a';
        g.font = 'bold 34px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(`🦄 ${tr().horse.sign} ↑`, 128, 42);
      }),
    [],
  );
  return (
    <group position={[x + 2.6, y, z + 0.5]} rotation-y={Math.PI} name="horse-sign">
      <mesh geometry={CYL} material={mat('#8a5a33', 0.8)} position={[0, 0.9, 0]} scale={[0.07, 1.8, 0.07]} castShadow />
      <mesh geometry={BOX} material={mat('#8a5a33', 0.8)} position={[0, 1.6, 0]} scale={[1.7, 0.56, 0.08]} />
      <mesh position={[0, 1.6, 0.05]}>
        <planeGeometry args={[1.6, 0.5]} />
        <meshStandardMaterial map={tex} />
      </mesh>
      <mesh position={[0, 1.6, -0.05]} rotation-y={Math.PI}>
        <planeGeometry args={[1.6, 0.5]} />
        <meshStandardMaterial map={tex} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ rainbow horseshoes

function Shoes() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const geo = useMemo(() => new THREE.TorusGeometry(0.32, 0.075, 8, 22, Math.PI * 1.45), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const now = performance.now();
    const show = race.phase === 'race' || race.phase === 'count';
    SHOES.forEach((s, i) => {
      const r = refs.current[i];
      if (!r) return;
      const back = now - s.takenAt > SHOE_BACK;
      r.visible = show && back;
      r.rotation.y = t * 2 + i;
      r.position.y = ground(s.x, s.z) + 1.35 + Math.sin(t * 2.4 + i) * 0.12;
    });
  });
  return (
    <>
      {SHOES.map((s, i) => (
        <group key={i} ref={(e) => { refs.current[i] = e; }} position={[s.x, 1.3, s.z]} name="horseshoe">
          {[0, 1, 2].map((k) => (
            <mesh key={k} geometry={geo} position={[0, 0, (k - 1) * 0.03]} rotation-z={Math.PI * 0.77} scale={1 - k * 0.08}>
              <meshStandardMaterial color={['#ff8fc8', '#ffe27a', '#8fd6ff'][k]} emissive={['#ff8fc8', '#ffe27a', '#8fd6ff'][k]} emissiveIntensity={0.6} roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ infield gardens

function Infield() {
  const beds = useMemo(() => {
    const rnd = mulberry32(31);
    return [-14, -2, 10].map((dx) => ({
      x: OVAL.cx + dx,
      z: OVAL.cz,
      flowers: mergeColored(
        Array.from({ length: 26 }, () => ({ x: (rnd() - 0.5) * 6, z: (rnd() - 0.5) * 2.2, c: RAINBOW[Math.floor(rnd() * 7)] })).flatMap((f) => [
          { geo: STEM, color: '#3f8f3a', pos: [f.x, 0.31, f.z] as [number, number, number], scale: [0.02, 0.3, 0.02] as [number, number, number] },
          { geo: SMALL_BALL, color: f.c, pos: [f.x, 0.48, f.z] as [number, number, number], scale: 0.09 },
        ]),
      ),
    }));
  }, []);
  return (
    <group>
      {beds.map((b, i) => (
        <group key={i} position={[b.x, ground(b.x, b.z), b.z]}>
          <mesh geometry={BOX} material={mat('#7a5232', 0.95)} position={[0, 0.08, 0]} scale={[6.6, 0.16, 2.8]} receiveShadow />
          <mesh geometry={b.flowers} material={FLOWER_MAT} />
        </group>
      ))}
      {/* a fountain with a little rainbow in the middle of the infield */}
      <group position={[OVAL.cx + 22, ground(OVAL.cx + 22, OVAL.cz), OVAL.cz]}>
        <mesh geometry={CYL} material={mat('#e9dcc6', 0.7)} position={[0, 0.25, 0]} scale={[2.2, 0.5, 2.2]} />
        <mesh geometry={CYL} material={mat('#7fd0e0', 0.1, 0.12)} position={[0, 0.48, 0]} scale={[1.95, 0.06, 1.95]} />
        <mesh geometry={CYL} material={mat('#e9dcc6', 0.7)} position={[0, 1.0, 0]} scale={[0.25, 1.1, 0.25]} />
        <mesh geometry={BALL} material={mat('#e9dcc6', 0.7)} position={[0, 1.55, 0]} scale={[0.7, 0.2, 0.7]} />
        <mesh geometry={BALL} material={mat('#bfeeff', 0.05, 0.35)} position={[0, 1.85, 0]} scale={[0.18, 0.4, 0.18]} />
      </group>
    </group>
  );
}

export function Racecourse() {
  return (
    <group name="racecourse">
      <Rails />
      {HEDGES.map((s) => (
        <Hedge key={s} s={s} />
      ))}
      <StartGate />
      <Finish />
      <Grandstand />
      <Spectators />
      <Board />
      <Stable />
      <Paddock />
      <Sena />
      <LaneSign />
      <Shoes />
      <Infield />
    </group>
  );
}
