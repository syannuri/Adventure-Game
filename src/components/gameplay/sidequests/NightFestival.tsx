/**
 * The Night Festival in Happy Valley (World 1, night forest).
 *  - lantern posts light the jeep road; paper lanterns drift up over the valley
 *  - fireworks pop over the stage now and then while Anet is near the festival
 *  - "wish lanterns": five paper lanterns wait on a table by the square. Anet lets them fly one by
 *    one; when all five are in the sky a big fireworks finale starts (acorns the first time).
 * By day the lantern table and the road posts are there too, unlit, and Kiki explains that the
 * lanterns are for the night festival.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { registerInteractable } from '../interaction/interactions';
import { PLAZA, VALLEY, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { STAGE } from '../../worlds/EnchantedForest/Festival';
import { jeepEvents, roadPoint } from '../vehicles/Jeep';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { glowTexture } from '../../effects/textures';
import { tr } from '../../../i18n';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { mulberry32 } from '../../../utils/math';

const N_WISH = 5;
/** the lantern table at the edge of the square */
export const LANTERN_TABLE = { x: PLAZA.x + 5.2, z: PLAZA.z + 3.6, rot: Math.atan2(-5.2, -3.6) };
const TY = terrainHeight(LANTERN_TABLE.x, LANTERN_TABLE.z);
const WISH_COLORS = ['#ff5a6e', '#ff9f43', '#ffd23f', '#ff7fc0', '#fff1c4'];
/** slot k on the table, in world space */
function slot(k: number) {
  const lx = (k - 2) * 0.36;
  const c = Math.cos(LANTERN_TABLE.rot);
  const s = Math.sin(LANTERN_TABLE.rot);
  return { x: LANTERN_TABLE.x + lx * c, y: TY + 1.02, z: LANTERN_TABLE.z - lx * s };
}

interface Wish {
  state: 'table' | 'fly';
  t: number;
  x: number;
  y: number;
  z: number;
  /** grows back onto the table after the finale */
  grow: number;
}
export const nf = {
  wishes: Array.from({ length: N_WISH }, (): Wish => ({ state: 'table', t: 0, x: 0, y: 0, z: 0, grow: 1 })),
  released: 0,
  introShown: false,
  finale: false,
};

const isNight = () => useGame.getState().night;
const driving = () => useGame.getState().level.jeep.driving;

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2400);
}

/** HUD chip while some (not all) wish lanterns are in the sky */
export function nightFestStatus() {
  if (!isNight() || nf.released === 0 || nf.released >= N_WISH) return null;
  return '🏮 ' + tr().nightFest.status(nf.released, N_WISH);
}

// ------------------------------------------------------------------ fireworks

const MAX = 1800;
const fw = {
  pos: new Float32Array(MAX * 3),
  vel: new Float32Array(MAX * 3),
  base: new Float32Array(MAX * 3),
  col: new Float32Array(MAX * 3),
  life: new Float32Array(MAX),
  max: new Float32Array(MAX),
  drag: new Float32Array(MAX),
  next: 0,
  shells: [] as { x: number; y: number; z: number; vy: number; color: THREE.Color; kind: number }[],
  queue: [] as { at: number; x: number; z: number; kind?: number }[],
  flash: { t: 99, x: 0, y: 0, z: 0, color: new THREE.Color() },
};
const PALETTE = ['#ff5a6e', '#ffd23f', '#4aa8ff', '#7be07a', '#c58bff', '#ff9f43', '#7fe8ff', '#ffffff'];
const tmpC = new THREE.Color();

function spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, c: THREE.Color, drag = 1.3) {
  const i = fw.next;
  fw.next = (fw.next + 1) % MAX;
  fw.pos.set([x, y, z], i * 3);
  fw.vel.set([vx, vy, vz], i * 3);
  fw.base.set([c.r, c.g, c.b], i * 3);
  fw.life[i] = life;
  fw.max[i] = life;
  fw.drag[i] = drag;
}

/** send a firework shell up from (x, z); it bursts near `apex` metres up */
export function launchFirework(x: number, z: number, kind = Math.floor(Math.random() * 4)) {
  const y = terrainHeight(x, z);
  const apex = 20 + Math.random() * 8;
  fw.shells.push({ x, y, z, vy: Math.sqrt(2 * 9.8 * apex), color: tmpC.set(PALETTE[Math.floor(Math.random() * PALETTE.length)]).clone(), kind });
  const d = Math.hypot(player.position.x - x, player.position.z - z);
  audio.sfx('fwLaunch', { volume: Math.max(0.15, 1 - d / 70), pitch: 0.9 + Math.random() * 0.25 });
}

function burst(s: (typeof fw.shells)[number]) {
  const c = s.color;
  const c2 = tmpC.set(PALETTE[Math.floor(Math.random() * PALETTE.length)]).clone();
  const n = 110;
  for (let i = 0; i < n; i++) {
    // even directions on a sphere
    const u = (i + 0.5) / n;
    const th = Math.acos(1 - 2 * u);
    const ph = i * 2.39996;
    let dx = Math.sin(th) * Math.cos(ph);
    let dy = Math.cos(th);
    let dz = Math.sin(th) * Math.sin(ph);
    let sp = 10 + Math.random() * 1.5;
    let col = i % 3 === 0 ? c2 : c;
    let life = 1.7 + Math.random() * 0.6;
    let drag = 1.3;
    if (s.kind === 1) {
      // a flat ring facing the camera-ish (around the vertical plane through the burst)
      const a = (i / n) * Math.PI * 2;
      dx = Math.cos(a);
      dy = Math.sin(a);
      dz = 0.25 * Math.sin(a * 3);
      sp = 11;
    } else if (s.kind === 2) {
      // golden willow: slow, long, droopy
      col = tmpC.set('#ffcf6a').clone();
      sp = 7 + Math.random() * 2;
      life = 3.2 + Math.random() * 0.8;
      drag = 2.2;
    } else if (s.kind === 3) {
      // a heart
      const a = (i / n) * Math.PI * 2;
      const hx = 16 * Math.sin(a) ** 3;
      const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      dx = hx / 16;
      dy = hy / 16;
      dz = 0;
      sp = 9;
      col = tmpC.set('#ff6fae').clone();
    }
    spark(s.x, s.y, s.z, dx * sp, dy * sp, dz * sp, life, col, drag);
  }
  fw.flash.t = 0;
  fw.flash.x = s.x;
  fw.flash.y = s.y;
  fw.flash.z = s.z;
  fw.flash.color.copy(c);
  const d = Math.hypot(player.position.x - s.x, player.position.z - s.z);
  audio.sfx('fwBoom', { volume: Math.max(0.12, 1 - d / 80), pitch: 0.85 + Math.random() * 0.3 });
}

/** places fireworks go up from: behind the stage and round the far side of the valley */
function launchSpot() {
  const r = Math.random();
  if (r < 0.5) return { x: STAGE.x + (Math.random() - 0.5) * 10, z: STAGE.z - 6 - Math.random() * 3 };
  const a = -Math.PI / 2 + (Math.random() - 0.3) * 2.2;
  return { x: VALLEY.x + Math.cos(a) * 17, z: VALLEY.z + Math.sin(a) * 17 };
}

function Fireworks({ high }: { high: boolean }) {
  const points = useRef<THREE.Points>(null!);
  const light = useRef<THREE.PointLight>(null!);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(fw.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(fw.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(VALLEY.x, 20, VALLEY.z), 80);
    return g;
  }, []);
  const matl = useMemo(
    () => new THREE.PointsMaterial({ size: high ? 0.75 : 0.9, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }),
    [high],
  );
  const auto = useRef(3);
  useEffect(() => {
    fw.life.fill(0);
    fw.col.fill(0);
    fw.shells.length = 0;
    fw.queue.length = 0;
  }, []);
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = clock.elapsedTime;
    // the ambient show while Anet is near the valley
    const near = Math.hypot(player.position.x - VALLEY.x, player.position.z - VALLEY.z) < 62;
    auto.current -= dt;
    if (auto.current <= 0) {
      auto.current = 2.6 + Math.random() * 3;
      if (near && !useGame.getState().paused) {
        const p = launchSpot();
        launchFirework(p.x, p.z);
      }
    }
    // the finale queue
    for (let i = fw.queue.length - 1; i >= 0; i--) {
      const q = fw.queue[i];
      if (q.at < 0) q.at = now + q.at * -1 - 1e-3;
      if (now >= q.at) {
        launchFirework(q.x, q.z, q.kind);
        fw.queue.splice(i, 1);
      }
    }
    // shells: rise with a little trail, burst at the top
    for (let i = fw.shells.length - 1; i >= 0; i--) {
      const s = fw.shells[i];
      s.y += s.vy * dt;
      s.vy -= 9.8 * dt;
      spark(s.x + (Math.random() - 0.5) * 0.1, s.y, s.z, 0, -1, 0, 0.35, tmpC.set('#ffe2a0'), 3);
      if (s.vy <= 1.5) {
        burst(s);
        fw.shells.splice(i, 1);
      }
    }
    // sparks
    const { pos, vel, base, col, life, max, drag } = fw;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) {
        if (col[i * 3] || col[i * 3 + 1] || col[i * 3 + 2]) col.fill(0, i * 3, i * 3 + 3);
        continue;
      }
      life[i] -= dt;
      const k = Math.exp(-drag[i] * dt);
      vel[i * 3] *= k;
      vel[i * 3 + 1] = vel[i * 3 + 1] * k - 2.6 * dt;
      vel[i * 3 + 2] *= k;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const f = Math.max(0, life[i] / max[i]);
      // fade out, with a little twinkle at the end
      const a = f * f * (f < 0.35 ? 0.6 + 0.4 * Math.sin(life[i] * 40 + i) : 1) * 1.6;
      col[i * 3] = base[i * 3] * a;
      col[i * 3 + 1] = base[i * 3 + 1] * a;
      col[i * 3 + 2] = base[i * 3 + 2] * a;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    // the flash lights up the valley for a moment
    fw.flash.t += dt;
    const fl = Math.max(0, 1 - fw.flash.t / 0.6);
    light.current.intensity = fl * fl * 260;
    light.current.position.set(fw.flash.x, fw.flash.y, fw.flash.z);
    light.current.color.copy(fw.flash.color);
  });
  return (
    <>
      <points ref={points} geometry={geo} material={matl} frustumCulled={false} renderOrder={5} />
      <pointLight ref={light} intensity={0} distance={70} decay={1.6} />
    </>
  );
}

function finale() {
  const g = useGame.getState();
  nf.finale = true;
  jeepEvents.cheer = performance.now();
  audio.sfx('cheer');
  audio.sfx('achievement');
  toast(tr().nightFest.finaleTitle, tr().nightFest.finaleText, '🎆');
  // a big show: 22 shells over about 9 seconds, ending with a cluster
  for (let i = 0; i < 22; i++) {
    const p = launchSpot();
    fw.queue.push({ at: -(0.2 + (i < 18 ? i * 0.45 : 8.2 + (i - 18) * 0.08)), x: p.x, z: p.z, kind: i === 9 || i === 21 ? 3 : undefined });
  }
  g.openDialogue(tr().nightFest.finale as DialogueLine[]);
  if (!g.save.nightFest) {
    const save = { ...useGame.getState().save, nightFest: true };
    writeSave(save);
    useGame.setState({ save });
    rewardAcorns(3);
  }
}

function releaseWish() {
  const k = nf.wishes.findIndex((w) => w.state === 'table' && w.grow >= 1);
  if (k < 0) return;
  const w = nf.wishes[k];
  const s = slot(k);
  w.state = 'fly';
  w.t = 0;
  w.x = s.x;
  w.y = s.y;
  w.z = s.z;
  nf.released++;
  useGame.getState().playEmote('wave', 1.0);
  audio.sfx('magic', { volume: 0.6 });
  spawnBurst(s.x, s.y + 0.3, s.z, '#ffd88a', 18, { speed: 1.2 });
  if (nf.released >= N_WISH) window.setTimeout(finale, 3200);
  else toast(tr().nightFest.flew, tr().nightFest.count(nf.released, N_WISH), '🏮');
}

// ------------------------------------------------------------------ lanterns

const ROAD_LAMPS = Array.from({ length: 9 }, (_, i) => {
  const p = roadPoint(0.06 + i * 0.105);
  const side = i % 2 ? 1 : -1;
  return { x: p.x + p.nx * side * 3.0, z: p.z + p.nz * side * 3.0 };
});

/** a ring of lanterns slowly drifting up over the valley (night ambience) */
const SKY_LANTERNS = (() => {
  const rnd = mulberry32(77);
  return Array.from({ length: 16 }, () => ({
    x: VALLEY.x - 12 + rnd() * 26,
    z: VALLEY.z - 14 + rnd() * 26,
    phase: rnd(),
    speed: 0.6 + rnd() * 0.4,
    c: WISH_COLORS[Math.floor(rnd() * WISH_COLORS.length)],
  }));
})();
const SKY_FROM = 6;
const SKY_TO = 48;

function LanternBody({ color, lit }: { color: string; lit: boolean }) {
  return (
    <>
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.15, 0.12, 0.34, 10]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={lit ? 1.6 : 0.05} roughness={0.8} toneMapped={!lit} />
      </mesh>
      <mesh position={[0, 0.19, 0]}>
        <cylinderGeometry args={[0.1, 0.15, 0.04, 10]} />
        <meshStandardMaterial color="#7a4a2a" />
      </mesh>
    </>
  );
}

export function NightFestival({ quality }: { quality: 'high' | 'low' }) {
  const night = useGame((s) => s.night);
  const kusut = useGame((s) => s.kusut);
  const high = quality === 'high';
  const wishRefs = useRef<(THREE.Group | null)[]>([]);
  const skyRefs = useRef<(THREE.Group | null)[]>([]);
  const glowMat = useMemo(() => new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffb35a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), []);

  useEffect(() => {
    nf.wishes.forEach((w) => {
      w.state = 'table';
      w.grow = 1;
    });
    nf.released = 0;
    nf.introShown = false;
    nf.finale = false;
    const off = registerInteractable({
      id: 'night-lanterns',
      x: LANTERN_TABLE.x,
      z: LANTERN_TABLE.z,
      radius: 3.0,
      approach: 1.2,
      label: () => (isNight() ? tr().nightFest.release : tr().nightFest.readDay),
      verb: 'touch',
      enabled: () => !driving() && !useGame.getState().kusut && (!isNight() || nf.wishes.some((w) => w.state === 'table' && w.grow >= 1)),
      onInteract: () => {
        if (!isNight()) useGame.getState().openDialogue(tr().nightFest.day as DialogueLine[]);
        else releaseWish();
      },
    });
    (window as unknown as { __anettNight: unknown }).__anettNight = { nf, fw, launchFirework, releaseWish, LANTERN_TABLE, finale };
    return off;
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const g = useGame.getState();
    // Kiki welcomes Anet to the night festival the first time she comes near
    if (night && !nf.introShown && !g.dialogue && !driving() && Math.hypot(player.position.x - LANTERN_TABLE.x, player.position.z - LANTERN_TABLE.z) < 7) {
      nf.introShown = true;
      g.openDialogue(tr().nightFest.intro as DialogueLine[]);
    }
    // wish lanterns
    let allHome = true;
    nf.wishes.forEach((w, k) => {
      const m = wishRefs.current[k];
      if (!m) return;
      if (w.state === 'fly') {
        w.t += dt;
        allHome = false;
        const rise = Math.min(1, w.t / 1.5);
        w.y += dt * (0.4 + rise * 1.1);
        w.x += dt * 0.35 + Math.sin(w.t * 0.9 + k) * dt * 0.3;
        w.z += Math.cos(w.t * 0.7 + k * 2) * dt * 0.3;
        m.position.set(w.x, w.y, w.z);
        m.rotation.z = Math.sin(w.t * 1.3 + k) * 0.08;
        const fade = Math.min(1, Math.max(0, (34 - w.t) / 4));
        m.scale.setScalar(1 + Math.min(w.t, 6) * 0.05);
        m.visible = fade > 0;
        // after the finale the lanterns come back to the table for another go
        if (w.t > 34 && nf.finale) {
          w.state = 'table';
          w.grow = 0;
        }
      } else {
        const s = slot(k);
        if (w.grow < 1) w.grow = Math.min(1, w.grow + dt * 1.2);
        m.visible = true;
        m.position.set(s.x, s.y + Math.sin(t * 2 + k) * 0.01, s.z);
        m.rotation.z = 0;
        m.scale.setScalar(Math.max(0.001, w.grow));
      }
    });
    if (nf.finale && allHome && nf.wishes.every((w) => w.grow >= 1)) {
      nf.finale = false;
      nf.released = 0;
    }
    // drifting sky lanterns
    if (night)
      SKY_LANTERNS.forEach((l, i) => {
        const m = skyRefs.current[i];
        if (!m) return;
        const u = (l.phase + t * 0.012 * l.speed) % 1;
        m.position.set(l.x + Math.sin(t * 0.2 + i) * 2 + u * 8, SKY_FROM + u * (SKY_TO - SKY_FROM), l.z + Math.cos(t * 0.17 + i) * 2);
        m.scale.setScalar(u < 0.08 ? u / 0.08 : u > 0.9 ? (1 - u) / 0.1 : 1);
      });
  });

  const lit = night && !kusut;
  return (
    <>
      {/* the lantern table */}
      <group position={[LANTERN_TABLE.x, TY, LANTERN_TABLE.z]} rotation-y={LANTERN_TABLE.rot}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.0, 0.08, 0.7]} />
          <meshStandardMaterial color="#c98a52" />
        </mesh>
        {[-0.9, 0.9].map((x) =>
          [-0.28, 0.28].map((z) => (
            <mesh key={`${x}${z}`} position={[x, 0.21, z]}>
              <boxGeometry args={[0.08, 0.42, 0.08]} />
              <meshStandardMaterial color="#8a5a34" />
            </mesh>
          )),
        )}
        <mesh position={[0, 0.47, 0]}>
          <boxGeometry args={[2.04, 0.02, 0.74]} />
          <meshStandardMaterial color="#ff6f91" />
        </mesh>
      </group>
      {/* the wish lanterns: on the table, or flying */}
      {nf.wishes.map((_, k) => (
        <group key={k} ref={(g) => void (wishRefs.current[k] = g)} position={[slot(k).x, slot(k).y - 0.4, slot(k).z]}>
          <group position={[0, -0.4, 0]}>
            <LanternBody color={WISH_COLORS[k]} lit={lit} />
          </group>
          {lit && <sprite material={glowMat} position={[0, -0.4, 0]} scale={1.3} />}
        </group>
      ))}
      {/* lantern posts along the road */}
      {ROAD_LAMPS.map((p, i) => {
        const y = terrainHeight(p.x, p.z);
        return (
          <group key={i} position={[p.x, y, p.z]}>
            <mesh position={[0, 0.95, 0]} castShadow>
              <cylinderGeometry args={[0.05, 0.07, 1.9, 8]} />
              <meshStandardMaterial color="#6b4a32" />
            </mesh>
            <mesh position={[0.22, 1.86, 0]}>
              <boxGeometry args={[0.5, 0.05, 0.05]} />
              <meshStandardMaterial color="#6b4a32" />
            </mesh>
            <group position={[0.42, 1.62, 0]}>
              <LanternBody color={WISH_COLORS[i % WISH_COLORS.length]} lit={lit} />
              {lit && <sprite material={glowMat} scale={1.6} />}
            </group>
          </group>
        );
      })}
      {lit && (
        <>
          {SKY_LANTERNS.map((l, i) => (
            <group key={i} ref={(g) => void (skyRefs.current[i] = g)}>
              <LanternBody color={l.c} lit />
              <sprite material={glowMat} scale={1.4} />
            </group>
          ))}
          <Fireworks high={high} />
          {/* warm light over the square and the stage */}
          <pointLight position={[PLAZA.x, terrainHeight(PLAZA.x, PLAZA.z) + 6, PLAZA.z]} color="#ffb35a" intensity={high ? 40 : 32} distance={26} decay={1.6} />
          {high && <pointLight position={[STAGE.x, terrainHeight(STAGE.x, STAGE.z) + 3, STAGE.z + 3]} color="#ff8fd0" intensity={18} distance={12} decay={1.6} />}
        </>
      )}
    </>
  );
}
