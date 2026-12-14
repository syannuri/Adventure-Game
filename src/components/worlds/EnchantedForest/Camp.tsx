/**
 * Bumi Perkemahan (the campsite) in the south-west of the forest.
 *
 * High rocky cliffs close it in; a waterfall drops from the cliff top into a river that runs across
 * the camp under an arched wooden bridge to a little pond with a canoe. Tents stand round a crackling
 * campfire with log seats, camping chairs, a cooking pot, a picnic table and lanterns; the grassy
 * camping hill has the biggest tent, a flag and a telescope. Anet can toast a marshmallow at the
 * fire, have a rest in a tent and look through the telescope.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { registerInteractable } from '../../gameplay/interaction/interactions';
import { handsActive, heroHands } from '../../../systems/heroHands';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { glowTexture } from '../../effects/textures';
import { tr } from '../../../i18n';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../../gameplay/shop/KikiShopQuest';
import { mergeColored, type Piece } from '../../../utils/mergeColored';
import { mulberry32 } from '../../../utils/math';
import {
  BRIDGE,
  bridgeDeck,
  CAMP,
  CAMP_FALL,
  CAMP_GATE,
  CAMP_HILL,
  CAMP_PATHS,
  CAMP_POND,
  CAMP_RIVER,
  CAMPFIRE,
  RIVER_HALF,
  riverLevel,
  TELESCOPE,
  TENTS,
  terrainHeight,
  WORLD_BOX,
} from './layout';

const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2600) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}
const ground = terrainHeight;

// shared pieces
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const BALL = new THREE.SphereGeometry(1, 12, 8);
const cache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, rough = 0.8, emissive = 0) {
  const k = `${color}|${rough}|${emissive}`;
  let m = cache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, emissive: emissive ? color : '#000000', emissiveIntensity: emissive });
    cache.set(k, m);
  }
  return m;
}
const WOOD = '#9a6a3f';
const _up = new THREE.Vector3(0, 1, 0);
/** a straight leg from the ground at (x, 0, z) up to (tx, ty, tz) */
function Leg({ x, z, top, r, color }: { x: number; z: number; top: [number, number, number]; r: number; color: string }) {
  const d = new THREE.Vector3(top[0] - x, top[1], top[2] - z);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(_up, d.normalize());
  return <mesh geometry={CYL} material={mat(color, 0.4)} position={[(x + top[0]) / 2, top[1] / 2, (z + top[2]) / 2]} quaternion={q} scale={[r, len, r]} />;
}
const WOOD_DARK = '#6e4a2b';

/** the activities: which one is running and since when */
export const camp = {
  act: null as null | 'marsh' | 'rest' | 'scope',
  t: 0,
  tent: 0,
  /** marshmallow toastiness 0 (white) .. 1 (golden) */
  toast: 0,
};

// ------------------------------------------------------------------ river, waterfall and pond

function waterMat() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: { uTime: { value: 0 }, ...THREE.UniformsLib.fog },
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      #include <fog_pars_fragment>
      void main(){
        float flow = sin(vUv.x * 40.0 - uTime * 3.0 + sin(vUv.y * 9.0) * 1.5) * 0.5 + 0.5;
        float edge = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        vec3 col = mix(vec3(0.33, 0.66, 0.78), vec3(0.62, 0.88, 0.95), flow * 0.45);
        col = mix(vec3(0.92, 0.97, 1.0), col, edge);
        gl_FragColor = vec4(col, 0.82);
        #include <fog_fragment>
      }`,
  });
}

function River() {
  const m = useMemo(waterMat, []);
  const geo = useMemo(() => {
    const pts = CAMP_RIVER;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
      const [px, pz] = pts[Math.max(0, i - 1)];
      let dx = nx - px;
      let dz = nz - pz;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      if (i > 0) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const y = riverLevel(x, z);
      const w = RIVER_HALF + 0.15;
      pos.push(x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w);
      uv.push(s / 12, 0, s / 12, 1);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geom.setIndex(idx);
    geom.computeVertexNormals();
    return geom;
  }, []);
  useFrame(({ clock }) => (m.uniforms.uTime.value = clock.elapsedTime));
  const py = -0.55;
  return (
    <>
      <mesh geometry={geo} material={m} renderOrder={2} />
      {/* the pond */}
      <mesh position={[CAMP_POND.x, py, CAMP_POND.z]} rotation-x={-Math.PI / 2} renderOrder={2}>
        <circleGeometry args={[CAMP_POND.r + 0.9, 32]} />
        <meshStandardMaterial color="#6fc3dc" roughness={0.1} metalness={0.2} transparent opacity={0.85} />
      </mesh>
      {/* lily pads */}
      {[
        [1.5, 1.2],
        [-2, 0.8],
        [0.6, -2.4],
        [-1.2, -1.6],
      ].map(([dx, dz], i) => (
        <mesh key={i} position={[CAMP_POND.x + dx, py + 0.02, CAMP_POND.z + dz]} rotation-x={-Math.PI / 2} material={mat('#4fae4a', 0.6)}>
          <circleGeometry args={[0.45, 12, 0.3, Math.PI * 1.8]} />
        </mesh>
      ))}
    </>
  );
}

/** the waterfall off the cliff top, with spray at its foot */
function Waterfall() {
  const m = useMemo(() => {
    const w = waterMat();
    w.side = THREE.DoubleSide;
    return w;
  }, []);
  const top = ground(CAMP_FALL.x - 6, CAMP_FALL.z) + 0.2;
  const foot = riverLevel(CAMP_FALL.x + 2.5, CAMP_FALL.z + 0.4);
  const h = top - foot;
  const mist = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    m.uniforms.uTime.value = clock.elapsedTime * 1.6;
    mist.current.children.forEach((c, i) => {
      const k = (clock.elapsedTime * 0.6 + i / 6) % 1;
      c.position.y = k * 1.4;
      c.scale.setScalar(0.5 + k * 0.9);
      ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k);
    });
  });
  const mistMat = useMemo(() => Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false })), []);
  return (
    <group position={[CAMP_FALL.x, 0, CAMP_FALL.z]} rotation-y={Math.PI / 2}>
      {/* the falling sheet leans out a little from the rock */}
      <mesh position={[0, foot + h / 2, -1.8]} rotation-x={0.28} material={m}>
        <planeGeometry args={[2.6, h * 1.05, 1, 1]} />
      </mesh>
      <group ref={mist} position={[0, foot, 0.6]}>
        {mistMat.map((mm, i) => (
          <mesh key={i} geometry={BALL} material={mm} position={[(i - 2.5) * 0.45, 0, (i % 2) * 0.4]} />
        ))}
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ the bridge

function Bridge() {
  const planks = useMemo(() => {
    const n = 22;
    return Array.from({ length: n }, (_, i) => {
      const f = -1 + (i / (n - 1)) * 2;
      const d = bridgeDeck(f);
      const d2 = bridgeDeck(Math.min(1, f + 0.05));
      const d1 = bridgeDeck(Math.max(-1, f - 0.05));
      const tilt = Math.atan2(d2.y - d1.y, Math.hypot(d2.x - d1.x, d2.z - d1.z));
      return { ...d, tilt, i };
    });
  }, []);
  const posts = useMemo(() => [-1, -0.5, 0, 0.5, 1].map((f) => bridgeDeck(f)), []);
  const h = BRIDGE.heading;
  const side = (s: number, d: { x: number; z: number }) => ({ x: d.x + Math.cos(h) * s * (BRIDGE.half + 0.05), z: d.z - Math.sin(h) * s * (BRIDGE.half + 0.05) });
  return (
    <group name="camp-bridge">
      {planks.map((p) => (
        <mesh key={'b' + p.i} geometry={BOX} material={mat(p.i % 2 ? WOOD : '#a8774a', 0.85)} position={[p.x, p.y - 0.05, p.z]} rotation={new THREE.Euler(-p.tilt, h, 0, 'YXZ')} scale={[BRIDGE.half * 2.1, 0.1, (BRIDGE.len / 22) * 1.02]} castShadow />
      ))}
      {[-1, 1].map((s) =>
        posts.map((d, k) => {
          const q = side(s, d);
          return (
            <group key={s + ':' + k}>
              <mesh geometry={CYL} material={mat(WOOD_DARK)} position={[q.x, d.y + 0.4, q.z]} scale={[0.07, 0.95, 0.07]} castShadow />
              <mesh geometry={BALL} material={mat(WOOD_DARK)} position={[q.x, d.y + 0.9, q.z]} scale={0.09} />
            </group>
          );
        }),
      )}
      {/* hand rails following the arch */}
      {[-1, 1].map((s) =>
        posts.slice(0, -1).map((d, k) => {
          const a = side(s, d);
          const b = side(s, posts[k + 1]);
          const ya = d.y + 0.82;
          const yb = posts[k + 1].y + 0.82;
          const len = Math.hypot(b.x - a.x, yb - ya, b.z - a.z);
          const mid = new THREE.Vector3((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(b.x - a.x, yb - ya, b.z - a.z).normalize());
          return <mesh key={'r' + s + k} geometry={CYL} material={mat(WOOD)} position={mid} quaternion={q} scale={[0.05, len, 0.05]} />;
        }),
      )}
    </group>
  );
}

// ------------------------------------------------------------------ tents

function Tent({ i }: { i: number }) {
  const t = TENTS[i];
  const y = ground(t.x, t.z);
  const cloth = mat(t.color, 0.9);
  const inner = mat('#3b2a33', 1);
  const pegs = useMemo(() => {
    const out: [number, number][] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push([sx * 1.55, sz * 1.4]);
    return out;
  }, []);
  return (
    <group position={[t.x, y, t.z]} rotation-y={t.rot} scale={t.s} name={`camp-tent-${i}`}>
      {t.kind === 'a' ? (
        <>
          {/* a ridge tent: two sloping sides, a closed back, an open door with tied-back flaps */}
          {[-1, 1].map((sx) => (
            <mesh key={sx} geometry={BOX} material={cloth} position={[sx * 0.52, 0.62, 0]} rotation-z={sx * 0.72} scale={[0.04, 1.55, 2.4]} castShadow receiveShadow />
          ))}
          <mesh position={[0, 0, -1.18]} material={cloth} castShadow>
            <shapeGeometry args={[TRI]} />
          </mesh>
          <mesh position={[0, 0.01, 1.17]} material={inner}>
            <shapeGeometry args={[TRI_IN]} />
          </mesh>
          {[-1, 1].map((sx) => (
            <mesh key={'f' + sx} position={[sx * 0.48, 0.45, 1.24]} rotation-y={sx * 0.5} material={cloth}>
              <planeGeometry args={[0.36, 0.9]} />
            </mesh>
          ))}
          <mesh geometry={CYL} material={mat('#d9d9d9', 0.4)} position={[0, 1.18, 0]} rotation-x={Math.PI / 2} scale={[0.025, 2.5, 0.025]} />
          {[-1.25, 1.25].map((z) => (
            <mesh key={z} geometry={CYL} material={mat('#d9d9d9', 0.4)} position={[0, 0.6, z]} scale={[0.025, 1.2, 0.025]} />
          ))}
          {/* the groundsheet */}
          <mesh position={[0, 0.02, 0.1]} rotation-x={-Math.PI / 2} material={mat('#5a6b7a', 0.95)}>
            <planeGeometry args={[1.8, 2.7]} />
          </mesh>
        </>
      ) : (
        <>
          {/* a dome tent with a rain fly, a round door and crossing poles */}
          <mesh position={[0, 0, 0]} scale={[1.35, 1.05, 1.35]} material={cloth} castShadow receiveShadow>
            <sphereGeometry args={[1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 0.5, 1.3]} rotation-x={-0.25} material={inner}>
            <circleGeometry args={[0.48, 18, 0, Math.PI]} />
          </mesh>
          <mesh position={[0, 0.5, 1.3]} rotation={[-0.25, 0, Math.PI]} material={inner}>
            <planeGeometry args={[0.96, 0.02]} />
          </mesh>
          {[0.78, -0.78].map((r) => (
            <mesh key={r} rotation-y={r} position={[0, 0, 0]} material={mat('#f4f4f4', 0.4)}>
              <torusGeometry args={[1.36, 0.022, 4, 24, Math.PI]} />
            </mesh>
          ))}
          <mesh position={[0, 1.07, 0]} geometry={BALL} material={mat('#ffffff', 0.5)} scale={[0.5, 0.06, 0.5]} />
        </>
      )}
      {/* a little stool in the doorway */}
      <mesh geometry={CYL} material={mat('#8a5a33', 0.9)} position={[0, 0.19 / t.s, 1.45]} scale={[0.2 / t.s, 0.38 / t.s, 0.2 / t.s]} castShadow />
      {/* pegs and guy lines */}
      {pegs.map(([px, pz], k) => (
        <group key={k}>
          <mesh geometry={CYL} material={mat('#cfcfcf', 0.4)} position={[px, 0.05, pz]} scale={[0.02, 0.14, 0.02]} />
          <mesh geometry={CYL} material={mat('#f0e6d0', 0.9)} position={[px * 0.62, t.kind === 'a' ? 0.55 : 0.5, pz * 0.62]} rotation={[pz > 0 ? 0.62 : -0.62, 0, px > 0 ? -0.62 : 0.62]} scale={[0.008, 1.25, 0.008]} />
        </group>
      ))}
    </group>
  );
}
const TRI = new THREE.Shape([new THREE.Vector2(-1.08, 0), new THREE.Vector2(1.08, 0), new THREE.Vector2(0, 1.22)]);
const TRI_IN = new THREE.Shape([new THREE.Vector2(-0.6, 0), new THREE.Vector2(0.6, 0), new THREE.Vector2(0, 0.95)]);

// ------------------------------------------------------------------ the campfire and its circle

function Campfire() {
  const y = ground(CAMPFIRE.x, CAMPFIRE.z);
  const flames = useRef<THREE.Mesh[]>([]);
  const glow = useRef<THREE.Sprite>(null!);
  const smoke = useRef<THREE.Group>(null!);
  const stones = useMemo(() => {
    const rnd = mulberry32(5);
    const p: Piece[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      p.push({ geo: STONE, color: rnd() > 0.5 ? '#8f8a80' : '#a9a397', pos: [Math.cos(a) * 0.78, 0.1, Math.sin(a) * 0.78], scale: [0.2 + rnd() * 0.06, 0.15, 0.17], rot: [0, -a, 0] });
    }
    return mergeColored(p);
  }, []);
  const flameMats = useMemo(() => ['#ffde59', '#ffa630', '#ff6a1f'].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.2, toneMapped: false, transparent: true, opacity: 0.92 })), []);
  const glowMat = useMemo(() => new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffae4a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }), []);
  const smokeMat = useMemo(() => Array.from({ length: 5 }, () => new THREE.MeshBasicMaterial({ color: '#d8d2c8', transparent: true, opacity: 0.3, depthWrite: false })), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flames.current.forEach((f, i) => {
      if (!f) return;
      const k = 1 + Math.sin(t * (9 + i * 2.3) + i) * 0.12 + Math.sin(t * 17 + i * 3) * 0.06;
      f.scale.set(f.userData.s * (1.05 - (k - 1)), f.userData.s * k * 1.5, f.userData.s * (1.05 - (k - 1)));
      f.rotation.y = t * (0.6 + i * 0.2);
    });
    glow.current.material.opacity = 0.7 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23) * 0.05;
    smoke.current.children.forEach((c, i) => {
      const k = (t * 0.25 + i / 5) % 1;
      c.position.set(Math.sin(t * 0.7 + i) * 0.25 * k, 1.2 + k * 3.2, Math.cos(t * 0.5 + i) * 0.2 * k);
      c.scale.setScalar(0.2 + k * 0.45);
      ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.18 * (1 - k) * Math.min(1, k * 5);
    });
  });
  return (
    <group position={[CAMPFIRE.x, y, CAMPFIRE.z]} name="campfire">
      <mesh geometry={stones} material={VC_MAT} castShadow />
      {/* crossed logs and glowing embers */}
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} geometry={CYL} material={mat(k % 2 ? WOOD_DARK : '#5a3a22', 0.95)} position={[0, 0.16, 0]} rotation={[0, (k * Math.PI) / 4, Math.PI / 2 - 0.35]} scale={[0.08, 1.2, 0.08]} castShadow />
      ))}
      <mesh position={[0, 0.06, 0]} rotation-x={-Math.PI / 2} material={mat('#ff7a2f', 0.6, 1.6)}>
        <circleGeometry args={[0.42, 16]} />
      </mesh>
      {[
        [0, 0, 0.32],
        [0.14, 0.1, 0.22],
        [-0.15, 0.05, 0.24],
        [0.02, -0.15, 0.2],
        [0, 0, 0.18],
      ].map(([dx, dz, s], i) => (
        <mesh key={i} ref={(m) => void (m && (flames.current[i] = m))} position={[dx, 0.3 + s * 0.6, dz]} material={flameMats[i === 4 ? 0 : i % 3]} userData={{ s }}>
          <coneGeometry args={[1, 1.6, 7]} />
        </mesh>
      ))}
      <sprite ref={glow} material={glowMat} position={[0, 0.7, 0]} scale={[3.6, 3.6, 1]} />
      <group ref={smoke}>
        {smokeMat.map((m, i) => (
          <mesh key={i} geometry={BALL} material={m} />
        ))}
      </group>
      {/* a cooking pot on a tripod */}
      <group position={[0, 0, 0]}>
        {[0, 1, 2].map((k) => {
          const a = (k / 3) * Math.PI * 2 + 0.4;
          return <Leg key={k} x={Math.cos(a) * 0.95} z={Math.sin(a) * 0.95} top={[0, 1.45, 0]} r={0.025} color="#4a4a4a" />;
        })}
        <mesh geometry={CYL} material={mat('#3a3a3a', 0.4)} position={[0, 1.22, 0]} scale={[0.008, 0.45, 0.008]} />
        <mesh position={[0, 0.78, 0]} material={mat('#2f2f35', 0.35)} castShadow>
          <cylinderGeometry args={[0.24, 0.2, 0.3, 14]} />
        </mesh>
        <mesh position={[0, 0.94, 0]} rotation-x={Math.PI / 2} material={mat('#555', 0.4)}>
          <torusGeometry args={[0.2, 0.012, 4, 14, Math.PI]} />
        </mesh>
      </group>
      {/* log seats and two camping chairs round the fire */}
      {[0.3, 2.0, 3.6].map((a, k) => (
        <mesh key={k} geometry={CYL} material={mat('#7a5232', 0.95)} position={[Math.cos(a) * 2.6, 0.22, Math.sin(a) * 2.6]} rotation={[0, -a, Math.PI / 2]} scale={[0.24, 1.6, 0.24]} castShadow receiveShadow />
      ))}
      {[
        [5.0, '#e8584f'],
        [5.6, '#3d8bff'],
      ].map(([a, c]) => (
        <Chair key={a as number} x={Math.cos(a as number) * 2.5} z={Math.sin(a as number) * 2.5} rot={-(a as number) - Math.PI / 2} color={c as string} />
      ))}
    </group>
  );
}
const STONE = new THREE.DodecahedronGeometry(1, 0);
const VC_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

function Chair({ x, z, rot, color }: { x: number; z: number; rot: number; color: string }) {
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      <mesh geometry={BOX} material={mat(color, 0.8)} position={[0, 0.42, 0]} scale={[0.55, 0.05, 0.5]} castShadow />
      <mesh geometry={BOX} material={mat(color, 0.8)} position={[0, 0.72, -0.25]} rotation-x={-0.18} scale={[0.55, 0.55, 0.05]} castShadow />
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => <mesh key={sx + ':' + sz} geometry={CYL} material={mat('#c9c9c9', 0.3)} position={[sx * 0.25, 0.21, sz * 0.22]} rotation={[sz * 0.3, 0, sx * 0.15]} scale={[0.015, 0.45, 0.015]} />),
      )}
      {[-1, 1].map((sx) => (
        <mesh key={'a' + sx} geometry={BOX} material={mat('#444', 0.6)} position={[sx * 0.3, 0.58, 0]} scale={[0.05, 0.04, 0.45]} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ camping gear

function Gear() {
  // around the campfire circle, merged where it does not move
  const pf = { x: CAMPFIRE.x + 5.5, z: CAMPFIRE.z - 4.5 };
  const yt = ground(pf.x, pf.z);
  const wood = { x: CAMPFIRE.x - 5.2, z: CAMPFIRE.z + 3.4 };
  const yw = ground(wood.x, wood.z);
  const logs = useMemo(() => {
    const p: Piece[] = [];
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < 4 - row; k++) p.push({ geo: CYL, color: (row + k) % 2 ? '#8a5a33' : '#7a4f2c', pos: [(k - (3 - row) / 2) * 0.24, 0.12 + row * 0.21, 0], scale: [0.11, 1.1, 0.11], rot: [Math.PI / 2, 0, 0] });
    return mergeColored(p);
  }, []);
  return (
    <>
      {/* a picnic table with a lantern and mugs */}
      <group position={[pf.x, yt, pf.z]} rotation-y={0.6}>
        <mesh geometry={BOX} material={mat(WOOD, 0.85)} position={[0, 0.74, 0]} scale={[1.9, 0.07, 0.85]} castShadow receiveShadow />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={BOX} material={mat(WOOD, 0.85)} position={[0, 0.44, s * 0.72]} scale={[1.9, 0.06, 0.3]} castShadow />
        ))}
        {[-0.75, 0.75].map((x) =>
          [-1, 1].map((s) => <mesh key={x + ':' + s} geometry={BOX} material={mat(WOOD_DARK, 0.85)} position={[x, 0.37, s * 0.35]} rotation-x={s * 0.55} scale={[0.07, 0.85, 0.07]} />),
        )}
        <Lantern x={0.5} y={0.78} z={0} />
        {[
          [-0.4, '#ff8fc8'],
          [-0.15, '#4aa8ff'],
        ].map(([x, c]) => (
          <mesh key={x as number} geometry={CYL} material={mat(c as string, 0.4)} position={[x as number, 0.84, 0.12]} scale={[0.05, 0.12, 0.05]} />
        ))}
      </group>
      {/* a woodpile and a chopping block with an axe */}
      <group position={[wood.x, yw, wood.z]} rotation-y={0.9}>
        <mesh geometry={logs} material={VC_MAT} castShadow />
        <mesh geometry={CYL} material={mat('#8a5a33', 0.9)} position={[1.0, 0.22, 0.4]} scale={[0.28, 0.44, 0.28]} castShadow />
        <mesh geometry={BOX} material={mat('#6e4a2b')} position={[1.0, 0.62, 0.4]} rotation-z={0.5} scale={[0.04, 0.55, 0.04]} />
        <mesh geometry={BOX} material={mat('#b8bcc2', 0.3)} position={[1.08, 0.45, 0.4]} rotation-z={0.5} scale={[0.14, 0.1, 0.02]} />
      </group>
      {/* a cooler, backpacks and rolled-up sleeping bags by the tents */}
      {TENTS.slice(0, 4).map((t, i) => {
        const dx = Math.sin(t.rot);
        const dz = Math.cos(t.rot);
        const bx = t.x + dx * 1.9 + dz * 1.1;
        const bz = t.z + dz * 1.9 - dx * 1.1;
        const by = ground(bx, bz);
        return (
          <group key={i} position={[bx, by, bz]} rotation-y={t.rot}>
            {i % 2 === 0 ? (
              <>
                <mesh geometry={BOX} material={mat(['#e8584f', '#4aa8ff'][i % 2 ? 1 : 0], 0.7)} position={[0, 0.25, 0]} scale={[0.4, 0.5, 0.25]} castShadow />
                <mesh geometry={BALL} material={mat(['#e8584f', '#4aa8ff'][i % 2 ? 1 : 0], 0.7)} position={[0, 0.5, 0]} scale={[0.2, 0.08, 0.125]} />
                <mesh geometry={BOX} material={mat('#333', 0.7)} position={[0, 0.2, 0.13]} scale={[0.26, 0.18, 0.02]} />
              </>
            ) : (
              <>
                <mesh geometry={BOX} material={mat('#e8584f', 0.6)} position={[0, 0.22, 0]} scale={[0.6, 0.38, 0.4]} castShadow />
                <mesh geometry={BOX} material={mat('#ffffff', 0.5)} position={[0, 0.43, 0]} scale={[0.62, 0.06, 0.42]} />
              </>
            )}
            <mesh geometry={CYL} material={mat(['#4fae4a', '#a77bff', '#ff8a3d', '#4a8fe7'][i], 0.9)} position={[-0.7, 0.16, 0.1]} rotation-z={Math.PI / 2} scale={[0.16, 0.6, 0.16]} castShadow />
          </group>
        );
      })}
    </>
  );
}

function Lantern({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <group position={[x, y, z]}>
      <mesh geometry={CYL} material={mat('#2f3a44', 0.4)} position={[0, 0.03, 0]} scale={[0.09, 0.05, 0.09]} />
      <mesh geometry={CYL} material={mat('#ffe9a8', 0.3, 1.4)} position={[0, 0.16, 0]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={CYL} material={mat('#2f3a44', 0.4)} position={[0, 0.29, 0]} scale={[0.08, 0.05, 0.08]} />
      <mesh position={[0, 0.36, 0]} material={mat('#2f3a44', 0.4)}>
        <torusGeometry args={[0.06, 0.01, 4, 12, Math.PI]} />
      </mesh>
    </group>
  );
}

/** lantern posts along the footpaths */
function PathLanterns() {
  const spots = useMemo(() => {
    const out: { x: number; z: number }[] = [];
    for (const p of CAMP_PATHS) {
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, az] = p[i];
        const [bx, bz] = p[i + 1];
        const l = Math.hypot(bx - ax, bz - az);
        if (l < 6) continue;
        const nx = -(bz - az) / l;
        const nz = (bx - ax) / l;
        out.push({ x: (ax + bx) / 2 + nx * 1.7 * (i % 2 ? 1 : -1), z: (az + bz) / 2 + nz * 1.7 * (i % 2 ? 1 : -1) });
      }
    }
    return out;
  }, []);
  return (
    <>
      {spots.map((s, i) => {
        const y = ground(s.x, s.z);
        return (
          <group key={i} position={[s.x, y, s.z]}>
            <mesh geometry={CYL} material={mat(WOOD_DARK)} position={[0, 0.8, 0]} scale={[0.06, 1.6, 0.06]} castShadow />
            <mesh geometry={BOX} material={mat(WOOD_DARK)} position={[0.2, 1.55, 0]} scale={[0.45, 0.05, 0.05]} />
            <Lantern x={0.38} y={1.15} z={0} />
          </group>
        );
      })}
    </>
  );
}

/** the gate on the trail: two log posts, a crossbeam with the sign and bunting */
function Gate() {
  const y = ground(CAMP_GATE.x, CAMP_GATE.z);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#7a4f2c';
    x.fillRect(0, 0, 512, 128);
    x.fillStyle = '#9a6a3f';
    for (let i = 0; i < 4; i++) x.fillRect(0, i * 32 + 2, 512, 26);
    x.fillStyle = '#fff4dc';
    x.textAlign = 'center';
    x.font = 'bold 56px sans-serif';
    x.fillText('⛺ ' + tr().camp.title, 256, 84);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const flags = ['#ff5a5a', '#ffd23f', '#4fae4a', '#4aa8ff', '#a77bff', '#ff8fc8'];
  return (
    <group position={[CAMP_GATE.x, y, CAMP_GATE.z]} rotation-y={CAMP_GATE.rot}>
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={CYL} material={mat('#8a5a33', 0.9)} position={[s * 2.4, 1.7, 0]} scale={[0.16, 3.4, 0.16]} castShadow />
      ))}
      <mesh geometry={CYL} material={mat('#7a4f2c', 0.9)} position={[0, 3.3, 0]} rotation-z={Math.PI / 2} scale={[0.14, 5.4, 0.14]} castShadow />
      <mesh position={[0, 2.75, 0.06]}>
        <planeGeometry args={[3.6, 0.9]} />
        <meshStandardMaterial map={tex} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {flags.map((c, i) => (
        <mesh key={i} position={[-2.0 + i * 0.8, 3.05 - Math.sin((i / 5) * Math.PI) * 0.12, 0.1]} rotation-z={Math.PI} material={mat(c, 0.7)}>
          <coneGeometry args={[0.17, 0.32, 3]} />
        </mesh>
      ))}
    </group>
  );
}

/** the camping hill top: a flag on a pole and a telescope on its tripod */
function HillTop() {
  const flag = useRef<THREE.Mesh>(null!);
  const fx = CAMP_HILL.x + 3.2;
  const fz = CAMP_HILL.z + 1.5;
  const fy = ground(fx, fz);
  const ty = ground(TELESCOPE.x, TELESCOPE.z);
  useFrame(({ clock }) => {
    const p = flag.current.geometry.attributes.position as THREE.BufferAttribute;
    const base = flag.current.userData.base as Float32Array;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3];
      p.setZ(i, Math.sin(x * 4 - clock.elapsedTime * 5) * 0.12 * x);
    }
    p.needsUpdate = true;
  });
  const flagGeo = useMemo(() => {
    const g0 = new THREE.PlaneGeometry(1.2, 0.75, 10, 1);
    g0.translate(0.6, 0, 0);
    return g0;
  }, []);
  return (
    <>
      <group position={[fx, fy, fz]}>
        <mesh geometry={CYL} material={mat('#e9e9e9', 0.4)} position={[0, 2.5, 0]} scale={[0.05, 5, 0.05]} castShadow />
        <mesh geometry={BALL} material={mat('#ffd23f', 0.3)} position={[0, 5.05, 0]} scale={0.09} />
        <mesh ref={(m) => void (m && ((flag.current = m), (m.userData.base = new Float32Array(flagGeo.attributes.position.array))))} geometry={flagGeo} position={[0.05, 4.55, 0]}>
          <meshStandardMaterial color="#ff5a7a" side={THREE.DoubleSide} />
        </mesh>
      </group>
      <group position={[TELESCOPE.x, ty, TELESCOPE.z]} rotation-y={TELESCOPE.rot} name="camp-telescope">
        {[0, 1, 2].map((k) => {
          const a = (k / 3) * Math.PI * 2;
          return <Leg key={k} x={Math.cos(a) * 0.4} z={Math.sin(a) * 0.4} top={[0, 1.0, 0]} r={0.02} color="#3a3a3a" />;
        })}
        <group position={[0, 1.02, 0]} rotation-x={-0.35}>
          <mesh geometry={CYL} material={mat('#2f5fa8', 0.35)} rotation-x={Math.PI / 2} scale={[0.07, 0.8, 0.07]} castShadow />
          <mesh geometry={CYL} material={mat('#ffd23f', 0.3)} position={[0, 0, 0.42]} rotation-x={Math.PI / 2} scale={[0.09, 0.08, 0.09]} />
          <mesh geometry={CYL} material={mat('#222', 0.3)} position={[0, 0, -0.42]} rotation-x={Math.PI / 2} scale={[0.04, 0.12, 0.04]} />
        </group>
      </group>
    </>
  );
}

/** a hammock between two posts by the pond, and a canoe on the shore with its paddle */
function PondSide() {
  const hx = CAMP_POND.x - 9;
  const hz = CAMP_POND.z - 6;
  const hy = ground(hx, hz);
  const cx = CAMP_POND.x - 4.5;
  const cz = CAMP_POND.z + 4.6;
  const cy = Math.max(ground(cx, cz), -0.5);
  const sway = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => (sway.current.rotation.x = Math.sin(clock.elapsedTime * 1.2) * 0.08));
  const hammock = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.6, 0, 0), new THREE.Vector3(0, -0.75, 0), new THREE.Vector3(1.6, 0, 0));
    return new THREE.TubeGeometry(curve, 16, 0.35, 8, false);
  }, []);
  return (
    <>
      <group position={[hx, hy, hz]} rotation-y={0.5}>
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={CYL} material={mat('#8a5a33', 0.9)} position={[s * 1.9, 0.9, 0]} scale={[0.1, 1.8, 0.1]} castShadow />
        ))}
        <group ref={sway} position={[0, 1.35, 0]}>
          <mesh geometry={hammock} scale={[1, 1, 0.45]} material={mat('#ffb02e', 0.9)} castShadow />
        </group>
      </group>
      <group position={[cx, cy, cz]} rotation-y={-0.7}>
        <mesh scale={[0.55, 0.32, 2.1]} position={[0, 0.2, 0]} material={mat('#e8584f', 0.6)} castShadow>
          <sphereGeometry args={[1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        </mesh>
        <mesh geometry={BOX} material={mat(WOOD, 0.8)} position={[0, 0.17, 0]} scale={[0.9, 0.04, 0.2]} />
        <mesh geometry={BOX} material={mat(WOOD, 0.8)} position={[0, 0.17, 0.9]} scale={[0.7, 0.04, 0.16]} />
        <group position={[0.75, 0.05, -0.4]} rotation={[0, 0.4, Math.PI / 2 - 0.1]}>
          <mesh geometry={CYL} material={mat(WOOD_DARK)} scale={[0.025, 1.3, 0.025]} />
          <mesh geometry={BOX} material={mat('#ffd23f', 0.7)} position={[0, 0.72, 0]} scale={[0.16, 0.3, 0.03]} />
        </group>
      </group>
    </>
  );
}

/** big slabs and boulders on the cliff faces behind the camp */
function CliffRocks() {
  const geo = useMemo(() => {
    const rnd = mulberry32(77);
    const p: Piece[] = [];
    const put = (x: number, z: number) => {
      const s = 1.0 + rnd() * 2.0;
      // the lowest ground under the boulder, so it never hangs off the steep face
      const y = Math.min(ground(x, z), ground(x - s, z), ground(x + s, z), ground(x, z - s), ground(x, z + s)) - s * 0.25;
      const c = ['#8f8a80', '#a49e92', '#7d776c', '#9a9488'][Math.floor(rnd() * 4)];
      p.push({ geo: SLAB, color: c, pos: [x, y, z], scale: [s * (1 + rnd() * 0.6), s * (0.7 + rnd() * 0.5), s * (0.9 + rnd() * 0.5)], rot: [rnd() * 0.5, rnd() * Math.PI, rnd() * 0.4] });
    };
    // the west cliff face, beside the camp
    for (let i = 0; i < 45; i++) put(WORLD_BOX.x0 + 1 - rnd() * 4, CAMP.z - CAMP.rz * 1.2 + rnd() * CAMP.rz * 2.4);
    // the south cliff face
    for (let i = 0; i < 45; i++) put(CAMP.x - CAMP.rx * 1.2 + rnd() * CAMP.rx * 2.4, WORLD_BOX.z1 - 1 + rnd() * 4);
    return mergeColored(p);
  }, []);
  return <mesh geometry={geo} material={VC_MAT} castShadow receiveShadow />;
}
const SLAB = (() => {
  const g0 = new THREE.DodecahedronGeometry(1, 0);
  g0.scale(1, 0.8, 1);
  return g0;
})();

// ------------------------------------------------------------------ the activities

/** a stick with a marshmallow, in Anet's hand while she toasts it */
function Marshmallow() {
  const ref = useRef<THREE.Group>(null!);
  const puff = useRef<THREE.MeshStandardMaterial>(null!);
  const a = useMemo(() => new THREE.Vector3(), []);
  const c0 = useMemo(() => new THREE.Color('#fffaf0'), []);
  const c1 = useMemo(() => new THREE.Color('#d9963d'), []);
  useFrame(() => {
    const on = camp.act === 'marsh';
    ref.current.visible = on;
    if (!on) return;
    if (handsActive()) heroHands.R!.getWorldPosition(a);
    else a.set(player.position.x, player.position.y + 0.9, player.position.z);
    ref.current.position.copy(a);
    // the stick points at the fire
    ref.current.lookAt(CAMPFIRE.x, a.y - 0.25, CAMPFIRE.z);
    puff.current.color.copy(c0).lerp(c1, camp.toast);
  });
  return (
    <group ref={ref} visible={false}>
      <mesh geometry={CYL} material={mat('#9a6a3f')} position={[0, 0, 0.55]} rotation-x={Math.PI / 2} scale={[0.012, 1.1, 0.012]} />
      <mesh position={[0, 0, 1.1]} scale={[0.07, 0.08, 0.07]}>
        <cylinderGeometry args={[1, 1, 1, 12]} />
        <meshStandardMaterial ref={puff} color="#fffaf0" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** "Zzz" over a tent while Anet rests in it */
function Zzz() {
  const ref = useRef<THREE.Group>(null!);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.font = 'bold 52px sans-serif';
    x.textAlign = 'center';
    x.fillText('z', 32, 48);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const mats = useMemo(() => [0, 1, 2].map(() => new THREE.SpriteMaterial({ map: tex, color: '#cfe4ff', transparent: true, depthWrite: false })), [tex]);
  useFrame(({ clock }) => {
    const on = camp.act === 'rest';
    ref.current.visible = on;
    if (!on) return;
    const t0 = TENTS[camp.tent];
    ref.current.position.set(t0.x, ground(t0.x, t0.z) + 1.6 * t0.s, t0.z);
    ref.current.children.forEach((s, i) => {
      const k = (clock.elapsedTime * 0.5 + i / 3) % 1;
      s.position.set(Math.sin(k * 6) * 0.2 + k * 0.4, k * 1.3, 0);
      s.scale.setScalar(0.25 + k * 0.35);
      ((s as THREE.Sprite).material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI);
    });
  });
  return (
    <group ref={ref} visible={false}>
      {mats.map((m, i) => (
        <sprite key={i} material={m} />
      ))}
    </group>
  );
}

function finishAct() {
  const a = camp.act;
  camp.act = null;
  player.ride = null;
  if (a === 'marsh') {
    const n = (g().save.marshmallows ?? 0) + 1;
    const s = { ...g().save, marshmallows: n };
    writeSave(s);
    useGame.setState({ save: s });
    audio.sfx('star', { pitch: 1.2 });
    toast('🍡', tr().camp.marshDone(n), '🔥');
    if (!s.achievements.includes('happy_camper')) {
      window.setTimeout(() => {
        g().unlockAchievement('happy_camper', ACHIEVEMENTS.happy_camper.title, ACHIEVEMENTS.happy_camper.icon);
        rewardAcorns(3);
      }, 900);
    }
  } else if (a === 'rest') {
    audio.sfx('magic', { volume: 0.6 });
    toast('⛺', tr().camp.restDone, '😊');
  } else if (a === 'scope') {
    audio.sfx('star', { pitch: 1.4 });
  }
}

/** where Anet stands for each activity */
function stand(kind: 'marsh' | 'rest' | 'scope', i = 0) {
  if (kind === 'marsh') {
    // on the side of the fire she came from, an arm's length away
    let dx = player.position.x - CAMPFIRE.x;
    let dz = player.position.z - CAMPFIRE.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const x = CAMPFIRE.x + dx * 1.55;
    const z = CAMPFIRE.z + dz * 1.55;
    return { x, z, facing: Math.atan2(-dx, -dz) };
  }
  if (kind === 'rest') {
    const t0 = TENTS[i];
    // sitting in the doorway
    const x = t0.x + Math.sin(t0.rot) * 1.45 * t0.s;
    const z = t0.z + Math.cos(t0.rot) * 1.45 * t0.s;
    return { x, z, facing: t0.rot };
  }
  const x = TELESCOPE.x - Math.sin(TELESCOPE.rot) * 0.7;
  const z = TELESCOPE.z - Math.cos(TELESCOPE.rot) * 0.7;
  return { x, z, facing: TELESCOPE.rot };
}

function start(kind: 'marsh' | 'rest' | 'scope', i = 0) {
  if (camp.act) return;
  camp.act = kind;
  camp.t = 0;
  camp.tent = i;
  camp.toast = 0;
  const s = stand(kind, i);
  (camp as unknown as { at: typeof s }).at = s;
  if (kind === 'marsh') {
    audio.sfx('pop', { pitch: 1.2 });
    toast('🔥', tr().camp.marshStart, '🍡', 2200);
  } else if (kind === 'rest') {
    audio.sfx('giggle', { volume: 0.5 });
    toast('⛺', tr().camp.restStart, '😴', 2200);
  } else {
    audio.sfx('tap');
    toast('🔭', tr().camp.scope, '✨', 4200);
  }
}
const LEN = { marsh: 5.2, rest: 4.5, scope: 4.2 };

export function Camp() {
  const vis = useRef<THREE.Group>(null!);
  useEffect(() => {
    const offs = [
      registerInteractable({
        id: 'camp-fire',
        x: CAMPFIRE.x,
        z: CAMPFIRE.z,
        radius: 3.2,
        approach: 1.8,
        label: () => tr().camp.marsh,
        verb: 'touch',
        enabled: () => !camp.act,
        onInteract: () => start('marsh'),
      }),
      ...TENTS.map((t, i) =>
        registerInteractable({
          id: `camp-tent-${i}`,
          x: t.x + Math.sin(t.rot) * 1.6 * t.s,
          z: t.z + Math.cos(t.rot) * 1.6 * t.s,
          radius: 1.9 * t.s,
          approach: 1.2,
          label: () => tr().camp.rest,
          verb: 'open',
          enabled: () => !camp.act,
          onInteract: () => start('rest', i),
        }),
      ),
      registerInteractable({
        id: 'camp-telescope',
        x: TELESCOPE.x,
        z: TELESCOPE.z,
        radius: 2.2,
        approach: 1.2,
        label: () => tr().camp.scopeLabel,
        verb: 'touch',
        enabled: () => !camp.act,
        onInteract: () => start('scope'),
      }),
    ];
    (window as unknown as { __anettCamp: unknown }).__anettCamp = { camp, start, TENTS, CAMPFIRE, TELESCOPE, BRIDGE, CAMP };
    return () => {
      offs.forEach((o) => o());
      if (camp.act) {
        camp.act = null;
        player.ride = null;
      }
    };
  }, []);
  useFrame(({ camera }, raw) => {
    // the camp is a lot of little pieces: only drawn when the camera is near
    vis.current.visible = Math.hypot(camera.position.x - CAMP.x, camera.position.z - CAMP.z) < 150;
    if (!camp.act) return;
    const gs = g();
    if (gs.paused || gs.dialogue || gs.screen !== 'playing') return;
    const dt = Math.min(raw, 1 / 20);
    camp.t += dt;
    const at = (camp as unknown as { at: { x: number; z: number; facing: number } }).at;
    const pose = camp.act === 'marsh' ? 'feed' : camp.act === 'rest' ? 'sit' : camp.t < 0.6 ? 'idle' : 'lookAround';
    player.ride = { x: at.x, y: ground(at.x, at.z), z: at.z, facing: at.facing, pose };
    if (camp.act === 'marsh') {
      camp.toast = Math.min(1, camp.t / 4.2);
      if (Math.random() < dt * 3) spawnBurst(CAMPFIRE.x, ground(CAMPFIRE.x, CAMPFIRE.z) + 0.9, CAMPFIRE.z, '#ffb347', 3, { speed: 0.6, up: 1.2, life: 0.5 });
    }
    if (camp.t >= LEN[camp.act]) finishAct();
  });
  return (
    <group name="camp">
      <group ref={vis}>
        <River />
        <Waterfall />
        <Bridge />
        {TENTS.map((_, i) => (
          <Tent key={i} i={i} />
        ))}
        <Campfire />
        <Gear />
        <PathLanterns />
        <Gate />
        <HillTop />
        <PondSide />
        <CliffRocks />
      </group>
      <Marshmallow />
      <Zzz />
    </group>
  );
}
