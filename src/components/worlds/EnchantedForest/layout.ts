/**
 * Enchanted Forest layout: terrain height function, quest positions, collectibles and
 * deterministic decoration placement. Everything the gameplay needs to know about the map.
 */
import { lerp, mulberry32, smoothstep } from '../../../utils/math';
import type { CircleCollider, Platform, WorldPhysics } from '../../../systems/physics';
import { F2, FENCE_Z, HOME, HOME_CLEAR, HOME_LANE, HOME_Y, houseCollide, houseGround, insideHouse, nearHome, onPorch, toLocal, toWorld, YARD, YARD_TREES } from './houseLayout';

/**
 * The forest was laid out on a smaller map; every hand-placed spot is spread out by K so the
 * places to play sit further apart (the things themselves keep their size). Spots that belong
 * together (the mushroom steps, the lily pads, the spring and its branch) keep their distances.
 */
export const K = 1.35;
const S = (v: number) => Math.round(v * K * 100) / 100;
const P = (x: number, z: number) => ({ x: S(x), z: S(z) });

export const POND = { ...P(17, -17), r: 6.5 };
export const WATER_LEVEL = -0.55;
export const WATERFALL = { x: POND.x + 3.5, z: POND.z - 7.6 };

export const SPAWN = { ...P(0, 16), facing: Math.PI };
export const FAIRY_POS = P(0, -1.5);
export const RABBIT_POS = P(10.5, -6.5);
export const OWL_POS = P(-13.2, -9.2);
export const WAND_POS = P(26.2, -15.5);
export const HOUSE = P(-5.6, 1.2);
/** Kiki the squirrel's little shop stall beside the path into the glade (facing the path). */
export const SHOP = { ...P(-3.6, 4.8), rot: Math.PI / 2 };
/**
 * Anet's magic garden: three raised beds (sunflower, berry bush, rainbow flower) in a clearing east
 * of the glade, a tree stump with the watering can, and water from the pond nearby.
 */
export const GARDEN = { ...P(8.5, -1.5), r: 3.4 };
export const GARDEN_BEDS = [-1.7, 0, 1.7].map((dx, i) => ({ i, x: GARDEN.x + dx, z: GARDEN.z }));
export const GARDEN_STUMP = { x: GARDEN.x - 3.3, z: GARDEN.z + 1.9 };
/**
 * Anet's tree house: a big oak at the south end of the main path. Built in steps with twigs found in
 * the forest and golden acorns. The platform is 3 m up; the ladder faces the path (north).
 */
export const TREEHOUSE = { ...P(0.5, 28), r: 2.4, h: 3.0, clear: 4.6 };
/** Si Kusut chapter: thorny bushes on the paths, where Grumble hides in the chase, and the match arena. */
export const BRAMBLES = [
  { id: 'bramble-1', ...P(14, -9) },
  { id: 'bramble-2', ...P(-13, -7) },
  { id: 'bramble-3', ...P(8, 4) },
];
export const KUSUT_START = P(3, -4.5);
export const KUSUT_SPOTS = [P(12.5, 0.5), P(6, -15.5), P(-8, -12.5), P(-26.5, -15.5)];
export const ARENA = { ...P(-20.5, -19.5), r: 5.5 };
/** Picnic: a blanket in a clearing in the east; the food lies around the forest. */
export const PICNIC = P(18.5, 13.8);
export const PICNIC_FOOD = [
  { id: 'carrot', ...P(7, 19) },
  { id: 'bread', ...P(-3.5, -5.5) },
  { id: 'walnut', ...P(-15.5, -1.5) },
  { id: 'apple', ...P(24.5, -10.5) },
  { id: 'honey', ...P(-6.5, 13.5) },
];
/** bundles of twigs lying around the forest */
export const TWIGS = [
  [4, 23],
  [-4.5, 23.5],
  [12.5, 0.5],
  [-8, -12.5],
  [6, -15.5],
  [29.5, -8],
  [-26.5, -15.5],
].map(([x, z], i) => ({ id: `twig-${i}`, ...P(x, z) }));

/**
 * Colour flower puzzle guarding the wand: a stone tablet with three gems, and three magic flowers in
 * front of it. Each flower cycles red -> yellow -> blue when touched; match all three to the gems.
 */
export const PUZZLE_COLORS = ['#ff5a6e', '#ffd23f', '#4aa8ff'];
export const PUZZLE_TARGET = [2, 1, 0]; // blue, yellow, red (start is [red, red, yellow]: nothing matches yet)
export const PUZZLE_TABLET = { x: WAND_POS.x - 1.3, z: WAND_POS.z + 1.75, rot: -0.75 };
export const PUZZLE_FLOWERS = [-1, 0, 1].map((i) => ({ x: PUZZLE_TABLET.x - 0.85 + i * 1.25 * 0.68, z: PUZZLE_TABLET.z + 0.85 + i * 1.25 * 0.73 }));

/**
 * Party Field (Lapangan Pesta): a round, sandy clearing in the south-west where the forest
 * animals play party games with Anet (the giant spinning rope).
 */
export const PARTY = { x: -27, z: 33, r: 7.2 };

/**
 * Taman Rimba (Wildwood Park): a big new clearing beyond the western hills, reached by a forest trail
 * from the owl's path. Three forest games live there: fishing at Fern Lake (Telaga Pakis), catching bugs
 * in the Butterfly Meadow, and the Root Run obstacle course over a mud pit.
 */
export const WILD = { x: -98, z: -4, r: 24 };
/** the trail from the owl's path out west to the park (also a footpath on the map) */
export const TRAIL: [number, number][] = [
  [-17.55, -9.45],
  [-26, -8.5],
  [-36, -6.5],
  [-48, -5],
  [-60, -4.5],
  [-72, -4.5],
  [-80, -4.2],
];
/** Fern Lake in the west of the park, with a wooden fishing pier from its east shore */
export const LAKE = { x: -110, z: -14, r: 7 };
/** the Butterfly Meadow in the north-east of the park */
export const BUG_MEADOW = { x: -92, z: -18.5, r: 7.5 };
/** the Root Run: a line of stumps, a bouncy mushroom and a log beam over a mud pit, east to west */
export const COURSE_A = { x: -85.5, z: 8.4 };
export const COURSE_B = { x: -108.2, z: 8.6 };
export const COURSE_HALF = 3.0;
/** the hosts: Grandpa Koro the frog (fishing), Tita the hedgehog (bugs), Rio the fox (Root Run) */
export const KORO = { x: -100.2, z: -11.2 };
export const TITA = { x: -84.6, z: -14.2 };
export const RIO = { x: -82.2, z: 4.6 };
/**
 * The Giant Tree (Pohon Raksasa): a mossy clearing just north of Taman Rimba where a huge old tree
 * rises 35 m. Pads spiral round its trunk for the climbing challenge.
 */
export const GIANT = { x: -96, z: 27, r: 12 };
export const inGiant = (x: number, z: number, pad = 0) => Math.hypot(x - GIANT.x, z - GIANT.z) < GIANT.r + pad;
/** where Kak Dara the deer hosts the climb, beside the start */
export const DARA = { x: GIANT.x - 5.0, z: GIANT.z - 8.1 };
/** the welcome sign where the trail enters the park */
export const WILD_SIGN = { x: -71.2, z: -7.8 };

/** Main path polyline (with branches) used for terrain colouring and keeping it free of props. */
export const PATHS: [number, number][][] = [
  [
    [0, 22],
    [0.5, 14],
    [-0.6, 7],
    [0, 2],
  ],
  [
    [0, -4],
    [4, -8],
    [9, -10],
    [14, -9],
    [21, -10],
    [25, -13],
  ],
  [
    [-2.5, -3],
    [-8, -6],
    [-13, -7],
    [-19, -14],
    [-21, -20],
  ],
  [
    [2.5, 0],
    [8, 4],
    [11, 9],
  ],
].map((p) => p.map(([x, z]) => [S(x), S(z)] as [number, number]));
// the path to the Party Field branches off the main path south of the glade
PATHS.push([
  [0.3, 13],
  [-6, 16.5],
  [-13, 21],
  [-19.5, 26.5],
  [PARTY.x + 4.6, PARTY.z - 4.6],
]);

// the trail to Taman Rimba is a footpath too
PATHS.push(TRAIL);
// and the lane down to Anet's house
PATHS.push(HOME_LANE);

/** how far round the house's clearing (x, z) is: < 1 inside */
export const homeE = (x: number, z: number) => Math.hypot((x - HOME_CLEAR.x) / HOME_CLEAR.rx, (z - HOME_CLEAR.z) / HOME_CLEAR.rz);
export const inHome = (x: number, z: number, pad = 0) => Math.hypot((x - HOME_CLEAR.x) / (HOME_CLEAR.rx + pad), (z - HOME_CLEAR.z) / (HOME_CLEAR.rz + pad)) < 1;
/** 0..1: the flat garden round the house (1 inside the fence, fading out over a few metres) */
export function homeFlat(x: number, z: number) {
  if (Math.abs(x - HOME.x) > 24 || Math.abs(z - HOME.z) > 34) return 0;
  const l = toLocal(x, z);
  const dx = Math.max(0, Math.abs(l.x) - (YARD.x1 + 1));
  const dz = Math.max(0, YARD.z0 - 1 - l.z, l.z - (FENCE_Z + 1.5));
  return 1 - smoothstep(0, 5, Math.hypot(dx, dz));
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function distToHomeLane(x: number, z: number) {
  let d = Infinity;
  for (let i = 0; i < HOME_LANE.length - 1; i++) d = Math.min(d, distToSegment(x, z, HOME_LANE[i][0], HOME_LANE[i][1], HOME_LANE[i + 1][0], HOME_LANE[i + 1][1]));
  return d;
}

export function distToPath(x: number, z: number) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, distToSegment(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  return d;
}

// --------------------------------------------------------------------- festival valley + jeep road

/**
 * Happy Valley: a wide, flat meadow beyond the eastern hills where the forest friends hold their
 * festival. A dirt road for Anet's jeep leaves the main path near the start and runs east through a
 * gap in the hills.
 */
export const VALLEY = { ...P(68, 24), r: 20 };
/** the festival square in the middle of the valley (kept flat) */
export const PLAZA = { x: VALLEY.x, z: VALLEY.z, r: 9 };
export const ROAD: [number, number][] = (
  [
    [2, 19.6],
    [9, 21],
    [17, 21.8],
    [26, 21.2],
    [34, 20],
    [42, 20.8],
    [50, 23],
    [57, 24],
  ] as [number, number][]
).map(([x, z]) => [S(x), S(z)]);
export const ROAD_HALF = 2.1;
/** where the jeep waits at the start, facing east down the road */
export const JEEP_HOME = { ...P(5.4, 17.6), facing: Math.PI / 2 - 0.12 };
/** Kiki's garage (decorate the jeep): an open carport facing the road start (+x) */
export const GARAGE = { ...P(-3, 20.5), rot: Math.PI / 2 };

// --------------------------------------------------------------------- the mud circuit (jeep race)

/**
 * Mud Circuit (Sirkuit Lumpur): a long dirt loop in its own clearing south of the jeep road, reached
 * by a short lane. Two laps, through flag gates. On the way round: turbo pads that shoot the car
 * forward, muddy puddles that slow it and spray brown water, earth jumps and a big hill, a jump over
 * a creek (with golden rings in the air), a hollow log to drive through, a bumpy stretch of roots,
 * a slalom of cones to knock over and a tight hairpin.
 */
export const PARK = { x: 54, z: 80, rx: 42, rz: 37 };
/** the lane from the jeep road down to the circuit's start straight */
export const PARK_LANE: [number, number][] = [
  [52.5, 27.6],
  [53.5, 38],
  [52, 47.5],
];
const TRACK_CTRL: [number, number][] = [
  [40, 53.5],
  [56, 52.5],
  [70, 54],
  [81, 60],
  [86, 71],
  [86, 84],
  [81, 96],
  [71, 104],
  [57, 107],
  [43, 107],
  [31, 104],
  [23, 96],
  [22, 86],
  [30, 80],
  [42, 84],
  [53, 80],
  [61, 73],
  [56, 66],
  [42, 68],
  [29, 67],
  [24, 60],
];
/** half the width of the circuit road (the forest road is 2.1) */
export const TRACK_HALF = 3.7;
function chaikinLoop(pts: [number, number][], n: number): [number, number][] {
  let p = pts;
  for (let k = 0; k < n; k++) {
    const out: [number, number][] = [];
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[(i + 1) % p.length];
      out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    p = out;
  }
  return p;
}
/** centre line of the loop sampled every ~1 m, starting on the start straight, driving east */
export const TRACK: { x: number; z: number; s: number }[] = (() => {
  const raw = chaikinLoop(TRACK_CTRL, 3);
  // start the loop at the point nearest the lane
  const end = PARK_LANE[PARK_LANE.length - 1];
  let k0 = 0;
  raw.forEach((p, i) => {
    if (Math.hypot(p[0] - end[0], p[1] - end[1]) < Math.hypot(raw[k0][0] - end[0], raw[k0][1] - end[1])) k0 = i;
  });
  const ring = [...raw.slice(k0), ...raw.slice(0, k0)];
  const out: { x: number; z: number; s: number }[] = [];
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    const l = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(l / 1));
    for (let j = 0; j < n; j++) out.push({ x: ax + ((bx - ax) * j) / n, z: az + ((bz - az) * j) / n, s: s + (l * j) / n });
    s += l;
  }
  return out;
})();
export const TRACK_LEN = (() => {
  const a = TRACK[TRACK.length - 1];
  return a.s + Math.hypot(TRACK[0].x - a.x, TRACK[0].z - a.z);
})();
const TB = TRACK.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), x1: Math.max(b.x1, p.x), z0: Math.min(b.z0, p.z), z1: Math.max(b.z1, p.z) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
const wrapS = (s: number) => ((s % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;

/** point on the circuit at distance s (any number: it wraps round), its direction and left normal */
export function trackAt(s: number) {
  const c = wrapS(s);
  let lo = 0;
  let hi = TRACK.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (TRACK[mid].s <= c) lo = mid;
    else hi = mid - 1;
  }
  const a = TRACK[lo];
  const b = TRACK[(lo + 1) % TRACK.length];
  const bs = lo + 1 < TRACK.length ? b.s : TRACK_LEN;
  const t = (c - a.s) / (bs - a.s || 1);
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const dx = (b.x - a.x) / l;
  const dz = (b.z - a.z) / l;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz, nx: -dz, nz: dx };
}

/** distance to the circuit's centre line, the distance along it and which side (+ = left) */
export function trackQuery(x: number, z: number, pad = 8) {
  if (x < TB.x0 - pad || x > TB.x1 + pad || z < TB.z0 - pad || z > TB.z1 + pad) return null;
  let best = Infinity;
  let bs = 0;
  let side = 0;
  for (let i = 0; i < TRACK.length; i++) {
    const a = TRACK[i];
    const b = TRACK[(i + 1) % TRACK.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < best) {
      best = d;
      bs = a.s + Math.sqrt(l2) * t;
      side = dx * (z - a.z) - dz * (x - a.x);
    }
  }
  return { d: Math.sqrt(best), s: wrapS(bs), side: side >= 0 ? -1 : 1 };
}

/** muddy puddles across the road (s = middle, len = length along the road) */
export const MUD = [
  { s: 36, len: 8 },
  { s: 77, len: 8 },
  { s: 196, len: 7 },
];
/** earth ramps: little jumps, the big hill and the creek jump (s = top, up / down = slope lengths, h = height) */
export const RAMPS = [
  { s: 24, up: 4.8, down: 2.4, h: 1.1 },
  { s: 60, up: 11, down: 10, h: 2.4 },
  { s: 98, up: 6.5, down: 0.7, h: 1.6 },
  { s: 208, up: 4.2, down: 2.2, h: 0.95 },
];
/** the creek across the bottom straight: the jump ramp ends at its near bank (s0..s1 = water) */
export const CREEK = { s0: 98.8, s1: 105.4, depth: 1.0 };
/** golden rings floating over the creek jump (s along the road, y above the ramp top) */
export const RINGS = [
  { s: 100, y: 1.1 },
  { s: 102.4, y: 1.0 },
  { s: 104.6, y: 0.6 },
];
/** turbo pads on the road */
export const BOOSTS = [10, 86, 230];
/** the hollow log the road runs through */
export const LOG_TUNNEL = { s0: 114, s1: 127, r: 4.9 };
/** a bumpy stretch of tree roots across the road */
export const BUMPS = { s0: 149, s1: 160, gap: 2.2, h: 0.2 };
/** the slalom of cones (offset across the road) */
export const CONES = [
  { s: 164, d: 1.0 },
  { s: 166.5, d: -1.0 },
  { s: 169, d: 1.1 },
  { s: 171.5, d: -1.0 },
  { s: 174, d: 1.0 },
  { s: 176.5, d: -1.1 },
];
/** the tight hairpin (chevron boards on the outside) */
export const HAIRPIN = { s0: 178, s1: 192 };
const sDelta = (a: number, b: number) => {
  let d = wrapS(a - b);
  if (d > TRACK_LEN / 2) d -= TRACK_LEN;
  return d;
};
/** how muddy the ground is here: 0 (dry) .. 1 (deep puddle) */
export function mudAt(x: number, z: number, q = trackQuery(x, z, 2)) {
  if (!q || q.d > TRACK_HALF + 1.2) return 0;
  let m = 0;
  for (const p of MUD) {
    const d = Math.abs(sDelta(q.s, p.s));
    // a wobbly puddle outline
    const wob = Math.sin(q.s * 1.7 + p.s) * 0.6 + Math.sin(q.d * 2.3 + q.s) * 0.4;
    const along = 1 - smoothstep(p.len / 2 - 1.2 + wob * 0.6, p.len / 2 + 0.6 + wob * 0.6, d);
    const across = 1 - smoothstep(TRACK_HALF - 0.6 + wob * 0.4, TRACK_HALF + 0.9 + wob * 0.4, q.d);
    m = Math.max(m, along * across);
  }
  return m;
}
/** extra height of the earth ramps on (and just beside) the circuit */
function rampHeight(q: { d: number; s: number }) {
  let h = 0;
  for (const r of RAMPS) {
    const d = sDelta(q.s, r.s);
    let k = 0;
    if (d < 0 && d > -r.up) k = smoothstep(-r.up, 0, d);
    else if (d >= 0 && d < r.down) k = 1 - smoothstep(0, r.down, d);
    if (k <= 0) continue;
    // the bigger hill is a rounded mound, the jumps a straight wedge of earth
    const prof = r.h > 2 ? Math.sin((k * Math.PI) / 2) ** 1.3 : k;
    h = Math.max(h, prof * r.h * (1 - smoothstep(TRACK_HALF + 0.4, TRACK_HALF + 3.2, q.d)));
  }
  // roots across the road: a row of little humps
  if (q.s > BUMPS.s0 && q.s < BUMPS.s1 && q.d < TRACK_HALF + 0.6) {
    const u = (q.s - BUMPS.s0) / BUMPS.gap;
    const f = u - Math.floor(u);
    h += BUMPS.h * Math.max(0, 1 - Math.abs(f - 0.5) * 4) ** 0.7 * (1 - smoothstep(TRACK_HALF - 0.4, TRACK_HALF + 0.6, q.d));
  }
  return h - creekDepth(q);
}
/** how far the creek's bed sits below the ground (0 outside it) */
export function creekDepth(q: { d: number; s: number }) {
  const bank = 0.9;
  if (q.s < CREEK.s0 - bank || q.s > CREEK.s1 + bank || q.d > TRACK_HALF + 6) return 0;
  const along = smoothstep(CREEK.s0 - bank, CREEK.s0 + 0.2, q.s) * (1 - smoothstep(CREEK.s1 - 0.2, CREEK.s1 + bank, q.s));
  return along * CREEK.depth * (1 - smoothstep(TRACK_HALF + 3, TRACK_HALF + 5.8, q.d));
}
/** the water level in the creek */
export function creekLevel(x: number, z: number) {
  return terrainHeight(x, z) + creekDepthAt(x, z) - CREEK.depth + 0.35;
}
function creekDepthAt(x: number, z: number) {
  const q = trackQuery(x, z, 2);
  return q ? creekDepth(q) : 0;
}
/** standing in the creek's water (the jeep splashes and slows) */
export function inCreek(x: number, z: number) {
  const q = trackQuery(x, z, 2);
  return !!q && q.s > CREEK.s0 + 0.3 && q.s < CREEK.s1 - 0.3 && q.d < TRACK_HALF + 3.5;
}
/** on a turbo pad */
export function boostAt(x: number, z: number) {
  const q = trackQuery(x, z, 2);
  if (!q || q.d > TRACK_HALF - 0.5) return false;
  return BOOSTS.some((b) => Math.abs(q.s - b) < 1.4);
}
/** 0 outside the circuit's clearing .. 1 inside it */
export function parkMask(x: number, z: number) {
  const e = Math.hypot((x - PARK.x) / PARK.rx, (z - PARK.z) / PARK.rz);
  return 1 - smoothstep(0.92, 1.25, e);
}
export const inPark = (x: number, z: number) => Math.hypot((x - PARK.x) / PARK.rx, (z - PARK.z) / PARK.rz) < 1.02;

// --------------------------------------------------------------------- the racecourse (horse race)

/**
 * Pacuan Kuda Pelangi: a grassy clearing north of the forest, over the hills behind the stream,
 * reached by a lane. In it lies an oval racecourse (two long straights joined by two round bends)
 * with white rails, a grandstand, a starting gate, a finish post, hedges to jump and a stable where
 * Kilau, Anet's own white unicorn, waits.
 */
export const HIPPO = { x: -6, z: -100, rx: 50, rz: 32 };
/** the lane from the forest (north of the stream) to the racecourse */
export const HIPPO_LANE: [number, number][] = [
  [3, -44],
  [4.5, -56],
  [6, -66],
  [7, -74],
];
/** the oval: half the length of a straight, the radius of the bends and half the width of the turf */
export const OVAL = { cx: HIPPO.x, cz: HIPPO.z, L: 22, R: 15, half: 4.3 };
export const OVAL_LEN = 4 * OVAL.L + 2 * Math.PI * OVAL.R;
/** distance round the oval from the start of the home straight (east end) to the finish line */
const OVAL_U0 = OVAL.L - 4;
const wrapO = (s: number) => ((s % OVAL_LEN) + OVAL_LEN) % OVAL_LEN;
/**
 * point on the oval's centre line at race distance s (wraps round), its direction and the left
 * normal (which points into the infield). s = 0 is the finish line in front of the grandstand;
 * the horses run west along the home straight (the south side), round the west bend, east along
 * the back straight and round the east bend home.
 */
export function ovalAt(s: number) {
  const { cx, cz, L, R } = OVAL;
  const u = wrapO(s + OVAL_U0);
  const bend = Math.PI * R;
  let x: number;
  let z: number;
  let dx: number;
  let dz: number;
  if (u < 2 * L) {
    x = cx + L - u;
    z = cz + R;
    dx = -1;
    dz = 0;
  } else if (u < 2 * L + bend) {
    const a = (u - 2 * L) / R;
    x = cx - L - Math.sin(a) * R;
    z = cz + Math.cos(a) * R;
    dx = -Math.cos(a);
    dz = -Math.sin(a);
  } else if (u < 4 * L + bend) {
    x = cx - L + (u - 2 * L - bend);
    z = cz - R;
    dx = 1;
    dz = 0;
  } else {
    const a = (u - 4 * L - bend) / R;
    x = cx + L + Math.sin(a) * R;
    z = cz - Math.cos(a) * R;
    dx = Math.cos(a);
    dz = Math.sin(a);
  }
  return { x, z, dx, dz, nx: -dz, nz: dx };
}
/** where a point is on the oval: race distance s (0..OVAL_LEN), signed offset (+ = toward the infield) and distance to the centre line */
export function ovalQuery(x: number, z: number) {
  const { cx, cz, L, R } = OVAL;
  const px = Math.max(cx - L, Math.min(cx + L, x));
  const dseg = Math.hypot(x - px, z - cz);
  const bend = Math.PI * R;
  let u: number;
  if (x >= cx - L && x <= cx + L) u = z >= cz ? cx + L - x : 2 * L + bend + (x - (cx - L));
  else if (x < cx - L) u = 2 * L + R * Math.atan2(-(x - (cx - L)), z - cz);
  else {
    let a = Math.atan2(x - (cx + L), -(z - cz));
    if (a < 0) a += Math.PI * 2;
    u = 4 * L + bend + R * a;
  }
  return { s: wrapO(u - OVAL_U0), off: R - dseg, d: Math.abs(R - dseg) };
}
/** hedges across the turf to jump (race distance): one on the home straight, two on the back straight */
export const HEDGES = [12, 88, 108];
/** the grandstand behind the outer rail of the home straight (w along x, d along z; the rows rise to the back) */
export const STAND = { x: HIPPO.x - 8, z: HIPPO.z + OVAL.R + 10.4, w: 22, d: 5 };
/** the stable where Kilau lives, east of the grandstand by the lane (its doors face west) */
export const STABLE = { x: 21, z: -74.5, rot: -Math.PI / 2 };
/** where Kilau waits in front of her stable */
export const KILAU_HOME = { x: 15.5, z: -76.2, heading: -Math.PI / 2 };
/** Pak Sena the starter stands by the outer rail at the east end of the grandstand */
export const SENA = { x: 1.5, z: -78.2 };
/** the parade ring west of the grandstand where the other horses walk before a race */
export const PADDOCK = { x: -36, z: -76.5, r: 4.6 };
/**
 * Behind the stable a little brook comes down from a spring in the rocks and spreads into a shallow
 * bathing pool, where Anet washes Kilau. It lies in a small grassy glade of its own, joined to the
 * racecourse clearing.
 */
export const BROOK_GLADE = { x: 30, z: -64, rx: 13, rz: 9.5 };
export const BATH_POOL = { x: 25.6, z: -66.4, r: 2.9 };
/** the brook's centre line, from the spring down to the pool */
export const BROOK: [number, number][] = [
  [39.5, -58.8],
  [36.6, -60.6],
  [33.6, -60.4],
  [30.6, -62.4],
  [28.2, -64.6],
  [26.4, -66.0],
];
export const BROOK_HALF = 0.9;
/** where Kilau stands in the pool to be washed (facing west, her left side towards the bank by the stable) */
export const BATH_SPOT = { x: 25.4, z: -66.6, heading: -Math.PI / 2 };
/** how far from the brook's water (0 = on its centre line), including the round pool */
export function brookDist(x: number, z: number) {
  let d = Math.hypot(x - BATH_POOL.x, z - BATH_POOL.z) - BATH_POOL.r + BROOK_HALF;
  for (let i = 0; i < BROOK.length - 1; i++) d = Math.min(d, distToSegment(x, z, BROOK[i][0], BROOK[i][1], BROOK[i + 1][0], BROOK[i + 1][1]));
  return d;
}
/** the flower meadow with the apple trees, east of the stable (Anet walks Kilau here) */
export const APPLE_MEADOW = { x: 50, z: -80, rx: 14, rz: 11 };
export const APPLE_TREES = [
  { x: 57, z: -74.5 },
  { x: 60, z: -80.5 },
  { x: 56.5, z: -86 },
  { x: 52, z: -72 },
];
/** the riding-skills arena south-east of the oval: slalom poles, a barrel to turn round, jumps */
export const AGILITY = { x: 48, z: -110, rx: 12, rz: 13 };
/** the course: start line, slalom poles (pass them on alternate sides), the barrel, the jump bars, the finish line */
export const AG_START = { x: 44, z: -100, half: 2.4 };
export const AG_POLES = [-103, -105.8, -108.6, -111.4, -114.2].map((z, i) => ({ x: 44, z, side: i % 2 ? -1 : 1 }));
export const AG_BARREL = { x: 47.5, z: -118.6 };
export const AG_BARS = [-114, -109, -104].map((z) => ({ x: 51, z, half: 1.6 }));
export const AG_FINISH = { x: 51, z: -100, half: 2.4 };
/** small glades joined to the racecourse clearing: the brook, the meadow, the arena */
// --------------------------------------------------------------------- Bumi Perkemahan (the campsite)

/**
 * A wide campsite in the south-west, below high rocky cliffs at the edge of the world. A river
 * falls from the cliff top, runs across the camp under a wooden bridge and ends in a little pond.
 * Tents stand round a campfire; a grassy camping hill with a big tent and a telescope looks over it.
 */
export const CAMP = { x: -98, z: 100, rx: 38, rz: 36 };
export const CAMPFIRE = { x: -88, z: 86, r: 7 };
export const CAMP_HILL = { x: -104, z: 124, r: 13, h: 5.5 };
export const CAMP_POND = { x: -70, z: 117.5, r: 7 };
/** the pond's water surface */
export const POND_Y = -0.55;
/** a tall rock outcrop at the camp's north-west corner */
export const CAMP_ROCK = { x: -124, z: 74, r: 6, h: 8 };
/** the trail from the Party Field to the camp's gate, and the camp's own footpaths */
export const CAMP_GATE = { x: -57, z: 63, rot: -0.75 };
export const CAMP_PATHS: [number, number][][] = [
  [
    [-33, 39],
    [-42, 49],
    [-52, 58],
    [-60, 65.5],
    [-66.1, 69.2],
    // over the second bridge (the rapids river)
    [-67.6, 71.6],
    [-73.6, 80.8],
    [-76.5, 84],
    [-83.5, 85.5],
  ],
  // campfire -> over the bridge -> up the hill
  [
    [-91, 91],
    [-95, 97],
    [-97.5, 102.5],
    [-99.5, 108],
    [-102, 114],
    [-104, 119],
  ],
  // campfire -> the pond
  [
    [-83, 90],
    [-78, 98],
    [-71, 104.5],
    [-66, 108.5],
  ],
];
export const CAMP_PATH_HALF = 1.1;
export function distToCampPath(x: number, z: number) {
  let d = Infinity;
  for (const p of CAMP_PATHS) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, distToSegment(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  return d;
}
/** the river: from the foot of the waterfall to the pond */
export const CAMP_RIVER: [number, number][] = chaikin(
  [
    [-129, 88],
    [-120, 92],
    [-110, 97],
    [-100, 101.5],
    [-90, 104],
    [-80.5, 108.5],
    [-75.5, 113],
    [-71.5, 116.5],
  ],
  3,
);
export const RIVER_HALF = 1.5;
export function riverQuery(x: number, z: number) {
  let best = { d: Infinity, x: 0, z: 0, dx: 1, dz: 0 };
  for (let i = 0; i < CAMP_RIVER.length - 1; i++) {
    const [ax, az] = CAMP_RIVER[i];
    const [bx, bz] = CAMP_RIVER[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) {
      const l = Math.sqrt(l2);
      best = { d, x: px, z: pz, dx: dx / l, dz: dz / l };
    }
  }
  return best;
}
/** the water surface of the camp river near (x, z) */
export function riverLevel(x: number, z: number) {
  // runs out level into the pond
  const k = smoothstep(CAMP_POND.r + 5, CAMP_POND.r - 1, Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z));
  return lerp(baseHeight(x, z) - 0.12, POND_Y, k);
}
/** where the footpath crosses the river: the bridge (centre, direction along the deck, length) */
export const BRIDGE = (() => {
  const q = riverQuery(-97.8, 102.4);
  return { x: q.x, z: q.z, heading: Math.atan2(q.dz, -q.dx), len: 7.4, half: 0.95, rise: 1.25 };
})();

// --------------------------------------------------------------------- the rapids river
/**
 * Sungai Jeram: out of the pond, north along the camp's east side, under the trail's second bridge
 * and west past the tents to the lower lake by the rock. It drops a little over two metres on the
 * way, at four rapids with white water and boulders.
 */
export const RAPIDS_RIVER: [number, number][] = chaikin(
  [
    [-66, 114],
    [-62, 109],
    [-61, 101],
    [-61.5, 93],
    [-63, 86],
    [-65.5, 80.5],
    [-70.5, 76],
    [-77, 73],
    [-86, 71.5],
    [-95, 71],
    [-103, 71.5],
    [-110.5, 72.5],
  ],
  3,
);
const RAPIDS_S: number[] = RAPIDS_RIVER.map(() => 0);
for (let i = 0; i < RAPIDS_RIVER.length; i++) RAPIDS_S[i] = i === 0 ? 0 : RAPIDS_S[i - 1] + Math.hypot(RAPIDS_RIVER[i][0] - RAPIDS_RIVER[i - 1][0], RAPIDS_RIVER[i][1] - RAPIDS_RIVER[i - 1][1]);
export const RAPIDS_LEN = RAPIDS_S[RAPIDS_S.length - 1];
/** the four rapids (from .. to, metres along the river) and how far the water drops at each */
export const RAPIDS = [
  [0.15, 0.24, 0.45],
  [0.33, 0.42, 0.5],
  [0.62, 0.71, 0.6],
  [0.8, 0.89, 0.65],
].map(([a, b, drop]) => ({ s0: a * RAPIDS_LEN, s1: b * RAPIDS_LEN, drop }));
/** the lower lake where the rapids river ends */
export const LOW_POOL = { x: -112.5, z: 73, r: 5.5 };
export const LOW_POOL_Y = POND_Y - RAPIDS.reduce((a, r) => a + r.drop, 0);
/** the rapids river's water surface, s metres down from the pond */
export function rapidsLevel(s: number) {
  let y = POND_Y;
  for (const r of RAPIDS) y -= r.drop * smoothstep(r.s0, r.s1, s);
  return y;
}
/** 0..1: how wild the water is (in a rapid) */
export function rapidsWild(s: number) {
  let w = 0;
  for (const r of RAPIDS) w = Math.max(w, smoothstep(r.s0 - 1.5, r.s0 + 1, s) * (1 - smoothstep(r.s1 - 1, r.s1 + 2, s)));
  return w;
}
export function rapidsQuery(x: number, z: number) {
  let best = { d: Infinity, x: 0, z: 0, dx: 1, dz: 0, s: 0 };
  for (let i = 0; i < RAPIDS_RIVER.length - 1; i++) {
    const [ax, az] = RAPIDS_RIVER[i];
    const [bx, bz] = RAPIDS_RIVER[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) {
      const l = Math.sqrt(l2);
      best = { d, x: px, z: pz, dx: dx / l, dz: dz / l, s: RAPIDS_S[i] + l * t };
    }
  }
  return best;
}
/** boulders in the rapids (the canoe bumps off them), staggered so there is always a way through */
export const RAPID_ROCKS = (() => {
  const out: { x: number; z: number; r: number; y: number }[] = [];
  RAPIDS.forEach((rp, k) => {
    for (let j = 0; j < 4; j++) {
      const s = rp.s0 + ((j + 0.5) / 4) * (rp.s1 - rp.s0);
      let i = RAPIDS_S.findIndex((v) => v >= s);
      if (i < 1) i = 1;
      const [ax, az] = RAPIDS_RIVER[i - 1];
      const [bx, bz] = RAPIDS_RIVER[i];
      const l = Math.hypot(bx - ax, bz - az);
      const t = (s - RAPIDS_S[i - 1]) / l;
      const side = (j + k) % 2 ? 1 : -1;
      const off = side * (0.75 + ((j * 7 + k * 3) % 3) * 0.12);
      const x = ax + (bx - ax) * t + (-(bz - az) / l) * off;
      const z = az + (bz - az) * t + ((bx - ax) / l) * off;
      out.push({ x, z, r: 0.38 + ((j + k) % 3) * 0.08, y: rapidsLevel(s) });
    }
  });
  return out;
})();
/** the second bridge, where the trail crosses the rapids river */
export const BRIDGE2 = (() => {
  const q = rapidsQuery(-70.5, 76);
  return { x: q.x, z: q.z, heading: Math.atan2(q.dz, -q.dx), len: 11, half: 0.95, rise: 1.0 };
})();
export const BRIDGES = [BRIDGE, BRIDGE2];
/** how near (x, z) is to the water of either camp river (for keeping trees and tents off the banks) */
export function campWaterDist(x: number, z: number) {
  return Math.min(riverQuery(x, z).d, rapidsQuery(x, z).d, Math.hypot(x - LOW_POOL.x, z - LOW_POOL.z) - LOW_POOL.r + RIVER_HALF);
}

export const TENTS = [
  { x: -96, z: 80, color: '#ff8a3d', kind: 'a' as const, s: 1 },
  { x: -82.5, z: 79, color: '#4fb06a', kind: 'a' as const, s: 1 },
  { x: -79.5, z: 91, color: '#4a8fe7', kind: 'dome' as const, s: 1 },
  { x: -97.5, z: 90.5, color: '#ffd23f', kind: 'dome' as const, s: 0.9 },
  { x: -104, z: 124, color: '#a77bff', kind: 'dome' as const, s: 1.7 },
  { x: -112.5, z: 117, color: '#ff6f91', kind: 'a' as const, s: 1.1 },
  // every tent's door faces the campfire (the big one on the hill looks down over the camp)
].map((t) => ({ ...t, rot: Math.atan2(CAMPFIRE.x - t.x, CAMPFIRE.z - t.z) }));
/** a spot on the hill top with the telescope */
export const TELESCOPE = { x: -99.5, z: 121, rot: -2.4 };
/** where the river falls off the cliff */
export const CAMP_FALL = { x: -131.5, z: 87.6 };
const campE = (x: number, z: number) => Math.hypot((x - CAMP.x) / CAMP.rx, (z - CAMP.z) / CAMP.rz);
export const inCamp = (x: number, z: number) => campE(x, z) < 1.05;
/** 0 outside the campsite .. 1 inside it */
export function campMask(x: number, z: number) {
  return 1 - smoothstep(0.9, 1.25, campE(x, z));
}

// --------------------------------------------------------------------- the edge of the world

/** Anet can go anywhere inside this box; round it the ground rises into hills (rocky cliffs by the camp) */
export const WORLD_BOX = { x0: -132, x1: 124, z0: -134, z1: 136 };
/** how far outside the box (m), 0 inside */
function outside(x: number, z: number) {
  const dx = Math.max(WORLD_BOX.x0 - x, 0, x - WORLD_BOX.x1);
  const dz = Math.max(WORLD_BOX.z0 - z, 0, z - WORLD_BOX.z1);
  return Math.hypot(dx, dz);
}
/** 0..1: how much of a rocky cliff the edge is here (by the camp) */
export function cliffMask(x: number, z: number) {
  return Math.min(1, campMask(x, z) * 1.6) * smoothstep(0.3, 2.5, outside(x, z) + 2.5 - Math.max(0, 1.6 - Math.abs(Math.sin(x * 0.4 + z * 0.3)) * 1.6));
}
function rimHeight(x: number, z: number) {
  const o = outside(x, z);
  const cliff = Math.min(1, campMask(x, z) * 1.6);
  // rolling hills all round, a steep wall of rock by the camp (with ledges)
  const hills = smoothstep(0, 16, o) ** 1.2 * 14 + Math.sin(x * 0.11 + z * 0.07) * 1.2 * smoothstep(2, 10, o);
  const ledges = Math.floor(smoothstep(0, 6, o) * 4) / 4;
  const rock = (smoothstep(0, 4.5, o) * 0.75 + ledges * 0.25) * 17 + Math.sin(x * 0.7 + z * 0.4) * 0.8 * smoothstep(1, 4, o);
  return lerp(hills, rock, cliff);
}
export function clampWorld(pos: { x: number; z: number }) {
  pos.x = Math.max(WORLD_BOX.x0, Math.min(WORLD_BOX.x1, pos.x));
  pos.z = Math.max(WORLD_BOX.z0, Math.min(WORLD_BOX.z1, pos.z));
}

const GLADES = [BROOK_GLADE, APPLE_MEADOW, AGILITY];
function gladeE(x: number, z: number) {
  let e = Infinity;
  for (const g of GLADES) e = Math.min(e, Math.hypot((x - g.x) / g.rx, (z - g.z) / g.rz));
  return e;
}
/** 0 outside the racecourse clearing (and the brook's glade) .. 1 inside it */
export function hippoMask(x: number, z: number) {
  const e = Math.min(Math.hypot((x - HIPPO.x) / HIPPO.rx, (z - HIPPO.z) / HIPPO.rz), gladeE(x, z));
  return 1 - smoothstep(0.92, 1.25, e);
}
export const inHippo = (x: number, z: number) => Math.hypot((x - HIPPO.x) / HIPPO.rx, (z - HIPPO.z) / HIPPO.rz) < 1.02 || gladeE(x, z) < 1.02;

/** the roads the jeep can use: the forest road plus the lanes to the circuit and the racecourse */
const ROADS = [ROAD, PARK_LANE, HIPPO_LANE];
export function distToRoad(x: number, z: number) {
  let d = Infinity;
  for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) d = Math.min(d, distToSegment(x, z, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]));
  return d;
}
/** nearest point on a road centre line */
function nearestOnRoad(x: number, z: number) {
  let best = { x: ROAD[0][0], z: ROAD[0][1], d: Infinity };
  for (const R of ROADS)
    for (let i = 0; i < R.length - 1; i++) {
      const [ax, az] = R[i];
      const [bx, bz] = R[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { x: px, z: pz, d };
    }
  return best;
}
export function distToTrail(x: number, z: number) {
  let d = Infinity;
  for (let i = 0; i < TRAIL.length - 1; i++) d = Math.min(d, distToSegment(x, z, TRAIL[i][0], TRAIL[i][1], TRAIL[i + 1][0], TRAIL[i + 1][1]));
  return d;
}
/** distance to the Root Run's centre line */
export function distToCourse(x: number, z: number) {
  return distToSegment(x, z, COURSE_A.x, COURSE_A.z, COURSE_B.x, COURSE_B.z);
}
/** nearest point on the trail */
function nearestOnTrail(x: number, z: number) {
  let best = { x: TRAIL[0][0], z: TRAIL[0][1], d: Infinity };
  for (let i = 0; i < TRAIL.length - 1; i++) {
    const [ax, az] = TRAIL[i];
    const [bx, bz] = TRAIL[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return best;
}
export const inWild = (x: number, z: number, pad = 0) => Math.hypot(x - WILD.x, z - WILD.z) < WILD.r + pad;
export const inValley = (x: number, z: number, pad = 0) => Math.hypot(x - VALLEY.x, z - VALLEY.z) < VALLEY.r + pad;

/** a bridge's deck: a gentle arch of overlapping platforms */
export function bridgeDeck(f: number, b: { x: number; z: number; heading: number; len: number; rise: number } = BRIDGE) {
  // f: -1 .. 1 along the bridge
  const sx = Math.sin(b.heading) * b.len * 0.5;
  const sz = Math.cos(b.heading) * b.len * 0.5;
  // the deck leans from one bank's height to the other's
  const ends = lerp(baseHeight(b.x - sx, b.z - sz), baseHeight(b.x + sx, b.z + sz), (f + 1) / 2);
  return { x: b.x + sx * f, z: b.z + sz * f, y: ends + 0.12 + b.rise * (1 - f * f) };
}
export const BRIDGE_PLATFORMS: Platform[] = BRIDGES.flatMap((b) => {
  const n = Math.round(b.len * 2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = bridgeDeck(-1 + (i / n) * 2, b);
    return { x: d.x, z: d.z, r: b.half, top: d.y };
  });
});
function player_onBridge(x: number, z: number) {
  return BRIDGES.some((b) => {
    const dx = x - b.x;
    const dz = z - b.z;
    if (Math.abs(dx) > 6 || Math.abs(dz) > 6) return false;
    const along = dx * Math.sin(b.heading) + dz * Math.cos(b.heading);
    const across = dx * Math.cos(b.heading) - dz * Math.sin(b.heading);
    return Math.abs(along) < b.len * 0.5 && Math.abs(across) < b.half;
  });
}
export const MAIN_R = S(40);
const ROAD_ROOM = 3.6;
const TRAIL_ROOM = 3.0;
/** Play area = the forest circle + the road corridor + the valley. Pulls a point back inside it. */
export function clampForestBounds(pos: { x: number; z: number }) {
  // Anet may wander anywhere now: only the edge of the world holds her back
  clampWorld(pos);
}
/** the old play area (the forest circle, roads and clearings): kept for reference */
export function clampForestAreas(pos: { x: number; z: number }) {
  const r = Math.hypot(pos.x, pos.z);
  if (r <= MAIN_R) return;
  const dv = Math.hypot(pos.x - VALLEY.x, pos.z - VALLEY.z);
  const vr = VALLEY.r - 1;
  if (dv <= vr) return;
  const n = nearestOnRoad(pos.x, pos.z);
  if (n.d <= ROAD_ROOM) return;
  const ex = (pos.x - PARK.x) / PARK.rx;
  const ez = (pos.z - PARK.z) / PARK.rz;
  const e = Math.hypot(ex, ez);
  if (e <= 1) return;
  const hx = (pos.x - HIPPO.x) / HIPPO.rx;
  const hz = (pos.z - HIPPO.z) / HIPPO.rz;
  const he = Math.hypot(hx, hz);
  if (he <= 1) return;
  if (gladeE(pos.x, pos.z) <= 1) return;
  const dw = Math.hypot(pos.x - WILD.x, pos.z - WILD.z);
  const wr = WILD.r - 1;
  if (dw <= wr) return;
  const tn = nearestOnTrail(pos.x, pos.z);
  if (tn.d <= TRAIL_ROOM) return;
  const dg = Math.hypot(pos.x - GIANT.x, pos.z - GIANT.z);
  const gr = GIANT.r - 1;
  if (dg <= gr) return;
  // nearest of the six shapes
  const opts = [
    { x: WILD.x + ((pos.x - WILD.x) * wr) / dw, z: WILD.z + ((pos.z - WILD.z) * wr) / dw },
    { x: GIANT.x + ((pos.x - GIANT.x) * gr) / dg, z: GIANT.z + ((pos.z - GIANT.z) * gr) / dg },
    { x: tn.x + ((pos.x - tn.x) * TRAIL_ROOM) / tn.d, z: tn.z + ((pos.z - tn.z) * TRAIL_ROOM) / tn.d },
    { x: (pos.x * MAIN_R) / r, z: (pos.z * MAIN_R) / r },
    { x: VALLEY.x + ((pos.x - VALLEY.x) * vr) / dv, z: VALLEY.z + ((pos.z - VALLEY.z) * vr) / dv },
    { x: n.x + ((pos.x - n.x) * ROAD_ROOM) / n.d, z: n.z + ((pos.z - n.z) * ROAD_ROOM) / n.d },
    { x: PARK.x + (ex / e) * PARK.rx, z: PARK.z + (ez / e) * PARK.rz },
    { x: HIPPO.x + (hx / he) * HIPPO.rx, z: HIPPO.z + (hz / he) * HIPPO.rz },
    ...GLADES.map((g) => {
      const gx = (pos.x - g.x) / g.rx;
      const gz = (pos.z - g.z) / g.rz;
      const ge = Math.hypot(gx, gz);
      return { x: g.x + (gx / ge) * g.rx, z: g.z + (gz / ge) * g.rz };
    }),
  ];
  let best = opts[0];
  let bd = Infinity;
  for (const o of opts) {
    const d = Math.hypot(o.x - pos.x, o.z - pos.z);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  pos.x = best.x;
  pos.z = best.z;
}

/** Ground height before the stream is carved in. */
function baseHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  // the gentle rolling ground was shaped on the smaller map: stretch it with the map
  const u = x / K;
  const w = z / K;
  let h = Math.sin(u * 0.085) * 0.55 + Math.cos(w * 0.07 + 1.3) * 0.5 + Math.sin((u + w) * 0.16) * 0.22 + Math.cos(u * 0.31 - w * 0.23) * 0.08;
  // flat central glade where the fairy lives
  h *= lerp(0.25, 1, smoothstep(S(3), S(13), Math.hypot(x - FAIRY_POS.x, z - FAIRY_POS.z)));
  // the Party Field is flat too
  h *= lerp(0.15, 1, smoothstep(PARTY.r, PARTY.r + 6, Math.hypot(x - PARTY.x, z - PARTY.z)));
  // rising hills around the edge of the playable area, opened up for the jeep road, the valley and the circuit
  const dv = Math.hypot(x - VALLEY.x, z - VALLEY.z);
  const pm = Math.max(parkMask(x, z), hippoMask(x, z));
  const dW = Math.hypot(x - WILD.x, z - WILD.z);
  const dG = Math.hypot(x - GIANT.x, z - GIANT.z);
  const cE = campE(x, z);
  const hill =
    Math.min(
      smoothstep(GIANT.r - 2, GIANT.r + 16, dG),
      smoothstep(S(33), S(58), r),
      smoothstep(VALLEY.r - 2, VALLEY.r + 22, dv),
      r > S(30) ? smoothstep(4.5, 17, distToRoad(x, z)) : 1,
      smoothstep(WILD.r - 2, WILD.r + 18, dW),
      r > S(30) ? smoothstep(3.2, 14, distToTrail(x, z)) : 1,
      smoothstep(0.95, 1.45, cE),
      r > S(30) ? smoothstep(3.2, 14, distToCampPath(x, z)) : 1,
      r > S(30) ? smoothstep(3.6, 15, distToHomeLane(x, z)) : 1,
      smoothstep(0.9, 1.6, homeE(x, z)),
    ) * (1 - pm);
  h += hill * 9;
  // Taman Rimba is a gentle, nearly flat clearing; Fern Lake sits in a hollow, the Root Run over a mud pit
  if (dW < WILD.r + 6) {
    h *= lerp(0.3, 1, smoothstep(WILD.r - 6, WILD.r + 4, dW));
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    h = lerp(h, -1.5, 1 - smoothstep(LAKE.r * 0.55, LAKE.r + 2.2, dl));
    h -= 0.35 * (1 - smoothstep(COURSE_HALF - 0.6, COURSE_HALF + 0.5, distToCourse(x, z)));
  }
  // the Giant Tree's clearing is nearly flat
  if (dG < GIANT.r + 6) h *= lerp(0.1, 1, smoothstep(GIANT.r - 2, GIANT.r + 5, dG));
  // the festival square is flat, the circuit's clearing nearly so
  h *= lerp(0.12, 1, smoothstep(PLAZA.r, PLAZA.r + 7, dv));
  h *= 1 - pm * 0.6;
  // the racecourse turf is flat and smooth (the grandstand side a touch higher)
  const hm = hippoMask(x, z);
  if (hm > 0) h = lerp(h, 0.15 + Math.sin(x * 0.05) * 0.12, hm * 0.85);
  // cliff behind the waterfall
  const dw = Math.hypot((x - WATERFALL.x) * 0.6, z - (WATERFALL.z - 3.5));
  h += (1 - smoothstep(2, 9, dw)) * 4.2;
  // pond basin
  const dp = Math.hypot(x - POND.x, z - POND.z);
  h = lerp(h, -1.5, 1 - smoothstep(POND.r * 0.55, POND.r + 2.2, dp));
  // the campsite: nearly flat ground, the camping hill, the rock outcrop and the pond
  if (cE < 1.3) {
    h *= lerp(0.35, 1, smoothstep(0.85, 1.2, cE));
    const dh = Math.hypot(x - CAMP_HILL.x, z - CAMP_HILL.z);
    if (dh < CAMP_HILL.r) h += CAMP_HILL.h * (0.5 + 0.5 * Math.cos((Math.PI * dh) / CAMP_HILL.r)) * (1 - 0.12 * smoothstep(0, 3, 3 - dh));
    const dr = Math.hypot(x - CAMP_ROCK.x, z - CAMP_ROCK.z);
    const jag = Math.sin(Math.atan2(z - CAMP_ROCK.z, x - CAMP_ROCK.x) * 5) * 0.6;
    if (dr < CAMP_ROCK.r + 2) h += (CAMP_ROCK.h + Math.sin(x * 1.3) * 0.6) * (1 - smoothstep(CAMP_ROCK.r - 1.6 + jag, CAMP_ROCK.r + 0.4 + jag, dr));
    const dpd = Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z);
    h = lerp(h, -1.05, 1 - smoothstep(CAMP_POND.r - 2, CAMP_POND.r + 1.2, dpd));
  }
  // Anet's house and garden stand on flat ground
  const hf = homeFlat(x, z);
  if (hf > 0) h = lerp(h, HOME_Y - 0.02 + Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.02 * (1 - hf), hf);
  // the edge of the world: hills, or a wall of rock behind the camp
  h += rimHeight(x, z);
  // the circuit: earth ramps, and the puddles sit a little lower
  if (pm > 0) {
    const q = trackQuery(x, z, 6);
    if (q && q.d < TRACK_HALF + 6) h += rampHeight(q) - mudAt(x, z, q) * 0.14;
  }
  return h;
}

// --------------------------------------------------------------------- the stream (leaf race)

/**
 * A little stream from a spring in the north-west hills down into the pond. It crosses no path.
 * Anet can wade through it; the leaf race rides it from the spring to the pond.
 */
const STREAM_CTRL: [number, number][] = [
  [-25, -34.5],
  [-20, -31],
  [-15, -28],
  [-10, -29.5],
  [-5, -28.5],
  [-1, -25.5],
  [3, -23.5],
  [7, -22.2],
].map(([x, z]) => [S(x), S(z)] as [number, number]);
// the last bends lead into the pond (kept at the same distance from it)
STREAM_CTRL.push([POND.x - 7, POND.z - 2.6], [POND.x - 4.4, POND.z - 1.4]);
/** half the width of the water */
export const STREAM_HALF = 1.6;
function chaikin(pts: [number, number][], n: number): [number, number][] {
  let p = pts;
  for (let k = 0; k < n; k++) {
    const out: [number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}
/** centre line sampled every ~0.5 m: position, distance along the stream and water level */
export const STREAM: { x: number; z: number; s: number; level: number }[] = (() => {
  const raw = chaikin(STREAM_CTRL, 3);
  const pts: { x: number; z: number; s: number; level: number }[] = [];
  let s = 0;
  for (let i = 0; i < raw.length - 1; i++) {
    const [ax, az] = raw[i];
    const [bx, bz] = raw[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(l / 0.5));
    for (let k = 0; k < n; k++) pts.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n, s: s + (l * k) / n, level: 0 });
    s += l;
  }
  const last = raw[raw.length - 1];
  pts.push({ x: last[0], z: last[1], s, level: 0 });
  // the water always runs downhill and stays below the banks; it ends at the pond's level
  let level = Infinity;
  for (const p of pts) {
    const bank = Math.min(...[-1, 1].map((side) => baseHeight(p.x + side * 1.2, p.z + side * 1.2)), baseHeight(p.x, p.z));
    level = Math.min(level - 0.006, bank - 0.32);
    p.level = Math.max(WATER_LEVEL, level);
  }
  return pts;
})();
export const STREAM_LEN = STREAM[STREAM.length - 1].s;
/** where the stream flows into the pond (its ribbon stops here) */
export const STREAM_MOUTH_S = STREAM.find((p) => Math.hypot(p.x - POND.x, p.z - POND.z) < POND.r + 1.65)?.s ?? STREAM_LEN;
/** leaf race: the start (a little dock just inside the walkable area) and the finish arch before the pond */
export const RACE_START_S = (STREAM.find((p) => Math.hypot(p.x, p.z) < S(36))?.s ?? 2) + 0.6;
export const RACE_END_S = STREAM_MOUTH_S - 2.2;
const SB = STREAM.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), x1: Math.max(b.x1, p.x), z0: Math.min(b.z0, p.z), z1: Math.max(b.z1, p.z) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });

/** distance to the stream's centre line and the matching distance along it (and its water level) */
export function streamQuery(x: number, z: number) {
  if (x < SB.x0 - 5 || x > SB.x1 + 5 || z < SB.z0 - 5 || z > SB.z1 + 5) return null;
  let best = Infinity;
  let bs = 0;
  let bl = 0;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const a = STREAM[i];
    const b = STREAM[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
    if (d < best) {
      best = d;
      bs = a.s + (b.s - a.s) * t;
      bl = a.level + (b.level - a.level) * t;
    }
  }
  return { d: best, s: bs, level: bl };
}

/** point on the stream at distance s: position, flow direction and water level */
export function streamAt(s: number) {
  const c = Math.max(0, Math.min(STREAM_LEN - 0.001, s));
  let i = 0;
  while (i < STREAM.length - 2 && STREAM[i + 1].s < c) i++;
  const a = STREAM[i];
  const b = STREAM[i + 1];
  const t = (c - a.s) / (b.s - a.s || 1);
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, level: a.level + (b.level - a.level) * t };
}

/** the brook's water surface (just below the grass round it) */
export function brookLevel(x: number, z: number) {
  return baseHeight(x, z) - 0.1;
}
/** a water channel at `level`, `half` wide, `deep` deep in the middle, with banks up to the ground */
function carveChannel(h: number, level: number, d: number, half: number, deep: number) {
  if (d <= half) return Math.min(h, level - 0.15 - deep * (1 - (d / half) ** 2));
  const bank = 1.4 + Math.max(0, h - level) * 1.1;
  return Math.min(h, lerp(level - 0.15, h, smoothstep(half, half + bank, d)));
}
export function terrainHeight(x: number, z: number) {
  let h = baseHeight(x, z);
  // the brook by the stable: a shallow channel with soft banks, a little deeper in the pool
  if (Math.abs(x - BROOK_GLADE.x) < 18 && Math.abs(z - BROOK_GLADE.z) < 14) {
    const bd = brookDist(x, z);
    if (bd < BROOK_HALF + 0.9) {
      const k = Math.max(0, bd / BROOK_HALF);
      const deep = Math.hypot(x - BATH_POOL.x, z - BATH_POOL.z) < BATH_POOL.r + 0.5 ? 0.32 : 0.26;
      const bed = h - 0.1 - deep * (1 - Math.min(1, k) ** 2);
      h = bd <= BROOK_HALF ? bed : lerp(h - 0.1, h, smoothstep(BROOK_HALF, BROOK_HALF + 0.9, bd));
    }
  }
  // the camp river: a channel with soft banks
  if (Math.abs(x - CAMP.x) < CAMP.rx + 8 && Math.abs(z - CAMP.z) < CAMP.rz + 8) {
    const rq = riverQuery(x, z);
    if (rq.d < RIVER_HALF + 1.4) {
      const k = Math.min(1, rq.d / RIVER_HALF);
      const bed = h - 0.15 - 0.45 * (1 - k * k);
      h = rq.d <= RIVER_HALF ? bed : lerp(h - 0.15, h, smoothstep(RIVER_HALF, RIVER_HALF + 1.4, rq.d));
    }
    // the rapids river cuts down into the ground as it drops (wider banks where it is deeper)
    const pq = rapidsQuery(x, z);
    if (pq.d < RIVER_HALF + 6) h = carveChannel(h, rapidsLevel(pq.s), pq.d, RIVER_HALF, 0.5);
    const lp = Math.hypot(x - LOW_POOL.x, z - LOW_POOL.z);
    if (lp < LOW_POOL.r + 7) h = carveChannel(h, LOW_POOL_Y, lp, LOW_POOL.r, 0.7);
  }
  const q = streamQuery(x, z);
  if (!q || q.d > STREAM_HALF + 1.8) return h;
  // a shallow channel: deepest in the middle, a gentle bank up to the grass
  const bed = q.level - 0.12 - 0.3 * (1 - Math.min(1, q.d / STREAM_HALF) ** 2);
  if (q.d <= STREAM_HALF) return Math.min(h, bed);
  return lerp(Math.min(h, q.level - 0.12), h, smoothstep(STREAM_HALF, STREAM_HALF + 1.8, q.d));
}

// --------------------------------------------------------------------- quest objects

export interface Spot {
  id: string;
  x: number;
  z: number;
  /** height above ground (or absolute when `abs` is true) */
  y: number;
  abs?: boolean;
}

/** Mushroom steps: a little parkour to reach a star. */
const MA = P(-9, 5.5);
const MUSH_STEPS = [
  { x: MA.x, z: MA.z, r: 1.25, h: 0.85 },
  { x: MA.x - 2.2, z: MA.z + 1.9, r: 1.25, h: 1.65 },
  { x: MA.x - 4.6, z: MA.z + 0.7, r: 1.45, h: 2.45 },
];
const STUMPS = P(7.8, 10.6);
const ROCKS2 = P(-4.5, -22.5);

export const PLATFORM_DEFS = [
  ...MUSH_STEPS.map((m) => ({ ...m, kind: 'mushroom' as const })),
  { x: STUMPS.x, z: STUMPS.z, r: 1.1, h: 0.75, kind: 'stump' as const },
  { x: STUMPS.x + 1.8, z: STUMPS.z + 1.8, r: 0.9, h: 1.45, kind: 'stump' as const },
  { x: ROCKS2.x, z: ROCKS2.z, r: 1.4, h: 0.7, kind: 'rock' as const },
  { x: ROCKS2.x - 2.1, z: ROCKS2.z - 1.9, r: 1.3, h: 1.45, kind: 'rock' as const },
  { ...P(4.5, 4.5), r: 0.85, h: 0.55, kind: 'stump' as const },
];

export const PLATFORMS: Platform[] = PLATFORM_DEFS.map((p) => ({ x: p.x, z: p.z, r: p.r, top: terrainHeight(p.x, p.z) + p.h }));

/** Lily pads across the pond to a little island with a golden lotus (jump from pad to pad). */
export const LILY_START = { x: POND.x - 6.5, z: POND.z + 1 };
export const LILY_PADS = [
  { x: POND.x - 4.8, z: POND.z + 1.3, r: 0.6 },
  { x: POND.x - 3.6, z: POND.z - 0.4, r: 0.6 },
  { x: POND.x - 2.1, z: POND.z - 1.2, r: 0.6 },
];
export const LOTUS_ISLAND = { x: POND.x - 0.6, z: POND.z, r: 1.0 };
export const LILY_TOP = WATER_LEVEL + 0.07;
export const LILY_PLATFORMS: Platform[] = [
  ...LILY_PADS.map((p) => ({ x: p.x, z: p.z, r: p.r, top: LILY_TOP })),
  { x: LOTUS_ISLAND.x, z: LOTUS_ISLAND.z, r: LOTUS_ISLAND.r, top: LILY_TOP + 0.12 },
];

/** Spring mushroom under the giant lantern tree: bounce up onto a branch with a lantern treasure. */
export const SPRING = { ...P(13.5, 11.0), r: 0.75, h: 0.65, bounce: 12.5 };
export const BRANCH = { x: SPRING.x, z: SPRING.z - 2, r: 0.95, h: 2.8 };
export const SPRING_PLATFORMS: Platform[] = [
  { x: SPRING.x, z: SPRING.z, r: SPRING.r, top: terrainHeight(SPRING.x, SPRING.z) + SPRING.h, bounce: SPRING.bounce },
  { x: BRANCH.x, z: BRANCH.z, r: BRANCH.r, top: terrainHeight(BRANCH.x, BRANCH.z) + BRANCH.h },
];

// --------------------------------------------------------------------- Taman Rimba games

/** the fishing pier: a wooden walkway from the east shore of Fern Lake out over the water */
export const PIER = (() => {
  const x0 = LAKE.x + LAKE.r + 1.8;
  const x1 = LAKE.x + 2.4;
  const top = Math.max(terrainHeight(x0, LAKE.z), WATER_LEVEL) + 0.28;
  return { x0, x1, z: LAKE.z, top, half: 0.75 };
})();
export const PIER_PLATFORMS: Platform[] = (() => {
  const out: Platform[] = [];
  for (let x = PIER.x0; x >= PIER.x1 - 0.01; x -= 0.55) out.push({ x, z: PIER.z, r: PIER.half, top: PIER.top });
  return out;
})();
/** where the float lands when Anet casts from the end of the pier */
export const CAST_SPOT = { x: PIER.x1 - 3.4, z: PIER.z };

/**
 * The Root Run, east to west: a start deck, three stumps that get higher, a bouncy mushroom up to a
 * tall stump (the checkpoint), a long log beam, stepping stones and the finish deck. Falling into the
 * mud sends Anet back to the last deck she stood on.
 */
export const COURSE_DEFS: { x: number; z: number; r: number; h: number; kind: 'deck' | 'stump' | 'mushroom' | 'log' | 'stone'; bounce?: number; check?: boolean }[] = [
  { x: -84.2, z: 8.2, r: 1.6, h: 0.45, kind: 'deck', check: true },
  { x: -86.8, z: 7.4, r: 0.8, h: 0.6, kind: 'stump' },
  { x: -89.0, z: 8.8, r: 0.75, h: 0.8, kind: 'stump' },
  { x: -91.2, z: 7.6, r: 0.72, h: 1.0, kind: 'stump' },
  { x: -93.4, z: 8.5, r: 0.85, h: 0.5, kind: 'mushroom', bounce: 11.2 },
  { x: -95.8, z: 9.2, r: 1.05, h: 2.2, kind: 'stump', check: true },
  ...[0, 1, 2, 3, 4, 5].map((k) => ({ x: -97.4 - k * 0.78, z: 9.2 - k * 0.1, r: 0.5, h: 2.0 - k * 0.08, kind: 'log' as const })),
  { x: -103.2, z: 8.0, r: 0.68, h: 0.75, kind: 'stone' },
  { x: -105.3, z: 9.3, r: 0.62, h: 0.75, kind: 'stone' },
  { x: -107.4, z: 8.1, r: 0.68, h: 0.75, kind: 'stone' },
  { x: -109.9, z: 8.7, r: 1.6, h: 0.45, kind: 'deck' },
];
export const COURSE_PLATFORMS: Platform[] = COURSE_DEFS.map((p) => ({ x: p.x, z: p.z, r: p.r, top: terrainHeight(p.x, p.z) + p.h, bounce: p.bounce }));
export const COURSE_START = 0;
export const COURSE_FINISH = COURSE_DEFS.length - 1;

/** Night forest: lantern posts beside the paths (unlit by day) and fireflies to catch. */
function besidePath(pi: number, si: number, t: number, side: number, off = 1.9) {
  const a = PATHS[pi][si];
  const b = PATHS[pi][si + 1];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  return { x: a[0] + dx * t + (-dz / l) * off * side, z: a[1] + dz * t + (dx / l) * off * side };
}
export const LANTERN_POSTS = [
  { id: 'lamp-1', ...besidePath(0, 0, 0.55, 1) },
  { id: 'lamp-2', ...besidePath(1, 1, 0.5, -1) },
  { id: 'lamp-3', ...besidePath(2, 2, 0.5, -1) },
  { id: 'lamp-4', ...besidePath(3, 1, 0.5, -1) },
  { id: 'lamp-5', ...besidePath(1, 3, 0.5, 1) },
];
export const FIREFLY_SPOTS = [
  [4, 12],
  [-8, 3],
  [12, -12],
  [-16, -7],
  [-19, -17],
  [6, -20],
  [17, 2],
  [-2.5, -12.5],
  [-22, 6],
  [22, -6],
].map(([x, z], i) => ({ id: `ff-${i}`, ...P(x, z) }));

/** Mama duck waits on the south shore; her four ducklings got lost in the forest. */
export const MAMA_DUCK = { x: POND.x + 1.2, z: POND.z + 7 };
export const DUCKLING_SPOTS = [
  { id: 'duckling-1', ...P(-3, 17) },
  { id: 'duckling-2', ...P(-17, -10) },
  { id: 'duckling-3', ...P(-6, -17) },
  { id: 'duckling-4', ...P(6, -26) },
];
/** where the duck family swims (east part of the pond, clear of the lily pads) */
export const DUCK_SWIM = { x: POND.x + 2.4, z: POND.z, r: 1.5 };

const top = (i: number) => PLATFORMS[i].top;

export const STARS: Spot[] = [
  { id: 'star-mushroom', x: MUSH_STEPS[2].x, z: MUSH_STEPS[2].z, y: top(2) + 1.0, abs: true },
  { id: 'star-pond', x: POND.x - 7.5, z: POND.z - 5.5, y: 1.0 },
  { id: 'star-flowers', x: ARENA.x, z: ARENA.z, y: 1.0 },
  { id: 'star-stump', x: PLATFORM_DEFS[4].x, z: PLATFORM_DEFS[4].z, y: top(4) + 1.0, abs: true },
  { id: 'star-rocks', x: PLATFORM_DEFS[6].x, z: PLATFORM_DEFS[6].z, y: top(6) + 1.0, abs: true },
];

export const TREASURES: Spot[] = [
  { id: 'chest-west', ...P(-25.5, 4.5), y: 0 },
  { id: 'chest-east', ...P(27.5, 3.0), y: 0 },
  { id: 'chest-north', ...P(-3.5, -32.5), y: 0 },
];

function coinsAlong(prefix: string, pts: [number, number][], count: number): Spot[] {
  const out: Spot[] = [];
  let total = 0;
  const seg: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    seg.push(l);
    total += l;
  }
  for (let k = 0; k < count; k++) {
    let d = ((k + 0.5) / count) * total;
    let i = 0;
    while (i < seg.length - 1 && d > seg[i]) {
      d -= seg[i];
      i++;
    }
    const t = d / seg[i];
    out.push({ id: `${prefix}-${k}`, x: S(lerp(pts[i][0], pts[i + 1][0], t)), z: S(lerp(pts[i][1], pts[i + 1][1], t)), y: 0.75 });
  }
  return out;
}

export const COINS: Spot[] = [
  ...coinsAlong('coin-a', [[0.5, 13], [-0.5, 6]], 4),
  ...coinsAlong('coin-b', [[4, -8], [14, -9.2]], 5),
  ...coinsAlong('coin-c', [[-8, -6], [-18, -13]], 5),
  ...coinsAlong('coin-d', [[3.5, 1], [10, 7.5]], 4),
  ...coinsAlong('coin-e', [[12, -27], [3, -28]], 4),
];

// --------------------------------------------------------------------- decoration

export interface TreeDef {
  x: number;
  z: number;
  s: number;
  hue: number;
  variant: number;
  rot: number;
}

const KEEP_CLEAR: { x: number; z: number; r: number }[] = [
  { x: FAIRY_POS.x, z: FAIRY_POS.z, r: 8.5 },
  { x: PARTY.x, z: PARTY.z, r: PARTY.r + 3 },
  { x: HOUSE.x, z: HOUSE.z, r: 3 },
  { x: SPAWN.x, z: SPAWN.z, r: 4 },
  { x: POND.x, z: POND.z, r: POND.r + 3 },
  { x: WAND_POS.x, z: WAND_POS.z, r: 3.5 },
  { x: RABBIT_POS.x, z: RABBIT_POS.z, r: 3 },
  ...STARS.map((s) => ({ x: s.x, z: s.z, r: 3 })),
  ...TREASURES.map((s) => ({ x: s.x, z: s.z, r: 2.2 })),
  ...PLATFORM_DEFS.map((p) => ({ x: p.x, z: p.z, r: p.r + 1.6 })),
];

const clearAt = (x: number, z: number, extra = 0) => KEEP_CLEAR.every((k) => Math.hypot(x - k.x, z - k.z) > k.r + extra) && distToPath(x, z) > 2.6 + extra;

function genTrees(): TreeDef[] {
  const rnd = mulberry32(7);
  const trees: TreeDef[] = [];
  const tryAdd = (x: number, z: number, s: number, minGap: number) => {
    if (!clearAt(x, z, s * 0.6)) return;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < minGap * (t.s + s) * 0.5)) return;
    trees.push({ x, z, s, hue: rnd(), variant: Math.floor(rnd() * 5), rot: rnd() * Math.PI * 2 });
  };
  // the outer ring (the edge of the forest): still a wall of trees, but with room between them
  for (let i = 0; i < 520; i++) {
    const a = rnd() * Math.PI * 2;
    const r = S(34) + rnd() * S(19);
    tryAdd(Math.cos(a) * r, Math.sin(a) * r, 1.1 + rnd() * 0.9, 4.3);
  }
  // natural groves: trees grow in loose clusters with open clearings between them
  for (let c = 0; c < 22; c++) {
    const a = rnd() * Math.PI * 2;
    const r = S(10) + rnd() * S(24);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n * 4; k++) tryAdd(cx + (rnd() - 0.5) * 11, cz + (rnd() - 0.5) * 11, 0.7 + rnd() * 0.75, 5.2);
  }
  // a few lone trees in the clearings
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = S(8) + rnd() * S(27);
    tryAdd(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rnd() * 0.6, 8.5);
  }
  return trees;
}

const TREES_ALL = genTrees();
const clearOfStream = (x: number, z: number, r: number) => {
  const q = streamQuery(x, z);
  return !q || q.d > STREAM_HALF + r;
};
const clearOfRoad = (x: number, z: number, r: number) => distToRoad(x, z) > ROAD_HALF + 1.4 + r && !inValley(x, z, 1 + r) && parkMask(x, z) < 0.05 && hippoMask(x, z) < 0.05;
/** trees round the valley and along the road outside the forest circle */
function genValleyTrees(): TreeDef[] {
  const rnd = mulberry32(91);
  const out: TreeDef[] = [];
  const add = (x: number, z: number, s: number, gap: number) => {
    if (Math.hypot(x, z) < MAIN_R + 4) return;
    if (!clearOfRoad(x, z, s * 0.9 + 0.8)) return;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < gap * (t.s + s) * 0.5)) return;
    out.push({ x, z, s, hue: rnd(), variant: Math.floor(rnd() * 5), rot: rnd() * Math.PI * 2 });
  };
  for (let i = 0; i < 320; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = VALLEY.r + 1.5 + rnd() * 20;
    add(VALLEY.x + Math.cos(a) * rr, VALLEY.z + Math.sin(a) * rr, 1.0 + rnd() * 1.0, 3.8);
  }
  // round the Mud Circuit's clearing
  for (let i = 0; i < 170; i++) {
    const a = rnd() * Math.PI * 2;
    const e = 1.28 + rnd() * 0.45;
    add(PARK.x + Math.cos(a) * PARK.rx * e, PARK.z + Math.sin(a) * PARK.rz * e, 1.0 + rnd() * 1.0, 3.8);
  }
  // round the racecourse's clearing
  for (let i = 0; i < 190; i++) {
    const a = rnd() * Math.PI * 2;
    const e = 1.27 + rnd() * 0.45;
    add(HIPPO.x + Math.cos(a) * HIPPO.rx * e, HIPPO.z + Math.sin(a) * HIPPO.rz * e, 1.0 + rnd() * 1.0, 3.8);
  }
  // both sides of the road through the hills
  for (let i = 0; i < 220; i++) {
    const k = Math.floor(rnd() * (ROAD.length - 1));
    const t = rnd();
    const [ax, az] = ROAD[k];
    const [bx, bz] = ROAD[k + 1];
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 5 + rnd() * 14;
    const l = Math.hypot(bx - ax, bz - az);
    add(ax + (bx - ax) * t + (-(bz - az) / l) * off * side, az + (bz - az) * t + ((bx - ax) / l) * off * side, 0.9 + rnd() * 1.0, 3.8);
  }
  // a few lone shade trees inside the valley (not on the square)
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = PLAZA.r + 5 + rnd() * (VALLEY.r - PLAZA.r - 6);
    const x = VALLEY.x + Math.cos(a) * rr;
    const z = VALLEY.z + Math.sin(a) * rr;
    if (distToRoad(x, z) < ROAD_HALF + 3) continue;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 7)) continue;
    out.push({ x, z, s: 0.8 + rnd() * 0.5, hue: rnd(), variant: Math.floor(rnd() * 5), rot: rnd() * Math.PI * 2 });
  }
  return out;
}
export const VALLEY_TREES = genValleyTrees();

/** keep the park's play spots free of trees and big decoration */
const clearInWild = (x: number, z: number, r: number) =>
  Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 2.2 + r &&
  Math.hypot(x - BUG_MEADOW.x, z - BUG_MEADOW.z) > BUG_MEADOW.r * 0.55 + r &&
  distToCourse(x, z) > COURSE_HALF + 2 + r &&
  distToTrail(x, z) > 2.6 + r &&
  Math.abs(z - PIER.z) + Math.max(0, x - PIER.x0 - 3) > 1.6 + r &&
  [KORO, TITA, RIO, WILD_SIGN].every((k) => Math.hypot(x - k.x, z - k.z) > 2.4 + r) &&
  Math.hypot(x - (WILD.x + 12), z - WILD.z) > 6 + r &&
  Math.hypot(x - GIANT.x, z - GIANT.z) > GIANT.r + 1.5 + r;
/** the forest round Taman Rimba and along its trail */
function genWildTrees(): TreeDef[] {
  const rnd = mulberry32(131);
  const out: TreeDef[] = [];
  const add = (x: number, z: number, s: number, gap: number) => {
    if (Math.hypot(x, z) < MAIN_R + 3) return;
    if (!clearInWild(x, z, s * 0.6)) return;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < gap * (t.s + s) * 0.5)) return;
    out.push({ x, z, s, hue: rnd(), variant: Math.floor(rnd() * 5), rot: rnd() * Math.PI * 2 });
  };
  // a wall of trees round the clearing
  for (let i = 0; i < 360; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = WILD.r + 0.5 + rnd() * 20;
    add(WILD.x + Math.cos(a) * rr, WILD.z + Math.sin(a) * rr, 1.0 + rnd() * 1.0, 3.9);
  }
  // both sides of the trail
  for (let i = 0; i < 200; i++) {
    const k = Math.floor(rnd() * (TRAIL.length - 1));
    const t = rnd();
    const [ax, az] = TRAIL[k];
    const [bx, bz] = TRAIL[k + 1];
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 3.6 + rnd() * 14;
    const l = Math.hypot(bx - ax, bz - az);
    add(ax + (bx - ax) * t + (-(bz - az) / l) * off * side, az + (bz - az) * t + ((bx - ax) / l) * off * side, 0.9 + rnd() * 1.0, 3.8);
  }
  // a few shade trees inside the park
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * (WILD.r - 3);
    add(WILD.x + Math.cos(a) * rr, WILD.z + Math.sin(a) * rr, 0.8 + rnd() * 0.5, 7.5);
  }
  return out;
}
export const WILD_TREES = genWildTrees();
/** is (x, z) clear of the camp's paths, river, tents, campfire, hill top, pond and rock (by r)? */
const clearInCamp = (x: number, z: number, r: number) =>
  distToCampPath(x, z) > CAMP_PATH_HALF + 1.4 + r &&
  campWaterDist(x, z) > RIVER_HALF + 1.2 + r &&
  Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) > CAMPFIRE.r + 6 + r &&
  Math.hypot(x - CAMP_HILL.x, z - CAMP_HILL.z) > 7 + r &&
  Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) > CAMP_POND.r + 2.5 + r &&
  Math.hypot(x - CAMP_ROCK.x, z - CAMP_ROCK.z) > CAMP_ROCK.r + 1.5 + r &&
  Math.hypot(x - CAMP_GATE.x, z - CAMP_GATE.z) > 4 + r &&
  TENTS.every((t) => Math.hypot(x - t.x, z - t.z) > 3.4 * t.s + r);
/** pines and oaks round the campsite, along its trail and on the slopes below the cliffs */
function genCampTrees(): TreeDef[] {
  const rnd = mulberry32(211);
  const out: TreeDef[] = [];
  const add = (x: number, z: number, s: number, gap: number) => {
    if (x < WORLD_BOX.x0 + 1 || z > WORLD_BOX.z1 - 1) return;
    if (!clearInCamp(x, z, s * 0.6)) return;
    if (Math.hypot(x - PARTY.x, z - PARTY.z) < PARTY.r + 4) return;
    if (Math.hypot(x - GIANT.x, z - GIANT.z) < GIANT.r + 4) return;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < gap * (t.s + s) * 0.5)) return;
    out.push({ x, z, s, hue: rnd(), variant: Math.floor(rnd() * 5), rot: rnd() * Math.PI * 2 });
  };
  // a ring of woods round the camp
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2;
    const e = 0.8 + rnd() * 0.55;
    add(CAMP.x + Math.cos(a) * CAMP.rx * e, CAMP.z + Math.sin(a) * CAMP.rz * e, 1.0 + rnd() * 0.9, 3.6);
  }
  // shady groves inside the camp
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const e = Math.sqrt(rnd()) * 0.8;
    add(CAMP.x + Math.cos(a) * CAMP.rx * e, CAMP.z + Math.sin(a) * CAMP.rz * e, 0.9 + rnd() * 0.6, 6.5);
  }
  // both sides of the trail from the Party Field
  const trail = CAMP_PATHS[0];
  for (let i = 0; i < 120; i++) {
    const k = Math.floor(rnd() * (trail.length - 1));
    const t = rnd();
    const [ax, az] = trail[k];
    const [bx, bz] = trail[k + 1];
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 3.4 + rnd() * 10;
    const l = Math.hypot(bx - ax, bz - az);
    add(ax + (bx - ax) * t + (-(bz - az) / l) * off * side, az + (bz - az) * t + ((bx - ax) / l) * off * side, 0.9 + rnd() * 0.9, 3.8);
  }
  return out;
}
export const CAMP_TREES = genCampTrees();

/** keep the house's garden and its lane free of the forest's trees */
const clearOfHome = (x: number, z: number, r: number) => homeE(x, z) > 1.02 + r * 0.06 && distToHomeLane(x, z) > 2.8 + r;
/** woods round Anet's garden and along her lane */
function genHomeTrees(): TreeDef[] {
  const rnd = mulberry32(307);
  const out: TreeDef[] = [];
  const add = (x: number, z: number, s: number, gap: number) => {
    if (z > WORLD_BOX.z1 - 1) return;
    if (!clearOfHome(x, z, s * 0.6)) return;
    if (inCamp(x, z) || parkMask(x, z) > 0.05 || Math.hypot(x - PARTY.x, z - PARTY.z) < PARTY.r + 4) return;
    if (distToCampPath(x, z) < CAMP_PATH_HALF + 2 + s) return;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < gap * (t.s + s) * 0.5)) return;
    out.push({ x, z, s, hue: rnd(), variant: Math.floor(rnd() * 5), rot: rnd() * Math.PI * 2 });
  };
  for (let i = 0; i < 520; i++) {
    const a = rnd() * Math.PI * 2;
    const e = 1.06 + rnd() * 0.6;
    add(HOME_CLEAR.x + Math.cos(a) * HOME_CLEAR.rx * e, HOME_CLEAR.z + Math.sin(a) * HOME_CLEAR.rz * e, 1.0 + rnd() * 0.9, 3.7);
  }
  for (let i = 0; i < 160; i++) {
    const k = Math.floor(rnd() * (HOME_LANE.length - 1));
    const t = rnd();
    const [ax, az] = HOME_LANE[k];
    const [bx, bz] = HOME_LANE[k + 1];
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 3.4 + rnd() * 11;
    const l = Math.hypot(bx - ax, bz - az);
    const x = ax + (bx - ax) * t + (-(bz - az) / l) * off * side;
    const z = az + (bz - az) * t + ((bx - ax) / l) * off * side;
    if (Math.hypot(x, z) < MAIN_R + 2) continue;
    add(x, z, 0.9 + rnd() * 0.9, 3.8);
  }
  return out;
}
export const HOME_TREES = genHomeTrees();

export const TREES = [...TREES_ALL.filter((t) => clearOfStream(t.x, t.z, 0.8 + 0.45 * t.s) && clearOfRoad(t.x, t.z, 0.45 * t.s)), ...VALLEY_TREES, ...WILD_TREES, ...CAMP_TREES].filter((t) => clearOfHome(t.x, t.z, t.s * 0.6)).concat(HOME_TREES);

/** Hand-placed giant "hero" trees with glowing lanterns. */
export const HERO_TREES = [
  { ...P(-13.2, -12.2), s: 2.1 },
  { ...P(13.5, 6.5), s: 1.8 },
  { ...P(-18, 13), s: 1.9 },
];

function scatter(seed: number, count: number, rMin: number, rMax: number, gap = 0) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * (rMax - rMin) + rMin;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (distToPath(x, z) < 1.4 + gap) continue;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.5) continue;
    if (Math.hypot(x - PUZZLE_TABLET.x, z - PUZZLE_TABLET.z) < 2.6) continue; // keep the flower puzzle clear
    if (Math.hypot(x - PARTY.x, z - PARTY.z) < PARTY.r + 0.6 + gap) continue; // and the Party Field
    if (Math.hypot(x - SHOP.x, z - SHOP.z) < 2.2) continue; // and Kiki's shop
    if (TREES_ALL.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9 * t.s)) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}

/** keep the garden clearing free (filtered afterwards so nothing else moves) */
const notInGarden = <T extends { x: number; z: number }>(list: T[], extra = 0) =>
  list.filter(
    (p) =>
      Math.hypot(p.x - GARDEN.x, p.z - GARDEN.z) > GARDEN.r + extra &&
      Math.hypot(p.x - TREEHOUSE.x, p.z - TREEHOUSE.z) > TREEHOUSE.clear + extra &&
      Math.hypot(p.x - PICNIC.x, p.z - PICNIC.z) > 2.6 + extra &&
      clearOfStream(p.x, p.z, 0.35 + Math.max(0, extra * 0.5)) &&
      distToRoad(p.x, p.z) > ROAD_HALF - 0.4 + Math.max(0, extra) &&
      Math.hypot(p.x - JEEP_HOME.x, p.z - JEEP_HOME.z) > 2.6 + extra &&
      Math.hypot(p.x - GARAGE.x, p.z - GARAGE.z) > 3.0 + extra,
  );
/** meadow decoration in the valley and beside the road (kept off the road and the festival square) */
/** grass, rocks and bushes round the campsite */
function campScatter(seed: number, count: number, gap = 0, rocky = false) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    const a = rnd() * Math.PI * 2;
    const e = Math.sqrt(rnd()) * (rocky ? 1.15 : 1.05);
    let x = CAMP.x + Math.cos(a) * CAMP.rx * e;
    let z = CAMP.z + Math.sin(a) * CAMP.rz * e;
    if (rocky) {
      // boulders at the foot of the cliffs
      if (rnd() < 0.6) {
        if (rnd() < 0.5) x = WORLD_BOX.x0 + 0.5 + rnd() * 3;
        else z = WORLD_BOX.z1 - 0.5 - rnd() * 3;
      }
    }
    if (x < WORLD_BOX.x0 || z > WORLD_BOX.z1) continue;
    if (distToCampPath(x, z) < CAMP_PATH_HALF + 0.2 + gap) continue;
    if (campWaterDist(x, z) < RIVER_HALF + 0.3 + gap) continue;
    if (Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < CAMPFIRE.r + 1 + gap) continue;
    if (Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z) < CAMP_POND.r + 0.5 + gap) continue;
    if (TENTS.some((t) => Math.hypot(x - t.x, z - t.z) < 2.6 * t.s + gap)) continue;
    if (Math.hypot(x - CAMP_ROCK.x, z - CAMP_ROCK.z) < CAMP_ROCK.r + 0.5) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}
function valleyScatter(seed: number, count: number, gap = 0) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * (VALLEY.r + 4);
    const onRoad = rnd() < 0.25;
    let x = VALLEY.x + Math.cos(a) * rr;
    let z = VALLEY.z + Math.sin(a) * rr;
    if (onRoad) {
      const k = 3 + Math.floor(rnd() * (ROAD.length - 4));
      const t = rnd();
      x = ROAD[k][0] + (ROAD[k + 1][0] - ROAD[k][0]) * t + (rnd() - 0.5) * 12;
      z = ROAD[k][1] + (ROAD[k + 1][1] - ROAD[k][1]) * t + (rnd() - 0.5) * 12;
    }
    if (Math.hypot(x, z) < MAIN_R + 2) continue;
    if (distToRoad(x, z) < ROAD_HALF + 0.3 + gap) continue;
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 0.5 + gap) continue;
    if (VALLEY_TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9 * t.s)) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}
/** meadow decoration in the circuit's clearing (kept off the circuit and the lane) */
function parkScatter(seed: number, count: number, gap = 0) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    const a = rnd() * Math.PI * 2;
    const e = Math.sqrt(rnd()) * 1.25;
    const x = PARK.x + Math.cos(a) * PARK.rx * e;
    const z = PARK.z + Math.sin(a) * PARK.rz * e;
    const q = trackQuery(x, z, 4);
    if (q && q.d < TRACK_HALF + 1.2 + gap) continue;
    if (distToRoad(x, z) < ROAD_HALF + 0.3 + gap) continue;
    if (Math.hypot(x, z) < MAIN_R + 2) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}
/** meadow decoration in Taman Rimba and along its trail (kept off the play spots) */
function wildScatter(seed: number, count: number, gap = 0, meadow = false) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    let x: number;
    let z: number;
    if (meadow) {
      // packed into the Butterfly Meadow
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * (BUG_MEADOW.r + 1);
      x = BUG_MEADOW.x + Math.cos(a) * rr;
      z = BUG_MEADOW.z + Math.sin(a) * rr;
    } else if (rnd() < 0.3) {
      const k = 2 + Math.floor(rnd() * (TRAIL.length - 3));
      const t = rnd();
      x = TRAIL[k][0] + (TRAIL[k + 1][0] - TRAIL[k][0]) * t + (rnd() - 0.5) * 10;
      z = TRAIL[k][1] + (TRAIL[k + 1][1] - TRAIL[k][1]) * t + (rnd() - 0.5) * 10;
    } else {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * (WILD.r + 3);
      x = WILD.x + Math.cos(a) * rr;
      z = WILD.z + Math.sin(a) * rr;
    }
    if (Math.hypot(x, z) < MAIN_R + 2) continue;
    if (distToTrail(x, z) < 1.5 + gap) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 0.8 + gap) continue;
    if (distToCourse(x, z) < COURSE_HALF + 0.6 + gap) continue;
    if (Math.hypot(x - GIANT.x, z - GIANT.z) < 9.6 + gap) continue;
    if (Math.abs(z - PIER.z) < 1.2 + gap && x < PIER.x0 + 1 && x > PIER.x1 - 1) continue;
    if (WILD_TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9 * t.s)) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}
/** flowers and grass in the Giant Tree's clearing (a ring round the tree and its crowd) */
function giantScatter(seed: number, count: number, gap = 0) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    const a = rnd() * Math.PI * 2;
    const rr = 9.6 + gap + rnd() * (GIANT.r + 3 - 9.6 - gap);
    const x = GIANT.x + Math.cos(a) * rr;
    const z = GIANT.z + Math.sin(a) * rr;
    if (WILD_TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9 * t.s)) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}
/** grass and flowers round Anet's garden fence and along her lane (never inside the fence) */
function homeScatter(seed: number, count: number, gap = 0) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; s: number; r: number; c: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 20) {
    let x: number;
    let z: number;
    if (rnd() < 0.4) {
      const k = Math.floor(rnd() * (HOME_LANE.length - 1));
      const t = rnd();
      x = HOME_LANE[k][0] + (HOME_LANE[k + 1][0] - HOME_LANE[k][0]) * t + (rnd() - 0.5) * 9;
      z = HOME_LANE[k][1] + (HOME_LANE[k + 1][1] - HOME_LANE[k][1]) * t + (rnd() - 0.5) * 9;
    } else {
      const a = rnd() * Math.PI * 2;
      const e = 0.55 + rnd() * 0.65;
      x = HOME_CLEAR.x + Math.cos(a) * HOME_CLEAR.rx * e;
      z = HOME_CLEAR.z + Math.sin(a) * HOME_CLEAR.rz * e;
    }
    if (Math.hypot(x, z) < MAIN_R + 2) continue;
    const l = toLocal(x, z);
    if (Math.abs(l.x) < 10.6 + gap && l.z > -8.6 - gap && l.z < 16.7 + gap) continue;
    if (distToHomeLane(x, z) < 1.4 + gap) continue;
    if (inCamp(x, z) || parkMask(x, z) > 0.05) continue;
    if (HOME_TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9 * t.s)) continue;
    out.push({ x, z, s: 0.6 + rnd() * 0.8, r: rnd() * Math.PI * 2, c: rnd() });
  }
  return out;
}
const FR = MAIN_R + 2;
export const FLOWERS = [...notInGarden(scatter(11, 1250, 2, FR)), ...valleyScatter(13, 520), ...parkScatter(17, 260), ...wildScatter(19, 380), ...wildScatter(21, 260, 0, true), ...giantScatter(25, 120, 0.4), ...homeScatter(331, 260)];
export const GRASS = [...notInGarden(scatter(23, 5800, 0, FR + 3, -0.4), -1.2), ...valleyScatter(29, 2400, -0.4), ...parkScatter(37, 900, -0.6), ...wildScatter(39, 2200, -0.4), ...giantScatter(27, 700, -0.4), ...campScatter(213, 2400, -0.4), ...homeScatter(337, 1300, -0.4)];
export const MUSHROOMS = notInGarden(scatter(31, 95, 4, S(36), 0.2));
export const ROCKS = [...notInGarden(scatter(41, 34, 6, S(38), 0.6), 0.6), ...valleyScatter(43, 14, 1.5), ...parkScatter(47, 10, 2.5), ...wildScatter(49, 12, 2.5), ...campScatter(217, 34, 1.5, true)];
/** Ground detail: bushes, pebbles, ferns and fallen leaves. */
export const BUSHES = [...notInGarden(scatter(53, 160, 5, S(38), 0.5), 0.6), ...valleyScatter(57, 60, 1.2), ...parkScatter(59, 30, 2), ...wildScatter(63, 40, 2), ...campScatter(219, 60, 1.5), ...homeScatter(341, 30, 1.5)];
export const PEBBLES = notInGarden(scatter(61, 440, 1, FR, -0.7));
export const FERNS = notInGarden(scatter(67, 220, 4, FR, 0.3));
export const LEAVES = notInGarden(scatter(71, 900, 1, FR, -1.2), -1);

/** Fallen logs (decoration + obstacles). */
export const LOGS = [
  { ...P(-23.5, -3.5), rot: 0.7, len: 3.2 },
  { ...P(21.5, 11.5), rot: -0.45, len: 2.8 },
  { ...P(7.5, -31), rot: 1.2, len: 3.4 },
  { ...P(-29, 16), rot: 2.1, len: 2.6 },
].filter((l) => clearAt(l.x, l.z, 0.5));

/** Flower meadow patch around the flower star. */
export const MEADOW = { x: ARENA.x, z: ARENA.z, r: 6 };

/** Hollow log at the wand position (blocks walking through). */
export const LOG = { x: WAND_POS.x + 0.6, z: WAND_POS.z - 1.2 };

// --------------------------------------------------------------------- places and signposts

/** the places of the Enchanted Forest (names and icons live in places.ts) */
export const PLACE_POS = {
  heart: { x: FAIRY_POS.x, z: FAIRY_POS.z },
  shop: { x: SHOP.x, z: SHOP.z },
  garden: { x: GARDEN.x, z: GARDEN.z },
  pond: { x: POND.x, z: POND.z },
  treehouse: { x: TREEHOUSE.x, z: TREEHOUSE.z },
  garage: { x: GARAGE.x + 2.5, z: GARAGE.z - 2.5 },
  picnic: { x: PICNIC.x, z: PICNIC.z },
  party: { x: PARTY.x, z: PARTY.z },
  wild: { x: -80, z: -4.2 },
  lake: { x: LAKE.x, z: LAKE.z },
  bugs: { x: BUG_MEADOW.x, z: BUG_MEADOW.z },
  roots: { x: (COURSE_A.x + COURSE_B.x) / 2, z: COURSE_A.z },
  giant: { x: GIANT.x, z: GIANT.z },
  valley: { x: PLAZA.x, z: PLAZA.z },
  circuit: { x: PARK.x, z: PARK.z - 10 },
  racecourse: { x: HIPPO.x, z: HIPPO.z },
  stable: { x: STABLE.x, z: STABLE.z },
  bath: { x: BATH_POOL.x, z: BATH_POOL.z },
  apples: { x: APPLE_MEADOW.x, z: APPLE_MEADOW.z },
  agility: { x: AGILITY.x, z: AGILITY.z },
  camp: { x: CAMPFIRE.x, z: CAMPFIRE.z },
  canoe: { x: CAMP_POND.x, z: CAMP_POND.z },
  hill: { x: CAMP_HILL.x, z: CAMP_HILL.z },
  lowlake: { x: LOW_POOL.x, z: LOW_POOL.z },
  home: { x: HOME.x, z: HOME.z - 2 },
};
export type PlaceId = keyof typeof PLACE_POS;
/**
 * A signpost at each fork of the paths: arrows to the places down each way. `ax, az` is a point on
 * the way there (the next bend of the path), which is where that arrow points.
 */
export interface Signpost {
  x: number;
  z: number;
  arrows: { to: PlaceId[]; ax: number; az: number }[];
}
export const SIGNPOSTS: Signpost[] = [
  // the glade, where all the paths start
  {
    x: 3.4,
    z: -3.8,
    arrows: [
      { to: ['treehouse', 'party'], ax: 0, az: 9.4 },
      { to: ['garden', 'picnic'], ax: 10.8, az: 5.4 },
      { to: ['pond'], ax: 12.2, az: -13.5 },
      { to: ['racecourse', 'stable'], ax: 3, az: -44 },
      { to: ['wild', 'giant'], ax: -10.8, az: -8.1 },
    ],
  },
  // the fork to the Party Field
  {
    x: -3.0,
    z: 10.8,
    arrows: [
      { to: ['party', 'camp'], ax: -6, az: 16.5 },
      { to: ['treehouse', 'valley'], ax: 0.7, az: 18.9 },
      { to: ['heart', 'shop'], ax: -0.8, az: 9.4 },
    ],
  },
  // where the jeep road leaves the path
  {
    x: -2.9,
    z: 23.2,
    arrows: [
      { to: ['valley', 'circuit'], ax: 12.2, az: 28.4 },
      { to: ['treehouse'], ax: 0.5, az: 33 },
      { to: ['heart'], ax: 0.7, az: 18.9 },
    ],
  },
  // the lane down to the Mud Circuit
  {
    x: 49.6,
    z: 24.2,
    arrows: [
      { to: ['circuit'], ax: 53.5, az: 38 },
      { to: ['valley'], ax: 67.5, az: 31.1 },
      { to: ['heart'], ax: 35.1, az: 28.6 },
    ],
  },
  // the owl's fork: the trail west to Taman Rimba
  {
    x: -15.4,
    z: -6.4,
    arrows: [
      { to: ['wild', 'lake', 'giant'], ax: -26, az: -8.5 },
      { to: ['heart'], ax: -10.8, az: -8.1 },
    ],
  },
  // the end of the trail, at Taman Rimba
  {
    x: -77.8,
    z: -1.2,
    arrows: [
      { to: ['lake', 'bugs'], ax: -92, az: -14 },
      { to: ['roots'], ax: -85.5, az: 8.4 },
      { to: ['giant'], ax: -92, az: 18 },
      { to: ['heart'], ax: -72, az: -4.5 },
    ],
  },
  // the Party Field: the trail to the camp
  {
    x: -35.6,
    z: 36.6,
    arrows: [
      { to: ['camp', 'canoe'], ax: -42, az: 49 },
      { to: ['home'], ax: -31, az: 47 },
      { to: ['party'], ax: -27, az: 33 },
      { to: ['heart'], ax: -19.5, az: 26.5 },
    ],
  },
  // in the camp, by the campfire
  {
    x: -79.2,
    z: 88.4,
    arrows: [
      { to: ['canoe'], ax: -78, az: 98 },
      { to: ['hill'], ax: -91, az: 95 },
      { to: ['lowlake'], ax: -100, az: 80 },
      { to: ['party', 'heart'], ax: -73.6, az: 80.8 },
    ],
  },
  // halfway down the lane to Anet's house
  {
    x: -28.7,
    z: 58.6,
    arrows: [
      { to: ['home'], ax: -24.5, az: 63 },
      { to: ['party', 'camp'], ax: -27.5, az: 55 },
    ],
  },
  // the start of the lane to the racecourse (south of the stream)
  {
    x: 6.2,
    z: -42.6,
    arrows: [
      { to: ['racecourse', 'stable'], ax: 4.5, az: -56 },
      { to: ['pond'], ax: 22.9, az: -22.9 },
      { to: ['heart'], ax: 1, az: -10 },
    ],
  },
  // the end of the lane: the racecourse, the stable and the meadows
  {
    x: 9.8,
    z: -71.4,
    arrows: [
      { to: ['racecourse'], ax: -6, az: -86 },
      { to: ['stable', 'bath'], ax: 21, az: -74.5 },
      { to: ['apples', 'agility'], ax: 40, az: -84 },
      { to: ['heart'], ax: 6, az: -66 },
    ],
  },
];

const insideHouseW = (x: number, z: number) => {
  const l = toLocal(x, z);
  return insideHouse(l.x, l.z) || onPorch(l.x, l.z);
};
/** the house's floors, stairs and porch (world) */
export function houseGroundWorld(x: number, z: number, feetY: number) {
  if (!nearHome(x, z)) return -Infinity;
  const l = toLocal(x, z);
  const g = houseGround(l.x, l.z, feetY - HOME_Y);
  return g === -Infinity ? g : g + HOME_Y;
}
const _hp = { x: 0, z: 0 };
/** the house's walls, furniture and the garden fence (world) */
export function houseCollideWorld(pos: { x: number; y: number; z: number }, r: number) {
  if (!nearHome(pos.x, pos.z)) return;
  const l = toLocal(pos.x, pos.z);
  _hp.x = l.x;
  _hp.z = l.z;
  houseCollide(_hp, pos.y - HOME_Y, r);
  const w = toWorld(_hp.x, _hp.z);
  pos.x = w.x;
  pos.z = w.z;
}
export { F2 as HOUSE_F2, YARD_TREES };

export function buildForestPhysics(): WorldPhysics {
  const colliders: CircleCollider[] = [
    ...TREES.map((t) => ({ x: t.x, z: t.z, r: 0.42 * t.s + 0.15 })),
    ...HERO_TREES.map((t) => ({ x: t.x, z: t.z, r: 0.75 * t.s })),
    ...ROCKS.map((r) => ({ x: r.x, z: r.z, r: 0.5 * r.s })),
    { x: POND.x, z: POND.z, r: POND.r - 1.1, water: true },
    { x: WATERFALL.x, z: WATERFALL.z - 1.8, r: 3.2 },
    { x: WATERFALL.x - 4.2, z: WATERFALL.z - 0.6, r: 2.2 },
    { x: WATERFALL.x + 4.2, z: WATERFALL.z - 0.4, r: 2.2 },
    { x: LOG.x, z: LOG.z, r: 0.8 },
    // stone tablet of the flower puzzle (three circles along its length)
    ...[-0.6, 0, 0.6].map((f) => ({ x: PUZZLE_TABLET.x + Math.cos(PUZZLE_TABLET.rot) * f, z: PUZZLE_TABLET.z - Math.sin(PUZZLE_TABLET.rot) * f, r: 0.35 })),
    ...LOGS.flatMap((l) => [-0.3, 0.3].map((f) => ({ x: l.x + Math.cos(l.rot) * l.len * f, z: l.z - Math.sin(l.rot) * l.len * f, r: 0.55 }))),
    ...BUSHES.filter((b) => b.s > 1.1).map((b) => ({ x: b.x, z: b.z, r: 0.45 * b.s })),
    ...TREASURES.map((t) => ({ x: t.x, z: t.z, r: 0.55 })),
    { x: FAIRY_POS.x, z: FAIRY_POS.z, r: 0.9 },
    { x: HOUSE.x, z: HOUSE.z, r: 1.55 },
    { x: OWL_POS.x, z: OWL_POS.z, r: 0.6 },
    { x: SHOP.x, z: SHOP.z, r: 0.95 }, // Kiki's shop stall
    { x: MAMA_DUCK.x, z: MAMA_DUCK.z, r: 0.35 },
    ...LANTERN_POSTS.map((l) => ({ x: l.x, z: l.z, r: 0.18 })),
    ...GARDEN_BEDS.map((b) => ({ x: b.x, z: b.z, r: 0.5 })),
    { x: GARDEN_STUMP.x, z: GARDEN_STUMP.z, r: 0.4 },
    { x: TREEHOUSE.x, z: TREEHOUSE.z, r: 1.05 }, // the tree-house oak
    { x: LAKE.x, z: LAKE.z, r: LAKE.r - 1.1, water: true }, // Fern Lake
    ...[KORO, TITA, RIO].map((k) => ({ x: k.x, z: k.z, r: 0.45 })),
    { x: WILD_SIGN.x, z: WILD_SIGN.z, r: 0.35 },
    // the campsite: tents, the campfire, the rock outcrop and the pond
    ...TENTS.map((t) => ({ x: t.x, z: t.z, r: 1.25 * t.s })),
    { x: CAMPFIRE.x, z: CAMPFIRE.z, r: 0.85 },
    { x: CAMP_ROCK.x, z: CAMP_ROCK.z, r: CAMP_ROCK.r - 0.4 },
    { x: CAMP_POND.x, z: CAMP_POND.z, r: CAMP_POND.r - 1.0, water: true },
    { x: TELESCOPE.x, z: TELESCOPE.z, r: 0.35 },
    ...SIGNPOSTS.map((s) => ({ x: s.x, z: s.z, r: 0.22 })),
  ];
  return {
    height: terrainHeight,
    colliders,
    platforms: [...PLATFORMS, ...LILY_PLATFORMS, ...SPRING_PLATFORMS, ...PIER_PLATFORMS, ...COURSE_PLATFORMS, ...BRIDGE_PLATFORMS],
    boundaryRadius: MAIN_R,
    clampBounds: clampForestBounds,
    extraGround: houseGroundWorld,
    extraCollide: houseCollideWorld,
    surfaceAt: (x, z) => (player_onBridge(x, z) || (nearHome(x, z) && insideHouseW(x, z)) ? 'wood' : distToPath(x, z) < 1.6 || distToCampPath(x, z) < CAMP_PATH_HALF || distToCourse(x, z) < COURSE_HALF || distToRoad(x, z) < ROAD_HALF || (trackQuery(x, z, 1)?.d ?? 99) < TRACK_HALF ? 'dirt' : 'grass') };
}
