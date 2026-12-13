/**
 * Taman Seluncur (the Slide Park) in Candy Village: a striped candy tower with a lift and a deck on
 * top, and three long slides down from it, each one winding through its own part of the park and
 * ending with a splash in its own little soda pool. Every slide mixes open chutes (you see the sky)
 * with closed tubes (see-through candy glass): the Rainbow Spiral corkscrews round a pole, the
 * Chocolate Tunnel zigzags almost all the way inside a tube, and the Candy Dragon, the longest,
 * drops, dives into a tube, rolls over bumpy waves and spirals down to the pool.
 */
import * as THREE from 'three';

export const SLIDE_PARK = { x: 68, z: 2, r: 26 };
/** the cream path from the village's east path to the park */
export const SLIDE_PATH: [number, number][] = [
  [21.5, 4.6],
  [28, -3.5],
  [37, -6.5],
  [45, -3.5],
];
/** the tower: core radius, the deck round it and the height of the deck floor */
export const SLIDE_TOWER = { x: 68, z: 2, r: 2.4, deck: 4.4, top: 10.5 };
/** the lift on the tower's west side (from the path) */
export const SLIDE_LIFT = { x: SLIDE_TOWER.x - SLIDE_TOWER.deck - 0.9, z: SLIDE_TOWER.z };

export type SlideId = 'spiral' | 'tunnel' | 'dragon';
export interface SlideDef {
  id: SlideId;
  /** the chute's colours: main, stripe */
  color: string;
  stripe: string;
  /** the centre line (x, y, z) from the mouth on the deck to the end over the pool */
  pts: [number, number, number][];
  /** which parts are closed tubes (fractions of the length) */
  tubes: [number, number][];
  pool: { x: number; z: number; r: number };
}

const T = SLIDE_TOWER;
const Y0 = T.top + 0.45;
/** points round a helix (centre cx, cz, radius r) from angle a0 turning `turns` times (sign = direction), y from y0 to y1 */
function helix(cx: number, cz: number, r: number, a0: number, turns: number, y0: number, y1: number, n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const a = a0 + f * turns * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, y0 + (y1 - y0) * f, cz + Math.sin(a) * r]);
  }
  return out;
}

export const SLIDES: SlideDef[] = [
  {
    // north: out over the edge, then two turns round the spiral pole and a splash to the north
    id: 'spiral',
    color: '#ff6fae',
    stripe: '#fff3fa',
    pts: [
      [T.x, Y0, T.z - T.deck + 0.4],
      [T.x, Y0 - 0.5, T.z - T.deck - 1.6],
      [T.x - 2.6, Y0 - 1.3, T.z - 9],
      // twice round the spiral pole at (68, -14)
      ...helix(T.x, T.z - 16, 5.2, Math.PI - 0.5, 2.15, Y0 - 2.4, 2.4, 26),
      [T.x - 2.2, 1.4, T.z - 22.5],
      [T.x - 0.8, 0.85, T.z - 25.6],
    ],
    tubes: [
      [0.3, 0.52],
      [0.72, 0.9],
    ],
    pool: { x: T.x + 0.2, z: T.z - 28.2, r: 4 },
  },
  {
    // south: a long zigzag down the hillside, nearly all of it inside a chocolate-glass tube
    id: 'tunnel',
    color: '#9a5a3a',
    stripe: '#ffe2b8',
    pts: [
      [T.x, Y0, T.z + T.deck - 0.4],
      [T.x, Y0 - 0.6, T.z + T.deck + 1.8],
      [T.x + 2.5, Y0 - 1.8, T.z + 9],
      [T.x + 10, Y0 - 3, T.z + 11.5],
      [T.x + 13, Y0 - 3.7, T.z + 14.5],
      [T.x + 9, Y0 - 4.6, T.z + 17],
      [T.x - 2, Y0 - 5.8, T.z + 16],
      [T.x - 9, Y0 - 6.8, T.z + 17],
      [T.x - 11.5, Y0 - 7.4, T.z + 20],
      [T.x - 8, Y0 - 8.1, T.z + 23],
      [T.x + 1, Y0 - 8.8, T.z + 23.5],
      [T.x + 5, 1.0, T.z + 26.5],
      [T.x + 6.2, 0.8, T.z + 29.5],
    ],
    tubes: [[0.12, 0.9]],
    pool: { x: T.x + 7, z: T.z + 32.4, r: 4 },
  },
  {
    // east, the longest: a steep drop, a tube, bumpy waves, another tube and a last spiral to the pool
    id: 'dragon',
    color: '#4aa8ff',
    stripe: '#ffd23f',
    pts: [
      [T.x + T.deck - 0.4, Y0, T.z],
      [T.x + T.deck + 1.8, Y0 - 0.5, T.z],
      [T.x + 9.5, Y0 - 2.6, T.z - 0.5],
      [T.x + 14, Y0 - 3.4, T.z - 4],
      [T.x + 18.5, Y0 - 3.9, T.z - 9.5],
      [T.x + 23, Y0 - 4.4, T.z - 7],
      // bumpy waves running back north to south along the east side
      [T.x + 24.5, Y0 - 4.9, T.z - 2.5],
      [T.x + 24.8, Y0 - 4.5, T.z + 0.5],
      [T.x + 24.8, Y0 - 5.6, T.z + 3.5],
      [T.x + 24.6, Y0 - 5.3, T.z + 6.5],
      [T.x + 24, Y0 - 6.3, T.z + 9.5],
      [T.x + 21.5, Y0 - 6.7, T.z + 12.5],
      // the last spiral, round a pole at (86, 11)
      ...helix(T.x + 18, T.z + 9, 3.6, Math.PI / 2 + 0.2, 0.85, Y0 - 7.0, 1.7, 12),
      [T.x + 17.6, 1.2, T.z + 15.6],
      [T.x + 15.8, 0.85, T.z + 17.2],
    ],
    tubes: [
      [0.2, 0.36],
      [0.62, 0.76],
    ],
    pool: { x: T.x + 13.8, z: T.z + 19.8, r: 3.4 },
  },
];

/** radius of the chute (the rider sits on the inside of it) */
export const CHUTE_R = 0.85;

export interface SlidePath {
  def: SlideDef;
  curve: THREE.CatmullRomCurve3;
  len: number;
  /** samples every ~0.25 m: point, tangent, side (to the right) and up (the chute's normal) */
  samples: { p: THREE.Vector3; t: THREE.Vector3; side: THREE.Vector3; up: THREE.Vector3; turn: number }[];
}

const UP = new THREE.Vector3(0, 1, 0);
export function buildSlide(def: SlideDef): SlidePath {
  const curve = new THREE.CatmullRomCurve3(
    def.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    'centripetal',
  );
  const len = curve.getLength();
  const n = Math.ceil(len / 0.25);
  const samples: SlidePath['samples'] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    const side = new THREE.Vector3().crossVectors(t, UP).normalize();
    const up = new THREE.Vector3().crossVectors(side, t).normalize();
    samples.push({ p, t, side, up, turn: 0 });
  }
  // how hard the chute turns (radians per metre, + = to the right): it pushes the rider up the outer wall
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 2)].t;
    const b = samples[Math.min(samples.length - 1, i + 2)].t;
    const ds = (Math.min(samples.length - 1, i + 2) - Math.max(0, i - 2)) * (len / n);
    const cross = a.x * b.z - a.z * b.x;
    const ang = Math.atan2(cross, a.x * b.x + a.z * b.z);
    samples[i].turn = -ang / Math.max(ds, 1e-3);
  }
  return { def, curve, len, samples };
}

export const isTube = (def: SlideDef, f: number) => def.tubes.some(([a, b]) => f >= a && f <= b);
/** the sample nearest distance s along a slide */
export function slideSample(path: SlidePath, s: number) {
  const i = Math.max(0, Math.min(path.samples.length - 1, Math.round((s / path.len) * (path.samples.length - 1))));
  return path.samples[i];
}

export const SLIDE_PATHS = SLIDES.map(buildSlide);
/** the candy-cane posts holding the chutes up (one every few metres where the chute is high enough), and the spiral poles */
export const SLIDE_POSTS: { x: number; z: number; top: number }[] = (() => {
  const out: { x: number; z: number; top: number }[] = [];
  for (const path of SLIDE_PATHS) {
    for (let s = 3.2; s < path.len - 2; s += 4.2) {
      const a = slideSample(path, s);
      if (a.p.y < 1.7) continue;
      if (Math.hypot(a.p.x - SLIDE_TOWER.x, a.p.z - SLIDE_TOWER.z) < SLIDE_TOWER.deck + 1) continue;
      // keep clear of the other chutes passing underneath
      const x = a.p.x;
      const z = a.p.z;
      const top = a.p.y - CHUTE_R - 0.05;
      const blocked = SLIDE_PATHS.some((o) => o.samples.some((q) => q.p.y < top - 0.4 && Math.hypot(q.p.x - x, q.p.z - z) < CHUTE_R + 0.35));
      if (!blocked) out.push({ x, z, top });
    }
  }
  return out;
})();
export const SLIDE_POLES = [
  { x: SLIDE_TOWER.x, z: SLIDE_TOWER.z - 16, top: SLIDE_TOWER.top - 1, r: 0.55 },
  { x: SLIDE_TOWER.x + 18, z: SLIDE_TOWER.z + 9, top: 5.2, r: 0.45 },
];
