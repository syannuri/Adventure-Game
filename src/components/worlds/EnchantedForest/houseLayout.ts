/**
 * Rumah Anet (Anet's house): a big two-storey house with a wide porch, a front garden and a picket
 * fence, in its own clearing in the southern hills (between the Party Field and the campsite).
 *
 * Everything here is in the house's own frame ("local"): x runs left -> right as you face the front
 * door, +z points out of the front door, y is height above the garden. The house sits at HOME and is
 * turned by HOME.rot, so the front door faces north, toward the forest.
 *
 * The house is 20 x 14 m (x -10..10, z -7..7), three bays wide:
 *
 *   floor 1 (top 0.12): living room (x -10..-2.5) | the hall with the stairs and a play corner
 *                       (x -2.5..2.5) | kitchen (back) + dining (front) (x 2.5..10)
 *   floor 2 (top 3.2):  Anet's bedroom (x -10..-2.5) | the landing with a reading nook (x -2.5..2.5)
 *                       | bathroom (back, z < 0) + playroom (front, z > 0) (x 2.5..10)
 *
 * The stairs run up the hall's east side, from just inside the front door (z 5) to the landing
 * (z 1.4), with open space in front of the bottom step and at the top.
 *
 * The same lists of walls and furniture boxes draw the house and hold Anet back (physics), so what
 * she bumps into is always what she sees.
 */

export const HOME = { x: -22, z: 96, rot: Math.PI };
/** the garden's ground level (the terrain is flattened to it) */
export const HOME_Y = 0.6;
/** half width (x) and half depth (z) of the house */
export const HW = 10;
export const HD = 7;
/** the clearing round the house and garden (world), for the terrain, trees and scatter */
export const HOME_CLEAR = { x: HOME.x, z: 91, rx: 22, rz: 21.5 };
/** the footpath from the Party Field's trail down to the garden gate (world) */
export const HOME_LANE: [number, number][] = [
  [-33, 39.5],
  [-31, 47],
  [-27.5, 55],
  [-24.5, 63],
  [-22.6, 69.5],
  [-22, 75.5],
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
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** base height (0 for the floor 1 shell, F1 for floor 1 inner walls, F2 for floor 2) */
  y: number;
  h: number;
  holes: Hole[];
  floor: 1 | 2;
  /** outer shell faces outward along this direction (for the see-through cutaway), or inner wall */
  out?: 'n' | 's' | 'e' | 'w';
  color: string;
}
const OUT = '#fff3df';
const IN = '#ead7bd';
const SH = WALL_H + 0.12;
export const WALLS: WallDef[] = [
  // ---- floor 1 shell
  { id: 's1', x0: -HW, z0: -HD, x1: HW, z1: -HD, y: 0, h: SH, floor: 1, out: 's', color: OUT, holes: [[-4.6, -3.7, 0.9, 2.4], [-1.1, 1.1, 0.9, 2.4], [4, 7.4, 1.45, 2.4]] },
  { id: 'w1', x0: -HW, z0: -HD, x1: -HW, z1: HD, y: 0, h: SH, floor: 1, out: 'w', color: OUT, holes: [[-5.2, -2.8, 0.9, 2.4], [-0.9, 0.7, 0.9, 2.4]] },
  { id: 'e1', x0: HW, z0: -HD, x1: HW, z1: HD, y: 0, h: SH, floor: 1, out: 'e', color: OUT, holes: [[-4.4, -2.6, 1.45, 2.4], [1.4, 3.8, 0.9, 2.4]] },
  { id: 'n1', x0: -HW, z0: HD, x1: HW, z1: HD, y: 0, h: SH, floor: 1, out: 'n', color: OUT, holes: [[-0.8, 0.8, 0, 2.4], [-8.4, -4.4, 0.9, 2.4], [4.2, 8.4, 0.9, 2.4]] },
  // ---- floor 1 inner: living | hall (a wide opening), hall | kitchen (beside and in front of the stairs)
  { id: 'i1L', x0: -2.5, z0: -HD, x1: -2.5, z1: HD, y: F1, h: WALL_H, floor: 1, color: IN, holes: [[-3.6, 5.4, 0, 2.5]] },
  { id: 'i1K', x0: 2.5, z0: -HD, x1: 2.5, z1: HD, y: F1, h: WALL_H, floor: 1, color: IN, holes: [[-3.6, 0.9, 0, 2.5], [5.3, 6.8, 0, 2.4]] },
  // ---- floor 2 shell
  { id: 's2', x0: -HW, z0: -HD, x1: HW, z1: -HD, y: F2, h: WALL_H, floor: 2, out: 's', color: OUT, holes: [[-4.4, -3.0, 1, 2.2], [-1, 1, 1, 2.2], [7.3, 8.6, 1.5, 2.3]] },
  { id: 'w2', x0: -HW, z0: -HD, x1: -HW, z1: HD, y: F2, h: WALL_H, floor: 2, out: 'w', color: OUT, holes: [[-3.4, -0.6, 1, 2.2], [2.6, 5.4, 1, 2.2]] },
  { id: 'e2', x0: HW, z0: -HD, x1: HW, z1: HD, y: F2, h: WALL_H, floor: 2, out: 'e', color: OUT, holes: [[-5.2, -3.4, 1.5, 2.3], [2.2, 4.8, 1, 2.2]] },
  { id: 'n2', x0: -HW, z0: HD, x1: HW, z1: HD, y: F2, h: WALL_H, floor: 2, out: 'n', color: OUT, holes: [[-8.4, -4.6, 1, 2.2], [-1, 1, 1, 2.2], [4.4, 8.2, 1, 2.2]] },
  // ---- floor 2 inner: bedroom | landing (door), landing | bath + playroom (doors), bath | playroom
  { id: 'i2L', x0: -2.5, z0: -HD, x1: -2.5, z1: HD, y: F2, h: WALL_H, floor: 2, color: '#f0e2cf', holes: [[-1.5, 0.3, 0, 2.3]] },
  { id: 'i2K', x0: 2.5, z0: -HD, x1: 2.5, z1: HD, y: F2, h: WALL_H, floor: 2, color: '#f0e2cf', holes: [[-2.9, -1.3, 0, 2.3], [-0.1, 1.3, 0, 2.3]] },
  { id: 'i2B', x0: 2.5, z0: 0, x1: HW, z1: 0, y: F2, h: WALL_H, floor: 2, color: '#e3f1ff', holes: [] },
];
export const wallById = (id: string) => WALLS.findIndex((w) => w.id === id);

// ------------------------------------------------------------------ rooms (paintable walls)

export type RoomId = 'living' | 'kitchen' | 'hall' | 'bedroom' | 'landing' | 'bath' | 'play';
export const ROOM_IDS: RoomId[] = ['living', 'kitchen', 'hall', 'bedroom', 'landing', 'bath', 'play'];
export const WALL_COLORS = ['#ffe3c2', '#ffd6e6', '#d7f0dc', '#d6ecff', '#efe0ff', '#fff4a8', '#ffffff'];
export const DEFAULT_WALLS: Record<RoomId, string> = {
  living: '#ffe3c2',
  kitchen: '#d7f0dc',
  hall: '#fff1dc',
  bedroom: '#ffd6e6',
  landing: '#fff4e0',
  bath: '#d6ecff',
  play: '#fff4a8',
};
export const SHEET_COLORS = ['#ff8fb1', '#8fb6ff', '#ffd34d', '#9be3a8', '#c3a6ff'];
/**
 * The inside faces painted in each room's colour: which wall, which face (+1: the +z / +x face,
 * -1: the -z / -x face) and the stretch along the wall [a0, a1].
 */
export const SKINS: { room: RoomId; wall: string; side: 1 | -1; a0: number; a1: number }[] = [
  // floor 1
  { room: 'living', wall: 's1', side: 1, a0: -HW, a1: -2.5 },
  { room: 'living', wall: 'w1', side: 1, a0: -HD, a1: HD },
  { room: 'living', wall: 'n1', side: -1, a0: -HW, a1: -2.5 },
  { room: 'living', wall: 'i1L', side: -1, a0: -HD, a1: HD },
  { room: 'hall', wall: 's1', side: 1, a0: -2.5, a1: 2.5 },
  { room: 'hall', wall: 'n1', side: -1, a0: -2.5, a1: 2.5 },
  { room: 'hall', wall: 'i1L', side: 1, a0: -HD, a1: HD },
  { room: 'hall', wall: 'i1K', side: -1, a0: -HD, a1: HD },
  { room: 'kitchen', wall: 's1', side: 1, a0: 2.5, a1: HW },
  { room: 'kitchen', wall: 'e1', side: -1, a0: -HD, a1: HD },
  { room: 'kitchen', wall: 'n1', side: -1, a0: 2.5, a1: HW },
  { room: 'kitchen', wall: 'i1K', side: 1, a0: -HD, a1: HD },
  // floor 2
  { room: 'bedroom', wall: 's2', side: 1, a0: -HW, a1: -2.5 },
  { room: 'bedroom', wall: 'w2', side: 1, a0: -HD, a1: HD },
  { room: 'bedroom', wall: 'n2', side: -1, a0: -HW, a1: -2.5 },
  { room: 'bedroom', wall: 'i2L', side: -1, a0: -HD, a1: HD },
  { room: 'landing', wall: 's2', side: 1, a0: -2.5, a1: 2.5 },
  { room: 'landing', wall: 'n2', side: -1, a0: -2.5, a1: 2.5 },
  { room: 'landing', wall: 'i2L', side: 1, a0: -HD, a1: HD },
  { room: 'landing', wall: 'i2K', side: -1, a0: -HD, a1: HD },
  { room: 'bath', wall: 's2', side: 1, a0: 2.5, a1: HW },
  { room: 'bath', wall: 'e2', side: -1, a0: -HD, a1: 0 },
  { room: 'bath', wall: 'i2K', side: 1, a0: -HD, a1: 0 },
  { room: 'bath', wall: 'i2B', side: -1, a0: 2.5, a1: HW },
  { room: 'play', wall: 'n2', side: -1, a0: 2.5, a1: HW },
  { room: 'play', wall: 'e2', side: -1, a0: 0, a1: HD },
  { room: 'play', wall: 'i2K', side: 1, a0: 0, a1: HD },
  { room: 'play', wall: 'i2B', side: 1, a0: 2.5, a1: HW },
];
/** where the paint pots stand (change the room's wall colour) */
export const PAINT_SPOTS: { room: RoomId; x: number; z: number; y: number }[] = [
  { room: 'living', x: -9.35, z: 0.2, y: F1 },
  { room: 'kitchen', x: 9.35, z: -1.2, y: F1 },
  { room: 'bedroom', x: -3.2, z: 6.4, y: F2 },
  { room: 'bath', x: 3.1, z: -0.55, y: F2 },
  { room: 'play', x: 3.15, z: 4.6, y: F2 },
];

// ------------------------------------------------------------------ floors, stairs, porch

/** the stairs: x0..x1 wide, the bottom step at zBottom, climbing toward -z */
export const STAIRS = { x0: 0.62, x1: 2.38, zBottom: 5.0, steps: 12, depth: 0.3 };
export const STAIR_TOP_Z = STAIRS.zBottom - STAIRS.steps * STAIRS.depth;
/** the hole in the landing floor over the stairs */
export const WELL = { x0: 0.5, x1: 2.5, z0: STAIR_TOP_Z, z1: 5.2 };
/** top of step i (0 = the lowest) */
export const stepTop = (i: number) => F1 + ((i + 1) * (F2 - F1)) / STAIRS.steps;
export const PORCH = { x0: -5.4, x1: 5.4, z0: HD + 0.05, z1: HD + 3, top: 0.2 };
export const PORCH_STEPS = { x0: -1.3, x1: 1.3 };
export const FENCE_Z = 20;
export const YARD = { x0: -14, x1: 14, z0: -10 };
export const GATE = { x0: -1.0, x1: 1.0 };
export const DOOR = { x0: -0.8, x1: 0.8, z: HD };

/** is (local) inside the house walls? */
export const insideHouse = (lx: number, lz: number) => Math.abs(lx) < HW && Math.abs(lz) < HD;
/** on the porch (local)? */
export const onPorch = (lx: number, lz: number) => lx > PORCH.x0 && lx < PORCH.x1 && lz >= HD && lz < PORCH.z1;

/** floor 2 exists here (the stairwell is open) */
function onFloor2(lx: number, lz: number) {
  if (!insideHouse(lx, lz)) return false;
  return !(lx > WELL.x0 && lx < WELL.x1 && lz > WELL.z0 && lz < WELL.z1);
}

/** height of the walkable surface under (local) x, z for feet at local height fy (or -Infinity) */
export function houseGround(lx: number, lz: number, fy: number): number {
  let g = -Infinity;
  if (Math.abs(lx) < HW + 0.6 && Math.abs(lz) < HD + 0.6) g = 0;
  if (insideHouse(lx, lz)) g = F1;
  if (onPorch(lx, lz)) g = PORCH.top;
  // the step down from the porch
  if (lx > PORCH_STEPS.x0 && lx < PORCH_STEPS.x1 && lz >= PORCH.z1 && lz < PORCH.z1 + 0.42) g = 0.1;
  // stairs
  if (lx > STAIRS.x0 && lx < STAIRS.x1 && lz < STAIRS.zBottom && lz > STAIR_TOP_Z) {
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
  /** a stair step: she may step up onto it from a step lower (the next riser is closer than her body) */
  step?: boolean;
}
const b = (cx: number, cz: number, w: number, d: number, y0: number, h: number): SolidBox => ({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y0, y1: y0 + h });

/** pieces of wall (with the door / window holes cut out), as boxes; s, e: the stretch along the wall */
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
    .map((p) => ({
      ...p,
      ...(alongX
        ? { cx: (p.s + p.e) / 2, cz: w.z0, w: p.e - p.s, d: WT, y0: w.y + p.b, h: p.t - p.b }
        : { cx: w.x0, cz: (p.s + p.e) / 2, w: WT, d: p.e - p.s, y0: w.y + p.b, h: p.t - p.b }),
    }));
}

// ---- where the big things stand (shared by the drawing, the physics and the actions)

export const SOFA = { x: -6.25, z: -1.9 };
export const TV = { x: -6.25, z: -6.6, px: -6.25, pz: -5.5 };
export const FIREPLACE = { x: -9.55, z: 2.2 };
export const DINING = { x: 6.25, z: 3.4 };
export const ISLAND = { x: 6.0, z: -3.6 };
/** the upright piano against the west wall (its bench is in front, toward +x) */
export const PIANO = { x: -9.55, z: 5.3 };
export const BED = { x: -6.6, z: -5.2 };
export const WARDROBE = { x: -9.45, z: 0.8, px: -8.5, pz: 0.8 };
export const DESK = { x: -3.0, z: 3.4 };
export const SHEET_BASKET = { x: -4.4, z: -4.6, px: -4.4, pz: -3.9 };
export const SHOWER = { x: 3.25, z: -6.3 };
export const TUB = { x: 9.4, z: -4.2 };
/** the bathroom vanity (basin + mirror) against the back wall */
export const VANITY = { x: 5.9, z: -6.65 };
/** the little step stool in front of it, so Anet can see herself in the mirror */
/** where Anet kneels on the hearth rug to toast a marshmallow, and where she stands at the hob */
export const HEARTH = { x: -8.45, z: 3.15 };
export const HOB = { x: 3.6, z: -5.82 };
/** the oven under the counter, and the blender on the counter (where Anet stands for each) */
export const OVEN = { x: 4.85, z: -5.82 };
export const BLENDER = { x: 6.75, z: -5.82 };
export const STEP_STOOL = { x: 5.9, z: -5.98, h: 0.22 };
export const TENT = { x: 8.6, z: 5.6 };
export const BALL_PIT = { x: 8.4, z: 1.9 };
export const TEA = { x: 5.4, z: 3.6 };

/** furniture and fittings Anet walks round (local, y from the house base) */
export const FURNITURE: SolidBox[] = [
  // ---- living room: L sofa, coffee table, TV unit, fireplace, armchair, bookcase, piano, plants
  b(SOFA.x, SOFA.z, 3.8, 1.0, F1, 0.8),
  b(SOFA.x - 2.35, SOFA.z - 0.65, 1.0, 1.3, F1, 0.8),
  b(SOFA.x, SOFA.z - 1.6, 1.8, 0.9, F1, 0.55),
  b(TV.x, TV.z, 3.4, 0.55, F1, 0.55),
  b(FIREPLACE.x, FIREPLACE.z, 0.8, 2.0, F1, 1.3),
  b(-7.4, 2.2, 0.95, 0.95, F1, 0.8),
  b(-3.3, 6.65, 1.6, 0.5, F1, 2.0),
  b(PIANO.x, PIANO.z, 0.6, 1.4, F1, 1.1),
  b(PIANO.x + 1.0, PIANO.z, 0.5, 0.8, F1, 0.5),
  b(-3.1, -6.45, 0.6, 0.6, F1, 1.4),
  b(-9.45, -6.45, 0.6, 0.6, F1, 1.4),
  // ---- hall: shoe bench, the play corner (toy piano, rocking horse, toy chest), console table
  b(-1.75, 6.68, 1.2, 0.45, F1, 0.5),
  b(-1.4, -6.6, 1.4, 0.55, F1, 0.8),
  b(0.6, -5.2, 0.45, 1.1, F1, 0.9),
  b(1.7, -6.6, 1.1, 0.55, F1, 0.6),
  b(-2.15, -4.9, 0.45, 1.4, F1, 0.85),
  // ---- kitchen: counter + fridge along the back, island with stools, dining table + chairs,
  // sideboard, a tall plant
  b(5.75, -6.6, 6.1, 0.7, F1, 1),
  b(9.45, -6.55, 0.9, 0.8, F1, 2),
  b(ISLAND.x, ISLAND.z, 2.6, 1.0, F1, 0.95),
  ...[-0.7, 0.7].map((dx) => b(ISLAND.x + dx, ISLAND.z + 0.85, 0.4, 0.4, F1, 0.65)),
  b(DINING.x, DINING.z, 2.4, 1.2, F1, 0.8),
  ...[-0.75, 0, 0.75].flatMap((dx) => [-0.88, 0.88].map((dz) => b(DINING.x + dx, DINING.z + dz, 0.42, 0.42, F1, 0.5))),
  b(9.65, 0.3, 0.55, 1.8, F1, 0.95),
  b(9.4, 6.4, 0.6, 0.6, F1, 1.4),
  // ---- the stairs are solid from below (one block per step), see houseSolids()
  // ---- bedroom: bed, bedside tables, wardrobe, desk, toy box, doll's house, bean bag, sheet stool
  b(BED.x, BED.z, 2.4, 3.1, F2, 0.6),
  b(BED.x - 1.75, -6.45, 0.6, 0.5, F2, 0.6),
  b(BED.x + 1.75, -6.45, 0.6, 0.5, F2, 0.6),
  b(WARDROBE.x, WARDROBE.z, 0.8, 2.0, F2, 2.4),
  b(DESK.x, DESK.z, 0.65, 1.4, F2, 0.8),
  b(-9.3, 6.2, 0.6, 1.0, F2, 0.6),
  b(-6.3, 6.55, 1.3, 0.6, F2, 1.0),
  b(-8.9, -2.0, 0.9, 0.9, F2, 0.45),
  b(SHEET_BASKET.x, SHEET_BASKET.z, 0.45, 0.45, F2, 0.35),
  // ---- landing: bookcase, bean bags, big plant in the nook by the stairs
  b(-1.2, -6.7, 2.0, 0.4, F2, 0.75),
  b(1.4, -5.8, 0.85, 0.85, F2, 0.45),
  b(-1.9, 4.3, 0.85, 0.85, F2, 0.45),
  b(1.5, 6.5, 0.6, 0.6, F2, 1.5),
  // ---- bathroom: tub, shower, toilet, vanity, laundry basket
  b(TUB.x, TUB.z, 0.95, 1.85, F2, 0.6),
  b(SHOWER.x, SHOWER.z, 1.25, 1.25, F2, 2.2),
  b(6.2, -0.45, 0.5, 0.9, F2, 0.6),
  b(5.9, -6.65, 1.6, 0.55, F2, 0.9),
  b(STEP_STOOL.x, STEP_STOOL.z, 0.62, 0.42, F2, STEP_STOOL.h),
  b(9.5, -1.0, 0.45, 0.45, F2, 0.55),
  // ---- playroom: teepee, ball pit, tea table, toy shelf, easel
  b(TENT.x, TENT.z, 1.6, 1.6, F2, 1.8),
  b(BALL_PIT.x, BALL_PIT.z, 2.1, 1.7, F2, 0.45),
  b(TEA.x, TEA.z, 0.9, 0.9, F2, 0.5),
  b(6.0, 0.35, 2.4, 0.45, F2, 1.2),
  b(3.4, 6.2, 0.7, 0.6, F2, 1.4),
  // ---- the porch: bench and the swing seat
  b(-3.3, PORCH.z0 + 0.45, 1.5, 0.55, PORCH.top, 0.8),
  b(3.3, PORCH.z0 + 0.6, 1.5, 0.6, PORCH.top, 0.8),
];

/** thin railings and fences: [x0, z0, x1, z1, base y, top] */
export const RAILS: [number, number, number, number, number, number][] = [
  // the landing's rail round the stairwell
  [WELL.x0, WELL.z0, WELL.x0, WELL.z1, F2, F2 + 0.95],
  [WELL.x0, WELL.z1, WELL.x1, WELL.z1, F2, F2 + 0.95],
  // porch railings (the gap at the steps)
  [PORCH.x0 + 0.15, PORCH.z1 - 0.15, PORCH_STEPS.x0 - 0.05, PORCH.z1 - 0.15, PORCH.top, 1.1],
  [PORCH_STEPS.x1 + 0.05, PORCH.z1 - 0.15, PORCH.x1 - 0.15, PORCH.z1 - 0.15, PORCH.top, 1.1],
  [PORCH.x0 + 0.15, PORCH.z0, PORCH.x0 + 0.15, PORCH.z1 - 0.15, PORCH.top, 1.1],
  [PORCH.x1 - 0.15, PORCH.z0, PORCH.x1 - 0.15, PORCH.z1 - 0.15, PORCH.top, 1.1],
  // the picket fence round the garden, with the gate open
  [YARD.x0, FENCE_Z, GATE.x0, FENCE_Z, 0, 0.8],
  [GATE.x1, FENCE_Z, YARD.x1, FENCE_Z, 0, 0.8],
  [YARD.x0, YARD.z0, YARD.x1, YARD.z0, 0, 0.8],
  [YARD.x0, YARD.z0, YARD.x0, FENCE_Z, 0, 0.8],
  [YARD.x1, YARD.z0, YARD.x1, FENCE_Z, 0, 0.8],
];
/** RAILS: [0, landing) the landing rails, [landing, porch) the porch rails, then the fence */
export const RAIL_SPLIT = { landing: 2, porch: 6 };

export const YARD_TREES: { x: number; z: number; s: number }[] = [
  { x: -12, z: 2.5, s: 1.1 },
  { x: 12, z: -3, s: 1.3 },
  { x: -12, z: -7.5, s: 1.2 },
  { x: 12.2, z: 6, s: 1.0 },
  { x: -9.5, z: 15, s: 0.95 },
  { x: 8.5, z: 15.5, s: 1.1 },
  { x: 12.4, z: 18.2, s: 1.0 },
  { x: -12.4, z: 18, s: 1.2 },
];
/** the garden swing, the sandpit and the vegetable bed */
export const SWING = { x: -11.4, z: 9.5 };
export const SANDPIT = { x: 9.2, z: 10.5 };
export const VEG = { x: -5, z: -8.6 };

/** garden trees, posts and things (local circles) */
export const YARD_POSTS: { x: number; z: number; r: number }[] = [
  ...[PORCH.x0 + 0.15, PORCH_STEPS.x0 - 0.05, PORCH_STEPS.x1 + 0.05, PORCH.x1 - 0.15].map((x) => ({ x, z: PORCH.z1 - 0.15, r: 0.14 })),
  { x: GATE.x0 - 0.1, z: FENCE_Z, r: 0.12 },
  { x: GATE.x1 + 0.1, z: FENCE_Z, r: 0.12 },
  { x: 2.2, z: FENCE_Z + 0.5, r: 0.15 }, // mailbox
  ...YARD_TREES.map((t) => ({ x: t.x, z: t.z, r: 0.25 })),
  { x: SWING.x, z: SWING.z - 1.25, r: 0.15 },
  { x: SWING.x, z: SWING.z + 1.25, r: 0.15 },
];

let solids: SolidBox[] | null = null;
/** every solid box: wall pieces + stairs + rails + furniture */
export function houseSolids() {
  if (solids) return solids;
  solids = [];
  for (const w of WALLS) for (const p of wallPieces(w)) solids.push(b(p.cx, p.cz, p.w, p.d, p.y0, Math.max(p.h, 0)));
  // each step is a block from the floor: walked up from the front, a wall from the side or below
  for (let i = 0; i < STAIRS.steps; i++) {
    const z = STAIRS.zBottom - (i + 0.5) * STAIRS.depth;
    solids.push({ ...b((STAIRS.x0 + STAIRS.x1) / 2, z, STAIRS.x1 - STAIRS.x0, STAIRS.depth, F1, stepTop(i) - F1), step: true });
  }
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
    if (fy + (s.step ? 0.62 : 0.3) >= s.y1 || fy + 1.45 <= s.y0) continue;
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

/** is a world point near the house and garden (worth running the house physics at all)? */
export function nearHome(wx: number, wz: number) {
  const l = toLocal(wx, wz);
  return Math.abs(l.x) < YARD.x1 + 2 && l.z > YARD.z0 - 2 && l.z < FENCE_Z + 2;
}

// ------------------------------------------------------------------ seats and spots (local)

export type SeatKind = 'sofa' | 'dining' | 'desk' | 'bench' | 'bed' | 'shower' | 'tub' | 'brush' | 'comb' | 'piano' | 'stool' | 'fireside' | 'marsh' | 'cook' | 'bake' | 'juice';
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
  { id: 'sofa', kind: 'sofa', x: SOFA.x, z: SOFA.z - 0.05, y: F1 - 0.12, facing: Math.PI, px: SOFA.x, pz: SOFA.z - 0.85, floor: 1 },
  { id: 'sofa-2', kind: 'sofa', x: SOFA.x + 1.15, z: SOFA.z - 0.05, y: F1 - 0.12, facing: Math.PI, px: SOFA.x + 1.15, pz: SOFA.z - 0.85, floor: 1 },
  { id: 'armchair', kind: 'fireside', x: -7.45, z: 2.2, y: F1 - 0.12, facing: -Math.PI / 2, px: -6.6, pz: 2.2, floor: 1 },
  { id: 'marsh', kind: 'marsh', x: HEARTH.x, z: HEARTH.z, y: F1, facing: Math.atan2(FIREPLACE.x + 0.3 - HEARTH.x, FIREPLACE.z - HEARTH.z), px: -7.95, pz: 3.75, floor: 1 },
  { id: 'bake', kind: 'bake', x: OVEN.x, z: OVEN.z, y: F1, facing: Math.PI, px: OVEN.x, pz: OVEN.z + 0.75, floor: 1 },
  { id: 'juice', kind: 'juice', x: BLENDER.x, z: BLENDER.z, y: F1, facing: Math.PI, px: BLENDER.x, pz: BLENDER.z + 0.75, floor: 1 },
  { id: 'cook', kind: 'cook', x: HOB.x, z: HOB.z, y: F1, facing: Math.PI, px: HOB.x, pz: HOB.z + 0.75, floor: 1 },
  { id: 'piano', kind: 'piano', x: PIANO.x + 1.02, z: PIANO.z, y: F1 - 0.04, facing: -Math.PI / 2, px: PIANO.x + 1.85, pz: PIANO.z, floor: 1 },
  ...[-0.7, 0.7].map((dx, i) => ({ id: `stool-${i}`, kind: 'stool' as const, x: ISLAND.x + dx, z: ISLAND.z + 0.85, y: F1 + 0.15, facing: Math.PI, px: ISLAND.x + dx, pz: ISLAND.z + 1.55, floor: 1 as const })),
  ...[-0.75, 0, 0.75].flatMap((dx, i) => [
    { id: `dining-${i}a`, kind: 'dining' as const, x: DINING.x + dx, z: DINING.z - 0.82, y: F1 - 0.09, facing: 0, px: DINING.x + dx, pz: DINING.z - 1.45, floor: 1 as const },
    { id: `dining-${i}b`, kind: 'dining' as const, x: DINING.x + dx, z: DINING.z + 0.82, y: F1 - 0.09, facing: Math.PI, px: DINING.x + dx, pz: DINING.z + 1.45, floor: 1 as const },
  ]),
  { id: 'desk', kind: 'desk', x: DESK.x - 0.63, z: DESK.z, y: F2 - 0.07, facing: Math.PI / 2, px: DESK.x - 1.15, pz: DESK.z, floor: 2 },
  { id: 'bench', kind: 'bench', x: -3.3, z: PORCH.z0 + 0.55, y: PORCH.top - 0.13, facing: 0, px: -3.3, pz: PORCH.z0 + 1.3, floor: 1 },
  { id: 'swing', kind: 'bench', x: 3.3, z: PORCH.z0 + 0.62, y: PORCH.top - 0.08, facing: 0, px: 3.3, pz: PORCH.z0 + 1.4, floor: 1 },
  { id: 'bed', kind: 'bed', x: BED.x, z: BED.z + 0.25, y: F2 + 0.68, facing: 0, px: BED.x, pz: BED.z + 2.0, floor: 2 },
  { id: 'shower', kind: 'shower', x: SHOWER.x - 0.03, z: SHOWER.z, y: F2 + 0.08, facing: 0, px: SHOWER.x + 0.15, pz: SHOWER.z + 1.1, floor: 2 },
  { id: 'brush', kind: 'brush', x: STEP_STOOL.x, z: STEP_STOOL.z, y: F2 + STEP_STOOL.h, facing: Math.PI, px: VANITY.x - 0.5, pz: VANITY.z + 1.3, floor: 2 },
  { id: 'comb', kind: 'comb', x: STEP_STOOL.x, z: STEP_STOOL.z, y: F2 + STEP_STOOL.h, facing: Math.PI, px: VANITY.x + 0.5, pz: VANITY.z + 1.3, floor: 2 },
  { id: 'tub', kind: 'tub', x: TUB.x, z: TUB.z - 0.65, y: F2 - 0.38, facing: 0, px: TUB.x - 0.95, pz: TUB.z + 0.4, floor: 2 },
];
