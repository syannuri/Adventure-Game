/**
 * A storybook pony built from soft primitives, with real horse anatomy underneath the cuteness:
 * a rounded barrel, muscled shoulders and haunches, withers and croup, a thick arched neck with a
 * crest, a long face with round jowls, a soft muzzle with flared nostrils, lips and a little smile,
 * big friendly eyes with lids and lashes, and four jointed legs (forearm / gaskin, knee / hock,
 * cannon, fetlock, pastern, hoof with a coronet and a shoe underneath).
 *
 * The mane is a crest of hanging strands, the forelock falls over the brow and the tail is a dock
 * plus fanned strands down its length. Full tack: saddle with seat, pommel, cantle and side flaps,
 * numbered saddle cloth, girth with buckles, stirrups, a breastplate, a bridle (browband, cheek
 * pieces, noseband, throatlatch, bit rings) and reins that are rebuilt every frame from the bit to
 * the rider's hands, so they follow the head however it moves.
 *
 * Kilau, Anet's own horse, is a unicorn: pearly white coat with a soft shimmer, a spiral golden
 * horn with a glowing tip, a pastel rainbow mane and tail, a flower crown, fluffy white feathering
 * above golden hooves, a star on each flank, hearts on the saddle and breastplate and a bow in her
 * tail.
 *
 * Sizes are pony-sized for Anet: the saddle sits at about 1.25 m. +z is forward.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { handsActive, heroHands } from '../../../../systems/heroHands';

export interface HorseLook {
  coat: string;
  /** muzzle / socks */
  light: string;
  /** mane and tail: one colour or a list (a rainbow) */
  mane: string | string[];
  hoof: string;
  /** saddle cloth (the jockey's silks colour) */
  cloth: string;
  saddle: string;
  /** number on the saddle cloth */
  num: number;
  unicorn?: boolean;
  /** white blaze down the face */
  blaze?: boolean;
  /** white socks on the legs */
  socks?: boolean;
  /** dapples on the coat */
  dapple?: string;
  /** ribbon colour (the tail bow and the braid bows) */
  ribbon?: string;
  /** the mane done up in little button braids */
  braid?: boolean;
}

export interface HorseRig {
  root: THREE.Group;
  /** body and legs together (she lies down and rolls over with this) */
  whole: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  /** the chin and lower lip (opens to neigh, chews) */
  jaw: THREE.Group;
  tail: THREE.Group[];
  /** upper leg group, lower leg group: front left, front right, hind left, hind right */
  legs: { up: THREE.Group; low: THREE.Group }[];
  ears: THREE.Group[];
  /** iris + pupil + shine groups (squashed to blink) */
  eyes: THREE.Object3D[];
  horn: THREE.Mesh | null;
  /** hanging mane strands (they sway and fly back at speed) */
  mane: THREE.Group[];
  /** the two bit rings, and the reins rope that runs between them through the rider's hands */
  bits: THREE.Object3D[];
  reins: Rope | null;
  /** who holds the reins: the player (her real hands), a jockey, or nobody (they lie on the withers) */
  rider: Rider;
}

export type Rider = 'hero' | 'jockey' | 'none';

/** where the rider sits (on top of the saddle), in the horse's own space */
export const SADDLE = new THREE.Vector3(0, 1.34, -0.06);
/** the height of the withers (for the crowd / camera) */
export const HORSE_H = 1.2;
/** where the rider's hands hold the reins, in the body's space (or where they lie on the withers) */
const HANDS_RIDDEN = new THREE.Vector3(0, 1.47, 0.2);
const HANDS_FREE = new THREE.Vector3(0, 1.41, 0.3);

const GEO = {
  ball: new THREE.SphereGeometry(1, 18, 14),
  low: new THREE.SphereGeometry(1, 10, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  taper: new THREE.CylinderGeometry(0.75, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 14),
  torus: new THREE.TorusGeometry(1, 0.18, 8, 20),
  /** a thin ring for leather straps (bridle, girth) */
  strapRing: new THREE.TorusGeometry(1, 0.05, 6, 28),
  box: new THREE.BoxGeometry(1, 1, 1),
  /** a lower half ring, for the little smile */
  smile: new THREE.TorusGeometry(1, 0.16, 6, 14, Math.PI).rotateZ(Math.PI),
  /** a horseshoe lying flat, open at the back */
  shoe: new THREE.TorusGeometry(1, 0.24, 6, 16, Math.PI * 1.45).rotateZ(Math.PI * 0.775).rotateX(-Math.PI / 2),
  /** a hanging strand of hair: a long drop, thick at the root and pointed at the tip */
  strand: (() => {
    const pts: THREE.Vector2[] = [];
    for (let i = 10; i >= 0; i--) {
      const k = i / 10;
      pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(Math.PI * Math.pow(k, 0.7)) * (1 - k * 0.55)), -k));
    }
    return new THREE.LatheGeometry(pts, 10);
  })(),
  horn: (() => {
    // a spiral horn: a cone whose surface twists in ridges
    const g = new THREE.ConeGeometry(1, 1, 24, 18, false);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + Math.sin(a * 2 + y * 22) * 0.12 * (0.5 - y);
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    g.computeVertexNormals();
    return g;
  })(),
};

// ------------------------------------------------------------------ the smooth body (a lofted skin)

/**
 * A profile key along an axis: position, half width, and the low / high extent of the section
 * (y for the body, which runs along z; z back / front for the neck, which runs along its own y).
 */
type Key = readonly [number, number, number, number];
/** body sections along z (tail to chest): z, half width, belly line, top line */
const BODY: Key[] = [
  [-0.87, 0.04, 1.02, 1.14],
  [-0.82, 0.2, 0.84, 1.3],
  [-0.67, 0.33, 0.73, 1.4],
  [-0.47, 0.37, 0.7, 1.42],
  [-0.25, 0.36, 0.665, 1.375],
  [0.0, 0.36, 0.64, 1.35],
  [0.2, 0.355, 0.655, 1.37],
  [0.35, 0.35, 0.68, 1.415],
  [0.5, 0.34, 0.72, 1.385],
  [0.65, 0.29, 0.775, 1.3],
  [0.76, 0.18, 0.86, 1.18],
  [0.82, 0.04, 0.98, 1.06],
];
/** neck sections along the neck's own y (into the body .. under the head): y, half width, back, front */
const NECK: Key[] = [
  [-0.24, 0.2, -0.29, 0.2],
  [-0.05, 0.195, -0.28, 0.215],
  [0.12, 0.17, -0.25, 0.2],
  [0.28, 0.145, -0.215, 0.17],
  [0.42, 0.125, -0.19, 0.145],
  [0.54, 0.11, -0.16, 0.12],
  [0.65, 0.04, -0.07, 0.04],
];
/** how square the sections are (1 = an ellipse, lower = fuller shoulders) */
const SQ = 0.86;
const se = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), SQ);

/** the section at `c`: a smooth (cubic Hermite) blend of the keys either side */
function profile(keys: Key[], c: number): [number, number, number] {
  const n = keys.length;
  if (c <= keys[0][0]) return [keys[0][1], keys[0][2], keys[0][3]];
  if (c >= keys[n - 1][0]) return [keys[n - 1][1], keys[n - 1][2], keys[n - 1][3]];
  let i = 0;
  while (keys[i + 1][0] < c) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b[0] - a[0];
  const u = (c - a[0]) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const out: [number, number, number] = [0, 0, 0];
  for (let k = 1; k <= 3; k++) {
    const slope = (j: number) => {
      const p = keys[Math.max(0, j - 1)];
      const q = keys[Math.min(n - 1, j + 1)];
      return (q[k] - p[k]) / (q[0] - p[0]);
    };
    const ma = slope(i) * h;
    const mb = slope(i + 1) * h;
    out[k - 1] = (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * b[k] + (u3 - u2) * mb;
  }
  return out;
}

/** a point on the skin: along the axis at `c`, round the section at angle `a`, pushed out by `d` */
function skinAt(keys: Key[], axis: 'z' | 'y', c: number, a: number, d: number, out: THREE.Vector3) {
  const [rx, lo, hi] = profile(keys, c);
  const mid = (lo + hi) / 2;
  const r2 = (hi - lo) / 2;
  const x = (rx + d) * se(Math.cos(a));
  const w = mid + (r2 + d) * se(Math.sin(a));
  return axis === 'z' ? out.set(x, w, c) : out.set(x, c, w);
}

/**
 * Loft a skin through the keys: rings round the axis, from `c0` to `c1` and from angle `a0` to
 * `a1`. A whole ring closes on itself and gets rounded end caps; a part ring is an open patch (the
 * saddle cloth) with UVs from `uv`.
 */
function loft(keys: Key[], axis: 'z' | 'y', o: { c0?: number; c1?: number; a0?: number; a1?: number; d?: number; along?: number; around?: number; uv?: (u: number, v: number) => [number, number] } = {}) {
  const c0 = o.c0 ?? keys[0][0];
  const c1 = o.c1 ?? keys[keys.length - 1][0];
  const a0 = o.a0 ?? 0;
  const a1 = o.a1 ?? Math.PI * 2;
  const whole = o.a0 === undefined;
  const along = o.along ?? 48;
  const around = o.around ?? 36;
  const ring = whole ? around : around + 1;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const u = i / along;
    // denser towards the rounded ends
    const c = whole ? c0 + (c1 - c0) * (0.5 - 0.5 * Math.cos(Math.PI * u)) : c0 + (c1 - c0) * u;
    for (let j = 0; j < ring; j++) {
      const v = j / around;
      skinAt(keys, axis, c, a0 + (a1 - a0) * v, o.d ?? 0, p);
      pos.push(p.x, p.y, p.z);
      const t = o.uv ? o.uv(u, v) : [v, u];
      uvs.push(t[0], t[1]);
    }
  }
  for (let i = 0; i < along; i++)
    for (let j = 0; j < (whole ? around : around); j++) {
      const a = i * ring + j;
      const b = (i + 1) * ring + j;
      const c = i * ring + ((j + 1) % ring);
      const e = (i + 1) * ring + ((j + 1) % ring);
      idx.push(a, b, c, c, b, e);
    }
  if (whole) {
    // close each end with a fan round a point just past the last ring
    for (const [i, c] of [
      [0, c0 - 0.012],
      [along, c1 + 0.012],
    ] as const) {
      const [, lo, hi] = profile(keys, c);
      const k = pos.length / 3;
      if (axis === 'z') pos.push(0, (lo + hi) / 2, c);
      else pos.push(0, c, (lo + hi) / 2);
      uvs.push(0.5, i ? 1 : 0);
      for (let j = 0; j < around; j++) {
        const a = i * ring + j;
        const b = i * ring + ((j + 1) % ring);
        if (i) idx.push(a, k, b);
        else idx.push(a, b, k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure the faces look outwards: compare a normal half-way along with its section's centre
  const n = g.attributes.normal as THREE.BufferAttribute;
  const k = Math.floor(along / 2) * ring + Math.floor(ring / 4);
  const [, lo, hi] = profile(keys, (c0 + c1) / 2);
  const out = axis === 'z' ? pos[k * 3 + 1] - (lo + hi) / 2 : pos[k * 3 + 2] - (lo + hi) / 2;
  const radial = new THREE.Vector3(pos[k * 3], axis === 'z' ? out : 0, axis === 'z' ? 0 : out);
  if (radial.dot(new THREE.Vector3().fromBufferAttribute(n, k)) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** is a point (in the body's space) inside the barrel? */
function insideBody(x: number, y: number, z: number) {
  if (z < BODY[0][0] || z > BODY[BODY.length - 1][0]) return false;
  const [rx, lo, hi] = profile(BODY, z);
  const e = 2 / SQ;
  return Math.pow(Math.abs(x) / rx, e) + Math.pow(Math.abs(y - (lo + hi) / 2) / ((hi - lo) / 2), e) <= 1;
}
/** where a ray from inside the barrel leaves its skin (+ `d`) */
function hitBody(from: THREE.Vector3, dir: THREE.Vector3, d = 0) {
  let a = 0;
  let b = 1.2;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (insideBody(from.x + dir.x * m, from.y + dir.y * m, from.z + dir.z * m)) a = m;
    else b = m;
  }
  return from.clone().addScaledVector(dir, a + d);
}
/** a point on the barrel's skin (body space): along it at `z`, round it at angle `a` (0 = her left side, PI/2 = the top), pushed out by `d` */
export function skinPoint(z: number, a: number, d: number, out = new THREE.Vector3()) {
  return skinAt(BODY, 'z', z, a, d, out);
}
/** half the body's width at a height and a place along it */
export function bodyHalfWidth(y: number, z: number) {
  const [rx, lo, hi] = profile(BODY, z);
  const k = Math.min(1, Math.abs(y - (lo + hi) / 2) / ((hi - lo) / 2));
  return rx * Math.pow(1 - Math.pow(k, 2 / SQ), SQ / 2);
}
/** a strap (girth, breastplate) laid on the skin through these points */
function strap(pts: THREE.Vector3[], closed: boolean, r = 0.013) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), closed ? 64 : 48, r, 5, closed);
}

const SKIN = {
  body: loft(BODY, 'z', { along: 56, around: 40 }),
  neck: loft(NECK, 'y', { along: 32, around: 32 }),
  /** a thin pad of saddle cloth over the back, under the saddle */
  clothTop: loft(BODY, 'z', { c0: -0.27, c1: 0.17, a0: 1.15, a1: Math.PI - 1.15, d: 0.012, along: 8, around: 8 }),
  /** the numbered saddle cloth hugging each side (UVs so the number reads from that side) */
  cloth: [1, -1].map((sx) =>
    loft(BODY, 'z', {
      c0: -0.27,
      c1: 0.17,
      a0: sx > 0 ? -0.42 : Math.PI - 1.2,
      a1: sx > 0 ? 1.2 : Math.PI + 0.42,
      d: 0.012,
      along: 14,
      around: 16,
      uv: (u, v) => (sx > 0 ? [1 - u, v] : [u, 1 - v]),
    }),
  ),
  girth: strap(
    Array.from({ length: 24 }, (_, i) => hitBody(new THREE.Vector3(0, 1.0, 0.08), new THREE.Vector3(Math.cos((i / 24) * Math.PI * 2), Math.sin((i / 24) * Math.PI * 2), 0), 0.016)),
    true,
  ),
  /** the breastplate: from the girth along one side, round the chest and back along the other */
  breast: strap(
    Array.from({ length: 31 }, (_, i) => {
      const a = -Math.PI / 2 + (i / 30) * Math.PI;
      return hitBody(new THREE.Vector3(0, 1.02, 0.1), new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 0.016);
    }),
    false,
  ),
  breastFront: hitBody(new THREE.Vector3(0, 1.02, 0.1), new THREE.Vector3(0, 0, 1), 0.02),
};
/** the neck's back line (the crest, where the mane grows) at a height up the neck */
const crestZ = (y: number) => profile(NECK, y)[1];

const cache = new Map<string, THREE.Material>();
function mat(color: string, o: { rough?: number; metal?: number; emissive?: number; pearl?: boolean; side?: THREE.Side } = {}) {
  const key = `${color}|${o.rough ?? 0.6}|${o.metal ?? 0}|${o.emissive ?? 0}|${o.pearl ? 1 : 0}|${o.side ?? 0}`;
  let m = cache.get(key);
  if (!m) {
    m = o.pearl
      ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, sheen: 1, sheenColor: new THREE.Color('#ffd6f5'), sheenRoughness: 0.4, iridescence: 0.55, iridescenceIOR: 1.4, clearcoat: 0.35, clearcoatRoughness: 0.4 })
      : new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, emissive: o.emissive ? color : '#000000', emissiveIntensity: o.emissive ?? 0, side: o.side ?? THREE.FrontSide });
    cache.set(key, m);
  }
  return m;
}

function numberTexture(n: number, bg: string, gold: boolean) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 96);
  const edge = gold ? '#ffd23f' : '#ffffff';
  // a scalloped hem along the bottom and a piped border
  g.fillStyle = edge;
  for (let x = 4; x < 128; x += 12) {
    g.beginPath();
    g.arc(x, 90, 6, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = edge;
  g.lineWidth = 5;
  g.strokeRect(8, 6, 112, 76);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 45, 27, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2a2238';
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 47);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A flat leather strap whose centre line is rewritten every frame (the reins): rings of `R`
 * vertices round `N` points along a curve, normals recomputed after each update.
 */
export class Rope {
  readonly geo: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  private static t = new THREE.Vector3();
  private static n = new THREE.Vector3();
  private static b = new THREE.Vector3();
  private static p = new THREE.Vector3();
  private static ref = new THREE.Vector3(0, 1, 0);
  constructor(
    readonly N: number,
    readonly R: number,
    readonly radius: number,
  ) {
    this.pos = new Float32Array(N * R * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++)
      for (let j = 0; j < R; j++) {
        const a = i * R + j;
        const b = i * R + ((j + 1) % R);
        idx.push(a, a + R, b, b, a + R, b + R);
      }
    this.geo.setIndex(idx);
    for (let i = 0; i < N; i++)
      for (let j = 0; j < R; j++) {
        const k = (i * R + j) * 3;
        const a = (j / R) * Math.PI * 2;
        this.pos[k] = Math.cos(a) * radius;
        this.pos[k + 1] = i * 0.01;
        this.pos[k + 2] = Math.sin(a) * radius;
      }
    this.geo.computeVertexNormals();
  }
  update(curve: THREE.Curve<THREE.Vector3>) {
    const { N, R, radius, pos } = this;
    const { t, n, b, p, ref } = Rope;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t);
      n.crossVectors(t, ref);
      if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
      n.normalize();
      b.crossVectors(n, t).normalize();
      for (let j = 0; j < R; j++) {
        const a = (j / R) * Math.PI * 2;
        const c = Math.cos(a) * radius;
        const s = Math.sin(a) * radius * 0.55;
        const k = (i * R + j) * 3;
        pos[k] = p.x + n.x * c + b.x * s;
        pos[k + 1] = p.y + n.y * c + b.y * s;
        pos[k + 2] = p.z + n.z * c + b.z * s;
      }
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

type Mats = ReturnType<typeof makeMats>;

function makeMats(look: HorseLook) {
  const manes = (Array.isArray(look.mane) ? look.mane : [look.mane]).map((c) => mat(c, { rough: 0.75 }));
  const u = !!look.unicorn;
  return {
    coat: u ? mat(look.coat, { pearl: true }) : mat(look.coat, { rough: 0.55 }),
    light: mat(look.light, { rough: 0.7 }),
    hoof: mat(look.hoof, { rough: 0.35, metal: u ? 0.6 : 0 }),
    manes,
    saddle: mat(look.saddle, { rough: 0.5 }),
    saddleDark: mat('#' + new THREE.Color(look.saddle).multiplyScalar(0.72).getHexString(), { rough: 0.5 }),
    trim: mat(u ? '#ffd23f' : '#3a2a20', { rough: 0.4, metal: u ? 0.5 : 0 }),
    cloth: new THREE.MeshStandardMaterial({ map: numberTexture(look.num, look.cloth, u), roughness: 0.8, side: THREE.DoubleSide }),
    clothPlain: mat(look.cloth, { rough: 0.8 }),
    strap: mat(u ? '#ff6fae' : '#5a3a28', { rough: 0.55 }),
    metal: mat(u ? '#ffd76a' : '#e8e8f0', { rough: 0.25, metal: 0.8 }),
    shoe: mat('#c8ccd6', { rough: 0.3, metal: 0.85 }),
    eyeW: mat('#ffffff', { rough: 0.3 }),
    eye: mat('#1a1210', { rough: 0.15 }),
    iris: mat(u ? '#7a4ad8' : '#6a3a1c', { rough: 0.2 }),
    shine: mat('#ffffff', { emissive: 0.6 }),
    lash: mat('#2a1c18', { rough: 0.6 }),
    nose: mat('#3a2a2a', { rough: 0.6 }),
    mouth: mat(u ? '#d9668f' : '#4a3030', { rough: 0.6 }),
    innerEar: mat(u ? '#ffc4dd' : look.light, { rough: 0.8 }),
    cheek: mat('#ffaac4', { rough: 0.8 }),
    horn: mat('#ffd76a', { rough: 0.25, metal: 0.55, emissive: 0.25 }),
    hornTip: mat('#fff6c8', { emissive: 1.2 }),
    star: mat('#ffd23f', { emissive: 0.5 }),
    heart: mat('#ff6fae', { rough: 0.4, emissive: 0.2 }),
    ribbon: mat(look.ribbon ?? '#ff6fae', { rough: 0.4, emissive: 0.15 }),
    gem: mat('#8fd6ff', { rough: 0.1, metal: 0.3, emissive: 0.4 }),
    petals: ['#ff8fc8', '#ffffff', '#c9a7ff', '#8fd6ff'].map((c) => mat(c, { rough: 0.6 })),
    leaf: mat('#6fcf7f', { rough: 0.7 }),
    dapple: look.dapple ? mat(look.dapple, { rough: 0.6 }) : null,
    reins: mat(u ? '#ff6fae' : '#4a2e1e', { rough: 0.55, side: THREE.DoubleSide }),
  };
}

/** one leg: forearm / gaskin from the shoulder or hip, knee / hock, cannon, fetlock, pastern, hoof and shoe */
function Leg({ x, z, front, m, look, onRig }: { x: number; z: number; front: boolean; m: Mats; look: HorseLook; onRig: (up: THREE.Group, low: THREE.Group) => void }) {
  const up = useRef<THREE.Group>(null!);
  const low = useRef<THREE.Group>(null!);
  useEffect(() => onRig(up.current, low.current), [onRig]);
  const white = look.unicorn || look.socks;
  const shin = look.socks ? m.light : m.coat;
  return (
    <group ref={up} position={[x, 0.96, z]}>
      {front ? (
        <>
          {/* forearm: thick at the top, the point of the elbow behind */}
          <mesh geometry={GEO.ball} material={m.coat} position={[0, -0.15, 0.015]} scale={[0.115, 0.26, 0.14]} castShadow />
          <mesh geometry={GEO.low} material={m.coat} position={[0, -0.03, -0.075]} scale={[0.08, 0.08, 0.07]} />
        </>
      ) : (
        <>
          {/* gaskin: the big second thigh, curving back to the hock */}
          <mesh geometry={GEO.ball} material={m.coat} position={[0, -0.15, -0.04]} scale={[0.12, 0.29, 0.17]} castShadow />
          <mesh geometry={GEO.low} material={m.coat} position={[0, -0.32, -0.05]} rotation-x={0.25} scale={[0.075, 0.13, 0.085]} />
        </>
      )}
      <group ref={low} position={[0, -0.42, 0]}>
        {/* knee (front) or hock with its point behind (hind) */}
        <mesh geometry={GEO.low} material={m.coat} scale={[0.07, 0.075, 0.078]} />
        {!front && <mesh geometry={GEO.low} material={m.coat} position={[0, 0.03, -0.065]} scale={[0.04, 0.05, 0.045]} />}
        {/* cannon bone and the tendon behind it */}
        <mesh geometry={GEO.taper} material={shin} position={[0, -0.18, 0]} scale={[0.058, 0.34, 0.064]} castShadow />
        <mesh geometry={GEO.cyl} material={shin} position={[0, -0.19, -0.035]} scale={[0.035, 0.3, 0.03]} />
        {/* fetlock joint */}
        <mesh geometry={GEO.low} material={white ? m.light : m.coat} position={[0, -0.36, -0.01]} scale={[0.07, 0.065, 0.08]} />
        {/* fluffy feathering round the fetlock (Kilau) */}
        {look.unicorn &&
          [0, 1, 2, 3, 4].map((i) => {
            const a = (i / 5) * Math.PI * 2 + 0.3;
            return <mesh key={i} geometry={GEO.low} material={m.light} position={[Math.cos(a) * 0.055, -0.39, Math.sin(a) * 0.055 - 0.015]} scale={[0.045, 0.055, 0.045]} />;
          })}
        {/* pastern, angled forward */}
        <mesh geometry={GEO.cyl} material={white ? m.light : m.coat} position={[0, -0.41, 0.012]} rotation-x={0.35} scale={[0.05, 0.07, 0.054]} />
        {/* coronet band, hoof, and the shoe underneath (you see it when the hoof lifts) */}
        <mesh geometry={GEO.torus} material={look.unicorn ? m.star : m.light} position={[0, -0.44, 0.015]} rotation-x={Math.PI / 2} scale={[0.064, 0.07, 0.05]} />
        <mesh geometry={GEO.taper} material={m.hoof} position={[0, -0.47, 0.018]} scale={[0.075, 0.075, 0.088]} castShadow />
        <mesh geometry={GEO.shoe} material={m.shoe} position={[0, -0.508, 0.018]} scale={[0.066, 0.06, 0.076]} />
      </group>
    </group>
  );
}

/** a little five-petal flower (Kilau's crown) */
function Flower({ p, s, petal, m }: { p: number[]; s: number; petal: THREE.Material; m: Mats }) {
  return (
    <group position={[p[0], p[1], p[2]]} scale={s}>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        return <mesh key={i} geometry={GEO.low} material={petal} position={[Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0]} scale={[0.5, 0.5, 0.25]} />;
      })}
      <mesh geometry={GEO.low} material={m.star} scale={[0.42, 0.42, 0.35]} position-z={0.12} />
    </group>
  );
}

/** a little heart made of two balls and a cone */
function Heart({ m }: { m: Mats }) {
  return (
    <>
      {[-1, 1].map((sx) => (
        <mesh key={sx} geometry={GEO.low} material={m.heart} position={[sx * 0.025, 0.02, 0]} scale={[0.035, 0.035, 0.02]} />
      ))}
      <mesh geometry={GEO.cone} material={m.heart} position={[0, -0.025, 0]} rotation-z={Math.PI} scale={[0.05, 0.06, 0.02]} />
    </>
  );
}

export function HorseModel({ look, onRig }: { look: HorseLook; onRig: (r: HorseRig) => void }) {
  const m = useMemo(() => makeMats(look), [look]);
  const r = useRef({ legs: [] as HorseRig['legs'], tail: [] as THREE.Group[], ears: [] as THREE.Group[], eyes: [] as THREE.Object3D[], mane: [] as THREE.Group[], bits: [] as THREE.Object3D[] });
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const neck = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const jaw = useRef<THREE.Group>(null!);
  const whole = useRef<THREE.Group>(null!);
  const horn = useRef<THREE.Mesh>(null);
  const reins = useMemo(() => new Rope(40, 6, 0.014), []);
  const rigRef = useRef<HorseRig | null>(null);
  useEffect(() => () => reins.geo.dispose(), [reins]);
  const legCb = useMemo(() => [0, 1, 2, 3].map((i) => (up: THREE.Group, low: THREE.Group) => (r.current.legs[i] = { up, low })), []);
  useEffect(() => {
    const rig: HorseRig = { root: root.current, whole: whole.current, jaw: jaw.current, body: body.current, neck: neck.current, head: head.current, tail: r.current.tail, legs: r.current.legs, ears: r.current.ears, eyes: r.current.eyes, horn: horn.current, mane: r.current.mane, bits: r.current.bits, reins, rider: 'jockey' };
    rigRef.current = rig;
    onRig(rig);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mane = (i: number) => m.manes[((i % m.manes.length) + m.manes.length) % m.manes.length];
  const push = (arr: THREE.Object3D[], e: THREE.Object3D | null) => {
    if (e && !arr.includes(e)) arr.push(e);
  };
  const TAIL = 7;
  const MANE = 12;
  return (
    <group ref={root}>
      <group ref={whole}>
      <group ref={body}>
        {/* ---------------------------------------------------------------- the body */}
        {/* one smooth skin from the croup to the chest, the neck grows out of it */}
        <mesh geometry={SKIN.body} material={m.coat} castShadow receiveShadow />
        {m.dapple &&
          [
            [0.36, 1.05, -0.45, 0.07],
            [-0.37, 1.0, -0.36, 0.06],
            [0.33, 0.95, 0.05, 0.05],
            [-0.34, 1.1, 0.12, 0.06],
            [0.33, 1.2, -0.58, 0.05],
            [-0.35, 1.16, -0.6, 0.055],
            [0.37, 0.92, -0.25, 0.045],
            [-0.33, 0.9, -0.12, 0.05],
          ].map(([x, y, z, s], i) => <mesh key={i} geometry={GEO.low} material={m.dapple!} position={[Math.sign(x) * (bodyHalfWidth(y, z) - 0.008), y, z]} scale={[0.02, s, s]} />)}
        {look.unicorn &&
          // a golden five-pointed star on each flank
          [1, -1].map((sx) => (
            <group key={sx} position={[sx * (bodyHalfWidth(1.08, -0.5) + 0.006), 1.08, -0.5]} rotation-y={(sx * Math.PI) / 2}>
              {[0, 1, 2, 3, 4].map((i) => {
                const a = (i / 5) * Math.PI * 2;
                return <mesh key={i} geometry={GEO.cone} material={m.star} rotation-z={a} position={[-Math.sin(a) * 0.035, Math.cos(a) * 0.035, 0]} scale={[0.024, 0.05, 0.008]} />;
              })}
              <mesh geometry={GEO.low} material={m.star} scale={[0.03, 0.03, 0.01]} />
            </group>
          ))}

        {/* ---------------------------------------------------------------- the tack */}
        {/* saddle cloth with the number on each side, and its top */}
        {SKIN.cloth.map((geo, i) => (
          <mesh key={i} geometry={geo} material={m.cloth} />
        ))}
        <mesh geometry={SKIN.clothTop} material={m.clothPlain} />
        {/* the saddle: seat, pommel, cantle, trim, side flaps and knee rolls */}
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.34, -0.06]} scale={[0.22, 0.07, 0.25]} castShadow />
        <mesh geometry={GEO.ball} material={m.saddleDark} position={[0, 1.37, -0.07]} scale={[0.15, 0.04, 0.17]} />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.4, 0.13]} scale={[0.12, 0.07, 0.06]} />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.39, -0.25]} scale={[0.17, 0.07, 0.05]} />
        <mesh geometry={GEO.torus} material={m.trim} position={[0, 1.36, -0.06]} rotation-x={Math.PI / 2} scale={[0.22, 0.25, 0.2]} />
        {[1, -1].map((sx) => (
          <group key={sx}>
            <mesh geometry={GEO.ball} material={m.saddle} position={[sx * (bodyHalfWidth(1.29, -0.05) + 0.02), 1.29, -0.05]} rotation-z={sx * 0.6} scale={[0.025, 0.075, 0.15]} />
            <mesh geometry={GEO.ball} material={m.saddleDark} position={[sx * (bodyHalfWidth(1.3, 0.1) + 0.025), 1.3, 0.1]} rotation-z={sx * 0.6} scale={[0.03, 0.06, 0.03]} />
            {/* stirrup leather, the iron and its tread */}
            <group position={[sx * (bodyHalfWidth(1.2, -0.02) + 0.04), 1.2, -0.02]}>
              <mesh geometry={GEO.box} material={m.strap} position={[sx * 0.035, -0.12, 0]} rotation-z={sx * 0.12} scale={[0.008, 0.26, 0.03]} />
              <mesh geometry={GEO.torus} material={m.metal} position={[sx * 0.055, -0.28, 0]} rotation-y={Math.PI / 2} scale={[0.05, 0.045, 0.04]} />
              <mesh geometry={GEO.box} material={m.metal} position={[sx * 0.055, -0.32, 0]} scale={[0.03, 0.012, 0.1]} />
            </group>
            {/* girth buckle */}
            <mesh geometry={GEO.box} material={m.metal} position={[sx * (bodyHalfWidth(1.1, 0.08) + 0.02), 1.1, 0.08]} rotation-z={sx * 0.3} scale={[0.012, 0.05, 0.05]} />
          </group>
        ))}
        {/* girth round the belly */}
        <mesh geometry={SKIN.girth} material={m.strap} />
        {/* breastplate round the chest, joined to the girth, with a medallion in front */}
        <mesh geometry={SKIN.breast} material={m.strap} />
        {look.unicorn ? (
          <group position={SKIN.breastFront}>
            <Heart m={m} />
          </group>
        ) : (
          <mesh geometry={GEO.cyl} material={m.metal} position={SKIN.breastFront} rotation-x={Math.PI / 2} scale={[0.04, 0.012, 0.04]} />
        )}
        {look.unicorn && (
          // a little heart on the back of the saddle
          <group position={[0, 1.43, -0.3]} rotation-x={-0.35}>
            <Heart m={m} />
          </group>
        )}
        {/* the reins: rebuilt every frame from the bit to the rider's hands */}
        <mesh
          geometry={reins.geo}
          material={m.reins}
          frustumCulled={false}
          castShadow
          ref={(o) => {
            // re-laid right before drawing, when the head and Anet's hands have this frame's matrices
            if (o) o.onBeforeRender = () => rigRef.current && layReins(rigRef.current);
          }}
        />

        {/* ---------------------------------------------------------------- neck and head */}
        <group ref={neck} position={[0, 1.16, 0.55]} rotation={[0.62, 0, 0, 'YXZ']}>
          {/* the arched neck: one smooth skin, the crest along the top and the throat underneath */}
          <mesh geometry={SKIN.neck} material={m.coat} castShadow />
          {/* the mane: a ridge of tufts on the crest and long strands falling to one side, or done
              up in a row of little button braids, each tied with a bow */}
          {look.braid &&
            Array.from({ length: 7 }, (_, i) => {
              const y = 0.55 - (i / 6) * 0.6;
              const z = crestZ(y) - 0.015;
              return (
                <group key={i} position={[0, y, z]} rotation-x={-0.3}>
                  <mesh geometry={GEO.ball} material={mane(i)} scale={[0.045, 0.05, 0.05]} castShadow={i % 2 === 0} />
                  <mesh geometry={GEO.ball} material={mane(i + 1)} position={[0, 0.03, -0.03]} scale={[0.035, 0.035, 0.035]} />
                  {[1, -1].map((sx) => (
                    <mesh key={sx} geometry={GEO.cone} material={m.ribbon} position={[sx * 0.035, 0.0, -0.05]} rotation-z={(sx * Math.PI) / 2} scale={[0.022, 0.045, 0.012]} />
                  ))}
                  <mesh geometry={GEO.low} material={m.ribbon} position={[0, 0, -0.05]} scale={0.014} />
                </group>
              );
            })}
          {!look.braid && Array.from({ length: MANE }, (_, i) => {
            const k = i / (MANE - 1);
            const y = 0.58 - k * 0.62;
            const z = crestZ(y) + 0.03 - Math.sin(k * Math.PI) * 0.01;
            return (
              <group key={i} position={[0.02, y, z]}>
                <mesh geometry={GEO.ball} material={mane(i)} scale={[0.05, 0.06, 0.06]} />
                <group ref={(e) => { if (e) r.current.mane[i] = e; }} rotation={[-0.35, 0, 0.9]}>
                  <mesh geometry={GEO.strand} material={mane(i)} scale={[0.045, 0.2 + Math.sin(i * 2.3) * 0.03, 0.035]} castShadow={i % 3 === 0} />
                  <mesh geometry={GEO.strand} material={mane(i + 1)} position={[0, 0, -0.03]} rotation-z={0.15} scale={[0.035, 0.16, 0.03]} />
                </group>
              </group>
            );
          })}
          <group ref={head} position={[0, 0.52, 0.04]} rotation-x={-0.05}>
            {/* skull, round jowls, the long face and the flat of the forehead */}
            <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.05, 0.02]} scale={[0.15, 0.15, 0.17]} castShadow />
            {[1, -1].map((sx) => (
              <mesh key={sx} geometry={GEO.ball} material={m.coat} position={[sx * 0.075, -0.05, 0.02]} scale={[0.085, 0.11, 0.12]} />
            ))}
            <mesh geometry={GEO.ball} material={m.coat} position={[0, -0.01, 0.17]} scale={[0.12, 0.12, 0.2]} castShadow />
            <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.08, 0.13]} scale={[0.1, 0.06, 0.16]} />
            {/* soft muzzle, upper lip, and a jaw with the chin and a little smile (it opens to neigh) */}
            <mesh geometry={GEO.ball} material={m.light} position={[0, -0.05, 0.33]} scale={[0.112, 0.1, 0.1]} />
            <mesh geometry={GEO.ball} material={m.light} position={[0, -0.1, 0.37]} scale={[0.092, 0.05, 0.065]} />
            <mesh geometry={GEO.low} material={m.mouth} position={[0, -0.13, 0.36]} scale={[0.07, 0.03, 0.05]} />
            <group ref={jaw} position={[0, -0.1, 0.22]}>
              <mesh geometry={GEO.ball} material={m.light} position={[0, -0.04, 0.09]} scale={[0.065, 0.04, 0.06]} />
              <mesh geometry={GEO.ball} material={m.light} position={[0, -0.035, 0.15]} scale={[0.07, 0.03, 0.05]} />
              <mesh geometry={GEO.smile} material={m.mouth} position={[0, -0.012, 0.21]} scale={[0.045, 0.02, 0.02]} />
            </group>
            {look.blaze && <mesh geometry={GEO.ball} material={m.light} position={[0, 0.1, 0.16]} scale={[0.045, 0.03, 0.17]} rotation-x={0.12} />}
            {look.unicorn && <mesh geometry={GEO.low} material={m.cheek} position={[0, 0.135, 0.07]} scale={[0.03, 0.012, 0.035]} />}
            {/* flared nostrils */}
            {[1, -1].map((sx) => (
              <group key={sx} position={[sx * 0.05, -0.02, 0.41]} rotation={[0.2, sx * 0.35, sx * 0.4]}>
                <mesh geometry={GEO.low} material={m.light} scale={[0.03, 0.022, 0.02]} />
                <mesh geometry={GEO.low} material={m.nose} position-z={0.01} scale={[0.02, 0.012, 0.012]} />
              </group>
            ))}
            {/* big friendly eyes: white, coloured iris, pupil, two shines, a lid and lashes */}
            {[1, -1].map((sx) => (
              <group key={sx} position={[sx * 0.128, 0.06, 0.1]} rotation-y={sx * 0.5}>
                <mesh geometry={GEO.low} material={m.eyeW} scale={[0.02, 0.055, 0.05]} />
                <group ref={(e) => push(r.current.eyes, e)}>
                  <mesh geometry={GEO.low} material={m.iris} position={[sx * 0.011, -0.004, 0.004]} scale={[0.014, 0.045, 0.04]} />
                  <mesh geometry={GEO.low} material={m.eye} position={[sx * 0.018, -0.006, 0.006]} scale={[0.01, 0.03, 0.026]} />
                  <mesh geometry={GEO.low} material={m.shine} position={[sx * 0.024, 0.016, 0.014]} scale={0.011} />
                  <mesh geometry={GEO.low} material={m.shine} position={[sx * 0.024, -0.02, -0.006]} scale={0.005} />
                </group>
                <mesh geometry={GEO.ball} material={m.coat} position={[sx * 0.004, 0.034, -0.002]} scale={[0.024, 0.026, 0.056]} />
                {(look.unicorn ? [-0.022, 0, 0.022] : [0]).map((dz, j) => (
                  <mesh key={j} geometry={GEO.box} material={m.lash} position={[sx * 0.016, 0.058 - Math.abs(dz) * 0.3, 0.012 + dz]} rotation={[-0.6 + dz * 8, 0, sx * 0.3]} scale={[0.006, 0.006, 0.045]} />
                ))}
                {look.unicorn && <mesh geometry={GEO.low} material={m.cheek} position={[sx * 0.02, -0.075, 0.05]} scale={[0.01, 0.022, 0.035]} />}
              </group>
            ))}
            {/* ears, with a soft inside */}
            {[1, -1].map((sx) => (
              <group key={sx} ref={(e) => push(r.current.ears, e)} position={[sx * 0.075, 0.17, -0.06]} rotation={[-0.25, 0, -sx * 0.25]}>
                <mesh geometry={GEO.cone} material={m.coat} position={[0, 0.06, 0]} scale={[0.045, 0.13, 0.03]} />
                <mesh geometry={GEO.cone} material={m.innerEar} position={[0, 0.055, 0.014]} scale={[0.026, 0.09, 0.012]} />
              </group>
            ))}
            {/* forelock: strands falling over the brow */}
            {[-2, -1, 0, 1, 2].map((i) => (
              <group key={i} position={[i * 0.03, 0.18, 0.02 - Math.abs(i) * 0.01]} rotation={[-1.0 + Math.abs(i) * 0.08, 0, i * 0.25]}>
                <mesh geometry={GEO.strand} material={mane(i + 3)} scale={[0.03, 0.13 - Math.abs(i) * 0.015, 0.022]} />
              </group>
            ))}
            {look.unicorn && (
              <>
                {/* spiral horn on a golden ring, with a glowing tip */}
                <group position={[0, 0.25, 0.11]} rotation-x={0.42}>
                  <mesh ref={horn} geometry={GEO.horn} material={m.horn} position={[0, 0.02, 0]} scale={[0.04, 0.3, 0.04]} castShadow />
                  <mesh geometry={GEO.torus} material={m.star} position={[0, -0.12, 0]} rotation-x={Math.PI / 2} scale={[0.045, 0.045, 0.06]} />
                  <mesh geometry={GEO.low} material={m.hornTip} position={[0, 0.17, 0]} scale={0.014} />
                </group>
                {/* flower crown between the ears */}
                {[
                  [-0.11, 0.17, -0.02, 0],
                  [-0.07, 0.2, 0.06, 1],
                  [0.07, 0.2, 0.06, 2],
                  [0.11, 0.17, -0.02, 3],
                  [0, 0.21, -0.07, 0],
                ].map(([x, y, z, c], i) => (
                  <group key={i}>
                    <Flower p={[x, y, z]} s={0.03} petal={m.petals[c]} m={m} />
                    <mesh geometry={GEO.low} material={m.leaf} position={[x * 1.15, y - 0.012, z - 0.02]} scale={[0.02, 0.008, 0.03]} />
                  </group>
                ))}
              </>
            )}
            {/* bridle: browband (with a gem), noseband, throatlatch, cheek pieces and the bit rings */}
            <mesh geometry={GEO.strapRing} material={m.strap} position={[0, 0.12, 0.06]} rotation-x={Math.PI / 2 + 0.5} scale={[0.152, 0.135, 0.3]} />
            {look.unicorn && <mesh geometry={GEO.low} material={m.gem} position={[0, 0.17, 0.155]} scale={[0.022, 0.022, 0.014]} />}
            <mesh geometry={GEO.strapRing} material={m.strap} position={[0, -0.03, 0.25]} rotation-x={Math.PI / 2 - 0.15} scale={[0.122, 0.132, 0.35]} />
            <mesh geometry={GEO.strapRing} material={m.strap} position={[0, -0.04, -0.03]} rotation-x={Math.PI / 2 + 0.9} scale={[0.158, 0.15, 0.3]} />
            {[1, -1].map((sx) => (
              <group key={sx}>
                <mesh geometry={GEO.box} material={m.strap} position={[sx * 0.135, 0.03, 0.14]} rotation-x={-0.55} scale={[0.008, 0.27, 0.018]} />
                <mesh ref={(e) => push(r.current.bits, e)} geometry={GEO.torus} material={m.metal} position={[sx * 0.1, -0.09, 0.3]} rotation-y={Math.PI / 2} scale={0.026} />
              </group>
            ))}
          </group>
        </group>

        {/* ---------------------------------------------------------------- the tail */}
        <group position={[0, 1.2, -0.76]}>
          <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.02, 0.03]} rotation-x={0.6} scale={[0.07, 0.11, 0.07]} />
          {look.unicorn && (
            // a pink bow at the top of the tail
            <group position={[0, 0.03, -0.04]} rotation-x={0.5}>
              {[1, -1].map((sx) => (
                <mesh key={sx} geometry={GEO.cone} material={m.ribbon} position={[sx * 0.05, 0, 0]} rotation-z={(sx * Math.PI) / 2} scale={[0.04, 0.07, 0.02]} />
              ))}
              {[1, -1].map((sx) => (
                <mesh key={sx} geometry={GEO.box} material={m.ribbon} position={[sx * 0.02, -0.05, -0.005]} rotation-z={sx * 0.25} scale={[0.018, 0.08, 0.006]} />
              ))}
              <mesh geometry={GEO.low} material={m.ribbon} scale={0.022} />
            </group>
          )}
          {(() => {
            let node: React.ReactNode = null;
            for (let i = TAIL - 1; i >= 0; i--) {
              const inner = node;
              const s = 0.08 - i * 0.004 + (i > 3 ? (i - 3) * 0.008 : 0);
              node = (
                <group ref={(e) => { if (e) r.current.tail[i] = e; }} position={[0, i === 0 ? 0 : -0.095, i === 0 ? 0 : -0.02]} rotation-x={i === 0 ? 0.55 : 0.12}>
                  <mesh geometry={GEO.ball} material={mane(i)} position={[0, -0.06, 0]} scale={[s, 0.1, s * 0.9]} castShadow={i % 2 === 0} />
                  {i > 1 &&
                    [1, -1].map((sx) => (
                      <mesh key={sx} geometry={GEO.strand} material={mane(i + (sx > 0 ? 1 : 2))} position={[sx * s * 0.55, 0, -0.01]} rotation-z={sx * (0.12 + i * 0.03)} scale={[s * 0.55, 0.16, s * 0.5]} />
                    ))}
                  {inner}
                </group>
              );
            }
            return node;
          })()}
        </group>
      </group>
      {/* legs: front left, front right, hind left, hind right */}
      <Leg x={0.16} z={0.42} front m={m} look={look} onRig={legCb[0]} />
      <Leg x={-0.16} z={0.42} front m={m} look={look} onRig={legCb[1]} />
      <Leg x={0.17} z={-0.46} front={false} m={m} look={look} onRig={legCb[2]} />
      <Leg x={-0.17} z={-0.46} front={false} m={m} look={look} onRig={legCb[3]} />
      </group>
    </group>
  );
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _hl = new THREE.Vector3();
const _hr = new THREE.Vector3();
const _off = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _pts = Array.from({ length: 9 }, () => new THREE.Vector3());
const _curve = new THREE.CatmullRomCurve3(_pts, false, 'centripetal');

/** a point part-way from a bit ring to a hand, bowed out round the neck and sagging a little */
function along(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3, k: number, sag: number) {
  const sx = Math.sign(from.x) || 1;
  const bow = Math.sin(k * Math.PI);
  out.lerpVectors(from, to, k).add(_off.set(sx * bow * 0.16, -sag * bow, 0));
}

/**
 * Lay the reins: from each bit ring along its side of the neck to the hand on that side, and a
 * loop hanging between the two hands. Run just before the reins are drawn, when every matrix in
 * the scene (the horse's head and Anet's hands) is up to date for this frame.
 */
function layReins(rig: HorseRig) {
  if (!rig.reins || rig.bits.length < 2) return;
  _inv.copy(rig.body.matrixWorld).invert();
  const L = _a.setFromMatrixPosition(rig.bits[0].matrixWorld).applyMatrix4(_inv);
  const R = _b.setFromMatrixPosition(rig.bits[1].matrixWorld).applyMatrix4(_inv);
  const sl = Math.sign(L.x) || 1;
  if (rig.rider === 'hero' && handsActive()) {
    heroHands.L!.getWorldPosition(_hl).applyMatrix4(_inv);
    heroHands.R!.getWorldPosition(_hr).applyMatrix4(_inv);
    // each rein goes to the fist on its own side
    if (Math.sign(_hl.x - _hr.x) !== sl) {
      _off.copy(_hl);
      _hl.copy(_hr);
      _hr.copy(_off);
    }
  } else {
    const H = rig.rider === 'none' ? HANDS_FREE : HANDS_RIDDEN;
    _hl.copy(H).x += sl * 0.06;
    _hr.copy(H).x -= sl * 0.06;
  }
  const free = rig.rider === 'none';
  _pts[0].copy(L);
  along(L, _hl, _pts[1], 0.33, free ? 0.07 : 0.03);
  along(L, _hl, _pts[2], 0.7, free ? 0.05 : 0.02);
  _pts[3].copy(_hl);
  // the bight: the spare rein hanging in a loop between the hands
  _pts[4].lerpVectors(_hl, _hr, 0.5).add(_off.set(0, free ? -0.03 : -0.11, free ? 0 : -0.04));
  _pts[5].copy(_hr);
  along(R, _hr, _pts[6], 0.7, free ? 0.05 : 0.02);
  along(R, _hr, _pts[7], 0.33, free ? 0.07 : 0.03);
  _pts[8].copy(R);
  _curve.updateArcLengths();
  rig.reins.update(_curve);
}

/**
 * What a horse is doing besides walking and running (Kilau, when Anet looks after her), each a
 * weight 0..1: nodding, neighing (head up, mouth open), munching a carrot, lowering her head (to
 * be braided), turning her head to one side (radians), half-closed happy eyes, and rolling in the
 * grass (`roll` runs 0 -> 1 through lying down, rolling onto her back with her legs kicking, and
 * getting up again; `rollSide` picks the side).
 */
export interface HorseAct {
  nod?: number;
  neigh?: number;
  munch?: number;
  lower?: number;
  turn?: number;
  happy?: number;
  roll?: number;
  rollSide?: number;
  /** shaking the water off (a quick wobble from nose to tail) */
  shake?: number;
  /** stretching her neck right up (into an apple tree), tugging at a branch */
  reach?: number;
}
const NO_ACT: HorseAct = {};
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** the barrel's centre line (she rolls round it), and how far her body drops to lie down */
const AXIS_Y = 1.02;
const LIE_Y = 0.42;

/**
 * Animate a horse's rig. `phase` is the stride phase (radians), `speed` m/s, `air` true while
 * jumping (legs tucked), `t` clock time. Walk / trot below ~6 m/s, a rocking gallop above.
 */
export function poseHorse(rig: HorseRig, phase: number, speed: number, air: boolean, t: number, idle = 0, rider: Rider = 'jockey', act: HorseAct = NO_ACT) {
  rig.rider = rider;
  const g = Math.min(1, Math.max(0, (speed - 4) / 4)); // 0 = trot, 1 = gallop
  const amp = Math.min(1, speed / 3.5);
  // rolling in the grass: down onto her belly, over onto her side and back (legs in the air,
  // wriggling), back over, and up again front end first
  const r = act.roll ?? 0;
  const side = act.rollSide ?? 1;
  const down = r > 0 ? smooth(0, 0.14, r) * (1 - smooth(0.84, 0.97, r)) : 0;
  const over = r > 0 ? smooth(0.14, 0.26, r) * (1 - smooth(0.7, 0.82, r)) : 0;
  const onBack = r > 0 ? smooth(0.26, 0.34, r) * (1 - smooth(0.62, 0.7, r)) : 0;
  const wiggle = onBack * Math.sin(t * 9);
  const tilt = side * (over * Math.PI * 0.5 + onBack * (0.85 + wiggle * 0.18));
  const H = AXIS_Y + (LIE_Y - AXIS_Y) * down;
  rig.whole.rotation.z = tilt;
  rig.whole.position.set(AXIS_Y * Math.sin(tilt), H - AXIS_Y * Math.cos(tilt), 0);
  // shaking off the bath water: a fast wobble
  const shake = act.shake ?? 0;
  if (shake > 0) rig.whole.rotation.z += Math.sin(t * 26) * 0.07 * shake;
  // the front end comes up first when she gets back on her feet
  rig.whole.rotation.x = r > 0.84 ? -Math.sin(smooth(0.84, 0.97, r) * Math.PI) * 0.22 : 0;
  // gallop: hind pair first, then the front pair; trot: diagonal pairs
  const offT = [0, Math.PI, Math.PI, 0];
  const offG = [2.1, 2.5, 0, 0.4];
  rig.legs.forEach((l, i) => {
    if (!l) return;
    const front = i < 2;
    if (air) {
      l.up.rotation.x = front ? -0.9 : 0.75;
      l.low.rotation.x = front ? 1.6 : -1.1;
      return;
    }
    const off = offT[i] * (1 - g) + offG[i] * g;
    const s = Math.sin(phase + off);
    const lift = Math.max(0, Math.sin(phase + off + 1.3));
    const swing = (0.45 + g * 0.35) * amp;
    let up = -s * swing;
    let low = (front ? 1 : -1) * lift * (0.6 + g * 0.6) * amp;
    if (down > 0) {
      // folded under her, then kicking at the sky while she is on her back
      const kick = onBack * Math.sin(t * 9 + i * 1.7) * 0.45;
      up = up * (1 - down) + down * ((front ? -1.2 : 1.25) + kick);
      low = low * (1 - down) + down * ((front ? 2.3 : -2.2) + kick * 1.4 * (front ? 1 : -1));
    }
    l.up.rotation.x = up;
    l.low.rotation.x = low;
  });
  // the body rocks with the gallop, bobs with the trot, and breathes when standing
  const bob = amp * (g * Math.sin(phase) * 0.06 + (1 - g) * Math.abs(Math.sin(phase)) * 0.045);
  rig.body.position.y = bob;
  rig.body.rotation.x = air ? -0.12 : amp * g * Math.sin(phase + 1.4) * 0.07;
  rig.body.scale.x = 1 + (1 - amp) * Math.sin(t * 1.6) * 0.012;
  const nod = (act.nod ?? 0) * Math.sin(t * 7.5);
  const neigh = act.neigh ?? 0;
  const munch = act.munch ?? 0;
  const lower = act.lower ?? 0;
  const happy = act.happy ?? 0;
  const reach = act.reach ?? 0;
  const tug = reach * Math.sin(t * 9) * 0.06;
  const busy = Math.min(1, lower + munch + (act.nod ?? 0) + neigh + down + reach);
  const graze = idle * (1 - busy);
  rig.neck.rotation.x = 0.62 + amp * (0.2 * g) + Math.sin(phase + 0.6) * 0.1 * amp + (1 - amp) * Math.sin(t * 0.8) * 0.05 + graze * 0.55 + nod * 0.08 - neigh * 0.42 + lower * 0.45 + munch * 0.15 + down * 0.5 - reach * 0.62 + tug;
  rig.neck.rotation.y = (act.turn ?? 0) * (1 - down) + Math.sin(t * 26 + 1) * 0.28 * shake;
  rig.head.rotation.x = -0.05 - amp * 0.1 * g + (1 - amp) * Math.sin(t * 0.8 + 1) * 0.05 + graze * 0.5 + nod * 0.26 - neigh * 0.45 + munch * Math.sin(t * 9) * 0.04 + down * 0.4 - reach * 0.25 - tug;
  rig.head.rotation.y = (1 - amp) * Math.sin(t * 0.45) * 0.12 * (1 - busy);
  rig.head.rotation.z = neigh * Math.sin(t * 17) * 0.07;
  // the jaw drops to neigh and works round a carrot
  rig.jaw.rotation.x = neigh * (0.32 + Math.sin(t * 22) * 0.05) + munch * (0.1 + Math.sin(t * 9) * 0.09);
  // the tail streams out behind at speed, swishes when standing
  const stream = Math.min(1, speed / 9);
  rig.tail.forEach((s, i) => {
    if (!s) return;
    s.rotation.x = (i === 0 ? 0.55 + stream * 0.9 : 0.12 - stream * 0.05) + Math.sin(phase * 0.5 + i * 0.6) * 0.06 * amp;
    s.rotation.z = Math.sin(t * (2.2 + happy * 3) + i * 0.5) * (0.12 * (1 - stream) + 0.03 + happy * 0.1);
  });
  // mane strands fly back in the wind and bounce with each stride
  rig.mane.forEach((s, i) => {
    if (!s) return;
    s.rotation.x = -0.35 + stream * 0.85 + Math.sin(phase + i * 0.5) * 0.12 * amp + Math.sin(t * 1.3 + i) * 0.04;
    s.rotation.z = 0.9 - stream * 0.35 + Math.sin(phase * 2 + i * 0.7) * 0.08 * amp;
  });
  // ears twitch (and prick forward when she is pleased), eyes blink (or close softly, content)
  rig.ears.forEach((e, i) => {
    e.rotation.y = Math.sin(t * 1.7 + i * 2) > 0.95 ? 0.4 * (i ? 1 : -1) : 0;
    e.rotation.x = -0.25 - Math.max(happy, neigh) * 0.35;
  });
  const blink = Math.sin(t * 0.9) > 0.985 ? 0.15 : 1;
  rig.eyes.forEach((e) => (e.scale.y = Math.min(blink, 1 - happy * 0.6)));
  rig.root.updateMatrixWorld();
  layReins(rig);
}
