/**
 * Sungai Jeram, the rapids river: the water ribbon (calm and blue, then churning white where it
 * tumbles down each of the four rapids, with standing waves), the boulders in the rapids with foam
 * round them, spray and the rush of the water, and the lower lake at the end.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { player } from '../../../systems/playerState';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { mergeColored, type Piece } from '../../../utils/mergeColored';
import { CAMP_POND, LOW_POOL, LOW_POOL_Y, RAPID_ROCKS, RAPIDS_RIVER, RIVER_HALF, rapidsLevel, rapidsQuery, rapidsWild } from './layout';

function rapidsMat() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: { uTime: { value: 0 }, ...THREE.UniformsLib.fog },
    vertexShader: `attribute float wild; varying vec2 vUv; varying float vWild; uniform float uTime;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv; vWild = wild;
        vec3 p = position;
        // standing waves in the rapids
        p.y += wild * (sin(uv.x * 55.0 - uTime * 2.0) * 0.05 + sin(uv.x * 23.0 + uv.y * 6.0 + uTime * 3.0) * 0.04);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vWild;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float speed = 3.0 + vWild * 7.0;
        float flow = sin(vUv.x * 40.0 - uTime * speed + sin(vUv.y * 9.0) * 1.5) * 0.5 + 0.5;
        float edge = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        vec3 col = mix(vec3(0.33, 0.66, 0.78), vec3(0.62, 0.88, 0.95), flow * 0.45);
        // white water: churning foam that races downstream
        float foam = n(vec2(vUv.x * 30.0 - uTime * speed * 0.9, vUv.y * 7.0)) * 0.6 + n(vec2(vUv.x * 70.0 - uTime * speed * 1.4, vUv.y * 16.0)) * 0.4;
        foam = smoothstep(0.62 - vWild * 0.4, 0.8 - vWild * 0.25, foam) * min(1.0, vWild * 1.6);
        col = mix(col, vec3(0.97, 0.99, 1.0), foam);
        col = mix(vec3(0.92, 0.97, 1.0), col, edge);
        gl_FragColor = vec4(col, 0.84 + foam * 0.14);
        #include <fog_fragment>
      }`,
  });
}

function Water() {
  const m = useMemo(rapidsMat, []);
  const geo = useMemo(() => {
    // the ribbon runs from the pond's edge into the lower lake
    const pts = RAPIDS_RIVER.filter(([x, z]) => Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) > CAMP_POND.r - 0.6 && Math.hypot(x - LOW_POOL.x, z - LOW_POOL.z) > LOW_POOL.r - 0.8);
    const pos: number[] = [];
    const uv: number[] = [];
    const wild: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
      const [px, pz] = pts[Math.max(0, i - 1)];
      let dx = nx - px;
      let dz = nz - pz;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const s = rapidsQuery(x, z).s;
      const y = rapidsLevel(s);
      const w = RIVER_HALF + 0.15;
      pos.push(x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w);
      uv.push(s / 12, 0, s / 12, 1);
      const wl = rapidsWild(s);
      wild.push(wl, wl);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('wild', new THREE.Float32BufferAttribute(wild, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);
  useFrame(({ clock }) => (m.uniforms.uTime.value = clock.elapsedTime));
  return (
    <>
      <mesh geometry={geo} material={m} renderOrder={2} frustumCulled={false} />
      {/* the lower lake */}
      <mesh position={[LOW_POOL.x, LOW_POOL_Y, LOW_POOL.z]} rotation-x={-Math.PI / 2} renderOrder={2}>
        <circleGeometry args={[LOW_POOL.r + 1.2, 32]} />
        <meshStandardMaterial color="#6fc3dc" roughness={0.1} metalness={0.2} transparent opacity={0.86} />
      </mesh>
      {[
        [3.6, 2.4],
        [-3.9, -1.6],
        [1.2, -4.2],
      ].map(([dx, dz], i) => (
        <mesh key={i} position={[LOW_POOL.x + dx, LOW_POOL_Y + 0.02, LOW_POOL.z + dz]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.42, 12, 0.3, Math.PI * 1.8]} />
          <meshStandardMaterial color="#4fae4a" roughness={0.6} />
        </mesh>
      ))}
    </>
  );
}

const STONE = new THREE.DodecahedronGeometry(1, 0);
const ROCK_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

/** the boulders in the rapids, wet and dark at the waterline, with a ring of foam each */
function Rocks() {
  const geo = useMemo(() => {
    const p: Piece[] = RAPID_ROCKS.map((r, i) => ({
      geo: STONE,
      color: ['#7d776c', '#8f8a80', '#6e695f'][i % 3],
      pos: [r.x, r.y - 0.05, r.z] as [number, number, number],
      scale: [r.r * 1.05, r.r * 0.75, r.r * 0.95] as [number, number, number],
      rot: [i * 0.7, i * 1.3, i * 0.4] as [number, number, number],
    }));
    return mergeColored(p);
  }, []);
  const foam = useRef<THREE.InstancedMesh>(null!);
  const ring = useMemo(() => new THREE.RingGeometry(0.75, 1, 20), []);
  const foamMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }), []);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    RAPID_ROCKS.forEach((r, i) => {
      const k = 1 + Math.sin(t * 5 + i * 1.7) * 0.1;
      foam.current.setMatrixAt(i, m4.compose(v.set(r.x, r.y + 0.03, r.z), q, sc.setScalar(r.r * 1.25 * k)));
    });
    foam.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh geometry={geo} material={ROCK_MAT} castShadow receiveShadow />
      <instancedMesh ref={foam} args={[ring, foamMat, RAPID_ROCKS.length]} renderOrder={3} frustumCulled={false} />
    </>
  );
}

/** spray off the rapids and the rush of the water when Anet is near */
function Spray() {
  const next = useRef(0);
  const sound = useRef(0);
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    if (t < next.current) return;
    next.current = t + 0.14;
    const r = RAPID_ROCKS[Math.floor(Math.random() * RAPID_ROCKS.length)];
    if (Math.hypot(camera.position.x - r.x, camera.position.z - r.z) > 45) return;
    spawnBurst(r.x + (Math.random() - 0.5) * 0.6, r.y + 0.15, r.z + (Math.random() - 0.5) * 0.6, '#f2fbff', 5, { speed: 1.1, up: 1.2, life: 0.55 });
    // the rapids rumble: a splash now and then, louder the closer she is
    const p = player.position;
    let near = Infinity;
    for (const rp of RAPID_ROCKS) near = Math.min(near, Math.hypot(p.x - rp.x, p.z - rp.z));
    if (near < 14 && t > sound.current) {
      sound.current = t + 0.5 + Math.random() * 0.6;
      audio.sfx('splash', { volume: 0.25 * (1 - near / 14), pitch: 0.7 + Math.random() * 0.3 });
    }
  });
  return null;
}

export function Rapids() {
  return (
    <group name="camp-rapids">
      <Water />
      <Rocks />
      <Spray />
    </group>
  );
}
