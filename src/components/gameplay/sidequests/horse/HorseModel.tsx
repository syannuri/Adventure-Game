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
}

export interface HorseRig {
  root: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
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
  /** the front half of a flat ring (the breastplate round the chest) */
  collar: new THREE.TorusGeometry(1, 0.06, 6, 24, Math.PI).rotateX(Math.PI / 2),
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
  const horn = useRef<THREE.Mesh>(null);
  const reins = useMemo(() => new Rope(40, 6, 0.014), []);
  const rigRef = useRef<HorseRig | null>(null);
  useEffect(() => () => reins.geo.dispose(), [reins]);
  const legCb = useMemo(() => [0, 1, 2, 3].map((i) => (up: THREE.Group, low: THREE.Group) => (r.current.legs[i] = { up, low })), []);
  useEffect(() => {
    const rig: HorseRig = { root: root.current, body: body.current, neck: neck.current, head: head.current, tail: r.current.tail, legs: r.current.legs, ears: r.current.ears, eyes: r.current.eyes, horn: horn.current, mane: r.current.mane, bits: r.current.bits, reins, rider: 'jockey' };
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
      <group ref={body}>
        {/* ---------------------------------------------------------------- the body */}
        {/* barrel, chest, breast, belly and rump */}
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.0, -0.02]} scale={[0.36, 0.36, 0.66]} castShadow />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.03, 0.42]} scale={[0.34, 0.37, 0.34]} castShadow />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.9, 0.58]} scale={[0.25, 0.22, 0.16]} />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.8, -0.02]} scale={[0.28, 0.15, 0.48]} />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.06, -0.47]} scale={[0.36, 0.35, 0.36]} castShadow />
        {/* withers and the rounded croup */}
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.3, 0.3]} scale={[0.13, 0.1, 0.2]} />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.22, -0.5]} scale={[0.28, 0.17, 0.3]} />
        {[1, -1].map((sx) => (
          <group key={sx}>
            {/* shoulder blade sloping back from the chest, the big haunch muscles, the point of hip */}
            <mesh geometry={GEO.ball} material={m.coat} position={[sx * 0.13, 1.07, 0.42]} rotation-x={0.45} scale={[0.2, 0.31, 0.2]} />
            <mesh geometry={GEO.ball} material={m.coat} position={[sx * 0.15, 1.03, -0.5]} rotation-x={-0.25} scale={[0.2, 0.3, 0.28]} />
            <mesh geometry={GEO.low} material={m.coat} position={[sx * 0.22, 1.18, -0.34]} scale={[0.1, 0.08, 0.11]} />
          </group>
        ))}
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
          ].map(([x, y, z, s], i) => <mesh key={i} geometry={GEO.low} material={m.dapple!} position={[x, y, z]} scale={[0.02, s, s]} />)}
        {look.unicorn &&
          // a golden five-pointed star on each flank
          [1, -1].map((sx) => (
            <group key={sx} position={[sx * 0.385, 1.08, -0.5]} rotation-y={(sx * Math.PI) / 2}>
              {[0, 1, 2, 3, 4].map((i) => {
                const a = (i / 5) * Math.PI * 2;
                return <mesh key={i} geometry={GEO.cone} material={m.star} rotation-z={a} position={[-Math.sin(a) * 0.035, Math.cos(a) * 0.035, 0]} scale={[0.024, 0.05, 0.008]} />;
              })}
              <mesh geometry={GEO.low} material={m.star} scale={[0.03, 0.03, 0.01]} />
            </group>
          ))}

        {/* ---------------------------------------------------------------- the tack */}
        {/* saddle cloth with the number on each side, and its top */}
        {[1, -1].map((sx) => (
          <mesh key={sx} material={m.cloth} position={[sx * 0.35, 1.12, -0.05]} rotation-y={(sx * Math.PI) / 2} scale={[0.44, 0.31, 1]}>
            <planeGeometry args={[1, 1]} />
          </mesh>
        ))}
        <mesh geometry={GEO.box} material={m.clothPlain} position={[0, 1.33, -0.05]} scale={[0.5, 0.03, 0.46]} />
        {/* the saddle: seat, pommel, cantle, trim, side flaps and knee rolls */}
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.34, -0.06]} scale={[0.22, 0.07, 0.25]} castShadow />
        <mesh geometry={GEO.ball} material={m.saddleDark} position={[0, 1.37, -0.07]} scale={[0.15, 0.04, 0.17]} />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.4, 0.13]} scale={[0.12, 0.07, 0.06]} />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.39, -0.25]} scale={[0.17, 0.07, 0.05]} />
        <mesh geometry={GEO.torus} material={m.trim} position={[0, 1.36, -0.06]} rotation-x={Math.PI / 2} scale={[0.22, 0.25, 0.2]} />
        {[1, -1].map((sx) => (
          <group key={sx}>
            <mesh geometry={GEO.ball} material={m.saddle} position={[sx * 0.3, 1.22, -0.04]} rotation-z={sx * 0.18} scale={[0.03, 0.15, 0.17]} />
            <mesh geometry={GEO.ball} material={m.saddleDark} position={[sx * 0.3, 1.26, 0.1]} rotation-z={sx * 0.18} scale={[0.035, 0.09, 0.035]} />
            {/* stirrup leather, the iron and its tread */}
            <group position={[sx * 0.32, 1.2, -0.02]}>
              <mesh geometry={GEO.box} material={m.strap} position={[sx * 0.035, -0.12, 0]} rotation-z={sx * 0.12} scale={[0.008, 0.26, 0.03]} />
              <mesh geometry={GEO.torus} material={m.metal} position={[sx * 0.055, -0.28, 0]} rotation-y={Math.PI / 2} scale={[0.05, 0.045, 0.04]} />
              <mesh geometry={GEO.box} material={m.metal} position={[sx * 0.055, -0.32, 0]} scale={[0.03, 0.012, 0.1]} />
            </group>
            {/* girth buckle */}
            <mesh geometry={GEO.box} material={m.metal} position={[sx * 0.345, 1.1, 0.08]} rotation-z={sx * 0.25} scale={[0.012, 0.05, 0.05]} />
          </group>
        ))}
        {/* girth round the belly */}
        <mesh geometry={GEO.strapRing} material={m.strap} position={[0, 1.0, 0.08]} rotation-y={Math.PI / 2} scale={[0.6, 0.37, 0.358]} />
        {/* breastplate round the chest, joined to the girth, with a medallion in front */}
        <mesh geometry={GEO.collar} material={m.strap} position={[0, 1.02, 0.42]} scale={[0.35, 0.5, 0.36]} />
        {[1, -1].map((sx) => (
          <mesh key={sx} geometry={GEO.box} material={m.strap} position={[sx * 0.35, 1.02, 0.25]} scale={[0.012, 0.03, 0.34]} />
        ))}
        {look.unicorn ? (
          <group position={[0, 1.02, 0.785]}>
            <Heart m={m} />
          </group>
        ) : (
          <mesh geometry={GEO.cyl} material={m.metal} position={[0, 1.02, 0.78]} rotation-x={Math.PI / 2} scale={[0.04, 0.012, 0.04]} />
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
        <group ref={neck} position={[0, 1.16, 0.55]} rotation-x={0.62}>
          <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.04, -0.04]} scale={[0.19, 0.24, 0.26]} castShadow />
          <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.22, 0.0]} scale={[0.17, 0.33, 0.23]} castShadow />
          {/* the crest along the top of the neck and the throat underneath */}
          <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.27, -0.12]} rotation-x={-0.12} scale={[0.1, 0.3, 0.1]} />
          {/* the mane: a ridge of tufts on the crest and long strands falling to one side */}
          {Array.from({ length: MANE }, (_, i) => {
            const k = i / (MANE - 1);
            const y = 0.58 - k * 0.62;
            const z = -0.17 - Math.sin(k * Math.PI) * 0.03;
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
            {/* soft muzzle, upper lip, chin, and a little smile */}
            <mesh geometry={GEO.ball} material={m.light} position={[0, -0.05, 0.33]} scale={[0.112, 0.1, 0.1]} />
            <mesh geometry={GEO.ball} material={m.light} position={[0, -0.1, 0.37]} scale={[0.092, 0.05, 0.065]} />
            <mesh geometry={GEO.ball} material={m.light} position={[0, -0.14, 0.31]} scale={[0.065, 0.04, 0.06]} />
            <mesh geometry={GEO.smile} material={m.mouth} position={[0, -0.112, 0.43]} scale={[0.045, 0.02, 0.02]} />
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
                <mesh key={sx} geometry={GEO.cone} material={m.heart} position={[sx * 0.05, 0, 0]} rotation-z={(sx * Math.PI) / 2} scale={[0.04, 0.07, 0.02]} />
              ))}
              <mesh geometry={GEO.low} material={m.heart} scale={0.022} />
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
 * Animate a horse's rig. `phase` is the stride phase (radians), `speed` m/s, `air` true while
 * jumping (legs tucked), `t` clock time. Walk / trot below ~6 m/s, a rocking gallop above.
 */
export function poseHorse(rig: HorseRig, phase: number, speed: number, air: boolean, t: number, idle = 0, rider: Rider = 'jockey') {
  rig.rider = rider;
  const g = Math.min(1, Math.max(0, (speed - 4) / 4)); // 0 = trot, 1 = gallop
  const amp = Math.min(1, speed / 3.5);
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
    l.up.rotation.x = -s * swing;
    l.low.rotation.x = (front ? 1 : -1) * lift * (0.6 + g * 0.6) * amp;
  });
  // the body rocks with the gallop, bobs with the trot, and breathes when standing
  const bob = amp * (g * Math.sin(phase) * 0.06 + (1 - g) * Math.abs(Math.sin(phase)) * 0.045);
  rig.body.position.y = bob;
  rig.body.rotation.x = air ? -0.12 : amp * g * Math.sin(phase + 1.4) * 0.07;
  rig.body.scale.x = 1 + (1 - amp) * Math.sin(t * 1.6) * 0.012;
  rig.neck.rotation.x = 0.62 + amp * (0.2 * g) + Math.sin(phase + 0.6) * 0.1 * amp + (1 - amp) * Math.sin(t * 0.8) * 0.05 + idle * 0.55;
  rig.head.rotation.x = -0.05 - amp * 0.1 * g + (1 - amp) * Math.sin(t * 0.8 + 1) * 0.05 + idle * 0.5;
  rig.head.rotation.y = (1 - amp) * Math.sin(t * 0.45) * 0.12;
  // the tail streams out behind at speed, swishes when standing
  const stream = Math.min(1, speed / 9);
  rig.tail.forEach((s, i) => {
    if (!s) return;
    s.rotation.x = (i === 0 ? 0.55 + stream * 0.9 : 0.12 - stream * 0.05) + Math.sin(phase * 0.5 + i * 0.6) * 0.06 * amp;
    s.rotation.z = Math.sin(t * 2.2 + i * 0.5) * (0.12 * (1 - stream) + 0.03);
  });
  // mane strands fly back in the wind and bounce with each stride
  rig.mane.forEach((s, i) => {
    if (!s) return;
    s.rotation.x = -0.35 + stream * 0.85 + Math.sin(phase + i * 0.5) * 0.12 * amp + Math.sin(t * 1.3 + i) * 0.04;
    s.rotation.z = 0.9 - stream * 0.35 + Math.sin(phase * 2 + i * 0.7) * 0.08 * amp;
  });
  // ears twitch, eyes blink
  rig.ears.forEach((e, i) => (e.rotation.y = Math.sin(t * 1.7 + i * 2) > 0.95 ? 0.4 * (i ? 1 : -1) : 0));
  const blink = Math.sin(t * 0.9) > 0.985 ? 0.15 : 1;
  rig.eyes.forEach((e) => (e.scale.y = blink));
  rig.root.updateMatrixWorld();
  layReins(rig);
}
