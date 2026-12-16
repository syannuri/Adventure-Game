/**
 * Rumah Anet: the 3D house, porch and garden (see houseLayout.ts for the plan).
 *
 * Built once from simple boxes, cylinders and balls merged into a handful of meshes (vertex colours),
 * plus a few textured pieces (wooden floors, bathroom tiles, paintings, the TV). When Anet is inside,
 * the house opens like a doll's house: the roof lifts off, the upper floor hides while she is
 * downstairs, and any wall between the camera and her drops to a low ledge, so she is always in view.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeColored, type Piece } from '../../../utils/mergeColored';
import { cameraState, player } from '../../../systems/playerState';
import { useGame } from '../../../systems/store';
import {
  DEFAULT_WALLS,
  DOOR,
  F1,
  F2,
  FENCE_Z,
  FURNITURE,
  GATE,
  HOME,
  HOME_Y,
  insideHouse,
  PAINT_SPOTS,
  PORCH,
  RAILS,
  type RoomId,
  ROOM_IDS,
  SKINS,
  STAIRS,
  stepTop,
  toLocal,
  WALL_H,
  wallPieces,
  WALLS,
  WT,
  YARD,
  YARD_TREES,
} from './houseLayout';
import { house } from './houseState';

// ------------------------------------------------------------------ building blocks

const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPH = new THREE.SphereGeometry(1, 14, 10);
const cyls = new Map<string, THREE.CylinderGeometry>();
function cylGeo(rt: number, rb: number, seg: number) {
  const k = `${(rt / Math.max(rt, rb)).toFixed(3)}|${(rb / Math.max(rt, rb)).toFixed(3)}|${seg}`;
  let g = cyls.get(k);
  if (!g) {
    g = new THREE.CylinderGeometry(rt / Math.max(rt, rb), rb / Math.max(rt, rb), 1, seg);
    cyls.set(k, g);
  }
  return g;
}

type Bucket = Piece[];
const box = (p: Bucket, w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0, rx = 0) =>
  p.push({ geo: BOX, color, pos: [x, y + h / 2, z], scale: [w, h, d], rot: [rx, ry, 0] });
const cyl = (p: Bucket, rt: number, rb: number, h: number, color: string, x: number, y: number, z: number, seg = 12, rot?: [number, number, number]) => {
  const r = Math.max(rt, rb);
  p.push({ geo: cylGeo(rt, rb, seg), color, pos: [x, y + h / 2, z], scale: [r, h, r], rot });
};
const ball = (p: Bucket, r: number, color: string, x: number, y: number, z: number, sy = 1, sx = 1) => p.push({ geo: SPH, color, pos: [x, y, z], scale: [r * sx, r * sy, r * sx] });

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

const plankTex = (r: [number, number]) =>
  canvasTex(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#d9a86c';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#d19c5f' : '#ddb07a';
        g.fillRect(0, i * 32, w, 30);
        g.fillStyle = 'rgba(120,70,30,.25)';
        g.fillRect((i * 97) % w, i * 32, 2, 30);
        g.fillRect((i * 97 + 131) % w, i * 32, 2, 30);
      }
    },
    r,
  );
const tileTex = (r: [number, number]) =>
  canvasTex(
    128,
    128,
    (g, w) => {
      g.fillStyle = '#eaf6fb';
      g.fillRect(0, 0, w, w);
      g.strokeStyle = '#b8d7e3';
      g.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        g.beginPath();
        g.moveTo(i * 32, 0);
        g.lineTo(i * 32, w);
        g.moveTo(0, i * 32);
        g.lineTo(w, i * 32);
        g.stroke();
      }
    },
    r,
  );

const TRIM = '#b5763a';
const WHITE = '#ffffff';
const WOOD = '#c98c4f';
const WOOD_D = '#8a5a32';

/** the whole house as data: merged buckets, per-wall buckets and the textured bits */
function build() {
  const g1: Bucket = []; // floor 1 furniture
  const g2: Bucket = []; // floor 2 furniture
  const out: Bucket = []; // porch, garden, fence (never hidden)
  const roof: Bucket = [];
  const glassOut: Bucket = [];
  const glassIn: Bucket = [];
  /** per wall: its pieces and the things fixed on its outside face */
  const walls = WALLS.map(() => [] as Bucket);
  const wallDecor = WALLS.map(() => [] as Bucket);
  const wallGlass = WALLS.map(() => [] as Bucket);

  // ---- foundation
  box(out, 14.6, 0.32, 10.6, '#c9b18a', 0, -0.2, 0);

  // ---- walls (with the holes cut out) and the glass in the windows
  WALLS.forEach((w, i) => {
    for (const p of wallPieces(w)) box(walls[i], p.w, p.h, p.d, w.color, p.cx, p.y0, p.cz);
    const alongX = w.z0 === w.z1;
    for (const o of w.holes) {
      if (o[2] <= 0.01) continue; // a doorway
      const c = (o[0] + o[1]) / 2;
      const len = o[1] - o[0];
      const hh = o[3] - o[2];
      if (alongX) {
        box(wallGlass[i], len, hh, 0.04, '#bfe3ff', c, w.y + o[2], w.z0);
        box(walls[i], len + 0.16, 0.08, WT + 0.12, TRIM, c, w.y + o[2] - 0.08, w.z0);
        box(walls[i], 0.06, hh, 0.06, WHITE, c, w.y + o[2], w.z0);
      } else {
        box(wallGlass[i], 0.04, hh, len, '#bfe3ff', w.x0, w.y + o[2], c);
        box(walls[i], WT + 0.12, 0.08, len + 0.16, TRIM, w.x0, w.y + o[2] - 0.08, c);
        box(walls[i], 0.06, hh, 0.06, WHITE, w.x0, w.y + o[2], c);
      }
    }
  });
  const wallIndex = (part: string, out2: string, y: number) => WALLS.findIndex((w) => w.part === part && w.out === out2 && w.y === y);
  const front1 = wallIndex('front', 'n', 0);
  const front2 = wallIndex('front', 'n', F2);
  // corner boards and the band between the floors (outside, with the shell walls)
  for (const [wi, y0, h] of [
    [front1, 0, F2],
    [front2, F2, WALL_H],
  ] as const) {
    for (const x of [-7, 7]) box(wallDecor[wi], 0.3, h, 0.3, TRIM, x, y0, 5);
  }
  for (const o of ['s', 'w', 'e'] as const) {
    const a = wallIndex('g1', o, 0);
    const b2 = wallIndex('g2', o, F2);
    if (o === 's') for (const x of [-7, 7]) box(wallDecor[a], 0.3, F2 + WALL_H, 0.3, TRIM, x, 0, -5);
    if (o === 's') box(wallDecor[b2], 14.3, 0.18, 0.3, TRIM, 0, F2 - 0.1, -5.05);
    if (o === 'w') box(wallDecor[b2], 0.3, 0.18, 10.3, TRIM, -7.05, F2 - 0.1, 0);
    if (o === 'e') box(wallDecor[b2], 0.3, 0.18, 10.3, TRIM, 7.05, F2 - 0.1, 0);
  }
  box(wallDecor[front2], 14.3, 0.18, 0.3, TRIM, 0, F2 - 0.1, 5.05);
  // front windows: frames, shutters and flower boxes
  for (const [x, y, w, wi] of [
    [-5, 0.9, 2, front1],
    [2, 0.9, 2, front1],
    [-4.5, F2 + 1, 2, front2],
    [2.7, F2 + 1, 1.8, front2],
  ] as const) {
    const d = wallDecor[wi];
    box(d, w + 0.2, 0.1, 0.2, TRIM, x, y + 1.4, 5.1);
    box(d, 0.45, 1.5, 0.06, '#7bc8a4', x - w / 2 - 0.3, y - 0.05, 5.12);
    box(d, 0.45, 1.5, 0.06, '#7bc8a4', x + w / 2 + 0.3, y - 0.05, 5.12);
    box(d, w, 0.25, 0.3, TRIM, x, y - 0.38, 5.25);
    for (let i = 0; i < 6; i++) ball(d, 0.09, ['#ff8fb1', '#ffd34d', '#ffffff'][i % 3], x - w / 2 + 0.2 + (i * (w - 0.4)) / 5, y - 0.08, 5.27);
  }
  // the front door's frame, the sign board and the porch lamp
  box(wallDecor[front1], 0.12, 2.45, 0.16, TRIM, DOOR.x0 - 0.06, 0.12, 5.04);
  box(wallDecor[front1], 0.12, 2.45, 0.16, TRIM, DOOR.x1 + 0.06, 0.12, 5.04);
  box(wallDecor[front1], DOOR.x1 - DOOR.x0 + 0.36, 0.14, 0.16, TRIM, (DOOR.x0 + DOOR.x1) / 2, 2.42, 5.04);
  box(wallDecor[front1], 0.18, 0.3, 0.18, '#3b2f58', -0.9, 1.9, 5.2);
  ball(wallDecor[front1], 0.08, '#fff3c4', -0.9, 2.05, 5.2);

  // ---- roof (a hipped roof) and chimney
  box(roof, 1, 1.9, 1, TRIM, 4, F2 + WALL_H + 0.4, -2);
  box(roof, 1.2, 0.15, 1.2, '#8a5a32', 4, F2 + WALL_H + 2.3, -2);

  // ---- porch: deck, steps, posts, railings, roof, bench, pots, doormat
  box(out, 2.2, 0.1, 0.4, WOOD, -1.9, 0, PORCH.z1 + 0.2);
  for (const x of [PORCH.x0 + 0.15, -3.05, -0.75, PORCH.x1 - 0.15]) {
    cyl(out, 0.1, 0.12, 2.5, WHITE, x, PORCH.top - 0.1, PORCH.z1 - 0.15, 12);
    box(out, 0.3, 0.1, 0.3, WHITE, x, PORCH.top, PORCH.z1 - 0.15);
  }
  for (const r of RAILS.slice(1, 5)) {
    const [x0, z0, x1, z1, y0] = r;
    const alongX = z0 === z1;
    const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    box(out, alongX ? len : 0.1, 0.07, alongX ? 0.1 : len, WHITE, cx, y0 + 0.75, cz);
    const n = Math.floor(len / 0.25);
    for (let i = 1; i < n; i++) {
      const f = i / n - 0.5;
      box(out, 0.05, 0.75, 0.05, WHITE, alongX ? cx + f * len : cx, y0, alongX ? cz : cz + f * len);
    }
  }
  box(out, PORCH.x1 - PORCH.x0 + 0.6, 0.22, 0.08, WHITE, (PORCH.x0 + PORCH.x1) / 2, 2.42, PORCH.z1 + 0.35);
  // the bench by the window
  const seat = PORCH.top + 0.42;
  box(out, 1.5, 0.08, 0.5, '#7bc8a4', -3.85, seat - 0.08, 5.5);
  box(out, 1.5, 0.55, 0.07, '#7bc8a4', -3.85, seat, 5.22);
  for (const x of [-4.5, -3.2]) for (const z of [5.3, 5.7]) box(out, 0.07, seat - 0.08 - PORCH.top, 0.07, '#5a9c7e', x, PORCH.top, z);
  ball(out, 0.18, '#ffd34d', -4.35, seat + 0.13, 5.35, 0.6);
  for (const x of [-2.95, -0.85]) {
    cyl(out, 0.22, 0.16, 0.4, '#e46a8c', x, PORCH.top, 5.4);
    ball(out, 0.33, '#4fae5a', x, PORCH.top + 0.65, 5.4);
    ball(out, 0.07, '#ff8fb1', x + 0.12, PORCH.top + 0.85, 5.6);
    ball(out, 0.07, '#ffd34d', x - 0.15, PORCH.top + 0.8, 5.5);
  }
  box(out, 1.1, 0.02, 0.6, '#c45a3a', -1.9, PORCH.top, 5.6);

  // ---- stepping stones to the gate, with little lamps
  const stones: [number, number][] = [];
  for (let i = 0; i < 13; i++) {
    const z = PORCH.z1 + 0.9 + i * 0.62;
    const x = -1.9 + Math.sin(i * 0.45) * 0.5;
    stones.push([x, z]);
    cyl(out, 0.36 + (i % 2) * 0.06, 0.4, 0.08, '#cfc6b8', x, -0.05, z, 9);
  }
  for (const [i, side] of [
    [2, 1],
    [5, -1],
    [8, 1],
    [11, -1],
  ]) {
    const [x, z] = stones[i];
    cyl(out, 0.04, 0.05, 0.75, '#3b2f58', x + side * 0.95, 0, z, 6);
    ball(out, 0.1, '#fff3c4', x + side * 0.95, 0.85, z);
  }

  // ---- the picket fence round the garden, the gate arch and the mailbox
  for (const r of RAILS.slice(5)) {
    const [x0, z0, x1, z1] = r;
    const alongX = z0 === z1;
    const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    for (const y of [0.25, 0.55]) box(out, alongX ? len : 0.05, 0.08, alongX ? 0.05 : len, WHITE, cx, y, cz + (alongX ? -0.04 : 0));
    const n = Math.round(len / 0.35);
    for (let i = 0; i <= n; i++) {
      const f = i / n - 0.5;
      box(out, alongX ? 0.12 : 0.05, 0.8, alongX ? 0.05 : 0.12, WHITE, alongX ? cx + f * len : cx, 0, alongX ? cz : cz + f * len);
    }
  }
  for (const x of [GATE.x0 - 0.1, GATE.x1 + 0.1]) box(out, 0.16, 1.4, 0.16, WHITE, x, 0, FENCE_Z);
  const archC = (GATE.x0 + GATE.x1) / 2;
  const archR = (GATE.x1 - GATE.x0) / 2 + 0.1;
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    box(out, 0.1, 0.1, 0.1, WHITE, archC + Math.cos(a) * archR, 1.4 + Math.sin(a) * archR, FENCE_Z);
    if (i % 2 === 0) ball(out, 0.09, i % 4 ? '#ff8fb1' : '#ffffff', archC + Math.cos(a) * archR, 1.45 + Math.sin(a) * archR, FENCE_Z + 0.06);
  }
  // the open gate leaves
  box(out, 0.05, 0.7, 0.7, WHITE, GATE.x0 - 0.05, 0.05, FENCE_Z + 0.4);
  box(out, 0.05, 0.7, 0.7, WHITE, GATE.x1 + 0.05, 0.05, FENCE_Z + 0.4);
  box(out, 0.1, 1, 0.1, WOOD_D, 0.2, 0, FENCE_Z + 0.5);
  box(out, 0.5, 0.32, 0.3, '#e0605e', 0.2, 1, FENCE_Z + 0.5);
  box(out, 0.06, 0.2, 0.02, '#ffd34d', 0.47, 1.12, FENCE_Z + 0.5);

  // ---- flower beds by the house, hedges along the fence, fruit trees
  const flowerC = ['#ff8fb1', '#ffd34d', '#c3a6ff', '#ff6b6b'];
  for (const [x0, x1] of [
    [-7, PORCH.x0 - 0.1],
    [PORCH.x1 + 0.1, 7],
  ]) {
    box(out, x1 - x0, 0.15, 0.8, WOOD_D, (x0 + x1) / 2, -0.02, 5.6);
    let k = 0;
    for (let x = x0 + 0.25; x < x1 - 0.1; x += 0.4) {
      ball(out, 0.2, '#5bb267', x, 0.3, 5.55);
      ball(out, 0.08, flowerC[k++ % 4], x + 0.05, 0.48, 5.7);
    }
  }
  for (const [x0, x1] of [
    [YARD.x0 + 0.5, GATE.x0 - 0.6],
    [GATE.x1 + 0.6, YARD.x1 - 0.5],
  ]) {
    for (let x = x0; x <= x1; x += 0.5) {
      ball(out, 0.36, '#5bb267', x, 0.22, FENCE_Z - 0.6, 0.75);
      if (Math.round(x * 2) % 3 === 0) ball(out, 0.07, flowerC[Math.round(x * 2) % 4 >= 0 ? Math.round(x * 2) % 4 : 0], x + 0.1, 0.48, FENCE_Z - 0.4);
    }
  }
  for (const t of YARD_TREES) {
    cyl(out, 0.12 * t.s, 0.17 * t.s, 1.3 * t.s, '#8a5a32', t.x, 0, t.z, 8);
    ball(out, 0.95 * t.s, '#4fae5a', t.x, 1.75 * t.s, t.z);
    ball(out, 0.6 * t.s, '#5bbf63', t.x + 0.5 * t.s, 1.6 * t.s, t.z + 0.3 * t.s);
    ball(out, 0.55 * t.s, '#46a352', t.x - 0.4 * t.s, 2.1 * t.s, t.z - 0.3 * t.s);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1 + t.x;
      ball(out, 0.08 * t.s, i % 2 ? '#ff5a4e' : '#ffb03b', t.x + Math.cos(a) * 0.8 * t.s, 1.5 * t.s + (i % 3) * 0.3 * t.s, t.z + Math.sin(a) * 0.8 * t.s);
    }
  }
  // a swing hanging from a little frame in the side garden
  for (const z of [-1.2, 1.2]) {
    box(out, 0.1, 2.2, 0.1, WOOD, 8.4, 0, z, 0, z > 0 ? -0.12 : 0.12);
  }
  box(out, 0.12, 0.12, 2.7, WOOD, 8.4, 2.1, 0);
  for (const z of [-0.3, 0.3]) box(out, 0.02, 1.55, 0.02, '#888888', 8.4, 0.55, z);
  box(out, 0.4, 0.06, 0.75, '#ff8fb1', 8.4, 0.5, 0);

  // ================================================================ floor 1
  // living room rug, sofa, coffee table, TV stand + TV, shelf, plant, lamps
  box(g1, 5, 0.02, 3.4, '#f6c6a3', -3.5, F1, -1.4);
  const SOFA = '#7a5fd0';
  const SOFA_L = '#9b84ea';
  box(g1, 3.8, 0.3, 1.0, SOFA, -3.5, F1, 0.6);
  box(g1, 3.8, 0.65, 0.28, SOFA, -3.5, F1 + 0.3, 1.0);
  box(g1, 1.0, 0.3, 1.3, SOFA, -5.85, F1, -0.05);
  box(g1, 0.28, 0.65, 2.3, SOFA, -6.25, F1 + 0.3, 0.3);
  box(g1, 0.25, 0.55, 1.0, SOFA, -1.48, F1, 0.6);
  for (const x of [-4.8, -3.5, -2.2]) box(g1, 1.15, 0.13, 0.85, SOFA_L, x, F1 + 0.3, 0.5);
  box(g1, 0.9, 0.13, 1.2, SOFA_L, -5.85, F1 + 0.3, -0.1);
  for (const x of [-4.8, -3.5, -2.2]) box(g1, 1.0, 0.45, 0.14, SOFA_L, x, F1 + 0.45, 0.83, 0, -0.12);
  ball(g1, 0.2, '#ffd34d', -5.0, F1 + 0.72, 0.72, 0.75);
  ball(g1, 0.2, '#ff8fb1', -1.95, F1 + 0.72, 0.72, 0.75);
  box(g1, 1.8, 0.07, 0.9, TRIM, -3.5, F1 + 0.48, -1.0);
  for (const [dx, dz] of [
    [-0.8, -0.35],
    [0.8, -0.35],
    [-0.8, 0.35],
    [0.8, 0.35],
  ])
    cyl(g1, 0.04, 0.04, 0.48, WOOD_D, -3.5 + dx, F1, -1.0 + dz, 6);
  cyl(g1, 0.1, 0.08, 0.15, WHITE, -3.2, F1 + 0.55, -1.1);
  ball(g1, 0.12, '#ff6b6b', -3.85, F1 + 0.64, -0.9);
  box(g1, 0.25, 0.04, 0.12, '#333344', -3.0, F1 + 0.55, -0.85); // the TV remote
  box(g1, 3, 0.5, 0.5, '#6b4a2e', -3.5, F1, -4.5);
  for (const x of [-4.4, -2.6]) box(g1, 0.6, 0.18, 0.4, '#5a3d25', x, F1 + 0.32, -4.5);
  box(g1, 2.85, 1.65, 0.08, '#1b1b24', -3.5, F1 + 1.0, -4.83);
  cyl(g1, 0.12, 0.14, 0.5, '#ececec', -5.3, F1 + 0.5, -4.5, 10); // speakers
  cyl(g1, 0.12, 0.14, 0.5, '#ececec', -1.7, F1 + 0.5, -4.5, 10);
  box(g1, 0.55, 2, 1.4, WOOD, -6.6, F1, 3.2);
  for (let i = 0; i < 4; i++) box(g1, 0.5, 0.04, 1.36, WOOD_D, -6.58, F1 + 0.4 + i * 0.45, 3.2);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 5; j++) box(g1, 0.28, 0.32 - (j % 2) * 0.05, 0.1, ['#ff8fb1', '#4dabf7', '#ffd34d', '#69db7c', '#c3a6ff'][(i + j) % 5], -6.55, F1 + 0.44 + i * 0.45, 2.72 + j * 0.2);
  cyl(g1, 0.25, 0.2, 0.5, '#e46a8c', -1, F1, -4.3);
  ball(g1, 0.5, '#4fae5a', -1, F1 + 1.0, -4.3);
  ball(g1, 0.32, '#5bbf63', -0.85, F1 + 1.45, -4.2);
  cyl(g1, 0.03, 0.03, 1.6, '#777777', -6.3, F1, 4.4, 6);
  cyl(g1, 0.15, 0.3, 0.35, '#fff3c4', -6.3, F1 + 1.6, 4.4);
  cyl(g1, 0.18, 0.2, 0.04, '#555555', -6.3, F1, 4.4);
  cyl(g1, 0.01, 0.01, 0.3, '#555555', -3.5, F1 + 2.7, -1, 4);
  ball(g1, 0.3, '#fff3c4', -3.5, F1 + 2.65, -1, 0.6);
  // kitchen: counter with cupboard doors, top, upper cupboards, hood, hob, sink, pots; fridge
  box(g1, 5.2, 0.9, 0.7, WHITE, 3.3, F1, -4.5);
  box(g1, 5.24, 0.06, 0.74, '#9aa6b2', 3.3, F1 + 0.9, -4.5);
  for (let i = 0; i < 6; i++) {
    box(g1, 0.8, 0.75, 0.02, '#e7f5ec', 1.1 + i * 0.86, F1 + 0.08, -4.14);
    box(g1, 0.2, 0.03, 0.03, '#999999', 1.1 + i * 0.86, F1 + 0.7, -4.12);
  }
  box(g1, 5.2, 0.8, 0.4, WHITE, 3.3, F1 + 1.85, -4.75);
  for (let i = 0; i < 6; i++) box(g1, 0.8, 0.72, 0.02, '#e7f5ec', 1.1 + i * 0.86, F1 + 1.89, -4.54);
  box(g1, 1, 0.45, 0.6, '#c0c7cf', 4.5, F1 + 1.45, -4.6);
  for (const [dx, dz] of [
    [-0.2, -0.15],
    [0.2, -0.15],
    [-0.2, 0.15],
    [0.2, 0.15],
  ])
    cyl(g1, 0.11, 0.11, 0.02, '#222222', 4.5 + dx, F1 + 0.96, -4.5 + dz);
  cyl(g1, 0.18, 0.15, 0.22, '#e46a8c', 4.3, F1 + 0.98, -4.6);
  cyl(g1, 0.2, 0.18, 0.05, '#555555', 4.75, F1 + 0.98, -4.35);
  box(g1, 0.3, 0.03, 0.05, '#555555', 5.05, F1 + 1.0, -4.35);
  box(g1, 0.8, 0.05, 0.45, '#cfd8e0', 2.3, F1 + 0.93, -4.5);
  cyl(g1, 0.02, 0.02, 0.3, '#aaaaaa', 2.3, F1 + 0.95, -4.78, 6);
  box(g1, 0.5, 0.03, 0.35, '#d9a86c', 3.2, F1 + 0.96, -4.45);
  ball(g1, 0.08, '#ff6b6b', 3.1, F1 + 1.04, -4.45);
  ball(g1, 0.06, '#69db7c', 3.3, F1 + 1.03, -4.4);
  for (let i = 0; i < 4; i++) cyl(g1, 0.05, 0.05, 0.14, ['#ffd34d', '#ff8fb1', '#69db7c', '#4dabf7'][i], 1.2 + i * 0.16, F1 + 0.96, -4.75, 8);
  box(g1, 0.9, 2, 0.75, '#dfe7ee', 6.4, F1, -4.45);
  box(g1, 0.02, 1.0, 0.03, '#888888', 6.03, F1 + 0.9, -4.06);
  box(g1, 0.88, 0.02, 0.02, '#c9d2da', 6.4, F1 + 1.3, -4.07);
  ball(g1, 0.06, '#ff6b6b', 6.2, F1 + 1.6, -4.06); // fridge magnets
  ball(g1, 0.05, '#ffd34d', 6.55, F1 + 1.75, -4.06);
  // dining table, chairs, plates, cups, fruit bowl, pendant lamp
  box(g1, 1.8, 0.08, 1.1, WOOD, 3, F1 + 0.7, -1.3);
  for (const [dx, dz] of [
    [-0.8, -0.45],
    [0.8, -0.45],
    [-0.8, 0.45],
    [0.8, 0.45],
  ])
    box(g1, 0.07, 0.7, 0.07, WOOD_D, 3 + dx, F1, -1.3 + dz);
  for (const dx of [-0.45, 0.45])
    for (const [dz, back] of [
      [-0.85, -1],
      [0.85, 1],
    ]) {
      const cx = 3 + dx;
      const cz = -1.3 + dz;
      box(g1, 0.45, 0.06, 0.45, '#ffd34d', cx, F1 + 0.4, cz);
      box(g1, 0.45, 0.5, 0.06, '#ffd34d', cx, F1 + 0.46, cz + back * 0.2);
      for (const [a, b2] of [
        [-0.18, -0.18],
        [0.18, -0.18],
        [-0.18, 0.18],
        [0.18, 0.18],
      ])
        box(g1, 0.04, 0.4, 0.04, WOOD_D, cx + a, F1, cz + b2);
    }
  for (const [dx, dz] of [
    [-0.45, -0.3],
    [0.45, -0.3],
    [-0.45, 0.3],
    [0.45, 0.3],
  ]) {
    cyl(g1, 0.16, 0.16, 0.02, WHITE, 3 + dx, F1 + 0.78, -1.3 + dz);
    cyl(g1, 0.04, 0.035, 0.11, '#bfe3ff', 3 + dx + 0.2, F1 + 0.78, -1.3 + dz, 8);
  }
  cyl(g1, 0.2, 0.12, 0.1, WHITE, 3, F1 + 0.78, -1.3);
  ball(g1, 0.08, '#ffa94d', 2.95, F1 + 0.92, -1.3);
  ball(g1, 0.07, '#ff6b6b', 3.07, F1 + 0.92, -1.25);
  ball(g1, 0.06, '#ffe066', 3.02, F1 + 0.93, -1.38);
  cyl(g1, 0.01, 0.01, 0.6, '#555555', 3, F1 + 2.3, -1.3, 4);
  cyl(g1, 0.15, 0.32, 0.25, '#ffd34d', 3, F1 + 2.1, -1.3);
  // the hall: shoe bench, shoes, coat hooks, umbrella stand
  box(g1, 1.0, 0.45, 0.45, WOOD, 0.4, F1, 4.6);
  box(g1, 0.18, 0.08, 0.3, '#ff8fb1', 0.15, F1 + 0.02, 4.0);
  box(g1, 0.18, 0.08, 0.3, '#ff8fb1', 0.38, F1 + 0.02, 4.0);
  box(g1, 1.2, 0.08, 0.06, WOOD, 0.5, F1 + 1.6, 4.9);
  for (const [x, c] of [
    [0.1, '#e0605e'],
    [0.5, '#4dabf7'],
    [0.9, '#ffd34d'],
  ] as const)
    box(g1, 0.3, 0.55, 0.12, c, x, F1 + 1.05, 4.82);
  cyl(g1, 0.12, 0.12, 0.45, '#7bc8a4', 1.4, F1, 4.6);
  // stairs (each step a block from the floor), and the rail along them
  for (let i = 0; i < STAIRS.steps; i++) {
    const z = STAIRS.zBottom - (i + 0.5) * STAIRS.depth;
    const top = stepTop(i);
    box(g1, STAIRS.x1 - STAIRS.x0, top - F1, STAIRS.depth, i % 2 ? '#c98c4f' : '#d39a5c', (STAIRS.x0 + STAIRS.x1) / 2, F1, z);
    cyl(g1, 0.025, 0.025, 0.9, WHITE, 4.47, top, z, 6);
  }
  {
    const z0 = STAIRS.zBottom - 0.15;
    const z1 = STAIRS.zBottom - STAIRS.steps * STAIRS.depth + 0.15;
    const y0 = stepTop(0) + 0.9;
    const y1 = stepTop(STAIRS.steps - 1) + 0.9;
    const len = Math.hypot(z1 - z0, y1 - y0);
    const ang = Math.atan2(y1 - y0, z0 - z1);
    g1.push({ geo: BOX, color: WOOD, pos: [4.47, (y0 + y1) / 2, (z0 + z1) / 2], scale: [0.07, 0.06, len], rot: [ang, 0, 0] });
  }

  // ================================================================ floor 2
  // the landing rail round the stairwell
  for (let z = 1.25; z <= 4.95; z += 0.25) cyl(g2, 0.025, 0.025, 0.9, WHITE, 4.3, F2, z, 6);
  box(g2, 0.08, 0.06, 3.8, WHITE, 4.3, F2 + 0.9, 3.1);
  // bedroom: rug, bed, pillows, teddy, bedside tables + lamps, wardrobe, mirror, desk, chair, toy box
  box(g2, 4.2, 0.02, 3, '#ffe0ec', -3.2, F2, -0.2);
  box(g2, 2.4, 0.35, 3.1, '#e8c39a', -3.2, F2, -3.2);
  box(g2, 2.5, 1.2, 0.15, WOOD, -3.2, F2, -4.75);
  box(g2, 2.5, 0.6, 0.12, WOOD, -3.2, F2, -1.62);
  for (const x of [-4.4, -2.0]) ball(g2, 0.1, '#ffd34d', x, F2 + 1.25, -4.72);
  box(g2, 2.3, 0.22, 3.0, WHITE, -3.2, F2 + 0.35, -3.2);
  box(g2, 0.85, 0.18, 0.45, WHITE, -3.65, F2 + 0.57, -4.3);
  box(g2, 0.85, 0.18, 0.45, WHITE, -2.75, F2 + 0.57, -4.3);
  ball(g2, 0.18, '#c98c4f', -2.1, F2 + 0.75, -4.2);
  ball(g2, 0.1, '#c98c4f', -2.22, F2 + 0.92, -4.2);
  ball(g2, 0.1, '#c98c4f', -1.98, F2 + 0.92, -4.2);
  ball(g2, 0.14, '#c98c4f', -2.1, F2 + 1.0, -4.15);
  for (const x of [-4.9, -1.5]) {
    box(g2, 0.6, 0.55, 0.5, WOOD, x, F2, -4.4);
    box(g2, 0.5, 0.18, 0.02, '#e8b47c', x, F2 + 0.25, -4.14);
    cyl(g2, 0.04, 0.08, 0.3, WHITE, x, F2 + 0.55, -4.4, 10);
  }
  box(g2, 0.75, 2.4, 1.6, '#f6d6a8', -6.5, F2, 1.8);
  box(g2, 0.02, 2.2, 0.02, TRIM, -6.12, F2 + 0.1, 1.8);
  ball(g2, 0.04, '#ffd34d', -6.1, F2 + 1.2, 1.65);
  ball(g2, 0.04, '#ffd34d', -6.1, F2 + 1.2, 1.95);
  for (const z of [1.3, 2.3]) box(g2, 0.02, 0.5, 0.5, '#ffb8d0', -6.11, F2 + 1.6, z); // little heart panels
  box(g2, 0.06, 1.4, 0.6, '#dff3ff', -6.87, F2 + 0.5, 3.6);
  box(g2, 0.08, 1.5, 0.7, WOOD, -6.9, F2 + 0.45, 3.6);
  box(g2, 0.65, 0.06, 1.4, WHITE, 0.55, F2 + 0.74, -2.2);
  for (const dz of [-0.6, 0.6]) box(g2, 0.6, 0.74, 0.05, WHITE, 0.55, F2, -2.2 + dz);
  box(g2, 0.25, 0.3, 0.3, '#4dabf7', 0.6, F2 + 0.8, -2.65);
  cyl(g2, 0.06, 0.06, 0.18, '#ffd34d', 0.6, F2 + 0.8, -1.75, 8);
  box(g2, 0.4, 0.03, 0.3, WHITE, 0.45, F2 + 0.8, -2.15);
  cyl(g2, 0.03, 0.06, 0.35, '#7a5fd0', 0.7, F2 + 0.8, -2.0, 8); // desk lamp
  box(g2, 0.45, 0.06, 0.45, '#ff8fb1', -0.12, F2 + 0.42, -2.2);
  box(g2, 0.06, 0.5, 0.45, '#ff8fb1', -0.36, F2 + 0.48, -2.2);
  for (const [a, b2] of [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ])
    box(g2, 0.04, 0.42, 0.04, '#d6608a', -0.12 + a, F2, -2.2 + b2);
  box(g2, 0.9, 0.5, 0.5, '#ffd34d', -5.8, F2, -0.5);
  box(g2, 0.94, 0.08, 0.54, '#ff8fb1', -5.8, F2 + 0.5, -0.5);
  ball(g2, 0.12, '#69db7c', -5.6, F2 + 0.68, -0.45);
  ball(g2, 0.1, '#4dabf7', -6.0, F2 + 0.66, -0.5);
  // the folded sheets on a stool by the bed (change the bed sheet)
  cyl(g2, 0.22, 0.22, 0.35, WOOD, -1.6, F2, -1.5);
  for (let i = 0; i < 3; i++) box(g2, 0.36, 0.07, 0.28, ['#8fb6ff', '#ffd34d', '#9be3a8'][i], -1.6, F2 + 0.35 + i * 0.07, -1.5);
  // fairy stars over the bed, curtains at the windows
  for (let i = 0; i < 9; i++) ball(g2, 0.05, '#fff6c2', -4.6 + i * 0.35, F2 + 2.5 - Math.sin((i / 8) * Math.PI) * 0.25, -4.85);
  for (const x of [-5.6, -3.6]) box(g2, 0.4, 1.7, 0.06, '#ff8fb1', x, F2 + 0.8, -4.85);
  for (const z of [-1.2, 1.2]) box(g2, 0.06, 1.7, 0.4, '#ff8fb1', -6.85, F2 + 0.8, z);
  // bathroom: tub, bubbles, duck, shower tray + glass + pipe, toilet, vanity, mirror, towels, mat
  box(g2, 0.95, 0.6, 1.85, WHITE, 5.9, F2, -3.95);
  for (let i = 0; i < 10; i++) ball(g2, 0.1 + (i % 3) * 0.02, WHITE, 5.65 + (i % 3) * 0.25, F2 + 0.56, -4.6 + Math.floor(i / 3) * 0.35);
  ball(g2, 0.08, '#ffd34d', 6.1, F2 + 0.6, -3.4);
  ball(g2, 0.05, '#ffd34d', 6.17, F2 + 0.69, -3.4);
  box(g2, 0.06, 0.02, 0.05, '#ff8f3b', 6.24, F2 + 0.68, -3.4);
  box(g2, 1.2, 0.06, 1.2, '#dceaf2', 1.75, F2, -4.3);
  cyl(g2, 0.015, 0.015, 2.1, '#aaaaaa', 1.25, F2, -4.85, 6);
  box(g2, 0.5, 0.03, 0.03, '#aaaaaa', 1.5, F2 + 2.08, -4.85);
  cyl(g2, 0.16, 0.16, 0.04, '#aaaaaa', 1.72, F2 + 2.06, -4.3);
  box(g2, 0.03, 0.3, 0.03, '#aaaaaa', 1.72, F2 + 2.08, -4.6);
  box(g2, 0.03, 0.03, 0.3, '#aaaaaa', 1.72, F2 + 2.36, -4.45);
  box(g2, 0.45, 0.4, 0.55, WHITE, 4.5, F2, -0.25);
  box(g2, 0.5, 0.6, 0.2, WHITE, 4.5, F2 + 0.2, 0.3);
  cyl(g2, 0.24, 0.22, 0.08, WHITE, 4.5, F2 + 0.4, -0.3);
  box(g2, 0.42, 0.04, 0.5, '#9be3f8', 4.5, F2 + 0.47, -0.28);
  box(g2, 1.1, 0.8, 0.5, '#7cc8f2', 3, F2, -4.65);
  cyl(g2, 0.25, 0.18, 0.12, WHITE, 3, F2 + 0.8, -4.6);
  cyl(g2, 0.02, 0.02, 0.2, '#aaaaaa', 3, F2 + 0.85, -4.85, 6);
  box(g2, 0.9, 0.9, 0.03, '#e8f7ff', 3, F2 + 1.3, -4.87);
  box(g2, 1.0, 1.0, 0.02, '#7cc8f2', 3, F2 + 1.25, -4.885);
  cyl(g2, 0.04, 0.04, 0.12, '#ff8fb1', 2.7, F2 + 0.8, -4.75, 8);
  cyl(g2, 0.03, 0.03, 0.15, '#69db7c', 3.35, F2 + 0.8, -4.75, 8);
  box(g2, 0.03, 0.03, 0.8, '#aaaaaa', 6.85, F2 + 1.3, -1.2);
  box(g2, 0.05, 0.7, 0.6, '#ff8fb1', 6.84, F2 + 0.65, -1.2);
  box(g2, 0.05, 0.55, 0.45, '#8fb6ff', 6.82, F2 + 0.8, -2.1);
  box(g2, 0.9, 0.02, 0.6, '#9b84ea', 4.3, F2, -2.6);
  for (let i = 0; i < 3; i++) ball(g2, 0.06, ['#ff8fb1', '#ffd34d', '#69db7c'][i], 6.6, F2 + 1.9 + i * 0.01, -4.75 + i * 0.25); // bath toys on a shelf
  box(g2, 0.25, 0.04, 0.9, WHITE, 6.75, F2 + 1.82, -4.5);

  // ---- paint pots (one per room): the pot is part of the furniture, the paint is coloured live
  for (const s of PAINT_SPOTS) {
    const b = s.y > 1 ? g2 : g1;
    cyl(b, 0.2, 0.18, 0.32, '#c0c7cf', s.x, s.y, s.z, 12);
    box(b, 0.04, 0.45, 0.04, WOOD_D, s.x + 0.12, s.y + 0.15, s.z, 0, 0.35);
    box(b, 0.12, 0.08, 0.04, '#eeeeee', s.x + 0.2, s.y + 0.55, s.z, 0, 0.35);
  }

  return { g1, g2, out, roof, glassOut, glassIn, walls, wallDecor, wallGlass };
}

const vcMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
const mergeOrNull = (p: Piece[]) => (p.length ? mergeColored(p) : null);

// ------------------------------------------------------------------ the TV picture (a little cartoon)

function tvPainter() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (t: number) => {
    const sky = g.createLinearGradient(0, 0, 0, 144);
    sky.addColorStop(0, '#7ec8ff');
    sky.addColorStop(1, '#c8f7a8');
    g.fillStyle = sky;
    g.fillRect(0, 0, 256, 144);
    // drifting clouds
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      const x = ((i * 110 + t * 18) % 330) - 40;
      g.beginPath();
      g.ellipse(x, 28 + i * 12, 22, 9, 0, 0, 7);
      g.ellipse(x + 16, 24 + i * 12, 16, 10, 0, 0, 7);
      g.fill();
    }
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.arc(220, 30, 16 + Math.sin(t * 2) * 2, 0, 7);
    g.fill();
    // rolling hills
    g.fillStyle = '#4fae5a';
    g.beginPath();
    g.ellipse(60, 150, 130, 48, 0, 0, 7);
    g.ellipse(210, 160, 120, 52, 0, 0, 7);
    g.fill();
    // a bunny hopping across, and a butterfly
    const bx = ((t * 40) % 300) - 20;
    const by = 104 - Math.abs(Math.sin(t * 5)) * 22;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(bx, by, 12, 10, 0, 0, 7);
    g.ellipse(bx + 10, by - 8, 7, 6, 0, 0, 7);
    g.ellipse(bx + 9, by - 20, 2.5, 8, -0.2, 0, 7);
    g.ellipse(bx + 14, by - 20, 2.5, 8, 0.2, 0, 7);
    g.fill();
    g.fillStyle = '#ff8fb1';
    g.beginPath();
    g.arc(bx + 15, by - 8, 1.6, 0, 7);
    g.fill();
    const fx = 128 + Math.sin(t * 1.3) * 70;
    const fy = 60 + Math.sin(t * 2.6) * 18;
    const flap = Math.abs(Math.sin(t * 14)) * 6 + 2;
    g.fillStyle = '#c3a6ff';
    g.beginPath();
    g.ellipse(fx - flap, fy, flap, 6, 0, 0, 7);
    g.ellipse(fx + flap, fy, flap, 6, 0, 0, 7);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 15px sans-serif';
    g.fillText('Kartun Hutan Ajaib', 10, 18);
    tex.needsUpdate = true;
  };
  draw(0);
  return { tex, draw };
}

// ------------------------------------------------------------------ painting textures

function paintings() {
  const mountain = canvasTex(160, 120, (g, w, h) => {
    g.fillStyle = '#9fd3ff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#4fae5a';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(i * 40 - 10, h);
      g.lineTo(i * 40 + 15, 40);
      g.lineTo(i * 40 + 40, h);
      g.fill();
    }
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.arc(130, 25, 14, 0, 7);
    g.fill();
  });
  const rainbow = canvasTex(160, 120, (g, w, h) => {
    g.fillStyle = '#fff6ea';
    g.fillRect(0, 0, w, h);
    ['#ff6b6b', '#ffa94d', '#ffd34d', '#69db7c', '#4dabf7', '#9775fa'].forEach((c, i) => {
      g.strokeStyle = c;
      g.lineWidth = 9;
      g.beginPath();
      g.arc(80, 120, 90 - i * 9, Math.PI, 0);
      g.stroke();
    });
  });
  const flowers = canvasTex(120, 160, (g, w, h) => {
    g.fillStyle = '#fff0f6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#69db7c';
    g.fillRect(57, 60, 6, 100);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = '#ff8fb1';
      g.beginPath();
      g.arc(60 + Math.cos(i * 1.05) * 22, 55 + Math.sin(i * 1.05) * 22, 16, 0, 7);
      g.fill();
    }
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.arc(60, 55, 14, 0, 7);
    g.fill();
  });
  const moon = canvasTex(100, 130, (g, w, h) => {
    g.fillStyle = '#7a5fd0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd34d';
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.arc((i * 37) % w, (i * 53) % h, 3, 0, 7);
      g.fill();
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(50, 60, 24, 0, 7);
    g.fill();
    g.fillStyle = '#7a5fd0';
    g.beginPath();
    g.arc(60, 54, 22, 0, 7);
    g.fill();
  });
  const sign = canvasTex(256, 64, (g, w) => {
    g.fillStyle = '#fff6ea';
    g.fillRect(0, 0, w, 64);
    g.strokeStyle = '#b5763a';
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, 58);
    g.fillStyle = '#3b1a78';
    g.font = 'bold 38px sans-serif';
    g.textAlign = 'center';
    g.fillText('Rumah Anet', w / 2, 45);
  });
  return { mountain, rainbow, flowers, moon, sign };
}

// ------------------------------------------------------------------ the component

const _cam = new THREE.Vector3();
/** does the 2D segment a-b cross the segment c-d? */
function crosses(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export function House() {
  const root = useRef<THREE.Group>(null!);
  const grp = useRef<{ g2: THREE.Group; roof: THREE.Group; porch: THREE.Group }>({ g2: null!, roof: null!, porch: null! });
  const wallRefs = useRef<(THREE.Group | null)[]>([]);
  const door = useRef<THREE.Group>(null!);
  const tvScreen = useRef<THREE.Mesh>(null!);
  const drops = useRef<THREE.Group>(null!);
  const blanket = useRef<THREE.Mesh>(null!);
  const tv = useMemo(tvPainter, []);
  const pics = useMemo(paintings, []);
  const walls = useGame((s) => s.save.home?.walls);
  const sheet = useGame((s) => s.save.home?.sheet ?? '#ff8fb1');

  const data = useMemo(() => {
    const d = build();
    const m = vcMat();
    const glass = new THREE.MeshStandardMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.4, roughness: 0.08, depthWrite: false });
    const mk = (p: Piece[], mat: THREE.Material = m) => {
      const geo = mergeOrNull(p);
      return geo ? { geo, mat } : null;
    };
    return {
      mat: m,
      glass,
      g1: mk(d.g1),
      g2: mk(d.g2),
      out: mk(d.out),
      roofBits: mk(d.roof),
      walls: d.walls.map((p, i) => ({ solid: mk(p), decor: mk(d.wallDecor[i]), glass: mk(d.wallGlass[i], glass) })),
      plank: plankTex([3, 2]),
      plank2: plankTex([2, 2]),
      tile: tileTex([3, 3]),
      deck: plankTex([2, 1]),
      roofGeo: (() => {
        const g = new THREE.ConeGeometry(10.6, 3.2, 4, 1);
        g.rotateY(Math.PI / 4);
        g.scale(1, 1, 0.74);
        return g;
      })(),
    };
  }, []);

  /** one material per room, so a pot of paint recolours all its walls */
  const roomMats = useMemo(() => Object.fromEntries(ROOM_IDS.map((r) => [r, new THREE.MeshStandardMaterial({ color: DEFAULT_WALLS[r], roughness: 0.9 })])) as Record<RoomId, THREE.MeshStandardMaterial>, []);
  useEffect(() => {
    for (const r of ROOM_IDS) roomMats[r].color.set(walls?.[r] ?? DEFAULT_WALLS[r]);
  }, [walls, roomMats]);
  const sheetMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8fb1', roughness: 0.85 }), []);
  useEffect(() => void sheetMat.color.set(sheet), [sheet, sheetMat]);
  const paintMats = useMemo(() => PAINT_SPOTS.map(() => new THREE.MeshStandardMaterial({ roughness: 0.5 })), []);
  useEffect(() => PAINT_SPOTS.forEach((s, i) => paintMats[i].color.set(walls?.[s.room] ?? DEFAULT_WALLS[s.room])), [walls, paintMats]);
  const offMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#101020' }), []);
  const onMat = useMemo(() => new THREE.MeshBasicMaterial({ map: tv.tex }), [tv]);
  const dropMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.75 }), []);
  const dropGeo = useMemo(() => new THREE.CylinderGeometry(0.012, 0.012, 0.16, 4), []);
  const dropPos = useMemo(() => Array.from({ length: 36 }, (_, i) => [1.72 + Math.sin(i * 2.3) * 0.16, Math.random() * 2, -4.3 + Math.cos(i * 1.7) * 0.16] as [number, number, number]), []);

  /** each painted wall skin knows which wall it sits on (to hide with it) */
  const skinWall = useMemo(
    () =>
      SKINS.map((s) =>
        WALLS.findIndex((w) => {
          const base = w.y === 0 ? F1 : w.y;
          if (Math.abs(base - s.y) > 0.2) return false;
          if (w.z0 === w.z1) return Math.abs(Math.abs(s.z) - Math.abs(w.z0)) < 0.3 && Math.sign(s.z) === Math.sign(w.z0) && s.x > Math.min(w.x0, w.x1) - 0.1 && s.x < Math.max(w.x0, w.x1) + 0.1 && Math.abs(s.ry % Math.PI) < 0.1;
          return Math.abs(s.x - w.x0) < 0.3 && Math.abs(Math.abs(s.ry) - Math.PI / 2) < 0.1;
        }),
      ),
    [],
  );

  const st = useRef({ tvT: 0, tvDraw: 0, doorA: 0, wasIn: false });
  useFrame(({ camera, clock }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const near = Math.hypot(camera.position.x - HOME.x, camera.position.z - HOME.z) < 140;
    root.current.visible = near;
    if (!near) return;
    const s = st.current;
    const lp = toLocal(player.position.x, player.position.z);
    const ly = player.position.y - HOME_Y;
    const inside = insideHouse(lp.x, lp.z) && ly > -0.5 && ly < 7;
    const floor = ly > F2 - 0.6 ? 2 : 1;
    // the camera looks down on her like a doll's house while she is indoors
    if (inside) cameraState.indoor = { pitch: 0.62, dist: 6.6 };
    else if (s.wasIn) cameraState.indoor = null;
    s.wasIn = inside;
    grp.current.roof.visible = !inside;
    grp.current.porch.visible = !inside && house.act !== 'bench';
    grp.current.g2.visible = !inside || floor === 2;
    _cam.copy(camera.position);
    const cl = toLocal(_cam.x, _cam.z);
    WALLS.forEach((w, i) => {
      const g = wallRefs.current[i];
      if (!g) return;
      // downstairs, the whole upper storey (its walls too) is lifted off
      g.visible = !(inside && floor === 1 && w.y === F2);
      let cut = false;
      if (inside) {
        const onFloor = w.y === 0 ? floor === 1 : floor === 2;
        if (w.out) {
          // a shell wall the camera is outside of
          const off = w.out === 'n' ? cl.z - 5 : w.out === 's' ? -5 - cl.z : w.out === 'e' ? cl.x - 7 : -7 - cl.x;
          cut = off > -0.3 && (onFloor || floor === 2);
        } else if (onFloor) cut = crosses(cl.x, cl.z, lp.x, lp.z, w.x0, w.z0, w.x1, w.z1);
      }
      const want = cut ? 0.06 : 1;
      const cur = g.scale.y;
      const next = cur + (want - cur) * Math.min(1, dt * 12);
      g.scale.y = Math.abs(next - want) < 0.005 ? want : next;
      g.position.y = w.y * (1 - g.scale.y);
      // the window glass and outside trims of a lowered wall are hidden
      for (const c of g.children) if (c.userData.extra) c.visible = g.scale.y > 0.9;
    });
    // the front door swings open as she comes near (and shuts behind her)
    const dd = Math.hypot(lp.x - (DOOR.x0 + DOOR.x1) / 2, lp.z - DOOR.z);
    const want = dd < 2.6 && ly < 1.5 ? 1 : 0;
    s.doorA += (want - s.doorA) * Math.min(1, dt * 5);
    door.current.rotation.y = s.doorA * 1.75;
    // the TV plays a little cartoon (redrawn ~12 times a second)
    tvScreen.current.material = house.tv ? onMat : offMat;
    if (house.tv) {
      s.tvT += dt;
      s.tvDraw -= dt;
      if (s.tvDraw <= 0) {
        s.tvDraw = 1 / 12;
        tv.draw(s.tvT);
      }
    }
    // the shower runs
    drops.current.visible = house.shower;
    if (house.shower)
      for (const d of drops.current.children) {
        d.position.y -= dt * 4.5;
        if (d.position.y < F2 + 0.05) d.position.y = F2 + 2.0;
      }
    // tucked in: the blanket comes up over her while she sleeps
    blanket.current.position.y = F2 + 0.57 + (house.act === 'bed' ? 0.34 : 0);
    blanket.current.scale.y = house.act === 'bed' ? 1.6 : 1;
    void clock;
  });

  return (
    <group ref={root} name="anet-house" position={[HOME.x, HOME_Y, HOME.z]} rotation-y={HOME.rot}>
      {/* always-there: foundation, porch, garden, fence */}
      {data.out && <mesh geometry={data.out.geo} material={data.mat} castShadow receiveShadow />}
      <mesh position={[(PORCH.x0 + PORCH.x1) / 2, PORCH.top - 0.16, (PORCH.z0 + PORCH.z1) / 2]} receiveShadow>
        <boxGeometry args={[PORCH.x1 - PORCH.x0, 0.32, PORCH.z1 - PORCH.z0 + 0.1]} />
        <meshStandardMaterial map={data.deck} roughness={0.8} />
      </mesh>
      {/* the porch roof (lifted off with the house's roof while she is indoors) */}
      <group ref={(g) => void (grp.current.porch = g!)}>
      <mesh position={[(PORCH.x0 + PORCH.x1) / 2, 2.6, (PORCH.z0 + PORCH.z1) / 2 + 0.15]} rotation-x={0.16} castShadow>
        <boxGeometry args={[PORCH.x1 - PORCH.x0 + 0.6, 0.14, PORCH.z1 - PORCH.z0 + 0.7]} />
        <meshStandardMaterial color="#e0605e" roughness={0.7} />
      </mesh>
      <mesh position={[(DOOR.x0 + DOOR.x1) / 2, 2.82, 5.17]}>
        <planeGeometry args={[1.6, 0.4]} />
        <meshBasicMaterial map={pics.sign} />
      </mesh>
      </group>

      {/* floor 1: wooden floor and furniture */}
      <mesh position={[0, F1 / 2, 0]} receiveShadow>
        <boxGeometry args={[14, F1, 10]} />
        <meshStandardMaterial map={data.plank} roughness={0.8} />
      </mesh>
      {data.g1 && <mesh geometry={data.g1.geo} material={data.mat} castShadow />}
      <mesh ref={tvScreen} position={[-3.5, F1 + 1.825, -4.78]}>
        <planeGeometry args={[2.7, 1.5]} />
      </mesh>
      {[
        { t: pics.mountain, x: -6.8, z: -2.6, w: 1.2, h: 0.9 },
        { t: pics.rainbow, x: -6.8, z: 0.9, w: 1.4, h: 1.0 },
      ].map((p, i) => (
        <group key={i} position={[p.x, F1 + 1.55, p.z]} rotation-y={Math.PI / 2}>
          <mesh position={[0, 0, -0.03]}>
            <boxGeometry args={[p.w + 0.12, p.h + 0.12, 0.04]} />
            <meshStandardMaterial color={TRIM} />
          </mesh>
          <mesh>
            <planeGeometry args={[p.w, p.h]} />
            <meshStandardMaterial map={p.t} roughness={0.7} />
          </mesh>
        </group>
      ))}
      <group position={[3.5, F1 + 1.5, 0.9]} rotation-y={Math.PI}>
        <mesh position={[0, 0, -0.03]}>
          <boxGeometry args={[0.72, 0.92, 0.04]} />
          <meshStandardMaterial color={TRIM} />
        </mesh>
        <mesh>
          <planeGeometry args={[0.6, 0.8]} />
          <meshStandardMaterial map={pics.flowers} roughness={0.7} />
        </mesh>
      </group>

      {/* the front door, hinged on its left side, swinging inward */}
      <group ref={door} position={[DOOR.x0, F1, DOOR.z - 0.02]}>
        <mesh position={[(DOOR.x1 - DOOR.x0) / 2, 1.1, 0]} castShadow>
          <boxGeometry args={[DOOR.x1 - DOOR.x0 - 0.04, 2.2, 0.08]} />
          <meshStandardMaterial color="#e46a8c" roughness={0.6} />
        </mesh>
        <mesh position={[DOOR.x1 - DOOR.x0 - 0.2, 1.05, 0.06]}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshStandardMaterial color="#ffd34d" metalness={0.4} roughness={0.3} />
        </mesh>
        <mesh position={[(DOOR.x1 - DOOR.x0) / 2, 1.6, 0.045]}>
          <circleGeometry args={[0.24, 20]} />
          <meshStandardMaterial color="#bfe3ff" roughness={0.1} />
        </mesh>
      </group>

      {/* the walls (each can drop to a ledge), their window glass and outside trims */}
      {WALLS.map((_, i) => {
        const p = data.walls[i];
        return (
          <group key={i} ref={(g) => void (wallRefs.current[i] = g)}>
            {p.solid && <mesh geometry={p.solid.geo} material={data.mat} castShadow receiveShadow />}
            {p.decor && <mesh geometry={p.decor.geo} material={data.mat} castShadow userData={{ extra: true }} />}
            {p.glass && <mesh geometry={p.glass.geo} material={data.glass} userData={{ extra: true }} />}
            {SKINS.map((s, k) =>
              skinWall[k] === i ? (
                <mesh key={k} position={[s.x + Math.sin(s.ry) * 0.035, s.y + WALL_H / 2, s.z + Math.cos(s.ry) * 0.035]} rotation-y={s.ry} material={roomMats[s.room]}>
                  <planeGeometry args={[s.w, WALL_H - 0.02]} />
                </mesh>
              ) : null,
            )}
          </group>
        );
      })}

      {/* floor 2: floors, furniture, the bed's blanket, shower water, and the roof above */}
      <group ref={(g) => void (grp.current.g2 = g!)}>
        <mesh position={[-3, F2 - 0.1, 0]} receiveShadow>
          <boxGeometry args={[8, 0.2, 10]} />
          <meshStandardMaterial map={data.plank} roughness={0.8} />
        </mesh>
        <mesh position={[4, F2 - 0.1, -2.25]} receiveShadow>
          <boxGeometry args={[6, 0.2, 5.5]} />
          <meshStandardMaterial map={data.tile} roughness={0.5} />
        </mesh>
        <mesh position={[2.65, F2 - 0.1, 2.85]} receiveShadow>
          <boxGeometry args={[3.3, 0.2, 4.3]} />
          <meshStandardMaterial map={data.plank2} roughness={0.8} />
        </mesh>
        <mesh position={[5.65, F2 - 0.1, 0.85]} receiveShadow>
          <boxGeometry args={[2.7, 0.2, 0.7]} />
          <meshStandardMaterial map={data.plank2} roughness={0.8} />
        </mesh>
        {data.g2 && <mesh geometry={data.g2.geo} material={data.mat} castShadow />}
        <mesh ref={blanket} position={[-3.2, F2 + 0.57, -2.65]} material={sheetMat} castShadow>
          <boxGeometry args={[2.36, 0.1, 1.95]} />
        </mesh>
        <mesh position={[-3.2, F2 + 0.4, -1.67]} material={sheetMat}>
          <boxGeometry args={[2.36, 0.3, 0.05]} />
        </mesh>
        <mesh position={[-6.83, F2 + 1.7, -2.6]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[1, 1.3]} />
          <meshStandardMaterial map={pics.moon} roughness={0.7} />
        </mesh>
        {/* the shower's glass walls */}
        <mesh position={[1.75, F2 + 1.1, -3.68]} material={data.glass}>
          <boxGeometry args={[0.7, 2.2, 0.03]} />
        </mesh>
        <mesh position={[2.36, F2 + 1.1, -4.3]} material={data.glass}>
          <boxGeometry args={[0.03, 2.2, 1.2]} />
        </mesh>
        {/* bath water */}
        <mesh position={[5.9, F2 + 0.52, -3.95]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.8, 1.7]} />
          <meshStandardMaterial color="#7cc8f2" transparent opacity={0.8} roughness={0.05} />
        </mesh>
        <group ref={drops} visible={false}>
          {dropPos.map((p, i) => (
            <mesh key={i} geometry={dropGeo} material={dropMat} position={[p[0], F2 + p[1], p[2]]} />
          ))}
        </group>
        {/* roof */}
        <group ref={(g) => void (grp.current.roof = g!)}>
          <mesh geometry={data.roofGeo} position={[0, F2 + WALL_H + 1.6, 0]} castShadow>
            <meshStandardMaterial color="#e0605e" roughness={0.7} flatShading />
          </mesh>
          {data.roofBits && <mesh geometry={data.roofBits.geo} material={data.mat} castShadow />}
        </group>
      </group>

      {/* the paint in each pot shows the room's colour */}
      {PAINT_SPOTS.map((s, i) => (
        <mesh key={i} position={[s.x, s.y + 0.31, s.z]} rotation-x={-Math.PI / 2} material={paintMats[i]}>
          <circleGeometry args={[0.18, 14]} />
        </mesh>
      ))}
    </group>
  );
}

/** the house's furniture boxes, for a debug overlay (?housebox) */
export const HOUSE_DEBUG = { FURNITURE };
