/**
 * Candy Village life: the candy townsfolk out and about so the village never feels empty.
 *
 *  - strollers walk the frosting paths, stop and wave when Anet comes by and say hello
 *  - a skipping rope (Anet can jump in: each clean skip counts), a candy-cane seesaw,
 *    a lollipop carousel Anet can ride (it carries her round, with a music-box tune),
 *    a little band on a stage with dancers, a picnic, a fisher on the chocolate river,
 *    a kite flyer, two friends playing catch and a balloon cart
 *  - a speech bubble shows what the nearest villager says
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { player } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider, type Platform } from '../../../systems/physics';
import { useGame } from '../../../systems/store';
import { VillagerModel, type Parts, type Species, type Villager } from '../EnchantedForest/Festival';
import { heroLook } from '../../characters/Anett/AnettController';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { angleDelta, damp } from '../../../utils/math';
import { FUN, PATHS, RIVER_LEVEL, terrainHeight } from './layout';

type Role = 'walk' | 'ropeHold' | 'ropeJump' | 'watch' | 'seesaw' | 'ride' | 'drum' | 'horn' | 'sing' | 'dance' | 'picnic' | 'fish' | 'kite' | 'ball' | 'seller' | 'kid';
type Say = 'hello' | 'rope' | 'seesaw' | 'carousel' | 'band' | 'picnic' | 'fishing' | 'kite' | 'ball' | 'balloons';
interface Folk extends Villager {
  role: Role;
  say: Say;
  /** index inside its activity (which end of the seesaw, which carousel seat, ...) */
  k: number;
}

const CANDY_CLOTHES = ['#ff6fae', '#ffcf3a', '#5ab8ff', '#b07bff', '#4fd3a0', '#ff9a5a', '#ffffff'];
const ROPE_W = 3.2; // rad/s: one turn of the rope in about two seconds
const ROPE_AXIS = 0.62;
const ROPE_HALF = 1.85;
const CAROUSEL_W = 0.55;
const CAROUSEL_R = 3.3;
const STAGE_R = 2.4;
const KITE_H = 8.5;

const hero = () => (heroLook.current === 'kusut' ? 'Greg' : 'Anet');
const pick = <T,>(a: readonly T[], r: number) => a[Math.floor(r * a.length) % a.length];

/** all the folk, laid out deterministically */
function buildFolk(): Folk[] {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const species: Species[] = ['bunny', 'bear', 'cat', 'mouse', 'fox', 'frog', 'hedgehog', 'deer'];
  const mk = (role: Role, say: Say, x: number, z: number, face: number, k = 0, extra: Partial<Folk> = {}): Folk => ({
    species: pick(species, rnd()),
    x,
    z,
    face,
    act: 'watch',
    scale: 1.05 + rnd() * 0.3,
    cloth: pick(CANDY_CLOTHES, rnd()),
    phase: rnd() * 10,
    role,
    say,
    k,
    ...extra,
  });
  const out: Folk[] = [];
  const { rope, seesaw, carousel, band, picnic, fishing, kite, ball, balloons } = FUN;
  // skipping rope: two turners, one skipper, one waiting for a turn
  out.push(mk('ropeHold', 'rope', rope.x - ROPE_HALF - 0.25, rope.z, Math.PI / 2, 0, { scale: 1.25 }));
  out.push(mk('ropeHold', 'rope', rope.x + ROPE_HALF + 0.25, rope.z, -Math.PI / 2, 1, { scale: 1.25 }));
  out.push(mk('ropeJump', 'rope', rope.x, rope.z - 0.5, 0, 0, { species: 'bunny', scale: 1.05 }));
  out.push(mk('watch', 'rope', rope.x + 0.8, rope.z + 2.6, Math.PI, 0));
  // seesaw
  out.push(mk('seesaw', 'seesaw', seesaw.x - 1.8, seesaw.z, Math.PI / 2, 0));
  out.push(mk('seesaw', 'seesaw', seesaw.x + 1.8, seesaw.z, -Math.PI / 2, 1));
  // carousel riders on every other seat
  for (const k of [0, 2, 4]) out.push(mk('ride', 'carousel', carousel.x, carousel.z, 0, k, { scale: 1.0 }));
  // the band and two dancers
  out.push(mk('drum', 'band', band.x - 1.1, band.z - 0.7, 0, 0, { species: 'bear', cloth: '#ff6fae' }));
  out.push(mk('horn', 'band', band.x + 1.1, band.z - 0.7, 0, 1, { species: 'frog', cloth: '#ffcf3a' }));
  out.push(mk('sing', 'band', band.x, band.z - 1.1, 0, 2, { species: 'cat', cloth: '#b07bff' }));
  out.push(mk('dance', 'band', band.x - 1.3, band.z + 3.2, Math.PI, 0));
  out.push(mk('dance', 'band', band.x + 1.3, band.z + 3.3, Math.PI, 1));
  // picnic round the blanket
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k - 1) * 1.25;
    out.push(mk('picnic', 'picnic', picnic.x + Math.cos(a) * 1.55, picnic.z + Math.sin(a) * 1.25, Math.atan2(-Math.cos(a), -Math.sin(a)), k));
  }
  // fisher on the river bank, facing the river (north)
  out.push(mk('fish', 'fishing', fishing.x, fishing.z, Math.PI, 0, { species: 'bear', cloth: '#5ab8ff' }));
  // kite flyer
  out.push(mk('kite', 'kite', kite.x, kite.z, 0, 0, { species: 'fox' }));
  // catch: two friends
  out.push(mk('ball', 'ball', ball.x - 1.7, ball.z, Math.PI / 2, 0));
  out.push(mk('ball', 'ball', ball.x + 1.7, ball.z, -Math.PI / 2, 1));
  // balloon seller behind the cart and a kid with a balloon
  out.push(mk('seller', 'balloons', balloons.x, balloons.z - 1.1, 0, 0, { species: 'mouse', cloth: '#ff6fae' }));
  out.push(mk('kid', 'balloons', balloons.x + 2, balloons.z + 1.2, 0, 0, { species: 'bunny' }));
  // strollers on the paths
  for (let k = 0; k < 9; k++) {
    const path = PATHS[k % PATHS.length];
    out.push(mk('walk', 'hello', path[0][0], path[0][1], 0, k));
  }
  return out;
}

// ------------------------------------------------------------------ walking along a path

function pathLength(path: [number, number][]) {
  let l = 0;
  for (let i = 0; i < path.length - 1; i++) l += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
  return l;
}
function pointOnPath(path: [number, number][], d: number) {
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i];
    const [bx, bz] = path[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    if (d <= l || i === path.length - 2) {
      const t = Math.max(0, Math.min(1, d / l));
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / l, dz: (bz - az) / l };
    }
    d -= l;
  }
  return { x: path[0][0], z: path[0][1], dx: 0, dz: 1 };
}

// ------------------------------------------------------------------ textures

function stripeTexture(a: string, b: string, n: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const g = c.getContext('2d')!;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? b : a;
    g.fillRect((i / n) * 256, 0, 256 / n + 1, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function checkTexture(a: string, b: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      g.fillStyle = (i + j) % 2 ? a : b;
      g.fillRect(i * 16, j * 16, 16, 16);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** speech bubble: one sprite that hops to whoever is talking */
function useBubble() {
  return useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 0 });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(2.6, 0.81, 1);
    sprite.renderOrder = 20;
    let text = '';
    const set = (t: string) => {
      if (t === text) return;
      text = t;
      const g = canvas.getContext('2d')!;
      g.clearRect(0, 0, 512, 160);
      g.font = 'bold 40px "Baloo 2", "Fredoka", system-ui, sans-serif';
      const w = Math.min(500, g.measureText(t).width + 56);
      const x0 = (512 - w) / 2;
      g.fillStyle = 'rgba(255,255,255,0.96)';
      g.strokeStyle = '#ff8cc6';
      g.lineWidth = 6;
      g.beginPath();
      g.roundRect(x0, 8, w, 108, 40);
      g.moveTo(236, 112);
      g.lineTo(256, 150);
      g.lineTo(276, 112);
      g.fill();
      g.stroke();
      g.fillStyle = '#ffffff';
      g.fillRect(238, 104, 36, 12);
      g.fillStyle = '#5a2d4a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, 256, 64, 470);
      tex.needsUpdate = true;
    };
    return { sprite, material, set };
  }, []);
}

// ------------------------------------------------------------------ the component

export function CandyTownsfolk({ quality }: { quality: 'high' | 'low' }) {
  const all = useMemo(buildFolk, []);
  const folk = useMemo(() => (quality === 'high' ? all : all.filter((f) => f.role !== 'walk' || f.k < 5)), [all, quality]);
  const parts = useRef<(Parts | null)[]>([]);
  const ground = useMemo(() => folk.map((f) => terrainHeight(f.x, f.z)), [folk]);
  const st = useMemo(
    () =>
      folk.map((f) => {
        const path = PATHS[f.k % PATHS.length];
        const len = pathLength(path);
        return { x: f.x, z: f.z, face: f.face, wave: 0, d: (f.k * 7.3) % len, dir: f.k % 2 ? 1 : -1, len, path, wait: 0, side: f.k % 2 ? 0.75 : -0.75 };
      }),
    [folk],
  );
  const bubble = useBubble();
  const talk = useRef({ who: -1, text: '', time: 0 });

  // scene refs
  const ropeArc = useRef<THREE.Group>(null!);
  const plank = useRef<THREE.Group>(null!);
  const carousel = useRef<THREE.Group>(null!);
  const seats = useRef<(THREE.Group | null)[]>([]);
  const notes = useRef<(THREE.Mesh | null)[]>([]);
  const ballMesh = useRef<THREE.Mesh>(null!);
  const kite = useRef<THREE.Group>(null!);
  const kiteTail = useRef<(THREE.Mesh | null)[]>([]);
  const balloons = useRef<THREE.Group>(null!);
  const bobber = useRef<THREE.Mesh>(null!);
  const rod = useRef<THREE.Group>(null!);
  const fishJump = useRef<THREE.Mesh>(null!);
  const kidBalloon = useRef<THREE.Group>(null!);

  const g = useMemo(
    () => ({
      rope: terrainHeight(FUN.rope.x, FUN.rope.z),
      seesaw: terrainHeight(FUN.seesaw.x, FUN.seesaw.z),
      carousel: terrainHeight(FUN.carousel.x, FUN.carousel.z),
      band: terrainHeight(FUN.band.x, FUN.band.z),
      picnic: terrainHeight(FUN.picnic.x, FUN.picnic.z),
      fishing: terrainHeight(FUN.fishing.x, FUN.fishing.z),
      kite: terrainHeight(FUN.kite.x, FUN.kite.z),
      ball: terrainHeight(FUN.ball.x, FUN.ball.z),
      balloons: terrainHeight(FUN.balloons.x, FUN.balloons.z),
    }),
    [],
  );

  // live game state of the activities
  const live = useRef({ rope: 0, ropePrev: 0, streak: 0, carousel: 0, tune: 0, tuneT: 0, fishT: 4, fishJump: -1, catchT: 0 });

  // geometry and textures
  const res = useMemo(() => {
    const arc = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => new THREE.Vector3(-ROPE_HALF + (i / 12) * ROPE_HALF * 2, Math.sin((i / 12) * Math.PI) * (ROPE_AXIS - 0.05), 0)));
    return {
      rope: new THREE.TubeGeometry(arc, 24, 0.035, 6, false),
      canopy: stripeTexture('#ff6fae', '#ffffff', 16),
      base: stripeTexture('#ffd0e6', '#ffffff', 24),
      blanket: checkTexture('#ff8cb8', '#ffffff'),
      awning: stripeTexture('#5ab8ff', '#ffffff', 10),
    };
  }, []);

  // colliders and platforms (carousel floor, band stage)
  const carouselTop = g.carousel + 0.3;
  const stageTop = g.band + 0.3;
  useEffect(() => {
    const w = getWorldPhysics();
    const solid = new Set<Role>(['ropeHold', 'watch', 'drum', 'horn', 'sing', 'picnic', 'fish', 'ball', 'seller']);
    const cols: CircleCollider[] = [
      ...folk.filter((f) => solid.has(f.role)).map((f) => ({ x: f.x, z: f.z, r: 0.32 * f.scale })),
      { x: FUN.seesaw.x, z: FUN.seesaw.z, r: 0.45 },
      { x: FUN.seesaw.x - 1.8, z: FUN.seesaw.z, r: 0.45 },
      { x: FUN.seesaw.x + 1.8, z: FUN.seesaw.z, r: 0.45 },
      { x: FUN.carousel.x, z: FUN.carousel.z, r: 0.5 },
      { x: FUN.picnic.x + 0.6, z: FUN.picnic.z + 0.2, r: 0.35 },
      { x: FUN.balloons.x, z: FUN.balloons.z, r: 1.0 },
      { x: FUN.band.x, z: FUN.band.z - 1.9, r: 0.6 },
    ];
    const plats: Platform[] = [
      { x: FUN.carousel.x, z: FUN.carousel.z, r: CAROUSEL_R, top: carouselTop, bottom: carouselTop - 0.6 },
      { x: FUN.band.x, z: FUN.band.z - 0.6, r: STAGE_R, top: stageTop, bottom: stageTop - 0.6 },
    ];
    w.colliders.push(...cols);
    w.platforms.push(...plats);
    return () => {
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      w.platforms = w.platforms.filter((p) => !plats.includes(p));
    };
  }, [folk, carouselTop, stageTop]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const p = player.position;
    const L = live.current;
    const paused = useGame.getState().paused;
    if (paused) return;

    // ---------------------------------------------------------------- skipping rope
    L.ropePrev = L.rope;
    L.rope = (L.rope + dt * ROPE_W) % (Math.PI * 2);
    ropeArc.current.rotation.x = L.rope;
    // the rope sweeps past the bottom at angle pi: anyone in the middle must be in the air
    const crossed = L.ropePrev < Math.PI && L.rope >= Math.PI;
    const inRope = Math.abs(p.x - FUN.rope.x) < ROPE_HALF - 0.2 && Math.abs(p.z - FUN.rope.z) < 0.9;
    if (crossed && inRope) {
      if (p.y - g.rope > 0.18) {
        L.streak++;
        audio.sfx('pop', { pitch: 1 + Math.min(L.streak, 12) * 0.05, volume: 0.7 });
        if (L.streak % 5 === 0) spawnBurst(p.x, p.y + 1, p.z, '#ff8cc6', 18, { speed: 2 });
        talk.current = { who: 2, text: tr().candyLife.ropeCount.replace('{k}', String(L.streak)), time: 2 };
      } else {
        if (L.streak > 0 || Math.random() < 0.5) audio.sfx('giggle', { volume: 0.6 });
        L.streak = 0;
        talk.current = { who: 3, text: tr().candyLife.ropeHit, time: 1.6 };
      }
    }
    if (!inRope && Math.hypot(p.x - FUN.rope.x, p.z - FUN.rope.z) > 5) L.streak = 0;

    // ---------------------------------------------------------------- seesaw
    const tilt = Math.sin(t * 1.5) * 0.3;
    plank.current.rotation.z = tilt;

    // ---------------------------------------------------------------- carousel (carries Anet)
    const dA = dt * CAROUSEL_W;
    L.carousel += dA;
    carousel.current.rotation.y = L.carousel;
    const onCarousel = player.grounded && Math.abs(p.y - carouselTop) < 0.08 && Math.hypot(p.x - FUN.carousel.x, p.z - FUN.carousel.z) < CAROUSEL_R;
    if (onCarousel && !player.ride) {
      const ox = p.x - FUN.carousel.x;
      const oz = p.z - FUN.carousel.z;
      const c = Math.cos(dA);
      const s = Math.sin(dA);
      // three.js y-rotation: x' = x cos + z sin, z' = -x sin + z cos
      p.x = FUN.carousel.x + ox * c + oz * s;
      p.z = FUN.carousel.z - ox * s + oz * c;
      player.facing += dA;
    }
    seats.current.forEach((seat, k) => {
      if (seat) seat.position.y = 0.75 + Math.sin(L.carousel * 3 + k * 1.3) * 0.25;
    });

    // music box near the carousel, a band tune near the stage
    const dC = Math.hypot(p.x - FUN.carousel.x, p.z - FUN.carousel.z);
    const dB = Math.hypot(p.x - FUN.band.x, p.z - FUN.band.z);
    L.tuneT -= dt;
    if (L.tuneT <= 0 && (dC < 10 || dB < 9)) {
      const box = dC < dB;
      const tune = box ? [1, 1.26, 1.5, 1.26, 1, 1.12, 1.26, 1.12, 1, 0.84, 1, 1.5] : [1, 1, 1.34, 1.5, 1.34, 1.12, 1, 1.12, 1.26, 1.12, 1, 0.75];
      const d = box ? dC : dB;
      audio.sfx('note', { pitch: tune[L.tune % tune.length] * (box ? 1.4 : 1), volume: 0.3 * (1 - d / 10) });
      L.tune++;
      L.tuneT = box ? 0.42 : 0.3;
    }

    // ---------------------------------------------------------------- band notes
    notes.current.forEach((n, k) => {
      if (!n) return;
      const u = (t * 0.5 + k / notes.current.length) % 1;
      const from = k % 3;
      const fx = FUN.band.x + (from - 1) * 1.1;
      n.position.set(fx + Math.sin(u * 6 + k) * 0.3, stageTop + 1.2 + u * 2.2, FUN.band.z - 0.7);
      (n.material as THREE.MeshStandardMaterial).opacity = Math.sin(u * Math.PI);
      n.rotation.z = Math.sin(t * 3 + k) * 0.3;
    });

    // ---------------------------------------------------------------- catch
    const T = 1.5;
    const cyc = t / T;
    const u = cyc % 1;
    const fromLeft = Math.floor(cyc) % 2 === 0;
    const ax = FUN.ball.x + (fromLeft ? -1.4 : 1.4);
    const bx = FUN.ball.x + (fromLeft ? 1.4 : -1.4);
    ballMesh.current.position.set(ax + (bx - ax) * u, g.ball + 0.75 + Math.sin(u * Math.PI) * 1.5, FUN.ball.z);
    ballMesh.current.rotation.z += dt * 4;

    // ---------------------------------------------------------------- kite
    const kx = FUN.kite.x - 4 + Math.sin(t * 0.4) * 1.5;
    const kz = FUN.kite.z - 3 + Math.cos(t * 0.33) * 1;
    kite.current.position.set(kx, g.kite + KITE_H + Math.sin(t * 0.9) * 0.6, kz);
    kite.current.rotation.set(0.25 + Math.sin(t * 1.3) * 0.1, 0.6, Math.sin(t * 0.8) * 0.25);
    kiteTail.current.forEach((b, k) => {
      if (b) b.position.set(Math.sin(t * 2.2 + k * 0.8) * 0.18 * (k + 1), -0.75 - k * 0.42, 0);
    });

    // ---------------------------------------------------------------- balloons sway
    balloons.current.rotation.z = Math.sin(t * 0.9) * 0.06;
    balloons.current.rotation.x = Math.cos(t * 0.7) * 0.05;

    // ---------------------------------------------------------------- fishing
    L.fishT -= dt;
    let bite = 0;
    if (L.fishT < 1.2 && L.fishT > 0) bite = 1; // a nibble: the bobber dips
    if (L.fishT <= 0) {
      L.fishT = 7 + Math.random() * 5;
      L.fishJump = 0;
      if (Math.hypot(p.x - FUN.fishing.x, p.z - FUN.fishing.z) < 6) {
        audio.sfx('splash', { volume: 0.5 });
        talk.current = { who: folk.findIndex((f) => f.role === 'fish'), text: tr().candyLife.fishCaught, time: 2.2 };
      }
    }
    const bobX = FUN.fishing.x;
    const bobZ = FUN.fishing.z - 3.4;
    bobber.current.position.set(bobX, RIVER_LEVEL + 0.06 + Math.sin(t * 3) * 0.03 - bite * (0.08 + Math.abs(Math.sin(t * 14)) * 0.06), bobZ);
    rod.current.rotation.x = 0.6 + (L.fishJump >= 0 && L.fishJump < 0.6 ? 0.35 : 0) + bite * Math.sin(t * 14) * 0.04;
    if (L.fishJump >= 0) {
      L.fishJump += dt;
      const fu = L.fishJump / 0.9;
      fishJump.current.visible = fu < 1;
      fishJump.current.position.set(bobX + fu * 1.2, RIVER_LEVEL + Math.sin(fu * Math.PI) * 1.4, bobZ + fu * 1.5);
      fishJump.current.rotation.z = -fu * Math.PI;
      if (fu >= 1) L.fishJump = -1;
    } else fishJump.current.visible = false;

    // ---------------------------------------------------------------- the folk
    let nearest = -1;
    let nearestD = 3.3;
    for (let i = 0; i < folk.length; i++) {
      const pr = parts.current[i];
      if (!pr) continue;
      const f = folk[i];
      const s = st[i];
      const ph = f.phase;
      const dP = Math.hypot(p.x - s.x, p.z - s.z);
      const near = dP < 3.2;
      let y = ground[i];
      let hop = 0;
      let armL = 0.25;
      let armR = -0.25;
      let armLx = 0;
      let armRx = 0;
      let sway = 0;
      let want = s.face;
      let canWave = false;
      switch (f.role) {
        case 'walk': {
          canWave = true;
          if (near) break;
          if (s.wait > 0) {
            s.wait -= dt;
            break;
          }
          s.d += s.dir * dt * (0.85 + (f.k % 3) * 0.12);
          if (s.d > s.len || s.d < 0) {
            s.d = Math.max(0, Math.min(s.len, s.d));
            s.dir *= -1;
            s.wait = 1.5 + (f.k % 4);
          }
          const q = pointOnPath(s.path, s.d);
          // keep to one side of the path (the right side as they walk)
          const side = s.side * s.dir;
          s.x = q.x - q.dz * side;
          s.z = q.z + q.dx * side;
          want = Math.atan2(q.dx * s.dir, q.dz * s.dir);
          y = terrainHeight(s.x, s.z);
          hop = Math.abs(Math.sin(t * 7 + ph)) * 0.05;
          armLx = Math.sin(t * 7 + ph) * 0.5;
          armRx = -Math.sin(t * 7 + ph) * 0.5;
          break;
        }
        case 'ropeHold': {
          // turning the rope: the arm nearest the rope circles with it
          const a = L.rope;
          if (f.k === 0) {
            armL = 0.3;
            armLx = -0.9 - Math.cos(a) * 0.6;
          } else {
            armR = -0.3;
            armRx = -0.9 - Math.cos(a) * 0.6;
          }
          sway = Math.sin(a) * 0.05;
          break;
        }
        case 'ropeJump': {
          const c = Math.cos(L.rope - Math.PI);
          hop = 0.42 * Math.max(0, c) ** 3;
          armL = 0.9;
          armR = -0.9;
          s.z = FUN.rope.z;
          s.x = FUN.rope.x - 0.8;
          break;
        }
        case 'watch': {
          canWave = true;
          const clap = Math.sin(t * 8 + ph);
          armLx = -1.1;
          armRx = -1.1;
          armL = 0.15 + clap * 0.18;
          armR = -0.15 - clap * 0.18;
          break;
        }
        case 'seesaw': {
          const endY = (f.k === 0 ? -1 : 1) * Math.sin(tilt) * 1.8;
          y = g.seesaw + 0.45 + endY - 0.1;
          s.x = FUN.seesaw.x + (f.k === 0 ? -1 : 1) * Math.cos(tilt) * 1.8;
          const up = endY > 0.2 ? 1 : 0;
          armL = 0.4 + up * 2;
          armR = -0.4 - up * 2;
          break;
        }
        case 'ride': {
          const a = L.carousel + (f.k / 6) * Math.PI * 2;
          s.x = FUN.carousel.x + Math.cos(a) * 2.4;
          s.z = FUN.carousel.z - Math.sin(a) * 2.4;
          y = carouselTop + 0.55 + Math.sin(L.carousel * 3 + f.k * 1.3) * 0.25;
          want = a + Math.PI; // facing along the ride
          armL = 1.3 + Math.sin(t * 3 + ph) * 0.4;
          armR = -0.3;
          break;
        }
        case 'drum': {
          const beat = Math.sin(t * 8);
          armLx = -1.0 + beat * 0.5;
          armRx = -1.0 - beat * 0.5;
          hop = Math.max(0, Math.sin(t * 4)) * 0.04;
          y = stageTop;
          break;
        }
        case 'horn': {
          armLx = -1.4;
          armRx = -1.4;
          armL = 0.5;
          armR = -0.5;
          sway = Math.sin(t * 4) * 0.12;
          y = stageTop;
          break;
        }
        case 'sing': {
          armRx = -1.5;
          armL = 0.6 + Math.sin(t * 2) * 0.8;
          sway = Math.sin(t * 2.5) * 0.1;
          y = stageTop;
          hop = Math.max(0, Math.sin(t * 4 + 1)) * 0.05;
          break;
        }
        case 'dance': {
          canWave = false;
          hop = Math.abs(Math.sin(t * 5 + ph)) * 0.14;
          armL = 1.8 + Math.sin(t * 5 + ph) * 0.5;
          armR = -1.8 - Math.sin(t * 5 + ph) * 0.5;
          sway = Math.sin(t * 2.5 + ph) * 0.15;
          want = f.face + Math.sin(t * 1.2 + ph) * 0.6;
          break;
        }
        case 'picnic': {
          canWave = true;
          y -= 0.14; // sitting on the blanket
          armRx = -1.2 + Math.max(0, Math.sin(t * 1.6 + ph * 2)) * -0.8;
          sway = Math.sin(t * 1.1 + ph) * 0.05;
          break;
        }
        case 'fish': {
          y += 0.32; // on a little stool
          armLx = -0.9;
          armRx = -0.9;
          if (L.fishJump >= 0) {
            armL = 2.2;
            armR = -2.2;
            hop = 0.1;
          }
          break;
        }
        case 'kite': {
          const a = t * 0.3;
          s.x = FUN.kite.x + Math.cos(a) * 2.6;
          s.z = FUN.kite.z + Math.sin(a) * 2.6;
          y = terrainHeight(s.x, s.z);
          want = Math.atan2(-Math.sin(a), Math.cos(a));
          hop = Math.abs(Math.sin(t * 6)) * 0.04;
          armR = -2.4;
          armLx = Math.sin(t * 6) * 0.4;
          if (near) want = s.face;
          break;
        }
        case 'ball': {
          // the catcher reaches up as the ball arrives, the thrower swings after letting go
          const iAmLeft = f.k === 0;
          const catching = fromLeft !== iAmLeft;
          if (catching && u > 0.7) {
            armL = 2.4;
            armR = -2.4;
          } else if (!catching && u < 0.2) {
            armRx = -2.4 + u * 6;
          }
          hop = catching && u > 0.85 ? 0.08 : 0;
          break;
        }
        case 'seller': {
          canWave = true;
          armR = -2.2 + Math.sin(t * 6) * 0.35;
          break;
        }
        case 'kid': {
          canWave = true;
          const a = t * 0.35 + ph;
          if (!near) {
            s.x = FUN.balloons.x + 2 + Math.cos(a) * 1.4;
            s.z = FUN.balloons.z + 1.2 + Math.sin(a) * 1.4;
            want = Math.atan2(-Math.sin(a), Math.cos(a));
            hop = Math.abs(Math.sin(t * 6 + ph)) * 0.05;
          }
          y = terrainHeight(s.x, s.z);
          armL = 2.5;
          kidBalloon.current.position.set(s.x, y, s.z);
          break;
        }
      }
      // look at Anet and wave when she is close
      if (near && canWave) want = Math.atan2(p.x - s.x, p.z - s.z);
      s.wave += ((near && canWave ? 1 : 0) - s.wave) * damp(5, dt);
      if (s.wave > 0.01) {
        armR = armR * (1 - s.wave) + (-2.5 + Math.sin(t * 9 + ph) * 0.35) * s.wave;
        armRx *= 1 - s.wave;
      }
      if (f.role === 'ride' || f.role === 'dance') s.face = want;
      else s.face += angleDelta(s.face, want) * damp(near ? 6 : 4, dt);

      pr.root.position.set(s.x, y + hop, s.z);
      pr.root.rotation.y = s.face;
      pr.body.rotation.z = sway;
      pr.armL.rotation.set(armLx, 0, armL);
      pr.armR.rotation.set(armRx, 0, armR);
      pr.head.rotation.set(Math.sin(t * 1.1 + ph) * 0.05, Math.sin(t * 0.7 + ph) * 0.15, sway * 0.6);

      if (dP < nearestD && f.role !== 'ropeJump') {
        nearestD = dP;
        nearest = i;
      }
    }

    // ---------------------------------------------------------------- speech bubble
    const tk = talk.current;
    tk.time -= dt;
    const spk = tk.who >= 0 ? parts.current[tk.who]?.root.position : undefined;
    const spkNear = !!spk && Math.hypot(p.x - spk.x, p.z - spk.z) < 3.6;
    if ((tk.time <= 0 || !spkNear) && nearest >= 0 && nearest !== tk.who) {
      const f = folk[nearest];
      const L2 = tr().candyLife;
      const text = f.say === 'hello' ? pick(L2.hello, Math.random()).replace('{n}', hero()) : L2[f.say as Exclude<Say, 'hello'>];
      talk.current = { who: nearest, text, time: 3.5 };
    }
    if (tk.time <= 0 && nearest < 0) tk.who = -1;
    const show = talk.current.who >= 0 && (nearest === talk.current.who || (talk.current.time > 0 && spkNear));
    const who = talk.current.who;
    if (show && parts.current[who]) {
      bubble.set(talk.current.text);
      const r = parts.current[who]!.root;
      bubble.sprite.position.set(r.position.x, r.position.y + 1.45 * folk[who].scale + 0.3, r.position.z);
      bubble.material.opacity += (1 - bubble.material.opacity) * damp(8, dt);
    } else {
      bubble.material.opacity += (0 - bubble.material.opacity) * damp(6, dt);
    }
    bubble.sprite.visible = bubble.material.opacity > 0.02;
  });

  const { rope, seesaw, band, picnic, fishing, balloons: bl } = FUN;
  return (
    <group>
      {folk.map((f, i) => (
        <VillagerModel key={i} v={f} onParts={(pp) => (parts.current[i] = pp)} />
      ))}
      <primitive object={bubble.sprite} />

      {/* skipping rope */}
      <group ref={ropeArc} position={[rope.x, g.rope + ROPE_AXIS, rope.z]}>
        <mesh geometry={res.rope}>
          <meshStandardMaterial color="#ff4f9a" roughness={0.5} />
        </mesh>
      </group>

      {/* seesaw: a candy-cane plank on a gumdrop */}
      <group position={[seesaw.x, g.seesaw, seesaw.z]}>
        <mesh position={[0, 0.22, 0]} castShadow>
          <sphereGeometry args={[0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#4fd3a0" roughness={0.3} />
        </mesh>
        <group ref={plank} position={[0, 0.45, 0]}>
          <mesh castShadow>
            <boxGeometry args={[4.1, 0.12, 0.42]} />
            <meshStandardMaterial color="#ffffff" map={res.base} roughness={0.4} />
          </mesh>
          {[-1.95, 1.95].map((x) => (
            <mesh key={x} position={[x, 0.25, 0]}>
              <torusGeometry args={[0.16, 0.04, 6, 12, Math.PI]} />
              <meshStandardMaterial color="#ff4f6a" />
            </mesh>
          ))}
        </group>
      </group>

      {/* lollipop carousel */}
      <group position={[FUN.carousel.x, g.carousel, FUN.carousel.z]}>
        <group ref={carousel}>
          <mesh position={[0, 0.15, 0]} receiveShadow castShadow>
            <cylinderGeometry args={[CAROUSEL_R, CAROUSEL_R + 0.1, 0.3, 36]} />
            <meshStandardMaterial map={res.base} roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.8, 0]} castShadow>
            <cylinderGeometry args={[0.22, 0.22, 3.4, 12]} />
            <meshStandardMaterial color="#ffffff" map={res.canopy} roughness={0.3} />
          </mesh>
          <mesh position={[0, 3.9, 0]} castShadow>
            <coneGeometry args={[3.7, 1.3, 32, 1, true]} />
            <meshStandardMaterial map={res.canopy} side={THREE.DoubleSide} roughness={0.5} />
          </mesh>
          <mesh position={[0, 4.75, 0]}>
            <sphereGeometry args={[0.45, 16, 12]} />
            <meshStandardMaterial color="#ffcf3a" roughness={0.3} emissive="#ffcf3a" emissiveIntensity={0.25} />
          </mesh>
          {Array.from({ length: 6 }, (_, k) => {
            const a = (k / 6) * Math.PI * 2;
            return (
              <group key={k} position={[Math.cos(a) * 2.4, 0, -Math.sin(a) * 2.4]}>
                <mesh position={[0, 1.9, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, 3.3, 6]} />
                  <meshStandardMaterial color="#fff2a8" metalness={0.4} roughness={0.3} />
                </mesh>
                <group ref={(e) => (seats.current[k] = e)}>
                  <mesh position={[0, -0.05, 0]} castShadow>
                    <sphereGeometry args={[0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
                    <meshStandardMaterial color={['#ff6fae', '#5ab8ff', '#ffcf3a', '#b07bff', '#4fd3a0', '#ff9a5a'][k]} roughness={0.25} />
                  </mesh>
                </group>
              </group>
            );
          })}
          {/* light bulbs round the canopy rim */}
          {Array.from({ length: 16 }, (_, k) => {
            const a = (k / 16) * Math.PI * 2;
            return (
              <mesh key={k} position={[Math.cos(a) * 3.62, 3.3, Math.sin(a) * 3.62]}>
                <sphereGeometry args={[0.09, 8, 6]} />
                <meshStandardMaterial color="#fff6c8" emissive="#fff0a0" emissiveIntensity={1.2} toneMapped={false} />
              </mesh>
            );
          })}
        </group>
      </group>

      {/* band stage */}
      <group position={[band.x, g.band, band.z - 0.6]}>
        <mesh position={[0, 0.15, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[STAGE_R, STAGE_R + 0.1, 0.3, 32]} />
          <meshStandardMaterial color="#ffe0ef" roughness={0.6} />
        </mesh>
        {/* shell-shaped backdrop */}
        <mesh position={[0, 0.3, -1.3]} castShadow>
          <sphereGeometry args={[2.3, 24, 12, Math.PI, Math.PI, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#ffffff" map={res.canopy} side={THREE.DoubleSide} roughness={0.5} />
        </mesh>
        {/* the drum and a microphone */}
        <mesh position={[-1.1, 0.62, 0.45]} rotation-x={0.3}>
          <cylinderGeometry args={[0.3, 0.3, 0.32, 18]} />
          <meshStandardMaterial color="#5ab8ff" roughness={0.4} />
        </mesh>
        <mesh position={[0.15, 0.85, -0.05]}>
          <cylinderGeometry args={[0.025, 0.025, 1.1, 6]} />
          <meshStandardMaterial color="#888" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh position={[1.45, 1.05, 0.05]} rotation-z={-1.2}>
          <coneGeometry args={[0.12, 0.45, 12, 1, true]} />
          <meshStandardMaterial color="#ffcf3a" metalness={0.7} roughness={0.25} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {Array.from({ length: 6 }, (_, k) => (
        <mesh key={k} ref={(e) => (notes.current[k] = e)}>
          <sphereGeometry args={[0.1, 8, 6]} />
          <meshStandardMaterial color={['#ff4f9a', '#5ab8ff', '#ffcf3a'][k % 3]} transparent emissive={['#ff4f9a', '#5ab8ff', '#ffcf3a'][k % 3]} emissiveIntensity={0.5} />
          <mesh position={[0.08, 0.2, 0]}>
            <boxGeometry args={[0.025, 0.4, 0.025]} />
            <meshStandardMaterial color="#5a2d4a" />
          </mesh>
        </mesh>
      ))}

      {/* picnic */}
      <group position={[picnic.x, g.picnic, picnic.z]}>
        <mesh position={[0, 0.03, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[2.6, 2.1]} />
          <meshStandardMaterial map={res.blanket} roughness={0.9} />
        </mesh>
        <mesh position={[0.6, 0.2, 0.2]} castShadow>
          <cylinderGeometry args={[0.28, 0.24, 0.34, 14]} />
          <meshStandardMaterial color="#c98a4b" roughness={0.8} />
        </mesh>
        <mesh position={[0.6, 0.42, 0.2]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.2, 0.03, 6, 14, Math.PI]} />
          <meshStandardMaterial color="#a86a32" />
        </mesh>
        <mesh position={[-0.3, 0.14, -0.1]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 0.22, 18]} />
          <meshStandardMaterial color="#ffb3d1" roughness={0.6} />
        </mesh>
        <mesh position={[-0.3, 0.3, -0.1]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshStandardMaterial color="#e8263c" roughness={0.3} />
        </mesh>
      </group>

      {/* fishing: stool, rod, line, bobber and the odd chocolate fish */}
      <group position={[fishing.x, g.fishing, fishing.z]}>
        <mesh position={[0, 0.16, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.26, 0.32, 14]} />
          <meshStandardMaterial color="#ff9a5a" roughness={0.7} />
        </mesh>
        <group ref={rod} position={[0, 0.85, -0.25]} rotation-x={0.6}>
          <mesh position={[0, 0, -1.4]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.02, 0.035, 2.8, 6]} />
            <meshStandardMaterial color="#8a5a2b" roughness={0.6} />
          </mesh>
        </group>
      </group>
      <mesh ref={bobber}>
        <sphereGeometry args={[0.08, 10, 8]} />
        <meshStandardMaterial color="#ff3b3b" roughness={0.4} />
      </mesh>
      <FishLine from={[fishing.x, g.fishing + 2.43, fishing.z - 2.56]} bobber={bobber} />
      <mesh ref={fishJump} visible={false} scale={[0.32, 0.18, 0.12]}>
        <sphereGeometry args={[1, 12, 8]} />
        <meshStandardMaterial color="#7a4a2a" roughness={0.4} />
      </mesh>

      {/* kite */}
      <group ref={kite}>
        <mesh>
          <circleGeometry args={[0.7, 4]} />
          <meshStandardMaterial color="#ff6fae" side={THREE.DoubleSide} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.01]} scale={[0.5, 0.5, 1]}>
          <circleGeometry args={[0.7, 4]} />
          <meshStandardMaterial color="#ffcf3a" side={THREE.DoubleSide} roughness={0.6} />
        </mesh>
        {Array.from({ length: 4 }, (_, k) => (
          <mesh key={k} ref={(e) => (kiteTail.current[k] = e)} scale={[0.14, 0.09, 0.02]}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color={['#5ab8ff', '#4fd3a0', '#b07bff', '#ff9a5a'][k]} />
          </mesh>
        ))}
      </group>
      <KiteString kite={kite} flyer={() => parts.current[folk.findIndex((f) => f.role === 'kite')]?.root ?? null} />

      {/* catch */}
      <mesh ref={ballMesh} castShadow>
        <sphereGeometry args={[0.2, 16, 12]} />
        <meshStandardMaterial map={res.awning} roughness={0.4} />
      </mesh>

      {/* balloon cart */}
      <group position={[bl.x, g.balloons, bl.z]}>
        <mesh position={[0, 0.55, 0]} castShadow>
          <boxGeometry args={[1.5, 0.7, 0.8]} />
          <meshStandardMaterial color="#ff8cc6" roughness={0.5} />
        </mesh>
        {[-0.55, 0.55].map((x) => (
          <mesh key={x} position={[x, 0.22, 0.42]}>
            <torusGeometry args={[0.2, 0.06, 8, 16]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
        ))}
        {[-0.7, 0.7].map((x) => (
          <mesh key={x} position={[x, 1.35, -0.35]}>
            <cylinderGeometry args={[0.04, 0.04, 1.6, 6]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
        ))}
        <mesh position={[0, 2.15, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.55, 0.55, 1.7, 16, 1, true, 0, Math.PI]} />
          <meshStandardMaterial map={res.awning} side={THREE.DoubleSide} roughness={0.5} />
        </mesh>
        <group ref={balloons} position={[0.3, 0.9, 0.2]}>
          {['#ff4f6a', '#ffcf3a', '#5ab8ff', '#4fd3a0', '#b07bff', '#ff9a5a', '#ff6fae'].map((c, k) => {
            const a = (k / 7) * Math.PI * 2;
            const x = Math.cos(a) * 0.45;
            const z = Math.sin(a) * 0.35;
            const y = 2.3 + (k % 3) * 0.35;
            return (
              <group key={k}>
                <mesh position={[x, y, z]} scale={[0.3, 0.36, 0.3]} castShadow>
                  <sphereGeometry args={[1, 14, 10]} />
                  <meshStandardMaterial color={c} roughness={0.2} />
                </mesh>
                <Stick from={[0, 0, 0]} to={[x, y - 0.36, z]} />
              </group>
            );
          })}
        </group>
      </group>
      {/* the kid's own balloon */}
      <group ref={kidBalloon}>
        <mesh position={[0.25, 1.75, 0]} scale={[0.24, 0.29, 0.24]}>
          <sphereGeometry args={[1, 12, 10]} />
          <meshStandardMaterial color="#5ab8ff" roughness={0.2} />
        </mesh>
        <Stick from={[0.18, 0.5, 0]} to={[0.25, 1.46, 0]} />
      </group>
    </group>
  );
}

/** a thin straight string between two points (local to its parent) */
function Stick({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const geo = useMemo(() => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from), new THREE.Vector3(...to)]), [from, to]);
  const line = useMemo(() => new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#ffffff' })), [geo]);
  return <primitive object={line} />;
}

/** fishing line from the rod tip to the bobber */
function FishLine({ from, bobber }: { from: [number, number, number]; bobber: RefObject<THREE.Mesh | null> }) {
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from), new THREE.Vector3(...from)]);
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#f4f4f4' }));
  }, [from]);
  useFrame(() => {
    const b = bobber.current;
    if (!b) return;
    const pos = line.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(1, b.position.x, b.position.y + 0.06, b.position.z);
    pos.needsUpdate = true;
  });
  return <primitive object={line} />;
}

/** kite string from the flyer's raised hand up to the kite */
function KiteString({ kite, flyer }: { kite: RefObject<THREE.Group | null>; flyer: () => THREE.Group | null }) {
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#ffffff' }));
  }, []);
  useFrame(() => {
    const k = kite.current;
    const f = flyer();
    if (!k || !f) return;
    const pos = line.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, f.position.x, f.position.y + 1.2 * f.scale.y, f.position.z);
    pos.setXYZ(1, k.position.x, k.position.y - 0.4, k.position.z);
    pos.needsUpdate = true;
  });
  return <primitive object={line} />;
}
