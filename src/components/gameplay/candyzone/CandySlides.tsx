/**
 * Taman Seluncur (the Candy Slide Park), World 2.
 *
 * A striped candy tower stands in a minty lawn east of the village, with a glass lift up its side and
 * a round deck on top. From the deck three long slides wind down to three little soda pools:
 *  - Spiral Pelangi (pink): out over the edge, then twice round a lollipop pole, half of it in a tube;
 *  - Terowongan Cokelat (chocolate): a long zigzag down the hillside, almost all inside a glass tube;
 *  - Naga Permen (blue-and-yellow, the longest): a steep drop, a tube, bumpy waves, another tube and
 *    a last spiral.
 * Open chutes show the sky; closed parts are see-through candy glass with stripes. Anet sits and
 * whooshes down: she speeds up on the steep parts, slides up the outer wall in the bends, and flies
 * off the end with a splash. Each ride shows her time and top speed; trying all three slides gives a
 * badge and acorns.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { registerInteractable, rideAction } from '../interaction/interactions';
import { terrainHeight, SPLASH_LEVEL } from '../../worlds/CandyVillage/layout';
import { CHUTE_R, isTube, SLIDE_LIFT, SLIDE_PARK, SLIDE_PATH, SLIDE_PATHS, SLIDE_POLES, SLIDE_POSTS, SLIDE_TOWER, slideSample, type SlidePath } from '../../worlds/CandyVillage/slides';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, clamp, damp } from '../../../utils/math';

const T = SLIDE_TOWER;
const HIP = 0.5;
const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2600) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}
const onDeck = () => player.position.y > T.top - 1 && Math.hypot(player.position.x - T.x, player.position.z - T.z) < T.deck + 0.5;

// ------------------------------------------------------------------ the ride

export const slideRide = {
  path: null as SlidePath | null,
  s: 0,
  v: 0,
  phi: 0,
  time: 0,
  top: 0,
  tube: false,
  /** flying off the end into the pool */
  fly: null as null | { x: number; y: number; z: number; vx: number; vy: number; vz: number },
  sparkle: 0,
  /** the lift: 0 .. 1 going up or down (-1 = not riding it) */
  lift: -1,
  liftDir: 1,
};

function startSlide(path: SlidePath) {
  const r = slideRide;
  r.path = path;
  r.s = 0.2;
  r.v = 3.5;
  r.phi = 0;
  r.time = 0;
  r.top = 0;
  r.tube = false;
  r.fly = null;
  rideAction.current = null;
  audio.sfx('slide');
  audio.sfx('giggle', { volume: 0.7 });
  const a = path.samples[0];
  cameraState.yaw = Math.atan2(a.t.x, a.t.z) + Math.PI;
  cameraState.pitch = 0.32;
}

function splashDown(x: number, z: number) {
  const r = slideRide;
  const path = r.path!;
  r.path = null;
  r.fly = null;
  player.ride = null;
  useRaceHud.setState({ hud: null });
  player.teleport(x, terrainHeight(x, z), z, player.facing);
  audio.sfx('splash');
  for (let i = 0; i < 3; i++) window.setTimeout(() => spawnBurst(x, SPLASH_LEVEL + 0.3, z, ['#8fe6ff', '#ffffff', '#ffb3d9'][i], 30, { speed: 3.2, up: 4 }), i * 90);
  const id = path.def.id;
  const kmh = Math.round(r.top * 3.6);
  toast(tr().slides.names[id], tr().slides.done(r.time.toFixed(1), kmh), '🛝');
  const done = g().save.slidesDone ?? [];
  if (!done.includes(id)) {
    const next = [...done, id];
    const s = { ...g().save, slidesDone: next };
    writeSave(s);
    useGame.setState({ save: s });
    if (next.length >= 3) {
      window.setTimeout(() => {
        toast(tr().slides.allTitle, tr().slides.allText, '🏆', 3600);
        audio.sfx('achievement');
        if (!g().save.achievements.includes('slide_master')) g().unlockAchievement('slide_master', ACHIEVEMENTS.slide_master.title, ACHIEVEMENTS.slide_master.icon);
        rewardAcorns(3);
      }, 1200);
    }
  }
}

function rideLift(up: boolean) {
  slideRide.lift = 0;
  slideRide.liftDir = up ? 1 : -1;
  audio.sfx('magic', { volume: 0.4 });
}

// ------------------------------------------------------------------ geometry

/**
 * Sweep the chute's cross-section along a slide between two distances: an open U (`open`) or a full
 * round tube. Vertex colours paint stripes across it every metre.
 */
function chuteGeometry(path: SlidePath, s0: number, s1: number, open: boolean, color: string, stripe: string, radius: number) {
  const step = 0.4;
  const rings = Math.max(2, Math.ceil((s1 - s0) / step) + 1);
  const seg = open ? 18 : 22;
  const a0 = open ? -2.05 : -Math.PI;
  const a1 = open ? 2.05 : Math.PI;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c1 = new THREE.Color(color);
  const c2 = new THREE.Color(stripe);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < rings; i++) {
    const s = Math.min(s1, s0 + i * step);
    const k = slideSample(path, s);
    const c = Math.floor(s / 1.0) % 2 ? c2 : c1;
    for (let j = 0; j <= seg; j++) {
      const a = a0 + ((a1 - a0) * j) / seg;
      tmp.copy(k.up).multiplyScalar(-Math.cos(a) * radius).addScaledVector(k.side, Math.sin(a) * radius).add(k.p);
      pos.push(tmp.x, tmp.y, tmp.z);
      // open chutes get a white lip near the edges
      const lip = open && (j < 2 || j > seg - 2);
      const cc = lip ? c2 : c;
      col.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j;
      const b = a + seg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** the rolled lips along the two edges of an open chute */
function lipCurves(path: SlidePath, s0: number, s1: number) {
  const out: THREE.CatmullRomCurve3[] = [];
  for (const sgn of [1, -1]) {
    const pts: THREE.Vector3[] = [];
    for (let s = s0; s <= s1 + 0.01; s += 0.6) {
      const k = slideSample(path, Math.min(s, s1));
      const a = sgn * 2.05;
      pts.push(new THREE.Vector3().copy(k.up).multiplyScalar(-Math.cos(a) * CHUTE_R).addScaledVector(k.side, Math.sin(a) * CHUTE_R).add(k.p));
    }
    if (pts.length > 1) out.push(new THREE.CatmullRomCurve3(pts));
  }
  return out;
}

function Slide({ path }: { path: SlidePath }) {
  const parts = useMemo(() => {
    const d = path.def;
    // split the length into open and closed runs
    const runs: { s0: number; s1: number; tube: boolean }[] = [];
    const n = 200;
    let cur = { s0: 0, s1: 0, tube: isTube(d, 0) };
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      const tb = isTube(d, f);
      if (tb !== cur.tube || i === n) {
        cur.s1 = f * path.len;
        runs.push(cur);
        cur = { s0: f * path.len, s1: f * path.len, tube: tb };
      }
    }
    const out = runs.map((r) => ({
      ...r,
      geo: chuteGeometry(path, r.s0, r.s1, !r.tube, r.tube ? d.stripe : d.color, r.tube ? d.color : d.stripe, r.tube ? CHUTE_R + 0.06 : CHUTE_R),
      inner: r.tube ? chuteGeometry(path, r.s0, r.s1, true, d.color, d.stripe, CHUTE_R) : null,
      lips: r.tube ? [] : lipCurves(path, r.s0, r.s1).map((c) => new THREE.TubeGeometry(c, Math.max(4, Math.ceil((r.s1 - r.s0) / 0.5)), 0.07, 6, false)),
      rings: r.tube ? Array.from({ length: Math.floor((r.s1 - r.s0) / 2.2) }, (_, k) => slideSample(path, r.s0 + 1.1 + k * 2.2)) : [],
    }));
    return out;
  }, [path]);
  const d = path.def;
  const glass = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.38, roughness: 0.15, side: THREE.DoubleSide, depthWrite: false }), []);
  const solid = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: THREE.DoubleSide }), []);
  const lip = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }), []);
  const ringM = useMemo(() => new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.4, emissive: d.color, emissiveIntensity: 0.15 }), [d.color]);
  const q = useMemo(() => new THREE.Quaternion(), []);
  return (
    <group name={`slide-${d.id}`}>
      {parts.map((p, i) => (
        <group key={i}>
          {p.tube ? (
            <>
              <mesh geometry={p.inner!} material={solid} receiveShadow castShadow />
              <mesh geometry={p.geo} material={glass} renderOrder={2} />
              {p.rings.map((k, j) => (
                <mesh key={j} position={k.p} quaternion={q.clone().setFromUnitVectors(new THREE.Vector3(0, 0, 1), k.t)}>
                  <torusGeometry args={[CHUTE_R + 0.08, 0.07, 6, 24]} />
                  <primitive object={ringM} attach="material" />
                </mesh>
              ))}
            </>
          ) : (
            <mesh geometry={p.geo} material={solid} receiveShadow castShadow />
          )}
          {p.lips.map((l, j) => (
            <mesh key={j} geometry={l} material={lip} />
          ))}
        </group>
      ))}
    </group>
  );
}

/** candy-cane posts under the chutes, lollipop poles in the spirals */
function Posts() {
  const mesh = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.13, 0.15, 1, 10, 8);
    // red and white stripes painted round the post
    const p = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const a = new THREE.Color('#ff4d6d');
    const b = new THREE.Color('#ffffff');
    for (let i = 0; i < p.count; i++) {
      const c = Math.floor((p.getY(i) + 0.5) * 8 + Math.atan2(p.getZ(i), p.getX(i)) / Math.PI) % 2 ? a : b;
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), SLIDE_POSTS.length);
    const m4 = new THREE.Matrix4();
    SLIDE_POSTS.forEach((s, i) => {
      const gy = terrainHeight(s.x, s.z);
      const h = s.top - gy;
      m.setMatrixAt(i, m4.compose(new THREE.Vector3(s.x, gy + h / 2, s.z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1)));
    });
    m.castShadow = true;
    return m;
  }, []);
  return (
    <group>
      <primitive object={mesh} />
      {SLIDE_POLES.map((p, i) => {
        const gy = terrainHeight(p.x, p.z);
        return (
          <group key={i} position={[p.x, gy, p.z]}>
            <mesh position={[0, (p.top - gy) / 2, 0]} castShadow>
              <cylinderGeometry args={[p.r * 0.5, p.r * 0.6, p.top - gy, 12]} />
              <meshStandardMaterial color="#fff3fa" roughness={0.4} />
            </mesh>
            {/* a giant swirly lollipop on top */}
            <group position={[0, p.top - gy + 1.3, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[1.4, 1.4, 0.35, 28]} />
                <meshStandardMaterial color={i ? '#4aa8ff' : '#ff6fae'} roughness={0.3} />
              </mesh>
              {[0, 1, 2].map((k) => (
                <mesh key={k} rotation-x={Math.PI / 2} position={[0, 0, 0]}>
                  <torusGeometry args={[0.35 + k * 0.38, 0.09, 6, 32]} />
                  <meshStandardMaterial color={k % 2 ? '#ffffff' : '#ffd23f'} roughness={0.3} />
                </mesh>
              ))}
            </group>
          </group>
        );
      })}
    </group>
  );
}

// ------------------------------------------------------------------ the tower and lift

function Tower() {
  const gy = terrainHeight(T.x, T.z);
  const h = T.top - gy;
  const car = useRef<THREE.Group>(null!);
  const stripes = useMemo(() => Array.from({ length: Math.ceil(h / 0.9) }, (_, i) => i), [h]);
  const mouths = useMemo(() => SLIDE_PATHS.map((p) => Math.atan2(p.def.pts[0][2] - T.z, p.def.pts[0][0] - T.x)), []);
  const liftA = Math.atan2(SLIDE_LIFT.z - T.z, SLIDE_LIFT.x - T.x);
  const gaps = [...mouths, liftA];
  const posts = useMemo(() => {
    const out: number[] = [];
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      if (gaps.some((g) => Math.abs(angleDelta(a, g)) < 0.24)) continue;
      out.push(a);
    }
    return out;
  }, [gaps]);
  useFrame(() => {
    const r = slideRide;
    const top = T.top - 0.05;
    let y = gy + 0.05;
    if (r.lift >= 0) {
      const k = r.lift * r.lift * (3 - 2 * r.lift);
      y = r.liftDir > 0 ? gy + (top - gy) * k : top - (top - gy) * k;
    } else if (onDeck()) y = top;
    car.current.position.y = y;
  });
  return (
    <group name="slide-tower">
      <group position={[T.x, gy, T.z]}>
        {/* the striped candy core */}
        {stripes.map((i) => (
          <mesh key={i} position={[0, i * 0.9 + 0.45, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[T.r, T.r, 0.9, 28]} />
            <meshStandardMaterial color={['#ff8fc8', '#fff3fa', '#8fd6ff', '#fff3fa', '#ffe27a', '#fff3fa'][i % 6]} roughness={0.35} />
          </mesh>
        ))}
        {/* round windows with a glow */}
        {[0.3, 2.4, 4.4].map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * (T.r + 0.02), 3 + i * 2.3, Math.sin(a) * (T.r + 0.02)]} rotation-y={-a + Math.PI / 2}>
            <circleGeometry args={[0.38, 20]} />
            <meshStandardMaterial color="#fff6b8" emissive="#ffd23f" emissiveIntensity={0.5} />
          </mesh>
        ))}
        {/* the deck: a big frosted cookie with a railing (gaps at the slide mouths and the lift) */}
        <mesh position={[0, h - 0.25, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[T.deck, T.deck - 0.25, 0.5, 40]} />
          <meshStandardMaterial color="#d99a5b" roughness={0.8} />
        </mesh>
        <mesh position={[0, h + 0.01, 0]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[T.deck - 0.15, 40]} />
          <meshStandardMaterial color="#ffd6ea" roughness={0.6} />
        </mesh>
        {posts.map((a) => (
          <mesh key={a} position={[Math.cos(a) * (T.deck - 0.12), h + 0.5, Math.sin(a) * (T.deck - 0.12)]}>
            <cylinderGeometry args={[0.05, 0.05, 1, 8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
        ))}
        {posts.map((a) => (
          <mesh key={`b${a}`} position={[Math.cos(a) * (T.deck - 0.12), h + 1.0, Math.sin(a) * (T.deck - 0.12)]} rotation-y={-a}>
            <boxGeometry args={[0.1, 0.1, ((Math.PI * 2) / 40) * T.deck + 0.02]} />
            <meshStandardMaterial color="#ff6fae" roughness={0.4} />
          </mesh>
        ))}
        {/* a cupcake roof on four candy posts */}
        {[0.785, 2.356, 3.927, 5.498].map((a) => (
          <mesh key={a} position={[Math.cos(a) * (T.deck - 0.5), h + 1.6, Math.sin(a) * (T.deck - 0.5)]} castShadow>
            <cylinderGeometry args={[0.1, 0.1, 3.2, 10]} />
            <meshStandardMaterial color="#fff3fa" roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, h + 3.4, 0]} castShadow>
          <coneGeometry args={[T.deck + 0.6, 1.8, 40, 1, true]} />
          <meshStandardMaterial color="#ff8fc8" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * (T.deck + 0.4), h + 2.45, Math.sin(a) * (T.deck + 0.4)]}>
              <sphereGeometry args={[0.32, 12, 8]} />
              <meshStandardMaterial color={['#ffffff', '#ffe27a', '#8fd6ff', '#9df0b4'][i % 4]} roughness={0.5} />
            </mesh>
          );
        })}
        <mesh position={[0, h + 4.55, 0]} castShadow>
          <sphereGeometry args={[0.55, 16, 12]} />
          <meshStandardMaterial color="#e8344c" roughness={0.25} />
        </mesh>
        <mesh position={[0.15, h + 5.25, 0]} rotation-z={-0.4}>
          <cylinderGeometry args={[0.04, 0.04, 0.7, 6]} />
          <meshStandardMaterial color="#3f8f3a" />
        </mesh>
      </group>
      {/* the lift: a glass shaft and a gumdrop car */}
      <group position={[SLIDE_LIFT.x, 0, SLIDE_LIFT.z]}>
        <mesh position={[0, gy + h / 2 + 0.6, 0]} renderOrder={2}>
          <cylinderGeometry args={[0.95, 0.95, h + 1.2, 20, 1, true]} />
          <meshStandardMaterial color="#bfeeff" transparent opacity={0.22} roughness={0.1} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} position={[Math.cos((k * Math.PI) / 2 + 0.78) * 0.95, gy + h / 2 + 0.6, Math.sin((k * Math.PI) / 2 + 0.78) * 0.95]}>
            <cylinderGeometry args={[0.06, 0.06, h + 1.2, 8]} />
            <meshStandardMaterial color="#ff6fae" roughness={0.4} />
          </mesh>
        ))}
        <group ref={car}>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.85, 0.85, 0.12, 20]} />
            <meshStandardMaterial color="#ffe27a" roughness={0.4} />
          </mesh>
          <mesh position={[0, 2.25, 0]}>
            <sphereGeometry args={[0.85, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#9df0b4" roughness={0.3} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function Pools() {
  return (
    <group>
      {SLIDE_PATHS.map((p) => {
        const pl = p.def.pool;
        return (
          <group key={p.def.id} position={[pl.x, 0, pl.z]} name="splash-pool">
            <mesh position={[0, SPLASH_LEVEL, 0]} rotation-x={-Math.PI / 2} renderOrder={1}>
              <circleGeometry args={[pl.r + 0.2, 40]} />
              <meshStandardMaterial color="#8fe6ff" transparent opacity={0.72} roughness={0.08} emissive="#5fc8ff" emissiveIntensity={0.12} />
            </mesh>
            {/* a rim of round cookies */}
            {Array.from({ length: Math.round(pl.r * 5) }, (_, i) => {
              const a = (i / Math.round(pl.r * 5)) * Math.PI * 2;
              const x = Math.cos(a) * (pl.r + 0.55);
              const z = Math.sin(a) * (pl.r + 0.55);
              return (
                <mesh key={i} position={[x, terrainHeight(pl.x + x, pl.z + z) + 0.08, z]} rotation-y={a}>
                  <cylinderGeometry args={[0.36, 0.38, 0.22, 14]} />
                  <meshStandardMaterial color={i % 2 ? '#d99a5b' : '#f2c98e'} roughness={0.8} />
                </mesh>
              );
            })}
            <Sparkles count={24} scale={[pl.r * 1.6, 0.6, pl.r * 1.6]} position={[0, SPLASH_LEVEL + 0.3, 0]} size={4} speed={0.6} color="#ffffff" />
          </group>
        );
      })}
    </group>
  );
}

function Entrance() {
  const [x, z] = SLIDE_PATH[SLIDE_PATH.length - 1];
  const gy = terrainHeight(x, z);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g2 = c.getContext('2d')!;
    g2.fillStyle = '#fff3fa';
    g2.fillRect(0, 0, 512, 128);
    g2.fillStyle = '#e8344c';
    g2.font = 'bold 60px sans-serif';
    g2.textAlign = 'center';
    g2.textBaseline = 'middle';
    g2.fillText(`🛝 ${tr().slides.sign}`, 256, 66);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <group position={[x, gy, z]} rotation-y={Math.PI / 2} name="slide-entrance">
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * 2.4, 2, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 4, 12]} />
          <meshStandardMaterial color={s > 0 ? '#ff6fae' : '#4aa8ff'} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, 4.1, 0]}>
        <boxGeometry args={[5.4, 1.3, 0.2]} />
        <meshStandardMaterial color="#ffe27a" roughness={0.4} />
      </mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, 4.1, s * 0.11]} rotation-y={s > 0 ? 0 : Math.PI}>
          <planeGeometry args={[5, 1.1]} />
          <meshStandardMaterial map={tex} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ the whole park

export function CandySlides() {
  const vis = useRef<THREE.Group>(null!);
  const hudT = useRef(0);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const offs: (() => void)[] = [];
    offs.push(
      registerInteractable({
        id: 'slide-lift-up',
        x: SLIDE_LIFT.x,
        z: SLIDE_LIFT.z,
        radius: 2.2,
        approach: 1,
        label: () => tr().slides.lift,
        verb: 'touch',
        enabled: () => player.position.y < T.top - 2 && !slideRide.path && slideRide.lift < 0,
        onInteract: () => rideLift(true),
      }),
    );
    offs.push(
      registerInteractable({
        id: 'slide-lift-down',
        x: T.x - T.deck + 0.8,
        z: T.z,
        radius: 1.3,
        approach: 0.6,
        label: () => tr().slides.down,
        verb: 'touch',
        enabled: () => onDeck() && slideRide.lift < 0,
        onInteract: () => rideLift(false),
      }),
    );
    for (const p of SLIDE_PATHS) {
      const [mx, , mz] = p.def.pts[0];
      offs.push(
        registerInteractable({
          id: `slide-${p.def.id}`,
          x: mx,
          z: mz,
          radius: 1.7,
          approach: 0.6,
          label: () => tr().slides.ride(tr().slides.names[p.def.id]),
          verb: 'touch',
          enabled: () => onDeck() && !slideRide.path,
          onInteract: () => startSlide(p),
        }),
      );
    }
    (window as unknown as { __anettSlides: unknown }).__anettSlides = { slideRide, SLIDE_PATHS, startSlide, rideLift, T };
    return () => {
      offs.forEach((o) => o());
      if (slideRide.path || slideRide.lift >= 0) player.ride = null;
      slideRide.path = null;
      slideRide.lift = -1;
      useRaceHud.setState({ hud: null });
    };
  }, []);

  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const t = clock.elapsedTime;
    const p = player.position;
    vis.current.visible = Math.hypot(p.x - SLIDE_PARK.x, p.z - SLIDE_PARK.z) < 95;
    const gs = g();
    const paused = gs.paused || !!gs.cinematic || gs.screen !== 'playing';
    const r = slideRide;

    // ------------------------------------------------ the lift
    if (r.lift >= 0) {
      if (!paused) r.lift = Math.min(1, r.lift + dt / 3.2);
      const gy = terrainHeight(SLIDE_LIFT.x, SLIDE_LIFT.z);
      const k = r.lift * r.lift * (3 - 2 * r.lift);
      const y = r.liftDir > 0 ? gy + (T.top - gy) * k : T.top - (T.top - gy) * k;
      player.ride = { x: SLIDE_LIFT.x, y: y + 0.1, z: SLIDE_LIFT.z, facing: Math.PI / 2, pose: 'idle' };
      if (r.lift >= 1) {
        r.lift = -1;
        player.ride = null;
        if (r.liftDir > 0) {
          player.teleport(T.x - T.deck + 1.2, T.top, T.z, Math.PI / 2);
          toast('🛝', tr().slides.top, '🍭', 2400);
        } else player.teleport(SLIDE_LIFT.x - 1.4, gy, SLIDE_LIFT.z, -Math.PI / 2);
        audio.sfx('pop');
      }
      return;
    }

    // ------------------------------------------------ keep Anet on the deck (no falling over the railing)
    if (!r.path && onDeck()) {
      const dx = p.x - T.x;
      const dz = p.z - T.z;
      const d = Math.hypot(dx, dz);
      const a = Math.atan2(dz, dx);
      const gap = SLIDE_PATHS.find((s) => Math.abs(angleDelta(a, Math.atan2(s.def.pts[0][2] - T.z, s.def.pts[0][0] - T.x))) < 0.22);
      // walking into a slide's mouth sits her down and off she goes (no button needed, no tumbling off)
      if (gap && d > T.deck - 0.5 && !paused && !gs.dialogue) {
        startSlide(gap);
        return;
      }
      if (d > T.deck - 0.45 && !gap) {
        p.x = T.x + (dx / d) * (T.deck - 0.45);
        p.z = T.z + (dz / d) * (T.deck - 0.45);
      }
    }

    // ------------------------------------------------ sliding
    if (!r.path) return;
    const path = r.path;
    if (r.fly) {
      const f = r.fly;
      f.vy -= 14 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      player.ride = { x: f.x, y: f.y - 0.1, z: f.z, facing: Math.atan2(f.vx, f.vz), pose: 'slide' };
      if (f.y <= SPLASH_LEVEL + 0.15) splashDown(f.x, f.z);
      return;
    }
    if (!paused && !gs.dialogue) {
      const k = slideSample(path, r.s);
      // gravity down the slope, a little friction and air drag; never quite stops
      const a = -9.8 * k.t.y - 0.55 - 0.018 * r.v * r.v;
      r.v = clamp(r.v + a * dt, 3.5, 15);
      r.s += r.v * dt;
      r.time += dt;
      r.top = Math.max(r.top, r.v);
      // up the outer wall in the bends
      const want = clamp(Math.atan2(r.v * r.v * k.turn, 9.8), -1.15, 1.15);
      r.phi += (want - r.phi) * damp(5, dt);
      const tube = isTube(path.def, r.s / path.len);
      if (tube !== r.tube) {
        r.tube = tube;
        if (tube) audio.sfx('whoosh', { volume: 0.8 });
      }
      r.sparkle -= dt;
      if (r.sparkle < 0) {
        r.sparkle = 0.25;
        spawnBurst(k.p.x, k.p.y - 0.4, k.p.z, [path.def.color, path.def.stripe, '#ffffff'][Math.floor(t * 4) % 3], 5, { speed: 0.8, up: 0.6, life: 0.7 });
      }
      if (Math.random() < dt * 0.25) audio.sfx('giggle', { volume: 0.5, pitch: 1 + Math.random() * 0.2 });
    }
    const k = slideSample(path, Math.min(r.s, path.len));
    tmp.copy(k.up).multiplyScalar(-Math.cos(r.phi) * (CHUTE_R - 0.14)).addScaledVector(k.side, -Math.sin(r.phi) * (CHUTE_R - 0.14)).add(k.p);
    player.ride = { x: tmp.x, y: tmp.y + 0.1 - HIP * 0.2, z: tmp.z, facing: Math.atan2(k.t.x, k.t.z), pose: 'slide' };
    // camera: close behind, a little above, swinging round with the chute
    const heading = Math.atan2(k.t.x, k.t.z);
    cameraState.yaw += angleDelta(cameraState.yaw, heading + Math.PI) * damp(3.2, dt);
    cameraState.pitch += ((r.tube ? 0.16 : 0.3) - cameraState.pitch) * damp(2, dt);
    cameraState.distance += ((r.tube ? 3.4 : 4.6) - cameraState.distance) * damp(2, dt);
    hudT.current -= dt;
    if (hudT.current < 0) {
      hudT.current = 0.25;
      useRaceHud.setState({ hud: { phase: 'race', count: 0, time: r.time.toFixed(1), n: 0, total: 0, me: 0, duck: 0, simple: tr().slides.hud(tr().slides.names[path.def.id], Math.round(r.v * 3.6)) } });
    }
    if (r.s >= path.len) {
      // off the end and into the pool
      const hv = Math.min(r.v, 5);
      r.fly = { x: tmp.x, y: tmp.y + 0.1, z: tmp.z, vx: k.t.x * hv, vy: 1.8, vz: k.t.z * hv };
      audio.sfx('jump', { pitch: 1.2 });
    }
  });

  return (
    <group ref={vis} name="slide-park">
      <Tower />
      {SLIDE_PATHS.map((p) => (
        <Slide key={p.def.id} path={p} />
      ))}
      <Posts />
      <Pools />
      <Entrance />
    </group>
  );
}

