/**
 * Rumah Anet (Anet's house): a big two-storey house with a porch, a front garden and a picket fence,
 * in its own clearing in the southern hills (between the Party Field and the campsite).
 *
 * Everything here is in the house's own frame ("local"): x runs left -> right as you face the front
 * door, +z points out of the front door, y is height above the garden. The house sits at HOME and is
 * turned by HOME.rot, so the front door faces north, toward the forest.
 *
 *   floor 1 (top 0.12): living room (x -7..0), kitchen + dining (x 0..7, z -5..1), the hall by the
 *                       front door and the stairs (x 4.4..6.9, climbing from z 4.7 to z 1.2)
 *   floor 2 (top 3.2):  bedroom (x -7..1), bathroom (x 1..7, z -5..0.5), the landing (x 1..4.3)
 *
 * The same lists of walls and furniture boxes draw the house and hold Anet back (physics), so what
 * she bumps into is always what she sees.
 */

export const HOME = { x: -22, z: 93, rot: Math.PI };
/** the garden's ground level (the terrain is flattened to it) */
export const HOME_Y = 0.6;
/** the clearing round the house and garden (world), for the terrain, trees and scatter */
export const HOME_CLEAR = { x: HOME.x, z: 92, rx: 15.5, rz: 15 };
/** the footpath from the Party Field's trail down to the garden gate (world) */
export const HOME_LANE: [number, number][] = [
  [-33, 39.5],
  [-31, 47],
  [-27.5, 55],
  [-24.5, 63],
  [-21.5, 71],
  [-20.1, 78.5],
];

export const F1 = 0.12;
export const F2 = 3.2;
export const WALL_H = 3;
export const WT = 0.18;

const C = Math.cos(HOME.rot);
const Sn = Math.sin(HOME.rot);
/** house frame -> world */
export function toWorld(lx: number, lz: number) {
  return { x: HOME.x + C * lx + Sn * lz, z: HOME.z - Sn * lx + C * lz };
}
/** world -> house frame */
export function toLocal(wx: number, wz: number) {
  const dx = wx - HOME.x;
  const dz = wz - HOME.z;
  return { x: C * dx - Sn * dz, z: Sn * dx + C * dz };
}
/** a heading in the house frame (0 = facing +z, out of the front door) -> world heading */
export const toWorldHeading = (h: number) => h + HOME.rot;

// ------------------------------------------------------------------ walls

/** an opening in a wall: [from, to] along the wall, [bottom, top] above the wall's base */
export type Hole = [number, number, number, number];
export interface WallDef {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** base height (F1-ish for floor 1, F2 for floor 2) */
  y: number;
  h: number;
  holes: Hole[];
  /** which group it belongs to: 'g1' floor 1, 'g2' floor 2, 'front' the street side shell */
  part: 'g1' | 'g2' | 'front';
  /** outer shell faces outward along this direction (for the see-through cutaway), or inner wall */
  out?: 'n' | 's' | 'e' | 'w';
  color: string;
}
const OUT = '#fff3df';
export const WALLS: WallDef[] = [
  // floor 1 shell
  { x0: -7, z0: -5, x1: 7, z1: -5, y: 0, h: WALL_H + 0.12, holes: [[-5.6, -4.2, 1, 2.2], [4.8, 5.8, 1.6, 2.3]], part: 'g1', out: 's', color: OUT },
  { x0: -7, z0: -5, x1: -7, z1: 5, y: 0, h: WALL_H + 0.12, holes: [[-1, 1, 0.9, 2.3]], part: 'g1', out: 'w', color: OUT },
  { x0: 7, z0: -5, x1: 7, z1: 5, y: 0, h: WALL_H + 0.12, holes: [[-3.5, -2, 1, 2.2]], part: 'g1', out: 'e', color: OUT },
  { x0: -7, z0: 5, x1: 7, z1: 5, y: 0, h: WALL_H + 0.12, holes: [[-2.6, -1.2, 0, 2.3], [-6, -4, 0.9, 2.3], [1, 3, 0.9, 2.3]], part: 'front', out: 'n', color: OUT },
  // floor 1 inside: the half wall between the living room and the kitchen, the space under the stairs
  { x0: 0, z0: -5, x1: 0, z1: -2, y: F1, h: WALL_H, holes: [], part: 'g1', color: '#ead7bd' },
  { x0: 4.35, z0: 1.2, x1: 7, z1: 1.2, y: F1, h: WALL_H, holes: [], part: 'g1', color: '#ead7bd' },
  { x0: 4.35, z0: 1.2, x1: 4.35, z1: 4.75, y: F1, h: 0, holes: [], part: 'g1', color: '#c98c4f' }, // stringer (drawn by the stairs)
  // floor 2 shell
  { x0: -7, z0: -5, x1: 7, z1: -5, y: F2, h: WALL_H, holes: [[-5.4, -3.8, 1, 2.2], [3, 4.4, 1.5, 2.3]], part: 'g2', out: 's', color: OUT },
  { x0: -7, z0: -5, x1: -7, z1: 5, y: F2, h: WALL_H, holes: [[-1, 1, 1, 2.2]], part: 'g2', out: 'w', color: OUT },
  { x0: 7, z0: -5, x1: 7, z1: 5, y: F2, h: WALL_H, holes: [[2.3, 3.6, 1, 2.2]], part: 'g2', out: 'e', color: OUT },
  { x0: -7, z0: 5, x1: 7, z1: 5, y: F2, h: WALL_H, holes: [[-5.5, -3.5, 1, 2.2], [1.8, 3.6, 1, 2.2]], part: 'front', out: 'n', color: OUT },
  // floor 2 inside: bedroom | landing (door), bathroom | landing (door)
  { x0: 1, z0: -5, x1: 1, z1: 5, y: F2, h: WALL_H, holes: [[1.6, 2.7, 0, 2.2]], part: 'g2', color: '#f0e2cf' },
  { x0: 1, z0: 0.5, x1: 7, z1: 0.5, y: F2, h: WALL_H, holes: [[2.2, 3.2, 0, 2.2]], part: 'g2', color: '#e3f1ff' },
];

// ------------------------------------------------------------------ rooms (paintable walls)

export type RoomId = 'living' | 'kitchen' | 'bedroom' | 'bath';
export const ROOM_IDS: RoomId[] = ['living', 'kitchen', 'bedroom', 'bath'];
export const WALL_COLORS = ['#ffe3c2', '#ffd6e6', '#d7f0dc', '#d6ecff', '#efe0ff', '#fff4a8', '#ffffff'];
export const DEFAULT_WALLS: Record<RoomId, string> = { living: '#ffe3c2', kitchen: '#d7f0dc', bedroom: '#ffd6e6', bath: '#d6ecff' };
export const SHEET_COLORS = ['#ff8fb1', '#8fb6ff', '#ffd34d', '#9be3a8', '#c3a6ff'];
/** the inside faces painted in each room's colour: [width, x, z, facing (radians), floor base] */
export const SKINS: { room: RoomId; w: number; x: number; z: number; ry: number; y: number }[] = [
  { room: 'living', w: 6.8, x: -3.5, z: -4.9, ry: 0, y: F1 },
  { room: 'living', w: 9.8, x: -6.9, z: 0, ry: Math.PI / 2, y: F1 },
  { room: 'living', w: 2.6, x: -1.3, z: 4.9, ry: Math.PI, y: F1 },
  { room: 'kitchen', w: 6.8, x: 3.5, z: -4.9, ry: 0, y: F1 },
  { room: 'kitchen', w: 6.1, x: 6.9, z: -1.95, ry: -Math.PI / 2, y: F1 },
  { room: 'bedroom', w: 7.8, x: -3, z: -4.9, ry: 0, y: F2 },
  { room: 'bedroom', w: 9.8, x: -6.9, z: 0, ry: Math.PI / 2, y: F2 },
  { room: 'bedroom', w: 9.8, x: 0.9, z: 0, ry: -Math.PI / 2, y: F2 },
  { room: 'bedroom', w: 7.8, x: -3, z: 4.9, ry: Math.PI, y: F2 },
  { room: 'bath', w: 5.8, x: 4, z: -4.9, ry: 0, y: F2 },
  { room: 'bath', w: 5.4, x: 6.9, z: -2.25, ry: -Math.PI / 2, y: F2 },
  { room: 'bath', w: 5.4, x: 1.1, z: -2.25, ry: Math.PI / 2, y: F2 },
  { room: 'bath', w: 5.8, x: 4, z: 0.4, ry: Math.PI, y: F2 },
];
/** where the paint pots stand (change the room's wall colour) */
export const PAINT_SPOTS: { room: RoomId; x: number; z: number; y: number }[] = [
  { room: 'living', x: -6.3, z: -3.9, y: F1 },
  { room: 'kitchen', x: 0.6, z: 0.4, y: F1 },
  { room: 'bedroom', x: -6.3, z: 4.3, y: F2 },
  { room: 'bath', x: 6.4, z: -0.2, y: F2 },
];

// ------------------------------------------------------------------ floors, stairs, porch

export const STAIRS = { x0: 4.4, x1: 6.9, zBottom: 4.75, steps: 12, depth: 0.29 };
/** top of step i (0 = the lowest) */
export const stepTop = (i: number) => F1 + ((i + 1) * (F2 - F1)) / STAIRS.steps;
export const PORCH = { x0: -4.9, x1: 1.1, z0: 5.1, z1: 7.5, top: 0.2 };
export const FENCE_Z = 16.1;
export const YARD = { x0: -10, x1: 10, z0: -8 };
export const GATE = { x0: -2.8, x1: -1.0 };
export const DOOR = { x0: -2.6, x1: -1.2, z: 5 };

/** is (local) inside the house walls? */
export const insideHouse = (lx: number, lz: number) => Math.abs(lx) < 7 && Math.abs(lz) < 5;

/** floor 2 exists here (the stairwell is open) */
function onFloor2(lx: number, lz: number) {
  if (!insideHouse(lx, lz)) return false;
  return !(lx > 4.3 && lz > 1.2);
}

/** height of the walkable surface under (local) x, z for feet at local height fy (or -Infinity) */
export function houseGround(lx: number, lz: number, fy: number): number {
  let g = -Infinity;
  if (Math.abs(lx) < 7.6 && lz > -5.6 && lz < 5.6) g = 0;
  if (insideHouse(lx, lz)) g = F1;
  if (lx > PORCH.x0 && lx < PORCH.x1 && lz >= 5 && lz < PORCH.z1) g = PORCH.top;
  // the steps down from the porch
  if (lx > -3.0 && lx < -0.8 && lz >= PORCH.z1 && lz < PORCH.z1 + 0.4) g = 0.1;
  // stairs
  if (lx > STAIRS.x0 && lx < STAIRS.x1 && lz < STAIRS.zBottom && lz > STAIRS.zBottom - STAIRS.steps * STAIRS.depth) {
    const i = Math.min(STAIRS.steps - 1, Math.floor((STAIRS.zBottom - lz) / STAIRS.depth));
    const t = stepTop(i);
    if (fy >= t - 0.4) g = Math.max(g, t);
  }
  if (onFloor2(lx, lz) && fy >= F2 - 0.4) g = F2;
  return g;
}

// ------------------------------------------------------------------ solid boxes (furniture, wall pieces)

export interface SolidBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}
const b = (cx: number, cz: number, w: number, d: number, y0: number, h: number): SolidBox => ({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y0, y1: y0 + h });

/** pieces of wall (with the door / window holes cut out), as boxes */
export function wallPieces(w: WallDef) {
  const alongX = w.z0 === w.z1;
  const a0 = alongX ? w.x0 : w.z0;
  const a1 = alongX ? w.x1 : w.z1;
  const out: { s: number; e: number; b: number; t: number }[] = [];
  const holes = [...w.holes].sort((p, q) => p[0] - q[0]);
  let cur = a0;
  for (const o of holes) {
    if (o[0] > cur) out.push({ s: cur, e: o[0], b: 0, t: w.h });
    out.push({ s: o[0], e: o[1], b: 0, t: o[2] }, { s: o[0], e: o[1], b: o[3], t: w.h });
    cur = o[1];
  }
  if (a1 > cur) out.push({ s: cur, e: a1, b: 0, t: w.h });
  return out
    .filter((p) => p.e - p.s > 0.01 && p.t - p.b > 0.01)
    .map((p) =>
      alongX
        ? { cx: (p.s + p.e) / 2, cz: w.z0, w: p.e - p.s, d: WT, y0: w.y + p.b, h: p.t - p.b }
        : { cx: w.x0, cz: (p.s + p.e) / 2, w: WT, d: p.e - p.s, y0: w.y + p.b, h: p.t - p.b },
    );
}

/** furniture and fittings Anet walks round (local, y from the house base) */
export const FURNITURE: SolidBox[] = [
  // living room: L sofa, coffee table, TV stand, bookshelf, plant, floor lamp
  b(-3.5, 0.6, 3.8, 1.0, F1, 0.8),
  b(-5.85, -0.05, 1.0, 1.3, F1, 0.8),
  b(-3.5, -1.0, 1.8, 0.9, F1, 0.55),
  b(-3.5, -4.5, 3, 0.5, F1, 0.5),
  b(-6.6, 3.2, 0.55, 1.4, F1, 2),
  b(-1, -4.3, 0.6, 0.6, F1, 1.4),
  b(-6.3, 4.4, 0.4, 0.4, F1, 1.8),
  // kitchen: counter, fridge, dining table and its four chairs
  b(3.3, -4.5, 5.2, 0.7, F1, 1),
  b(6.4, -4.45, 0.9, 0.75, F1, 2),
  b(3, -1.3, 1.8, 1.1, F1, 0.8),
  ...[-0.45, 0.45].flatMap((dx) => [-0.85, 0.85].map((dz) => b(3 + dx, -1.3 + dz, 0.42, 0.42, F1, 0.5))),
  // the hall: a shoe bench by the door
  b(0.4, 4.6, 1.0, 0.45, F1, 0.5),
  // bedroom: bed, bedside tables, wardrobe, desk, toy box
  b(-3.2, -3.2, 2.4, 3.1, F2, 0.6),
  b(-4.9, -4.4, 0.6, 0.5, F2, 0.6),
  b(-1.5, -4.4, 0.6, 0.5, F2, 0.6),
  b(-6.5, 1.8, 0.75, 1.6, F2, 2.4),
  b(0.55, -2.2, 0.65, 1.4, F2, 0.8),
  b(-5.8, -0.5, 0.9, 0.5, F2, 0.6),
  // bathroom: tub, shower corner, toilet, vanity
  b(5.9, -3.95, 0.95, 1.85, F2, 0.6),
  b(1.75, -4.3, 1.25, 1.25, F2, 2.2),
  b(4.5, -0.05, 0.5, 0.95, F2, 0.6),
  b(3, -4.65, 1.1, 0.5, F2, 0.9),
  // porch bench
  b(-3.85, 5.45, 1.5, 0.55, PORCH.top, 0.8),
];

/** thin railings and fences: [x0, z0, x1, z1, base y, top] */
export const RAILS: [number, number, number, number, number, number][] = [
  // the landing's rail round the stairwell
  [4.3, 1.2, 4.3, 5, F2, F2 + 0.95],
  // porch railings (the gap at the steps)
  [PORCH.x0 + 0.15, PORCH.z1 - 0.15, -3.05, PORCH.z1 - 0.15, PORCH.top, 1.1],
  [-0.75, PORCH.z1 - 0.15, PORCH.x1 - 0.15, PORCH.z1 - 0.15, PORCH.top, 1.1],
  [PORCH.x0 + 0.15, 5.1, PORCH.x0 + 0.15, PORCH.z1 - 0.15, PORCH.top, 1.1],
  [PORCH.x1 - 0.15, 5.1, PORCH.x1 - 0.15, PORCH.z1 - 0.15, PORCH.top, 1.1],
  // the picket fence round the garden, with the gate open
  [YARD.x0, FENCE_Z, GATE.x0, FENCE_Z, 0, 0.8],
  [GATE.x1, FENCE_Z, YARD.x1, FENCE_Z, 0, 0.8],
  [YARD.x0, YARD.z0, YARD.x1, YARD.z0, 0, 0.8],
  [YARD.x0, YARD.z0, YARD.x0, FENCE_Z, 0, 0.8],
  [YARD.x1, YARD.z0, YARD.x1, FENCE_Z, 0, 0.8],
];

/** garden trees, posts and things (local circles) */
export const YARD_POSTS: { x: number; z: number; r: number }[] = [
  ...[PORCH.x0 + 0.15, -3.05, -0.75, PORCH.x1 - 0.15].map((x) => ({ x, z: PORCH.z1 - 0.15, r: 0.14 })),
  { x: -2.9, z: FENCE_Z, r: 0.12 },
  { x: -0.9, z: FENCE_Z, r: 0.12 },
  { x: 0.2, z: FENCE_Z + 0.5, r: 0.15 }, // mailbox
  ...[
    [-9, 3],
    [9, -3],
    [-8.8, -6.5],
    [8.5, 4],
    [-7, 10.5],
    [5.5, 11],
    [8.4, 14.2],
    [-8.4, 14],
  ].map(([x, z]) => ({ x, z, r: 0.25 })),
];
export const YARD_TREES: { x: number; z: number; s: number }[] = [
  { x: -9, z: 3, s: 1 },
  { x: 9, z: -3, s: 1.3 },
  { x: -8.8, z: -6.5, s: 1.2 },
  { x: 8.5, z: 4, s: 0.9 },
  { x: -7, z: 10.5, s: 0.9 },
  { x: 5.5, z: 11, s: 1.1 },
  { x: 8.4, z: 14.2, s: 1.0 },
  { x: -8.4, z: 14, s: 1.2 },
];

let solids: SolidBox[] | null = null;
/** every solid box: wall pieces + furniture */
export function houseSolids() {
  if (solids) return solids;
  solids = [];
  for (const w of WALLS) for (const p of wallPieces(w)) solids.push(b(p.cx, p.cz, p.w, p.d, p.y0, Math.max(p.h, 0)));
  // the stringer along the stairs blocks walking in from the side (floor 1 only)
  solids.push({ x0: 4.3, x1: 4.42, z0: 1.2, z1: STAIRS.zBottom, y0: F1, y1: F2 - 0.4 });
  for (const r of RAILS) {
    const [x0, z0, x1, z1, y0, y1] = r;
    solids.push({ x0: Math.min(x0, x1) - 0.05, x1: Math.max(x0, x1) + 0.05, z0: Math.min(z0, z1) - 0.05, z1: Math.max(z0, z1) + 0.05, y0, y1 });
  }
  solids.push(...FURNITURE);
  return solids;
}

/** push a circle (local x, z, feet at y) out of the house's boxes and posts */
export function houseCollide(p: { x: number; z: number }, fy: number, r: number) {
  for (const s of houseSolids()) {
    // the body (from a step above the feet to the head) must overlap the box's height
    if (fy + 0.3 >= s.y1 || fy + 1.45 <= s.y0) continue;
    const cx = Math.max(s.x0, Math.min(s.x1, p.x));
    const cz = Math.max(s.z0, Math.min(s.z1, p.z));
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x = cx + (dx / d) * r;
      p.z = cz + (dz / d) * r;
    } else {
      // centre inside the box: leave by the nearest side
      const opts = [
        [s.x0 - r - p.x, 0],
        [s.x1 + r - p.x, 0],
        [0, s.z0 - r - p.z],
        [0, s.z1 + r - p.z],
      ];
      opts.sort((u, v) => Math.abs(u[0] + u[1]) - Math.abs(v[0] + v[1]));
      p.x += opts[0][0];
      p.z += opts[0][1];
    }
  }
  if (fy < 1.2)
    for (const c of YARD_POSTS) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const m = c.r + r;
      if (d < m && d > 1e-6) {
        p.x = c.x + (dx / d) * m;
        p.z = c.z + (dz / d) * m;
      }
    }
}

/** is a world point near the house (worth running the house physics at all)? */
export function nearHome(wx: number, wz: number) {
  return Math.abs(wx - HOME.x) < 14 && Math.abs(wz - HOME.z) < 14 + 6;
}

// ------------------------------------------------------------------ seats and spots (local)

export type SeatKind = 'sofa' | 'dining' | 'desk' | 'bench' | 'bed' | 'shower' | 'tub';
export interface Seat {
  id: string;
  kind: SeatKind;
  /** where Anet is put (local x, z), her feet height (local), facing (local heading) */
  x: number;
  z: number;
  y: number;
  facing: number;
  /** where the prompt appears and she walks to first (local) */
  px: number;
  pz: number;
  floor: 1 | 2;
}
export const SEATS: Seat[] = [
  { id: 'sofa', kind: 'sofa', x: -3.5, z: 0.55, y: F1 - 0.12, facing: Math.PI, px: -3.5, pz: -0.25, floor: 1 },
  { id: 'sofa-2', kind: 'sofa', x: -2.4, z: 0.55, y: F1 - 0.12, facing: Math.PI, px: -2.4, pz: -0.25, floor: 1 },
  ...[-0.45, 0.45].flatMap((dx, i) => [
    { id: `dining-${i}a`, kind: 'dining' as const, x: 3 + dx, z: -2.12, y: F1 - 0.09, facing: 0, px: 3 + dx, pz: -2.75, floor: 1 as const },
    { id: `dining-${i}b`, kind: 'dining' as const, x: 3 + dx, z: -0.48, y: F1 - 0.09, facing: Math.PI, px: 3 + dx, pz: 0.15, floor: 1 as const },
  ]),
  { id: 'desk', kind: 'desk', x: -0.08, z: -2.2, y: F2 - 0.07, facing: Math.PI / 2, px: -0.6, pz: -2.2, floor: 2 },
  { id: 'bench', kind: 'bench', x: -3.85, z: 5.55, y: PORCH.top - 0.13, facing: 0, px: -3.85, pz: 6.3, floor: 1 },
  { id: 'bed', kind: 'bed', x: -3.2, z: -2.95, y: F2 + 0.68, facing: 0, px: -3.2, pz: -1.2, floor: 2 },
  { id: 'shower', kind: 'shower', x: 1.72, z: -4.3, y: F2 + 0.08, facing: 0, px: 1.9, pz: -3.2, floor: 2 },
  { id: 'tub', kind: 'tub', x: 5.9, z: -4.6, y: F2 - 0.38, facing: 0, px: 5.0, pz: -3.6, floor: 2 },
];
export const TV = { x: -3.5, z: -4.4, px: -3.5, pz: -3.5 };
export const WARDROBE = { x: -6.1, z: 1.8, px: -5.6, pz: 1.8 };
export const SHEET_BASKET = { x: -1.6, z: -1.5, px: -1.6, pz: -1.1 };
