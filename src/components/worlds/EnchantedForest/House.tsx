/**
 * Rumah Anet: the 3D house, porch and garden (see houseLayout.ts for the plan).
 *
 * Built once from simple boxes, cylinders and balls merged into a handful of meshes (vertex colours),
 * plus textured pieces: a different floor in every room (parquet, hall stone, kitchen tiles, planks,
 * bathroom mosaic, a playroom foam mat), rugs, paintings and the TV. When Anet is inside, the house
 * opens like a doll's house: the roof lifts off, the upper floor hides while she is downstairs, and any
 * wall between the camera and her drops to a low ledge, so she is always in view.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeColored, type Piece } from '../../../utils/mergeColored';
import { mulberry32 } from '../../../utils/math';
import { cameraState, player } from '../../../systems/playerState';
import { useGame } from '../../../systems/store';
import {
  BALL_PIT,
  BED,
  DEFAULT_WALLS,
  DESK,
  DINING,
  DOOR,
  F1,
  F2,
  FENCE_Z,
  FIREPLACE,
  FURNITURE,
  GATE,
  HD,
  HOME,
  HOME_Y,
  HW,
  insideHouse,
  ISLAND,
  PAINT_SPOTS,
  PORCH,
  PORCH_STEPS,
  RAIL_SPLIT,
  RAILS,
  type RoomId,
  ROOM_IDS,
  SANDPIT,
  SHEET_BASKET,
  SHOWER,
  SKINS,
  SOFA,
  STAIR_TOP_Z,
  STAIRS,
  stepTop,
  SWING,
  TEA,
  TENT,
  toLocal,
  TUB,
  VANITY,
  STEP_STOOL,
  TV,
  VEG,
  WALL_H,
  wallById,
  wallPieces,
  WALLS,
  WARDROBE,
  WELL,
  WT,
  YARD,
  YARD_TREES,
} from './houseLayout';
import { house } from './houseState';
import { BRUSH_CYCLE } from '../../characters/Anett/AnettAnimations';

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
const box = (p: Bucket, w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  p.push({ geo: BOX, color, pos: [x, y + h / 2, z], scale: [w, h, d], rot: [rx, ry, rz] });
const cyl = (p: Bucket, rt: number, rb: number, h: number, color: string, x: number, y: number, z: number, seg = 12, rot?: [number, number, number]) => {
  const r = Math.max(rt, rb);
  p.push({ geo: cylGeo(rt, rb, seg), color, pos: [x, y + h / 2, z], scale: [r, h, r], rot });
};
const ball = (p: Bucket, r: number, color: string, x: number, y: number, z: number, sy = 1, sx = 1) => p.push({ geo: SPH, color, pos: [x, y, z], scale: [r * sx, r * sy, r * sx] });
/** a stick from a to b (a thin box) */
function stick(p: Bucket, ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, color: string) {
  const v = new THREE.Vector3(bx - ax, by - ay, bz - az);
  const len = v.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  p.push({ geo: BOX, color, pos: [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2], scale: [t, len, t], rot: [e.x, e.y, e.z] });
}

const rbs = new Map<string, THREE.BufferGeometry>();
/** a box with rounded edges (r: corner radius) */
function rbox(p: Bucket, w: number, h: number, d: number, r: number, color: string, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${r.toFixed(3)}`;
  let g = rbs.get(k);
  if (!g) rbs.set(k, (g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.98)));
  p.push({ geo: g, color, pos: [x, y + h / 2, z], scale: 1, rot: [rx, ry, rz] });
}
/** a lying cylinder (a roll, a bar) centred at x, y, z along the x or z axis */
function roll(p: Bucket, r: number, len: number, color: string, x: number, y: number, z: number, axis: 'x' | 'z', seg = 14) {
  p.push({ geo: cylGeo(1, 1, seg), color, pos: [x, y, z], scale: [r, len, r], rot: axis === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0] });
}

/**
 * A gathered piece of cloth hanging from a (top) to b (bottom): w0 wide at the top, w1 at the bottom,
 * rippled in soft pleats.
 */
function drape(p: Bucket, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w0: number, w1: number, color: string) {
  const g = new THREE.PlaneGeometry(1, 1, 10, 8);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5; // 0..1 across
    const v = pos.getY(i) + 0.5; // 0 bottom .. 1 top
    const w = w1 + (w0 - w1) * v;
    pos.setXYZ(i, (u - 0.5) * w, v - 1, Math.sin(u * Math.PI * 5) * 0.035 * (1 - v * 0.7));
  }
  g.computeVertexNormals();
  const v = new THREE.Vector3(ax - bx, ay - by, az - bz);
  const len = v.length();
  g.scale(1, len, 1);
  g.translate(0, len, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  // double-sided by hand: a second copy turned round
  p.push({ geo: g, color, pos: [bx, by, bz], scale: 1, rot: [e.x, e.y, e.z] });
  const back = g.clone();
  const ix = back.index!;
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i);
    ix.setX(i, ix.getX(i + 1));
    ix.setX(i + 1, a);
  }
  const nm = back.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < nm.count; i++) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i));
  p.push({ geo: back, color, pos: [bx, by, bz], scale: 1, rot: [e.x, e.y, e.z] });
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** a patchwork quilt in soft whites and greys (tinted by the chosen sheet colour), hearts, stars and stitching */
function quiltTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const n = 6;
    const c = w / n;
    const tones = ['#ffffff', '#f1f1f1', '#e4e4e4', '#fafafa', '#d9d9d9'];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = tones[(i * 3 + j * 2) % tones.length];
        g.fillRect(i * c, j * c, c, c);
        const cx = i * c + c / 2;
        const cy = j * c + c / 2;
        const k = (i + j * 2) % 4;
        g.fillStyle = k === 0 ? '#c8c8c8' : '#ffffff';
        if (k === 0 || k === 2) {
          // a heart
          g.beginPath();
          g.moveTo(cx, cy + c * 0.22);
          g.bezierCurveTo(cx - c * 0.36, cy - c * 0.02, cx - c * 0.16, cy - c * 0.3, cx, cy - c * 0.1);
          g.bezierCurveTo(cx + c * 0.16, cy - c * 0.3, cx + c * 0.36, cy - c * 0.02, cx, cy + c * 0.22);
          g.fill();
        } else if (k === 1) {
          // a star
          g.beginPath();
          for (let m = 0; m < 10; m++) {
            const r = m % 2 ? c * 0.1 : c * 0.24;
            const a = (m / 10) * Math.PI * 2 - Math.PI / 2;
            g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          }
          g.fill();
        } else {
          // polka dots
          g.fillStyle = '#cfcfcf';
          for (let m = 0; m < 4; m++) for (let q = 0; q < 4; q++) {
            g.beginPath();
            g.arc(i * c + (m + 0.5) * c / 4, j * c + (q + 0.5) * c / 4, c * 0.03, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    // stitching between the patches
    g.strokeStyle = '#a8a8a8';
    g.lineWidth = 2;
    g.setLineDash([7, 6]);
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * c + 4, 0);
      g.lineTo(i * c + 4, h);
      g.moveTo(0, i * c + 4);
      g.lineTo(w, i * c + 4);
      g.stroke();
    }
  });
}

/**
 * The quilt as a soft draped sheet: flat on the mattress (half-width mw, foot edge at fz), with the
 * overhang falling down the sides and the foot in gentle folds, little puffs between the stitches.
 */
function quiltGeo(mw: number, fz: number, z0: number, drop: number) {
  const w = mw * 2 + drop * 2;
  const d = fz - z0 + drop * 0.8;
  const g = new THREE.PlaneGeometry(w, d, 36, 30);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, z0 + d / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let z = pos.getZ(i);
    const ox = Math.max(0, Math.abs(x) - mw);
    const oz = Math.max(0, z - fz);
    let y = 0;
    if (ox > 0) {
      x = Math.sign(x) * (mw + 0.03 + ox * 0.12) + Math.sin(z * 9) * 0.025 * (ox / drop);
      y -= ox;
    }
    if (oz > 0) {
      z = fz + 0.02 + oz * 0.06 + Math.sin(x * 8) * 0.02 * (oz / drop);
      y -= oz;
    }
    if (ox === 0 && oz === 0) {
      // quilted puffs on top, and a soft rumple
      y += 0.018 * Math.abs(Math.sin(x * 9) * Math.sin(z * 9)) + 0.012 * Math.sin(x * 2.3 + z * 1.7);
    }
    pos.setXYZ(i, x, Math.max(y, -drop), z);
  }
  g.computeVertexNormals();
  return g;
}

/** a copy of a tiling texture repeated rx x ry times */
function rep(t: THREE.Texture, rx: number, ry: number) {
  const c = t.clone();
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}
const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, k);
  return `#${c.getHexString()}`;
};

// ------------------------------------------------------------------ floor textures

/** wooden planks with staggered joints and grain (one tile = 2 x 2 m) */
function plankTex(cols: string[], seed: number) {
  return canvasTex(512, 512, (g, w, h) => {
    const rnd = mulberry32(seed);
    const rows = 8;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -Math.floor(rnd() * 200);
      while (x < w) {
        const len = 160 + Math.floor(rnd() * 200);
        const base = cols[Math.floor(rnd() * cols.length)];
        g.fillStyle = shade(base, (rnd() - 0.5) * 0.05);
        g.fillRect(x, r * rh, len, rh);
        // grain
        g.strokeStyle = 'rgba(110,60,25,0.16)';
        g.lineWidth = 1;
        for (let k = 0; k < 4; k++) {
          const y0 = r * rh + 6 + rnd() * (rh - 12);
          g.beginPath();
          g.moveTo(x + 4, y0);
          g.bezierCurveTo(x + len * 0.3, y0 + (rnd() - 0.5) * 8, x + len * 0.6, y0 + (rnd() - 0.5) * 8, x + len - 4, y0 + (rnd() - 0.5) * 4);
          g.stroke();
        }
        if (rnd() < 0.3) {
          g.fillStyle = 'rgba(110,60,25,0.22)';
          g.beginPath();
          g.ellipse(x + len * rnd(), r * rh + rh / 2, 5, 3, 0, 0, 7);
          g.fill();
        }
        // the joint at the plank's end
        g.fillStyle = 'rgba(80,45,20,0.45)';
        g.fillRect(x + len - 2, r * rh, 2, rh);
        x += len;
      }
      g.fillStyle = 'rgba(80,45,20,0.5)';
      g.fillRect(0, r * rh, w, 2);
    }
  });
}
/** basket-weave parquet (one tile = 1.5 x 1.5 m) */
function parquetTex() {
  return canvasTex(512, 512, (g, w) => {
    const rnd = mulberry32(7);
    const n = 4;
    const cell = w / n;
    const cols = ['#c98a4b', '#d39a5c', '#bd7d40', '#d8a468'];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const horiz = (i + j) % 2 === 0;
        for (let k = 0; k < 4; k++) {
          g.fillStyle = shade(cols[Math.floor(rnd() * 4)], (rnd() - 0.5) * 0.04);
          const s = cell / 4;
          if (horiz) g.fillRect(i * cell, j * cell + k * s, cell, s);
          else g.fillRect(i * cell + k * s, j * cell, s, cell);
          g.fillStyle = 'rgba(90,50,20,0.45)';
          if (horiz) g.fillRect(i * cell, j * cell + k * s, cell, 2);
          else g.fillRect(i * cell + k * s, j * cell, 2, cell);
        }
        g.strokeStyle = 'rgba(90,50,20,0.5)';
        g.lineWidth = 2;
        g.strokeRect(i * cell, j * cell, cell, cell);
      }
  });
}
/** square tiles with grout: a checkerboard of two colours, little speckles (one tile = n tiles) */
function checkerTex(c1: string, c2: string, grout: string, n: number, seed: number) {
  return canvasTex(512, 512, (g, w) => {
    const rnd = mulberry32(seed);
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = shade((i + j) % 2 ? c1 : c2, (rnd() - 0.5) * 0.03);
        g.fillRect(i * s, j * s, s, s);
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(i * s + 4, j * s + 4, s - 8, 6);
        for (let k = 0; k < 10; k++) {
          g.fillStyle = 'rgba(0,0,0,0.05)';
          g.fillRect(i * s + rnd() * s, j * s + rnd() * s, 3, 3);
        }
      }
    g.strokeStyle = grout;
    g.lineWidth = 4;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * s, 0);
      g.lineTo(i * s, w);
      g.moveTo(0, i * s);
      g.lineTo(w, i * s);
      g.stroke();
    }
  });
}
/** the hall: big cream stone tiles with little blue diamonds at the corners (one tile = 1.6 m) */
function hallTex() {
  return canvasTex(512, 512, (g, w) => {
    const rnd = mulberry32(11);
    const n = 4;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = shade('#efe4d0', (rnd() - 0.5) * 0.04);
        g.fillRect(i * s, j * s, s, s);
        g.strokeStyle = 'rgba(180,160,130,0.25)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(i * s + rnd() * s, j * s);
        g.quadraticCurveTo(i * s + rnd() * s, j * s + s / 2, i * s + rnd() * s, j * s + s);
        g.stroke();
      }
    g.strokeStyle = '#c9b89c';
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * s, 0);
      g.lineTo(i * s, w);
      g.moveTo(0, i * s);
      g.lineTo(w, i * s);
      g.stroke();
    }
    g.fillStyle = '#5b8fd9';
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        g.beginPath();
        g.moveTo(i * s, j * s - 16);
        g.lineTo(i * s + 16, j * s);
        g.lineTo(i * s, j * s + 16);
        g.lineTo(i * s - 16, j * s);
        g.fill();
      }
  });
}
/** bathroom: small white and blue mosaic tiles (one tile = 1.2 m) */
function mosaicTex() {
  return canvasTex(512, 512, (g, w) => {
    const rnd = mulberry32(13);
    const n = 12;
    const s = w / n;
    g.fillStyle = '#c7dfe9';
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const r = rnd();
        g.fillStyle = r < 0.12 ? '#7cc8f2' : r < 0.22 ? '#b6e2f7' : shade('#f2fbff', (rnd() - 0.5) * 0.03);
        g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      }
  });
}
/** playroom: soft foam puzzle mats in four colours (one tile = 2 m) */
function foamTex() {
  return canvasTex(512, 512, (g, w) => {
    const n = 4;
    const s = w / n;
    const cols = ['#ff9fbf', '#ffd65c', '#8fe3b0', '#8fc4ff'];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = cols[(i + j * 2) % 4];
      g.fillRect(i * s, j * s, s, s);
    }
    // the jigsaw knobs: each tile pokes a round tab into its right and lower neighbour
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = cols[(i + j * 2) % 4];
        g.beginPath();
        g.arc((i + 1) * s, j * s + s / 2, s * 0.12, 0, 7);
        g.fill();
        g.beginPath();
        g.arc(i * s + s / 2, (j + 1) * s, s * 0.12, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.25)';
        g.fillRect(i * s + 10, j * s + 10, s * 0.3, 5);
      }
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 2;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * s, 0);
      g.lineTo(i * s, w);
      g.moveTo(0, i * s);
      g.lineTo(w, i * s);
      g.stroke();
    }
  });
}
/** the porch deck (one tile = 2 m) */
const deckTex = () => plankTex(['#c58e58', '#b97f4a', '#cf9a62'], 21);

// ------------------------------------------------------------------ rugs and pictures

function rugTex(kind: 'living' | 'round' | 'runner' | 'play' | 'stripe' | 'mat' | 'bath') {
  const round = kind === 'round';
  const t = canvasTex(256, kind === 'runner' ? 1024 : 256, (g, w, h) => {
    if (kind === 'living') {
      g.fillStyle = '#e46a8c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff1dc';
      g.fillRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#7a5fd0';
      g.fillRect(26, 26, w - 52, h - 52);
      g.fillStyle = '#ffd34d';
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const x = 48 + i * 53;
          const y = 48 + j * 53;
          g.beginPath();
          g.moveTo(x, y - 18);
          g.lineTo(x + 18, y);
          g.lineTo(x, y + 18);
          g.lineTo(x - 18, y);
          g.fill();
        }
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 26; i++) {
        g.fillRect(4 + i * 9.6, 0, 3, 8);
        g.fillRect(4 + i * 9.6, h - 8, 3, 8);
      }
    } else if (round) {
      g.clearRect(0, 0, w, h);
      const r = w / 2;
      ['#ffb8d0', '#ffffff', '#ff8fb1', '#ffe0ec'].forEach((c, i) => {
        g.fillStyle = c;
        g.beginPath();
        g.arc(r, r, r - 2 - i * 26, 0, 7);
        g.fill();
      });
      g.fillStyle = '#ffd34d';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        star(g, r + Math.cos(a) * 66, r + Math.sin(a) * 66, 9);
      }
      g.fillStyle = '#ff6b9a';
      heart(g, r, r, 26);
    } else if (kind === 'runner') {
      g.fillStyle = '#4f9fdc';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.fillRect(16, 0, 10, h);
      g.fillRect(w - 26, 0, 10, h);
      for (let y = 30; y < h; y += 70) {
        g.fillStyle = '#ffd34d';
        star(g, w / 2, y, 16);
      }
    } else if (kind === 'play') {
      const n = 4;
      const s = w / n;
      const cols = ['#ff6b6b', '#ffd34d', '#69db7c', '#4dabf7', '#c3a6ff'];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = cols[(i * 3 + j) % 5];
        g.fillRect(i * s, j * s, s, s);
        g.fillStyle = '#ffffff';
        g.font = 'bold 40px sans-serif';
        g.textAlign = 'center';
        g.fillText('ABCDEFGHIJKLMNOP'[i * n + j], i * s + s / 2, j * s + s / 2 + 14);
      }
    } else if (kind === 'stripe') {
      const cols = ['#ffe8a8', '#ffffff', '#9be3a8', '#ffffff'];
      for (let i = 0; i < 16; i++) {
        g.fillStyle = cols[i % 4];
        g.fillRect(0, (i * h) / 16, w, h / 16);
      }
    } else if (kind === 'mat') {
      g.fillStyle = '#a0522d';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe8c8';
      g.font = 'bold 54px sans-serif';
      g.textAlign = 'center';
      g.fillText('HALO!', w / 2, h / 2 + 18);
    } else {
      g.fillStyle = '#9b84ea';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 30; i++) {
        g.beginPath();
        g.arc(((i * 47) % w) + 8, ((i * 83) % h) + 8, 7, 0, 7);
        g.fill();
      }
    }
  });
  return t;
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.fill();
}
function heart(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y + r * 0.9);
  g.bezierCurveTo(x - r * 1.4, y, x - r * 0.7, y - r * 1.1, x, y - r * 0.35);
  g.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.4, y, x, y + r * 0.9);
  g.fill();
}

const TRIM = '#b5763a';
const WHITE = '#ffffff';
const WOOD = '#c98c4f';
const WOOD_D = '#8a5a32';
const CREAM = '#f6ecdc';

/** which room a (local) point is in, on a floor */
function roomAt(x: number, z: number, floor: 1 | 2): RoomId {
  if (x < -2.5) return floor === 1 ? 'living' : 'bedroom';
  if (x < 2.5) return floor === 1 ? 'hall' : 'landing';
  if (floor === 1) return 'kitchen';
  return z < 0 ? 'bath' : 'play';
}
const CURTAIN: Record<RoomId, string> = { living: '#e46a8c', kitchen: '#ffd34d', hall: '#7bc8a4', bedroom: '#ff8fb1', landing: '#8fb6ff', bath: '#ffffff', play: '#ff9f43' };

/** the whole house as data: merged buckets, per-wall buckets and the textured bits */
function build() {
  const g1: Bucket = []; // floor 1 furniture
  const g2: Bucket = []; // floor 2 furniture
  const out: Bucket = []; // garden, fence, foundation, porch (never hidden)
  const porchTop: Bucket = []; // the porch roof (lifted off while she is indoors)
  const roof: Bucket = [];
  /** per wall: its pieces, the things fixed on it (window trims, curtains, outside decor), glass */
  const walls = WALLS.map(() => [] as Bucket);
  const wallDecor = WALLS.map(() => [] as Bucket);
  const wallGlass = WALLS.map(() => [] as Bucket);
  /** per wall: the painted inside faces, per room */
  const skins = WALLS.map(() => new Map<RoomId, Bucket>());

  // ---- foundation (a stone plinth)
  box(out, HW * 2 + 0.6, 0.28, HD * 2 + 0.6, '#c9b18a', 0, -0.2, 0);
  for (const [x, z, w, d] of [
    [0, HD + 0.31, HW * 2 + 0.6, 0.02],
    [0, -HD - 0.31, HW * 2 + 0.6, 0.02],
  ])
    box(out, w, 0.06, d, '#a8906a', x, 0.0, z);

  // ---- walls (with the holes cut out), glass, inside skins and skirting, window and door trims
  WALLS.forEach((w, i) => {
    const alongX = w.z0 === w.z1;
    const base = w.floor === 1 ? F1 : F2;
    for (const p of wallPieces(w)) box(walls[i], p.w, p.h, p.d, w.color, p.cx, p.y0, p.cz);
    /** +1 when the outside of a shell wall is toward +z / +x */
    const outSign = w.out === 'n' || w.out === 'e' ? 1 : w.out ? -1 : 0;
    const line = alongX ? w.z0 : w.x0;
    /** a box against the wall: a along the wall, off away from its middle line */
    const onWall = (b: Bucket, a: number, len: number, y: number, h: number, off: number, thick: number, color: string) => {
      if (alongX) box(b, len, h, thick, color, a, y, line + off);
      else box(b, thick, h, len, color, line + off, y, a);
    };
    for (const o of w.holes) {
      const c = (o[0] + o[1]) / 2;
      const len = o[1] - o[0];
      const hh = o[3] - o[2];
      if (o[2] <= 0.01) {
        // a doorway: a white frame on both faces
        for (const sd of [-1, 1]) {
          onWall(walls[i], o[0] - 0.05, 0.1, w.y, o[3], sd * (WT / 2 + 0.02), 0.05, WHITE);
          onWall(walls[i], o[1] + 0.05, 0.1, w.y, o[3], sd * (WT / 2 + 0.02), 0.05, WHITE);
          onWall(walls[i], c, len + 0.2, w.y + o[3], 0.1, sd * (WT / 2 + 0.02), 0.05, WHITE);
        }
        continue;
      }
      // window: glass, glazing bars, sills inside and out, the lintel outside
      onWall(wallGlass[i], c, len, w.y + o[2], hh, 0, 0.04, '#bfe3ff');
      onWall(walls[i], c, 0.06, w.y + o[2], hh, 0, 0.07, WHITE);
      onWall(walls[i], c, len, w.y + o[2] + hh / 2 - 0.03, 0.06, 0, 0.07, WHITE);
      for (const e of [o[0], o[1]]) onWall(walls[i], e, 0.06, w.y + o[2], hh, 0, WT + 0.04, WHITE);
      onWall(walls[i], c, len, w.y + o[3] - 0.03, 0.06, 0, WT + 0.04, WHITE);
      if (outSign) {
        onWall(wallDecor[i], c, len + 0.2, w.y + o[2] - 0.08, 0.08, outSign * 0.12, 0.22, TRIM);
        onWall(wallDecor[i], c, len + 0.3, w.y + o[3], 0.12, outSign * 0.1, 0.16, TRIM);
        // inside: a white sill and a pair of curtains in the room's colour, on a rail
        onWall(wallDecor[i], c, len + 0.2, w.y + o[2] - 0.06, 0.06, -outSign * 0.14, 0.2, WHITE);
        const room = roomAt(alongX ? c : line - outSign, alongX ? line - outSign : c, w.floor);
        const cc = CURTAIN[room];
        const ch = Math.min(hh + 0.35, w.h - o[2] - 0.05);
        for (const [e, sd] of [
          [o[0], -1],
          [o[1], 1],
        ])
          onWall(wallDecor[i], e + sd * 0.12, 0.34, w.y + o[3] + 0.18 - ch, ch, -outSign * 0.16, 0.05, cc);
        onWall(wallDecor[i], c, len + 0.8, w.y + o[3] + 0.18, 0.04, -outSign * 0.18, 0.04, '#999999');
        // front windows: shutters and flower boxes
        if (w.out === 'n') {
          for (const sd of [-1, 1]) onWall(wallDecor[i], c + sd * (len / 2 + 0.28), 0.42, w.y + o[2] - 0.04, hh + 0.08, 0.13, 0.05, '#7bc8a4');
          onWall(wallDecor[i], c, len, w.y + o[2] - 0.36, 0.25, 0.25, 0.3, TRIM);
          const n = Math.max(3, Math.round(len / 0.32));
          for (let k = 0; k < n; k++) {
            const a = o[0] + 0.15 + (k * (len - 0.3)) / (n - 1);
            const p = alongX ? [a, line + 0.28] : [line + 0.28, a];
            ball(wallDecor[i], 0.12, '#5bb267', p[0], w.y + o[2] - 0.06, p[1]);
            ball(wallDecor[i], 0.07, ['#ff8fb1', '#ffd34d', '#ffffff', '#c3a6ff'][k % 4], p[0], w.y + o[2] + 0.04, p[1] + 0.06);
          }
        }
      }
    }
    // a skirting board along the bottom of every inside face of a room
    for (const s of SKINS) {
      if (wallById(s.wall) !== i) continue;
      let bucket = skins[i].get(s.room);
      if (!bucket) skins[i].set(s.room, (bucket = []));
      for (const p of wallPieces(w)) {
        const s0 = Math.max(p.s, s.a0);
        const e0 = Math.min(p.e, s.a1);
        if (e0 - s0 < 0.02) continue;
        const y0 = Math.max(p.y0, base);
        const y1 = p.y0 + p.h;
        if (y1 - y0 < 0.02) continue;
        onWall(bucket, (s0 + e0) / 2, e0 - s0, y0, y1 - y0, s.side * (WT / 2 + 0.012), 0.01, WHITE);
        if (Math.abs(y0 - base) < 0.01) onWall(walls[i], (s0 + e0) / 2, e0 - s0, base, 0.12, s.side * (WT / 2 + 0.025), 0.03, WHITE);
        if (Math.abs(y1 - (w.y + w.h)) < 0.01 && w.floor === 2) onWall(walls[i], (s0 + e0) / 2, e0 - s0, y1 - 0.1, 0.1, s.side * (WT / 2 + 0.03), 0.05, CREAM);
        if (s.room === 'bath') {
          // glossy tiles halfway up the bathroom walls (right up high in the shower corner), with a blue border
          const tr = mulberry32(i * 31 + 7);
          const TC = ['#ffffff', '#eef8ff', '#ffffff', '#dff1fd', '#ffffff', '#c9e8fb'];
          const cuts = s.wall === 's2' ? [[s0, Math.min(e0, 3.95), 2.2], [Math.max(s0, 3.95), e0, 1.2]] : s.wall === 'i2K' ? [[s0, Math.min(e0, -5.6), 2.2], [Math.max(s0, -5.6), e0, 1.2]] : [[s0, e0, 1.2]];
          for (const [c0, c1, top] of cuts) {
            if (c1 - c0 < 0.05) continue;
            const ty0 = Math.max(y0, base + 0.12);
            const ty1 = Math.min(y1, base + top);
            if (ty1 - ty0 < 0.05) continue;
            onWall(walls[i], (c0 + c1) / 2, c1 - c0, ty0, ty1 - ty0, s.side * (WT / 2 + 0.024), 0.008, '#c4d6e2');
            const cols = Math.max(1, Math.round((c1 - c0) / 0.25));
            const rows = Math.max(1, Math.round((ty1 - ty0) / 0.2));
            const cw = (c1 - c0) / cols;
            const rh = (ty1 - ty0) / rows;
            for (let r = 0; r < rows; r++)
              for (let c = 0; c < cols; c++)
                onWall(walls[i], c0 + (c + 0.5) * cw, cw - 0.018, ty0 + r * rh + 0.009, rh - 0.018, s.side * (WT / 2 + 0.032), 0.012, TC[Math.floor(tr() * TC.length)]);
            if (ty1 > y1 - 0.01) continue;
            onWall(walls[i], (c0 + c1) / 2, c1 - c0, ty1 - 0.005, 0.07, s.side * (WT / 2 + 0.036), 0.024, '#7cc8f2');
            onWall(walls[i], (c0 + c1) / 2, c1 - c0, ty1 + 0.065, 0.025, s.side * (WT / 2 + 0.04), 0.03, WHITE);
          }
        }
      }
    }
  });

  // ---- outside: corner boards, the band between the storeys, the front door and its lamps
  const n1 = wallById('n1');
  const s1 = wallById('s1');
  for (const x of [-HW, HW]) {
    box(wallDecor[n1], 0.32, F2 + WALL_H, 0.32, TRIM, x, 0, HD);
    box(wallDecor[s1], 0.32, F2 + WALL_H, 0.32, TRIM, x, 0, -HD);
  }
  for (const id of ['n2', 's2', 'e2', 'w2']) {
    const k = wallById(id);
    const w = WALLS[k];
    if (w.z0 === w.z1) box(wallDecor[k], HW * 2 + 0.3, 0.2, 0.3, TRIM, 0, F2 - 0.12, w.z0 + (w.out === 'n' ? 0.05 : -0.05));
    else box(wallDecor[k], 0.3, 0.2, HD * 2 + 0.3, TRIM, w.x0 + (w.out === 'e' ? 0.05 : -0.05), F2 - 0.12, 0);
    // a frieze under the eaves
    if (w.z0 === w.z1) box(wallDecor[k], HW * 2 + 0.3, 0.22, 0.26, CREAM, 0, F2 + WALL_H - 0.22, w.z0);
    else box(wallDecor[k], 0.26, 0.22, HD * 2 + 0.3, CREAM, w.x0, F2 + WALL_H - 0.22, 0);
  }
  box(wallDecor[n1], 0.14, 2.55, 0.18, TRIM, DOOR.x0 - 0.07, 0.12, HD + 0.03);
  box(wallDecor[n1], 0.14, 2.55, 0.18, TRIM, DOOR.x1 + 0.07, 0.12, HD + 0.03);
  box(wallDecor[n1], DOOR.x1 - DOOR.x0 + 0.42, 0.16, 0.2, TRIM, 0, 2.52, HD + 0.03);
  for (const x of [-1.25, 1.25]) {
    box(wallDecor[n1], 0.2, 0.34, 0.2, '#3b2f58', x, 1.75, HD + 0.16);
    ball(wallDecor[n1], 0.09, '#fff3c4', x, 1.92, HD + 0.16);
  }
  // inside the hall: the door's frame, a mirror, coat hooks with coats over the shoe bench
  box(g1, 1.3, 0.06, 0.06, WOOD, -1.75, F1 + 1.62, HD - 0.12);
  for (const [x, c] of [
    [-2.2, '#e0605e'],
    [-1.75, '#4dabf7'],
    [-1.3, '#ffd34d'],
  ] as const) {
    box(g1, 0.32, 0.6, 0.12, c, x, F1 + 1.02, HD - 0.18);
    ball(g1, 0.04, WOOD_D, x, F1 + 1.64, HD - 0.15);
  }
  box(g1, 1.2, 0.45, 0.45, WOOD, -1.75, F1, HD - 0.32);
  box(g1, 1.24, 0.05, 0.49, WOOD_D, -1.75, F1 + 0.45, HD - 0.32);
  for (const [x, c] of [
    [-2.1, '#ff8fb1'],
    [-1.85, '#ff8fb1'],
    [-1.4, '#4dabf7'],
    [-1.18, '#4dabf7'],
  ] as const)
    box(g1, 0.16, 0.09, 0.3, c, x, F1 + 0.02, HD - 0.75);
  cyl(g1, 0.14, 0.12, 0.5, '#7bc8a4', -2.15, F1, 5.85);
  for (const [dx, c] of [
    [-0.04, '#ff6b6b'],
    [0.05, '#ffd34d'],
  ] as const)
    box(g1, 0.03, 0.75, 0.03, c, -2.15 + dx, F1 + 0.2, 5.85, 0, dx * 3);
  box(g1, 0.05, 1.1, 0.7, '#dff3ff', -2.39, F1 + 1.0, 6.2);
  box(g1, 0.06, 1.2, 0.8, TRIM, -2.42, F1 + 0.95, 6.2);
  // the console table with a vase of flowers and a photo
  box(g1, 0.42, 0.05, 1.4, WOOD, -2.15, F1 + 0.8, -4.9);
  for (const z of [-5.5, -4.3]) box(g1, 0.05, 0.8, 0.05, WOOD_D, -2.0, F1, z);
  cyl(g1, 0.08, 0.06, 0.25, '#4dabf7', -2.15, F1 + 0.85, -5.3);
  for (let i = 0; i < 4; i++) ball(g1, 0.06, ['#ff8fb1', '#ffd34d', '#ffffff', '#c3a6ff'][i], -2.15 + Math.cos(i * 1.6) * 0.07, F1 + 1.18, -5.3 + Math.sin(i * 1.6) * 0.07);
  box(g1, 0.05, 0.3, 0.24, TRIM, -2.3, F1 + 0.85, -4.6);
  box(g1, 0.02, 0.24, 0.18, '#9fd3ff', -2.27, F1 + 0.88, -4.6);
  // the play corner at the back of the hall: toy piano, rocking horse, toy chest, blocks, a mat
  box(g1, 1.4, 0.55, 0.55, '#ff8fb1', -1.4, F1 + 0.25, -6.6);
  for (const x of [-2.0, -0.8]) box(g1, 0.08, 0.25, 0.5, '#e46a8c', x, F1, -6.6);
  for (let k = 0; k < 10; k++) box(g1, 0.1, 0.02, 0.18, WHITE, -1.86 + k * 0.104, F1 + 0.8, -6.42);
  for (let k = 0; k < 7; k++) if (k !== 2 && k !== 6) box(g1, 0.06, 0.03, 0.1, '#222222', -1.81 + k * 0.104, F1 + 0.82, -6.47);
  // rocking horse (facing +x)
  {
    const hx = 0.6;
    const hz = -5.2;
    for (const sd of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const a = -0.9 + (k / 6) * 1.8;
        box(g1, 0.05, 0.05, 0.2, WOOD_D, hx + sd * 0.18, F1 + 0.04 + (1 - Math.cos(a)) * 0.35, hz + Math.sin(a) * 0.55, 0, a);
      }
      box(g1, 0.04, 0.3, 0.04, WOOD_D, hx + sd * 0.15, F1 + 0.12, hz - 0.25);
      box(g1, 0.04, 0.3, 0.04, WOOD_D, hx + sd * 0.15, F1 + 0.12, hz + 0.25);
    }
    box(g1, 0.32, 0.3, 0.75, WHITE, hx, F1 + 0.42, hz);
    box(g1, 0.2, 0.42, 0.22, WHITE, hx, F1 + 0.65, hz + 0.38, 0, -0.35);
    box(g1, 0.2, 0.18, 0.32, WHITE, hx, F1 + 1.0, hz + 0.55);
    box(g1, 0.08, 0.5, 0.06, '#ff8fb1', hx, F1 + 0.65, hz + 0.25, 0, -0.35);
    box(g1, 0.34, 0.06, 0.3, '#e0605e', hx, F1 + 0.72, hz - 0.05);
    box(g1, 0.06, 0.2, 0.06, '#ff8fb1', hx, F1 + 0.42, hz - 0.42, 0, 0.5);
    ball(g1, 0.03, '#222222', hx + 0.1, F1 + 1.12, hz + 0.6);
    ball(g1, 0.03, '#222222', hx - 0.1, F1 + 1.12, hz + 0.6);
  }
  box(g1, 1.1, 0.5, 0.55, '#ffd34d', 1.7, F1, -6.6);
  box(g1, 1.14, 0.1, 0.59, '#ff8f3b', 1.7, F1 + 0.5, -6.6);
  ball(g1, 0.14, '#4dabf7', 1.45, F1 + 0.74, -6.6);
  box(g1, 0.2, 0.2, 0.2, '#69db7c', 1.95, F1 + 0.6, -6.55, 0.3);
  const blockC = ['#ff6b6b', '#ffd34d', '#69db7c', '#4dabf7', '#c3a6ff'];
  for (let k = 0; k < 9; k++) {
    const x = -0.9 + (k % 3) * 0.24 + (k > 5 ? 0.12 : 0);
    const y = F1 + Math.floor(k / 3) * 0.2;
    box(g1, 0.19, 0.19, 0.19, blockC[k % 5], x, y, -4.9 + (k % 2) * 0.05, k * 0.2);
  }
  // the hall clock on the wall by the kitchen and the hall pendant lamp
  cyl(g1, 0.3, 0.3, 0.06, WOOD, 2.37, F1 + 2.05, -5.3, 20, [0, 0, Math.PI / 2]);
  cyl(g1, 0.25, 0.25, 0.02, WHITE, 2.33, F1 + 2.05, -5.3, 20, [0, 0, Math.PI / 2]);
  box(g1, 0.02, 0.16, 0.03, '#222222', 2.31, F1 + 2.1, -5.3);
  box(g1, 0.02, 0.03, 0.12, '#222222', 2.31, F1 + 2.13, -5.25);

  // ---- the stairs: painted risers, wooden treads with a red runner, balusters and a handrail
  const sw = STAIRS.x1 - STAIRS.x0;
  const scx = (STAIRS.x0 + STAIRS.x1) / 2;
  for (let i = 0; i < STAIRS.steps; i++) {
    const z = STAIRS.zBottom - (i + 0.5) * STAIRS.depth;
    const top = stepTop(i);
    box(g1, sw, top - F1 - 0.05, STAIRS.depth, CREAM, scx, F1, z);
    box(g1, sw + 0.04, 0.05, STAIRS.depth + 0.04, '#c98c4f', scx, top - 0.05, z - 0.02);
    box(g1, 0.9, 0.012, STAIRS.depth + 0.04, '#d8434e', scx, top, z - 0.02);
    box(g1, 0.9, top - stepTop(i - 1) - 0.05, 0.012, '#d8434e', scx, stepTop(i - 1), z + STAIRS.depth / 2 + 0.01);
    cyl(g1, 0.025, 0.025, 0.9, WHITE, STAIRS.x0 + 0.06, top, z, 6);
  }
  // the panel along the open side (the step blocks show as a staircase) with a little cupboard door
  box(g1, 0.03, 0.06, STAIRS.steps * STAIRS.depth, TRIM, STAIRS.x0 - 0.01, F1, (STAIRS.zBottom + STAIR_TOP_Z) / 2);
  box(g1, 0.03, 1.3, 0.7, '#ffd34d', STAIRS.x0 - 0.02, F1 + 0.05, 2.1);
  ball(g1, 0.04, '#b5763a', STAIRS.x0 - 0.05, F1 + 0.7, 2.35);
  box(g1, 0.035, 0.08, 0.8, TRIM, STAIRS.x0 - 0.025, F1 + 1.35, 2.1);
  {
    const z0 = STAIRS.zBottom - 0.15;
    const z1 = STAIR_TOP_Z + 0.15;
    stick(g1, STAIRS.x0 + 0.06, stepTop(0) + 0.9, z0, STAIRS.x0 + 0.06, stepTop(STAIRS.steps - 1) + 0.9, z1, 0.08, WOOD);
    // the wall-side rail on brackets
    stick(g1, STAIRS.x1 - 0.05, stepTop(0) + 0.85, z0, STAIRS.x1 - 0.05, stepTop(STAIRS.steps - 1) + 0.85, z1, 0.05, WOOD);
  }
  // the newel post at the bottom
  box(g1, 0.14, 1.15, 0.14, WOOD, STAIRS.x0 + 0.06, F1, STAIRS.zBottom - 0.05);
  ball(g1, 0.1, WOOD, STAIRS.x0 + 0.06, F1 + 1.22, STAIRS.zBottom - 0.05);

  // ---- roof, chimney (over the fireplace) and its pot
  box(roof, 1.1, 3.2, 1.3, '#c7704f', FIREPLACE.x + 0.6, F2 + WALL_H - 0.5, FIREPLACE.z);
  box(roof, 1.3, 0.16, 1.5, '#8a5a32', FIREPLACE.x + 0.6, F2 + WALL_H + 2.7, FIREPLACE.z);
  cyl(roof, 0.16, 0.18, 0.35, '#c45a3a', FIREPLACE.x + 0.6, F2 + WALL_H + 2.86, FIREPLACE.z);

  // ---- porch: deck edge, steps, posts, railings, roof, bench, swing, pots, doormat, lamps
  const pcx = (PORCH.x0 + PORCH.x1) / 2;
  box(out, PORCH.x1 - PORCH.x0 + 0.1, 0.06, 0.1, WHITE, pcx, PORCH.top - 0.04, PORCH.z1 + 0.02);
  box(out, PORCH_STEPS.x1 - PORCH_STEPS.x0, 0.1, 0.42, WOOD, 0, 0, PORCH.z1 + 0.21);
  const postsX = [PORCH.x0 + 0.15, PORCH_STEPS.x0 - 0.05, PORCH_STEPS.x1 + 0.05, PORCH.x1 - 0.15];
  for (const x of postsX) {
    cyl(out, 0.11, 0.13, 2.6, WHITE, x, PORCH.top - 0.1, PORCH.z1 - 0.15, 12);
    box(out, 0.32, 0.12, 0.32, WHITE, x, PORCH.top, PORCH.z1 - 0.15);
    box(porchTop, 0.3, 0.12, 0.3, WHITE, x, 2.6, PORCH.z1 - 0.15);
  }
  for (const r of RAILS.slice(RAIL_SPLIT.landing, RAIL_SPLIT.porch)) {
    const [x0, z0, x1, z1, y0] = r;
    const alongX = z0 === z1;
    const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    box(out, alongX ? len : 0.12, 0.07, alongX ? 0.12 : len, WHITE, cx, y0 + 0.75, cz);
    box(out, alongX ? len : 0.06, 0.05, alongX ? 0.06 : len, WHITE, cx, y0 + 0.08, cz);
    const n = Math.floor(len / 0.22);
    for (let i = 1; i < n; i++) {
      const f = i / n - 0.5;
      box(out, 0.05, 0.7, 0.05, WHITE, alongX ? cx + f * len : cx, y0 + 0.08, alongX ? cz : cz + f * len);
    }
  }
  box(porchTop, PORCH.x1 - PORCH.x0 + 0.6, 0.24, 0.1, WHITE, pcx, 2.5, PORCH.z1 + 0.32);
  // the bench under the left window
  const seat = PORCH.top + 0.42;
  {
    const bx = -3.3;
    const bz = PORCH.z0 + 0.45;
    box(out, 1.5, 0.08, 0.5, '#7bc8a4', bx, seat - 0.08, bz + 0.05);
    box(out, 1.5, 0.55, 0.07, '#7bc8a4', bx, seat, bz - 0.23);
    for (const x of [bx - 0.65, bx + 0.65]) for (const z of [bz - 0.15, bz + 0.25]) box(out, 0.07, seat - 0.08 - PORCH.top, 0.07, '#5a9c7e', x, PORCH.top, z);
    ball(out, 0.18, '#ffd34d', bx - 0.5, seat + 0.13, bz - 0.1, 0.6);
    ball(out, 0.16, '#ff8fb1', bx + 0.5, seat + 0.13, bz - 0.1, 0.6);
  }
  // the porch swing, hanging on chains from the porch roof
  {
    const sx = 3.3;
    const sz = PORCH.z0 + 0.6;
    box(out, 1.5, 0.08, 0.55, '#ffb4c8', sx, seat - 0.08, sz);
    box(out, 1.5, 0.5, 0.07, '#ffb4c8', sx, seat, sz - 0.27);
    for (const x of [sx - 0.72, sx + 0.72]) {
      box(out, 0.06, 0.3, 0.55, '#ff8fb1', x, seat - 0.08, sz);
      for (const z of [sz - 0.25, sz + 0.25]) stick(porchTop, x, seat + (z < sz ? 0.45 : 0.15), z, x, 2.58, sz, 0.025, '#999999');
    }
    ball(out, 0.17, '#c3a6ff', sx + 0.45, seat + 0.13, sz - 0.1, 0.6);
  }
  // planters by the door, the doormat, the house number
  for (const x of [-1.45, 1.45]) {
    cyl(out, 0.26, 0.2, 0.5, '#e46a8c', x, PORCH.top, HD + 0.45);
    ball(out, 0.36, '#4fae5a', x, PORCH.top + 0.8, HD + 0.45);
    ball(out, 0.08, '#ff8fb1', x + 0.15, PORCH.top + 1.05, HD + 0.65);
    ball(out, 0.08, '#ffd34d', x - 0.18, PORCH.top + 0.98, HD + 0.6);
  }
  for (const x of [PORCH.x0 + 0.5, PORCH.x1 - 0.5]) {
    cyl(out, 0.22, 0.17, 0.4, '#7bc8a4', x, PORCH.top, PORCH.z1 - 0.6);
    ball(out, 0.32, '#5bb267', x, PORCH.top + 0.62, PORCH.z1 - 0.6);
  }

  // ---- stepping stones from the porch to the gate, with little lamps
  const stones: [number, number][] = [];
  for (let i = 0; i < 15; i++) {
    const z = PORCH.z1 + 0.85 + i * 0.62;
    const x = Math.sin(i * 0.45) * 0.45;
    stones.push([x, z]);
    cyl(out, 0.38 + (i % 2) * 0.06, 0.42, 0.08, '#cfc6b8', x, -0.05, z, 9);
  }
  for (const [i, side] of [
    [2, 1],
    [5, -1],
    [8, 1],
    [11, -1],
    [13, 1],
  ]) {
    const [x, z] = stones[i];
    cyl(out, 0.04, 0.05, 0.75, '#3b2f58', x + side * 0.95, 0, z, 6);
    ball(out, 0.1, '#fff3c4', x + side * 0.95, 0.85, z);
  }

  // ---- the picket fence round the garden, the gate arch and the mailbox
  for (const r of RAILS.slice(RAIL_SPLIT.porch)) {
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
  box(out, 0.05, 0.7, 0.75, WHITE, GATE.x0 - 0.05, 0.05, FENCE_Z + 0.42);
  box(out, 0.05, 0.7, 0.75, WHITE, GATE.x1 + 0.05, 0.05, FENCE_Z + 0.42);
  box(out, 0.1, 1, 0.1, WOOD_D, 2.2, 0, FENCE_Z + 0.5);
  box(out, 0.5, 0.32, 0.3, '#e0605e', 2.2, 1, FENCE_Z + 0.5);
  box(out, 0.06, 0.2, 0.02, '#ffd34d', 2.47, 1.12, FENCE_Z + 0.5);

  // ---- flower beds along the front, hedges along the fence, fruit trees
  const flowerC = ['#ff8fb1', '#ffd34d', '#c3a6ff', '#ff6b6b'];
  for (const [x0, x1] of [
    [-HW, PORCH.x0 - 0.1],
    [PORCH.x1 + 0.1, HW],
  ]) {
    box(out, x1 - x0, 0.15, 0.8, WOOD_D, (x0 + x1) / 2, -0.02, HD + 0.6);
    let k = 0;
    for (let x = x0 + 0.25; x < x1 - 0.1; x += 0.4) {
      ball(out, 0.2, '#5bb267', x, 0.3, HD + 0.55);
      ball(out, 0.08, flowerC[k++ % 4], x + 0.05, 0.48, HD + 0.7);
    }
  }
  for (const [x0, x1] of [
    [YARD.x0 + 0.5, GATE.x0 - 0.6],
    [GATE.x1 + 0.6, YARD.x1 - 0.5],
  ]) {
    for (let x = x0; x <= x1; x += 0.5) {
      ball(out, 0.36, '#5bb267', x, 0.22, FENCE_Z - 0.6, 0.75);
      const k = Math.abs(Math.round(x * 2));
      if (k % 3 === 0) ball(out, 0.07, flowerC[k % 4], x + 0.1, 0.48, FENCE_Z - 0.4);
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
  // the garden swing
  for (const z of [-1.25, 1.25]) {
    box(out, 0.12, 2.3, 0.12, WOOD, SWING.x - 0.35, 0, SWING.z + z, 0, 0, -0.15);
    box(out, 0.12, 2.3, 0.12, WOOD, SWING.x + 0.35, 0, SWING.z + z, 0, 0, 0.15);
  }
  box(out, 0.14, 0.14, 2.8, WOOD, SWING.x, 2.2, SWING.z);
  for (const z of [-0.3, 0.3]) box(out, 0.02, 1.6, 0.02, '#888888', SWING.x, 0.6, SWING.z + z);
  box(out, 0.42, 0.06, 0.8, '#ff8fb1', SWING.x, 0.55, SWING.z);
  // the sandpit: a wooden frame, sand, a bucket and spade and a sandcastle
  for (const [x, z, w, d] of [
    [0, -1.2, 2.5, 0.12],
    [0, 1.2, 2.5, 0.12],
    [-1.2, 0, 0.12, 2.5],
    [1.2, 0, 0.12, 2.5],
  ])
    box(out, w, 0.25, d, WOOD, SANDPIT.x + x, -0.02, SANDPIT.z + z);
  box(out, 2.3, 0.14, 2.3, '#f3dc9a', SANDPIT.x, -0.02, SANDPIT.z);
  cyl(out, 0.32, 0.38, 0.28, '#f0d48a', SANDPIT.x - 0.3, 0.1, SANDPIT.z + 0.2, 8);
  for (const a of [0, 1.57, 3.14, 4.71]) box(out, 0.1, 0.12, 0.1, '#f0d48a', SANDPIT.x - 0.3 + Math.cos(a) * 0.26, 0.38, SANDPIT.z + 0.2 + Math.sin(a) * 0.26);
  cyl(out, 0.1, 0.13, 0.12, '#f0d48a', SANDPIT.x - 0.3, 0.38, SANDPIT.z + 0.2, 8);
  cyl(out, 0.13, 0.1, 0.22, '#4dabf7', SANDPIT.x + 0.5, 0.1, SANDPIT.z - 0.4, 10);
  box(out, 0.06, 0.04, 0.4, '#ff6b6b', SANDPIT.x + 0.3, 0.14, SANDPIT.z + 0.6, 0.7);
  // the vegetable bed behind the house
  box(out, 4, 0.35, 1.3, WOOD_D, VEG.x, -0.02, VEG.z);
  box(out, 3.8, 0.04, 1.1, '#6b4a2e', VEG.x, 0.3, VEG.z);
  for (let i = 0; i < 9; i++) {
    const x = VEG.x - 1.6 + i * 0.4;
    if (i % 3 === 0) ball(out, 0.18, '#7fcf6a', x, 0.45, VEG.z, 0.8);
    else {
      cyl(out, 0.05, 0.01, 0.12, '#ff8f3b', x, 0.27, VEG.z - 0.25, 6);
      for (const k of [-0.05, 0.05]) box(out, 0.02, 0.2, 0.02, '#5bb267', x + k, 0.36, VEG.z - 0.25, 0, 0, k * 4);
      ball(out, 0.1, '#ff5a4e', x, 0.42, VEG.z + 0.3);
    }
  }
  // a bird bath in the front garden
  cyl(out, 0.12, 0.16, 0.75, '#e3ddd2', -7, 0, 13);
  cyl(out, 0.45, 0.25, 0.14, '#e3ddd2', -7, 0.75, 13);
  cyl(out, 0.38, 0.38, 0.02, '#9fdcff', -7, 0.86, 13);
  ball(out, 0.08, '#4dabf7', -6.8, 0.97, 13.1);

  // ================================================================ floor 1
  // ---- living room: sofa, coffee table, TV unit, fireplace, armchair, bookcase, piano, plants, lamps
  {
    const sx = SOFA.x;
    const sz = SOFA.z;
    const S = '#7a5fd0';
    const SL = '#9b84ea';
    const SD = '#6a50bd';
    // the frame: a soft rounded base, a deep back and rolled arms, on little wooden feet
    rbox(g1, 3.8, 0.3, 1.0, 0.07, S, sx, F1 + 0.08, sz);
    rbox(g1, 1.0, 0.3, 1.3, 0.07, S, sx - 2.35, F1 + 0.08, sz - 0.65);
    rbox(g1, 3.9, 0.62, 0.28, 0.11, S, sx - 0.05, F1 + 0.32, sz + 0.39);
    rbox(g1, 0.28, 0.62, 2.35, 0.11, S, sx - 2.74, F1 + 0.32, sz - 0.3);
    rbox(g1, 0.26, 0.38, 1.0, 0.08, S, sx + 2.0, F1 + 0.12, sz);
    roll(g1, 0.16, 1.02, S, sx + 2.0, F1 + 0.5, sz, 'z');
    for (const z of [sz - 0.5, sz + 0.5]) cyl(g1, 0.1, 0.1, 0.02, SD, sx + 2.0, F1 + 0.42, z, 14, [Math.PI / 2, 0, 0]);
    roll(g1, 0.15, 3.9, SD, sx - 0.05, F1 + 0.94, sz + 0.42, 'x');
    roll(g1, 0.15, 2.35, SD, sx - 2.74, F1 + 0.94, sz - 0.3, 'z');
    // piping along the base
    box(g1, 3.82, 0.025, 0.025, SD, sx, F1 + 0.37, sz - 0.5);
    box(g1, 1.02, 0.025, 0.025, SD, sx - 2.35, F1 + 0.37, sz - 1.3);
    for (const [x, z] of [
      [sx - 1.85, sz - 0.42],
      [sx + 1.85, sz - 0.42],
      [sx - 1.85, sz + 0.42],
      [sx + 1.85, sz + 0.42],
      [sx - 2.8, sz - 1.25],
      [sx - 1.9, sz - 1.25],
    ])
      cyl(g1, 0.045, 0.03, 0.09, WOOD_D, x, F1, z, 8);
    // seat cushions (puffy, with a seam), the chaise cushion
    for (const x of [sx - 1.25, sx, sx + 1.25]) {
      rbox(g1, 1.2, 0.17, 0.86, 0.075, SL, x, F1 + 0.36, sz - 0.08);
      box(g1, 1.1, 0.012, 0.012, '#b7a6f2', x, F1 + 0.53, sz - 0.5);
    }
    rbox(g1, 0.94, 0.17, 1.24, 0.075, SL, sx - 2.35, F1 + 0.36, sz - 0.68);
    // back cushions with tufting buttons
    for (const x of [sx - 1.25, sx, sx + 1.25]) {
      rbox(g1, 1.16, 0.5, 0.22, 0.1, SL, x, F1 + 0.5, sz + 0.2, 0, -0.14);
      for (const dx of [-0.32, 0, 0.32]) ball(g1, 0.025, SD, x + dx, F1 + 0.76, sz + 0.07);
    }
    for (const z of [sz - 1.0, sz + 0.05]) {
      rbox(g1, 0.22, 0.5, 1.0, 0.1, SL, sx - 2.53, F1 + 0.5, z, 0, 0, 0.14);
      for (const dz of [-0.3, 0, 0.3]) ball(g1, 0.025, SD, sx - 2.41, F1 + 0.76, z + dz);
    }
    // throw pillows: a yellow star one, a pink one, a round mint bolster
    rbox(g1, 0.44, 0.44, 0.14, 0.07, '#ffd34d', sx - 1.75, F1 + 0.52, sz + 0.02, 0.5, -0.25);
    rbox(g1, 0.44, 0.44, 0.14, 0.07, '#ff8fb1', sx + 1.7, F1 + 0.52, sz + 0.02, -0.4, -0.25);
    for (const dx of [-0.1, 0.1]) ball(g1, 0.05, '#ffffff', sx + 1.7 + dx * 0.9, F1 + 0.77, sz - 0.07, 1, 1);
    ball(g1, 0.04, '#ffffff', sx + 1.7, F1 + 0.7, sz - 0.08);
    roll(g1, 0.12, 0.5, '#7bc8a4', sx - 2.35, F1 + 0.65, sz - 1.15, 'x');
    // a knitted throw folded over the chaise, with a fringe
    rbox(g1, 0.98, 0.035, 0.62, 0.015, '#ffe0ec', sx - 2.33, F1 + 0.53, sz - 0.55);
    for (let k = 0; k < 6; k++) box(g1, 0.9, 0.01, 0.012, '#ffc4dc', sx - 2.33, F1 + 0.566, sz - 0.8 + k * 0.1);
    for (let k = 0; k < 12; k++) box(g1, 0.015, 0.08, 0.015, '#ffc4dc', sx - 2.8 + k * 0.085, F1 + 0.47, sz - 0.86);
    // coffee table
    const tz = sz - 1.6;
    box(g1, 1.8, 0.07, 0.9, TRIM, sx, F1 + 0.48, tz);
    box(g1, 1.6, 0.04, 0.7, WOOD_D, sx, F1 + 0.15, tz);
    for (const [dx, dz] of [
      [-0.8, -0.35],
      [0.8, -0.35],
      [-0.8, 0.35],
      [0.8, 0.35],
    ])
      cyl(g1, 0.04, 0.04, 0.48, WOOD_D, sx + dx, F1, tz + dz, 6);
    cyl(g1, 0.1, 0.08, 0.15, WHITE, sx + 0.3, F1 + 0.55, tz - 0.1);
    ball(g1, 0.12, '#ff6b6b', sx - 0.35, F1 + 0.64, tz + 0.1);
    box(g1, 0.25, 0.04, 0.12, '#333344', sx + 0.5, F1 + 0.55, tz + 0.15); // the TV remote
    for (let k = 0; k < 3; k++) box(g1, 0.32, 0.05, 0.24, ['#4dabf7', '#ffd34d', '#69db7c'][k], sx - 0.6, F1 + 0.2 + k * 0.05, tz, k * 0.2);
  }
  // TV unit with drawers, the TV, speakers, little plant and photos
  box(g1, 3.4, 0.5, 0.55, '#6b4a2e', TV.x, F1 + 0.05, TV.z);
  for (const x of [TV.x - 1.1, TV.x, TV.x + 1.1]) {
    box(g1, 1.0, 0.36, 0.02, '#8a6242', x, F1 + 0.12, TV.z + 0.28);
    box(g1, 0.22, 0.03, 0.03, '#e8c39a', x, F1 + 0.42, TV.z + 0.3);
  }
  box(g1, 3.0, 1.75, 0.08, '#1b1b24', TV.x, F1 + 1.0, -HD + 0.16);
  cyl(g1, 0.12, 0.14, 0.5, '#ececec', TV.x - 1.95, F1 + 0.55, TV.z, 10);
  cyl(g1, 0.12, 0.14, 0.5, '#ececec', TV.x + 1.95, F1 + 0.55, TV.z, 10);
  cyl(g1, 0.08, 0.07, 0.14, '#e46a8c', TV.x + 1.35, F1 + 0.55, TV.z + 0.05);
  ball(g1, 0.12, '#5bbf63', TV.x + 1.35, F1 + 0.78, TV.z + 0.05);
  box(g1, 0.22, 0.28, 0.04, TRIM, TV.x - 1.35, F1 + 0.55, TV.z, 0, -0.2);
  // fireplace on the west wall: brick hearth, mantel, logs, a fire glow (separate mesh), mantel things
  {
    const fx = FIREPLACE.x;
    const fz = FIREPLACE.z;
    box(g1, 0.8, 1.3, 2.0, '#c7704f', fx, F1, fz);
    for (let r = 0; r < 6; r++) for (let k = 0; k < 5; k++) box(g1, 0.02, 0.02, 0.4, '#a85a3c', fx + 0.405, F1 + 0.2 * r + 0.1, fz - 0.8 + k * 0.4 + (r % 2) * 0.2 - (k === 4 && r % 2 ? 0.2 : 0));
    box(g1, 0.05, 0.75, 1.05, '#2a1a14', fx + 0.39, F1 + 0.12, fz);
    box(g1, 1.2, 0.08, 2.4, '#9aa0a8', fx + 0.25, F1, fz);
    box(g1, 1.0, 0.12, 2.3, CREAM, fx + 0.05, F1 + 1.3, fz);
    box(g1, 0.5, WALL_H - 1.42, 1.6, '#d9826a', fx - 0.12, F1 + 1.42, fz);
    for (const dz of [-0.2, 0.15]) cyl(g1, 0.08, 0.08, 0.6, '#6b4a2e', fx + 0.2, F1 + 0.15, fz + dz, 8, [Math.PI / 2, 0.4, 0]);
    cyl(g1, 0.12, 0.12, 0.05, '#ffd34d', fx + 0.2, F1 + 1.42, fz - 0.7, 16, [0, 0, Math.PI / 2]);
    box(g1, 0.08, 0.3, 0.12, WOOD_D, fx + 0.17, F1 + 1.42, fz - 0.7);
    for (const dz of [0.4, 0.55]) cyl(g1, 0.03, 0.03, 0.2 + dz * 0.2, WHITE, fx + 0.2, F1 + 1.42, fz + dz, 6);
    box(g1, 0.05, 0.3, 0.38, TRIM, fx + 0.15, F1 + 1.42, fz + 0.1);
    box(g1, 0.02, 0.24, 0.3, '#ffe0ec', fx + 0.18, F1 + 1.45, fz + 0.1);
    // a fireguard
    for (let k = 0; k < 7; k++) box(g1, 0.02, 0.5, 0.02, '#333333', fx + 0.62, F1, fz - 0.45 + k * 0.15);
    box(g1, 0.02, 0.03, 0.95, '#333333', fx + 0.62, F1 + 0.5, fz);
    box(g1, 0.02, 0.03, 0.95, '#333333', fx + 0.62, F1 + 0.15, fz);
  }
  // armchair facing the fire
  {
    const ax = -7.4;
    const az = 2.2;
    box(g1, 0.95, 0.35, 0.95, '#e46a8c', ax, F1 + 0.05, az);
    box(g1, 0.22, 0.7, 0.95, '#e46a8c', ax + 0.37, F1 + 0.35, az);
    for (const sd of [-1, 1]) box(g1, 0.9, 0.28, 0.16, '#d6587c', ax + 0.02, F1 + 0.35, az + sd * 0.42);
    box(g1, 0.7, 0.1, 0.7, '#ff9fbf', ax - 0.05, F1 + 0.4, az);
    for (const x of [ax - 0.4, ax + 0.4]) for (const z of [az - 0.4, az + 0.4]) cyl(g1, 0.04, 0.03, 0.06, WOOD_D, x, F1, z, 6);
    ball(g1, 0.15, '#ffd34d', ax + 0.2, F1 + 0.65, az - 0.25, 0.7);
    // a footstool and a basket of yarn
    cyl(g1, 0.25, 0.22, 0.3, '#9b84ea', ax - 0.95, F1, az + 0.1);
    cyl(g1, 0.2, 0.16, 0.2, '#d9a86c', ax + 0.2, F1, az + 0.85);
    ball(g1, 0.09, '#ff6b6b', ax + 0.15, F1 + 0.25, az + 0.85);
    ball(g1, 0.08, '#4dabf7', ax + 0.27, F1 + 0.24, az + 0.8);
  }
  // bookcase by the front window
  {
    const bx = -3.3;
    const bz = 6.65;
    box(g1, 1.6, 2.0, 0.5, WOOD, bx, F1, bz);
    for (let i = 0; i < 5; i++) box(g1, 1.5, 0.04, 0.46, WOOD_D, bx, F1 + 0.08 + i * 0.45, bz - 0.02);
    const rnd = mulberry32(5);
    for (let i = 0; i < 4; i++) {
      let x = bx - 0.7;
      while (x < bx + 0.65) {
        const w = 0.07 + rnd() * 0.06;
        const h = 0.26 + rnd() * 0.12;
        if (rnd() < 0.12) {
          ball(g1, 0.1, ['#ffd34d', '#69db7c', '#4dabf7'][i % 3], x + 0.1, F1 + 0.22 + i * 0.45, bz - 0.05);
          x += 0.22;
          continue;
        }
        box(g1, w, h, 0.3, ['#ff8fb1', '#4dabf7', '#ffd34d', '#69db7c', '#c3a6ff', '#ff6b6b'][Math.floor(rnd() * 6)], x + w / 2, F1 + 0.12 + i * 0.45, bz - 0.05);
        x += w + 0.01;
      }
    }
  }
  // the upright piano
  {
    const px = -9.55;
    const pz = 5.3;
    box(g1, 0.6, 1.1, 1.4, '#3b2a20', px, F1, pz);
    box(g1, 0.32, 0.06, 1.3, '#3b2a20', px + 0.42, F1 + 0.7, pz);
    for (let k = 0; k < 14; k++) box(g1, 0.25, 0.03, 0.085, WHITE, px + 0.45, F1 + 0.76, pz - 0.6 + k * 0.093);
    for (let k = 0; k < 13; k++) if (k % 7 !== 2 && k % 7 !== 6) box(g1, 0.14, 0.04, 0.05, '#111111', px + 0.39, F1 + 0.79, pz - 0.553 + k * 0.093);
    box(g1, 0.04, 0.3, 0.5, WHITE, px + 0.28, F1 + 1.1, pz, 0, 0, 0.25); // sheet music
    box(g1, 0.5, 0.45, 0.8, '#3b2a20', px + 1.0, F1, pz);
    box(g1, 0.5, 0.06, 0.8, '#e46a8c', px + 1.0, F1 + 0.45, pz);
    cyl(g1, 0.07, 0.06, 0.2, '#ffd34d', px, F1 + 1.1, pz + 0.45, 10);
    ball(g1, 0.08, '#ff8fb1', px, F1 + 1.36, pz + 0.45);
  }
  // plants in the corners, the floor lamp, the ceiling lamp
  for (const [x, z, s] of [
    [-3.1, -6.45, 1],
    [-9.45, -6.45, 1.15],
  ]) {
    cyl(g1, 0.25, 0.2, 0.5, '#e46a8c', x, F1, z);
    ball(g1, 0.5 * s, '#4fae5a', x, F1 + 1.0 * s, z);
    ball(g1, 0.32 * s, '#5bbf63', x + 0.15, F1 + 1.45 * s, z + 0.1);
    ball(g1, 0.25 * s, '#46a352', x - 0.2, F1 + 1.3 * s, z - 0.1);
  }
  cyl(g1, 0.03, 0.03, 1.6, '#777777', -3.45, F1, -1.15, 6);
  cyl(g1, 0.15, 0.3, 0.35, '#fff3c4', -3.45, F1 + 1.6, -1.15);
  cyl(g1, 0.18, 0.2, 0.04, '#555555', -3.45, F1, -1.15);
  cyl(g1, 0.01, 0.01, 0.4, '#555555', SOFA.x, F1 + 2.6, SOFA.z - 1.6, 4);
  cyl(g1, 0.35, 0.45, 0.25, '#fff3c4', SOFA.x, F1 + 2.4, SOFA.z - 1.6, 14);
  ball(g1, 0.12, '#ffffff', SOFA.x, F1 + 2.4, SOFA.z - 1.6);

  // ---- kitchen: counter with cupboards, sink under the window, hob + hood, upper cupboards, fridge
  {
    const cz = -6.6;
    box(g1, 6.1, 0.9, 0.7, WHITE, 5.75, F1, cz);
    box(g1, 6.14, 0.06, 0.74, '#9aa6b2', 5.75, F1 + 0.9, cz);
    box(g1, 6.1, 0.1, 0.62, '#dfe3e8', 5.75, F1, cz + 0.05);
    for (let i = 0; i < 7; i++) {
      const x = 3.13 + i * 0.86;
      if (i === 2) continue; // the oven
      box(g1, 0.8, 0.72, 0.02, '#e7f5ec', x, F1 + 0.12, cz + 0.36);
      box(g1, 0.22, 0.03, 0.03, '#999999', x, F1 + 0.74, cz + 0.38);
    }
    // the oven under the counter: a dark glass door with a chrome handle, and knobs above it
    box(g1, 0.8, 0.62, 0.03, '#3a3f47', 4.85, F1 + 0.1, cz + 0.37);
    box(g1, 0.6, 0.36, 0.01, '#15181c', 4.85, F1 + 0.2, cz + 0.388);
    box(g1, 0.56, 0.03, 0.04, '#cfd8e0', 4.85, F1 + 0.64, cz + 0.41);
    for (const k of [-0.25, -0.08, 0.08, 0.25]) cyl(g1, 0.025, 0.025, 0.03, '#cfd8e0', 4.85 + k, F1 + 0.8, cz + 0.39, 10, [Math.PI / 2, 0, 0]);
    // the backsplash (little tiles)
    for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) box(g1, 0.24, 0.24, 0.01, (i + j) % 2 ? '#ffffff' : '#bfe8d0', 2.85 + i * 0.25, F1 + 0.97 + j * 0.25, -HD + 0.1);
    // sink + tap under the window
    box(g1, 0.9, 0.05, 0.45, '#cfd8e0', 5.7, F1 + 0.93, cz);
    stick(g1, 5.7, F1 + 0.95, cz - 0.28, 5.7, F1 + 1.25, cz - 0.28, 0.04, '#aaaaaa');
    stick(g1, 5.7, F1 + 1.25, cz - 0.28, 5.7, F1 + 1.22, cz - 0.08, 0.035, '#aaaaaa');
    // window sill herbs
    for (const x of [4.6, 5.0, 6.4, 6.8]) {
      cyl(g1, 0.08, 0.06, 0.14, '#e46a8c', x, F1 + 1.45, -HD + 0.22, 8);
      ball(g1, 0.1, '#5bbf63', x, F1 + 1.63, -HD + 0.22);
    }
    // hob, pan, kettle; the hood and upper cupboards
    for (const [dx, dz] of [
      [-0.2, -0.15],
      [0.2, -0.15],
      [-0.2, 0.15],
      [0.2, 0.15],
    ])
      cyl(g1, 0.11, 0.11, 0.02, '#222222', 3.4 + dx, F1 + 0.96, cz + dz);
    cyl(g1, 0.18, 0.15, 0.22, '#e46a8c', 3.2, F1 + 0.98, cz - 0.1);
    cyl(g1, 0.2, 0.18, 0.05, '#555555', 3.6, F1 + 0.98, cz + 0.15);
    box(g1, 0.3, 0.03, 0.05, '#555555', 3.9, F1 + 1.0, cz + 0.15);
    box(g1, 1.25, 0.8, 0.4, WHITE, 3.33, F1 + 1.85, -HD + 0.3);
    box(g1, 1.0, 0.4, 0.55, '#c0c7cf', 3.4, F1 + 1.45, -HD + 0.35);
    box(g1, 1.35, 0.8, 0.4, WHITE, 8.12, F1 + 1.85, -HD + 0.3);
    for (const x of [3.03, 3.63, 7.8, 8.45]) {
      box(g1, 0.56, 0.72, 0.02, '#e7f5ec', x, F1 + 1.89, -HD + 0.51);
      box(g1, 0.03, 0.18, 0.03, '#999999', x + 0.2, F1 + 1.95, -HD + 0.53);
    }
    // a bread board, fruit, jars, a toaster and a cookie jar
    box(g1, 0.5, 0.03, 0.35, '#d9a86c', 7.2, F1 + 0.96, cz + 0.05);
    ball(g1, 0.08, '#ff6b6b', 7.1, F1 + 1.04, cz + 0.05);
    ball(g1, 0.06, '#69db7c', 7.3, F1 + 1.03, cz + 0.1);
    for (let i = 0; i < 4; i++) cyl(g1, 0.05, 0.05, 0.14, ['#ffd34d', '#ff8fb1', '#69db7c', '#4dabf7'][i], 7.75 + i * 0.16, F1 + 0.96, cz - 0.2, 8);
    box(g1, 0.32, 0.22, 0.2, '#ff8fb1', 8.5, F1 + 0.96, cz);
    cyl(g1, 0.12, 0.12, 0.25, '#bfe3ff', 4.4, F1 + 0.96, cz - 0.1, 10);
    ball(g1, 0.1, '#e8b47c', 4.4, F1 + 1.27, cz - 0.1, 0.5);
  }
  // fridge with magnets and a drawing
  box(g1, 0.9, 2, 0.8, '#d7ecf5', 9.45, F1, -6.55);
  box(g1, 0.02, 1.0, 0.03, '#888888', 9.07, F1 + 0.9, -6.13);
  box(g1, 0.88, 0.02, 0.02, '#c9d2da', 9.45, F1 + 1.3, -6.14);
  ball(g1, 0.06, '#ff6b6b', 9.25, F1 + 1.6, -6.13);
  ball(g1, 0.05, '#ffd34d', 9.6, F1 + 1.75, -6.13);
  box(g1, 0.4, 0.3, 0.01, '#ffffff', 9.45, F1 + 1.45, -6.14);
  box(g1, 0.12, 0.12, 0.012, '#ffd34d', 9.38, F1 + 1.58, -6.135);
  box(g1, 0.3, 0.04, 0.012, '#69db7c', 9.45, F1 + 1.48, -6.135);
  // the island with a fruit bowl, cake stand and two stools
  {
    const ix = ISLAND.x;
    const iz = ISLAND.z;
    box(g1, 2.6, 0.88, 1.0, '#7bc8a4', ix, F1, iz);
    box(g1, 2.75, 0.07, 1.12, '#f4ead8', ix, F1 + 0.88, iz);
    for (const x of [ix - 0.85, ix, ix + 0.85]) box(g1, 0.75, 0.66, 0.02, '#8fd5b4', x, F1 + 0.12, iz - 0.51);
    cyl(g1, 0.25, 0.15, 0.12, WHITE, ix - 0.6, F1 + 0.95, iz);
    for (let k = 0; k < 5; k++) ball(g1, 0.08, ['#ffa94d', '#ff6b6b', '#ffe066', '#69db7c', '#ff6b6b'][k], ix - 0.6 + Math.cos(k * 1.3) * 0.1, F1 + 1.1, iz + Math.sin(k * 1.3) * 0.1);
    cyl(g1, 0.04, 0.06, 0.15, WHITE, ix + 0.5, F1 + 0.95, iz);
    cyl(g1, 0.22, 0.22, 0.03, WHITE, ix + 0.5, F1 + 1.1, iz);
    cyl(g1, 0.17, 0.17, 0.16, '#ff9fbf', ix + 0.5, F1 + 1.13, iz);
    cyl(g1, 0.17, 0.17, 0.04, '#ffffff', ix + 0.5, F1 + 1.29, iz);
    ball(g1, 0.04, '#ff3b3b', ix + 0.5, F1 + 1.36, iz);
    for (const dx of [-0.7, 0.7]) {
      cyl(g1, 0.2, 0.2, 0.08, '#ffd34d', ix + dx, F1 + 0.62, iz + 0.85, 14);
      cyl(g1, 0.03, 0.03, 0.62, '#888888', ix + dx, F1, iz + 0.85, 6);
      cyl(g1, 0.16, 0.16, 0.02, '#888888', ix + dx, F1 + 0.22, iz + 0.85, 12);
    }
    for (const dx of [-0.6, 0.6]) {
      cyl(g1, 0.01, 0.01, 0.8, '#555555', ix + dx, F1 + 2.1, iz, 4);
      cyl(g1, 0.12, 0.2, 0.22, '#ff8f3b', ix + dx, F1 + 1.9, iz, 12);
    }
  }
  // dining table, six chairs, plates, cups, flowers, the pendant lamp
  {
    const dx0 = DINING.x;
    const dz0 = DINING.z;
    box(g1, 2.4, 0.08, 1.2, WOOD, dx0, F1 + 0.7, dz0);
    for (const [ex, ez] of [
      [-1.08, -0.5],
      [1.08, -0.5],
      [-1.08, 0.5],
      [1.08, 0.5],
    ])
      box(g1, 0.08, 0.7, 0.08, WOOD_D, dx0 + ex, F1, dz0 + ez);
    box(g1, 1.8, 0.01, 0.35, '#ffffff', dx0, F1 + 0.78, dz0);
    for (const ex of [-0.75, 0, 0.75])
      for (const [ez, back] of [
        [-0.88, -1],
        [0.88, 1],
      ]) {
        const cx = dx0 + ex;
        const cz = dz0 + ez;
        const col = ['#ffd34d', '#ff8fb1', '#7bc8a4'][Math.round((ex + 0.75) / 0.75)];
        box(g1, 0.45, 0.06, 0.45, col, cx, F1 + 0.4, cz);
        box(g1, 0.45, 0.5, 0.06, col, cx, F1 + 0.46, cz + back * 0.2);
        box(g1, 0.3, 0.12, 0.065, WHITE, cx, F1 + 0.72, cz + back * 0.2);
        for (const [a, b2] of [
          [-0.18, -0.18],
          [0.18, -0.18],
          [-0.18, 0.18],
          [0.18, 0.18],
        ])
          box(g1, 0.04, 0.4, 0.04, WOOD_D, cx + a, F1, cz + b2);
        cyl(g1, 0.16, 0.16, 0.02, WHITE, cx, F1 + 0.78, dz0 + ez * 0.42);
        cyl(g1, 0.1, 0.1, 0.015, col, cx, F1 + 0.79, dz0 + ez * 0.42);
        cyl(g1, 0.04, 0.035, 0.11, '#bfe3ff', cx + 0.2, F1 + 0.78, dz0 + ez * 0.42, 8);
      }
    cyl(g1, 0.08, 0.06, 0.22, '#4dabf7', dx0, F1 + 0.79, dz0);
    for (let i = 0; i < 5; i++) ball(g1, 0.07, ['#ff8fb1', '#ffd34d', '#ffffff', '#ff6b6b', '#c3a6ff'][i], dx0 + Math.cos(i * 1.25) * 0.09, F1 + 1.1, dz0 + Math.sin(i * 1.25) * 0.09);
    cyl(g1, 0.01, 0.01, 0.6, '#555555', dx0, F1 + 2.35, dz0, 4);
    cyl(g1, 0.18, 0.45, 0.3, '#ffd34d', dx0, F1 + 2.05, dz0, 16);
  }
  // sideboard with a radio and a fruit plate; the tall plant; a clock over the sideboard
  box(g1, 0.55, 0.95, 1.8, '#e8c39a', 9.65, F1, 0.3);
  for (const z of [-0.3, 0.3, 0.9]) box(g1, 0.02, 0.7, 0.5, '#f4d8b4', 9.37, F1 + 0.12, z);
  box(g1, 0.35, 0.25, 0.45, '#e0605e', 9.65, F1 + 0.95, -0.2);
  cyl(g1, 0.08, 0.08, 0.02, '#333333', 9.47, F1 + 1.07, -0.2, 12, [0, 0, Math.PI / 2]);
  cyl(g1, 0.22, 0.16, 0.06, WHITE, 9.65, F1 + 0.95, 0.75);
  ball(g1, 0.07, '#ffa94d', 9.6, F1 + 1.05, 0.72);
  ball(g1, 0.06, '#69db7c', 9.72, F1 + 1.05, 0.8);
  cyl(g1, 0.26, 0.26, 0.05, WOOD, 9.87, F1 + 1.9, 0.3, 20, [0, 0, Math.PI / 2]);
  cyl(g1, 0.21, 0.21, 0.02, WHITE, 9.84, F1 + 1.9, 0.3, 20, [0, 0, Math.PI / 2]);
  cyl(g1, 0.25, 0.2, 0.5, '#7bc8a4', 9.4, F1, 6.4);
  ball(g1, 0.5, '#4fae5a', 9.4, F1 + 1.0, 6.4);
  ball(g1, 0.34, '#5bbf63', 9.25, F1 + 1.45, 6.3);

  // ================================================================ floor 2
  // the landing rail round the stairwell
  {
    const [r0, r1] = RAILS.slice(0, RAIL_SPLIT.landing);
    for (let z = r0[1] + 0.05; z <= r0[3]; z += 0.22) cyl(g2, 0.025, 0.025, 0.9, WHITE, WELL.x0, F2, z, 6);
    for (let x = r1[0] + 0.22; x <= r1[2]; x += 0.22) cyl(g2, 0.025, 0.025, 0.9, WHITE, x, F2, WELL.z1, 6);
    box(g2, 0.09, 0.06, WELL.z1 - WELL.z0 + 0.08, WOOD, WELL.x0, F2 + 0.9, (WELL.z0 + WELL.z1) / 2);
    box(g2, WELL.x1 - WELL.x0, 0.06, 0.09, WOOD, (WELL.x0 + WELL.x1) / 2, F2 + 0.9, WELL.z1);
    box(g2, 0.12, 1.05, 0.12, WOOD, WELL.x0, F2, WELL.z1);
    box(g2, 0.12, 1.05, 0.12, WOOD, WELL.x0, F2, WELL.z0);
    // the edge of the floor round the well
    box(g2, 0.06, 0.2, WELL.z1 - WELL.z0, CREAM, WELL.x0 + 0.03, F2 - 0.2, (WELL.z0 + WELL.z1) / 2);
    box(g2, WELL.x1 - WELL.x0, 0.2, 0.06, CREAM, (WELL.x0 + WELL.x1) / 2, F2 - 0.2, WELL.z1 - 0.03);
  }
  // ---- bedroom: canopy bed, bedside tables, wardrobe, mirror, desk + shelf, toy box, doll's house,
  // bean bag, sheet stool, fairy lights, ceiling star lamp
  {
    const bx = BED.x;
    const bz = BED.z;
    const BW = '#e8c39a';
    // turned legs, a rounded frame, a pleated pink skirt under the mattress
    for (const x of [bx - 1.12, bx + 1.12]) for (const z of [bz - 1.45, bz + 1.45]) cyl(g2, 0.06, 0.045, 0.12, WOOD_D, x, F2, z, 10);
    rbox(g2, 2.4, 0.22, 3.1, 0.05, BW, bx, F2 + 0.1, bz);
    for (let k = 0; k < 26; k++) {
      const z = bz - 1.45 + k * 0.118;
      for (const sd of [-1, 1]) box(g2, 0.03, 0.2, 0.1, k % 2 ? '#ffd6e6' : '#ffc4dc', bx + sd * (1.215 + (k % 2) * 0.012), F2 + 0.14, z);
    }
    for (let k = 0; k < 20; k++) box(g2, 0.1, 0.2, 0.03, k % 2 ? '#ffd6e6' : '#ffc4dc', bx - 1.14 + k * 0.12, F2 + 0.14, bz + 1.535 + (k % 2) * 0.012);
    // a thick rounded mattress with a stitched edge
    rbox(g2, 2.3, 0.25, 3.0, 0.08, WHITE, bx, F2 + 0.32, bz);
    for (const y of [F2 + 0.36, F2 + 0.53]) {
      box(g2, 2.24, 0.012, 0.012, '#dfe6f0', bx, y, bz + 1.5);
      for (const sd of [-1, 1]) box(g2, 0.012, 0.012, 2.94, '#dfe6f0', bx + sd * 1.15, y, bz);
    }
    // the headboard: an arch with a padded, buttoned pink panel and a little heart at the top
    rbox(g2, 2.5, 1.0, 0.14, 0.04, WOOD, bx, F2, bz - 1.57);
    g2.push({ geo: cylGeo(1, 1, 40), color: WOOD, pos: [bx, F2 + 1.0, bz - 1.57], scale: [1.25, 0.14, 0.5], rot: [Math.PI / 2, 0, 0] });
    rbox(g2, 2.06, 0.7, 0.08, 0.04, '#ffb8d0', bx, F2 + 0.4, bz - 1.49);
    g2.push({ geo: cylGeo(1, 1, 40), color: '#ffb8d0', pos: [bx, F2 + 1.08, bz - 1.49], scale: [1.03, 0.08, 0.38], rot: [Math.PI / 2, 0, 0] });
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 6 - (r === 2 ? 2 : 0); c++) {
        const x = bx - 0.8 + c * 0.32 + (r % 2) * 0.16 + (r === 2 ? 0.32 : 0);
        ball(g2, 0.025, '#e88aab', x, F2 + 0.65 + r * 0.25, bz - 1.44);
      }
    ball(g2, 0.09, '#ff6b9a', bx - 0.05, F2 + 1.48, bz - 1.5);
    ball(g2, 0.09, '#ff6b9a', bx + 0.05, F2 + 1.48, bz - 1.5);
    box(g2, 0.13, 0.13, 0.06, '#ff6b9a', bx, F2 + 1.36, bz - 1.5, 0, 0, Math.PI / 4);
    // the footboard with posts and gold knobs; head posts too
    rbox(g2, 2.5, 0.5, 0.12, 0.04, WOOD, bx, F2 + 0.05, bz + 1.58);
    rbox(g2, 2.1, 0.3, 0.05, 0.02, '#ffb8d0', bx, F2 + 0.15, bz + 1.63);
    for (const sd of [-1, 1]) {
      cyl(g2, 0.06, 0.06, 0.72, WOOD, bx + sd * 1.22, F2, bz + 1.58, 12);
      ball(g2, 0.085, '#ffd34d', bx + sd * 1.22, F2 + 0.78, bz + 1.58);
      cyl(g2, 0.06, 0.06, 1.3, WOOD, bx + sd * 1.22, F2, bz - 1.57, 12);
      ball(g2, 0.095, '#ffd34d', bx + sd * 1.22, F2 + 1.38, bz - 1.57);
    }
    // pillows in frilly cases, a little cushion, a sleeping mask, a book under the pillow
    for (const sd of [-1, 1]) {
      rbox(g2, 0.86, 0.2, 0.5, 0.09, WHITE, bx + sd * 0.46, F2 + 0.55, bz - 1.13, 0, -0.35);
      box(g2, 0.9, 0.035, 0.02, '#ffb8d0', bx + sd * 0.46, F2 + 0.64, bz - 0.88);
    }
    rbox(g2, 0.36, 0.06, 0.14, 0.03, '#c3a6ff', bx - 0.5, F2 + 0.75, bz - 1.07, 0.2, -0.35);
    // teddy bear (sitting up by the pillows) and a little bunny
    {
      const tx = bx + 0.95;
      const tz = bz - 0.95;
      ball(g2, 0.17, '#c98c4f', tx, F2 + 0.75, tz, 1.05);
      ball(g2, 0.09, '#f2d1a8', tx, F2 + 0.74, tz + 0.12);
      ball(g2, 0.13, '#c98c4f', tx, F2 + 1.0, tz + 0.02);
      for (const sd of [-1, 1]) {
        ball(g2, 0.05, '#c98c4f', tx + sd * 0.1, F2 + 1.11, tz);
        ball(g2, 0.06, '#c98c4f', tx + sd * 0.17, F2 + 0.78, tz + 0.06);
        ball(g2, 0.065, '#c98c4f', tx + sd * 0.09, F2 + 0.63, tz + 0.14, 0.8);
        ball(g2, 0.016, '#222222', tx + sd * 0.045, F2 + 1.03, tz + 0.13);
      }
      ball(g2, 0.05, '#f2d1a8', tx, F2 + 0.98, tz + 0.12);
      ball(g2, 0.018, '#222222', tx, F2 + 0.99, tz + 0.17);
      box(g2, 0.22, 0.05, 0.04, '#ff6b9a', tx, F2 + 0.88, tz + 0.1);
      const kx = bx - 0.95;
      ball(g2, 0.13, '#ffffff', kx, F2 + 0.72, tz);
      ball(g2, 0.1, '#ffffff', kx, F2 + 0.92, tz + 0.02);
      for (const sd of [-1, 1]) {
        box(g2, 0.04, 0.18, 0.06, '#ffffff', kx + sd * 0.045, F2 + 1.0, tz, 0, 0, sd * 0.15);
        box(g2, 0.02, 0.12, 0.03, '#ffb8d0', kx + sd * 0.045, F2 + 1.03, tz + 0.025, 0, 0, sd * 0.15);
        ball(g2, 0.014, '#222222', kx + sd * 0.035, F2 + 0.94, tz + 0.1);
      }
      ball(g2, 0.015, '#ff8fb1', kx, F2 + 0.92, tz + 0.11);
    }
    // the canopy: a gold crown on the wall, gathered drapes falling to the head posts, tied with bows
    g2.push({ geo: cylGeo(1, 1, 24), color: '#ffd34d', pos: [bx, F2 + 2.62, -HD + 0.12], scale: [0.62, 0.3, 0.18], rot: [Math.PI / 2, 0, 0] });
    for (const k of [-0.42, -0.14, 0.14, 0.42]) {
      cyl(g2, 0.0, 0.05, 0.14, '#ffd34d', bx + k, F2 + 2.75, -HD + 0.28, 6);
      ball(g2, 0.035, '#ff8fb1', bx + k, F2 + 2.92, -HD + 0.28);
    }
    for (const sd of [-1, 1]) {
      drape(g2, bx + sd * 0.3, F2 + 2.62, -HD + 0.3, bx + sd * 1.3, F2 + 1.2, bz - 1.42, 0.12, 0.62, '#ffd6e6');
      drape(g2, bx + sd * 1.3, F2 + 1.2, bz - 1.42, bx + sd * 1.32, F2 + 0.05, bz - 1.4, 0.5, 0.75, '#ffd6e6');
      ball(g2, 0.06, '#ff6b9a', bx + sd * 1.33, F2 + 1.2, bz - 1.36);
      for (const t of [-1, 1]) box(g2, 0.14, 0.08, 0.03, '#ff6b9a', bx + sd * 1.33 + t * 0.09, F2 + 1.2, bz - 1.35, 0, 0, t * 0.4);
    }
    // bedside tables + lamps + a clock + a book
    for (const sd of [-1, 1]) {
      const x = bx + sd * 1.75;
      box(g2, 0.6, 0.55, 0.5, WOOD, x, F2, -6.45);
      box(g2, 0.5, 0.18, 0.02, '#e8b47c', x, F2 + 0.25, -6.19);
      ball(g2, 0.03, '#ffd34d', x, F2 + 0.34, -6.17);
      cyl(g2, 0.04, 0.08, 0.3, WHITE, x, F2 + 0.55, -6.5, 10);
      cyl(g2, 0.14, 0.2, 0.2, '#ffd6e6', x, F2 + 0.85, -6.5, 12);
    }
    box(g2, 0.18, 0.12, 0.08, '#69db7c', bx + 1.6, F2 + 0.55, -6.3);
    box(g2, 0.25, 0.05, 0.18, '#4dabf7', bx - 1.65, F2 + 0.55, -6.3, 0.3);
    // fairy lights over the bed
    for (let i = 0; i < 13; i++) ball(g2, 0.05, ['#fff6c2', '#ffd6e6', '#cfe8ff'][i % 3], bx - 2.2 + i * 0.37, F2 + 2.3 - Math.sin((i / 12) * Math.PI) * 0.3, -HD + 0.12);
  }
  // wardrobe (doors toward +x) with hat boxes on top, and a tall mirror beside it
  {
    const wx = WARDROBE.x;
    const wz = WARDROBE.z;
    box(g2, 0.8, 2.4, 2.0, '#f6d6a8', wx, F2, wz);
    box(g2, 0.84, 0.1, 2.06, '#e8b47c', wx, F2 + 2.4, wz);
    box(g2, 0.84, 0.12, 2.06, '#e8b47c', wx, F2, wz);
    box(g2, 0.02, 2.1, 0.02, TRIM, wx + 0.41, F2 + 0.15, wz);
    for (const sd of [-1, 1]) {
      ball(g2, 0.05, '#ffd34d', wx + 0.43, F2 + 1.2, wz + sd * 0.15);
      box(g2, 0.02, 0.55, 0.6, '#ffb8d0', wx + 0.41, F2 + 1.5, wz + sd * 0.5);
      box(g2, 0.02, 0.55, 0.6, '#ffb8d0', wx + 0.41, F2 + 0.4, wz + sd * 0.5);
    }
    cyl(g2, 0.25, 0.25, 0.3, '#ff8fb1', wx, F2 + 2.5, wz - 0.5, 14);
    cyl(g2, 0.2, 0.2, 0.25, '#c3a6ff', wx, F2 + 2.5, wz + 0.4, 14);
    box(g2, 0.06, 1.5, 0.5, '#dff3ff', -HW + 0.12, F2 + 0.3, 2.1);
    box(g2, 0.08, 1.6, 0.6, '#ffd34d', -HW + 0.1, F2 + 0.25, 2.1);
  }
  // desk against the landing wall, chair, lamp, books, globe, pencil pot, a shelf and a cork board
  {
    const dx = DESK.x;
    const dz = DESK.z;
    box(g2, 0.65, 0.06, 1.4, WHITE, dx, F2 + 0.74, dz);
    for (const ez of [-0.62, 0.62]) box(g2, 0.6, 0.74, 0.05, WHITE, dx, F2, dz + ez);
    box(g2, 0.55, 0.3, 0.5, '#ffb8d0', dx, F2 + 0.4, dz + 0.3);
    box(g2, 0.25, 0.3, 0.3, '#4dabf7', dx + 0.05, F2 + 0.8, dz - 0.45);
    cyl(g2, 0.06, 0.06, 0.18, '#ffd34d', dx + 0.05, F2 + 0.8, dz + 0.45, 8);
    for (let k = 0; k < 4; k++) box(g2, 0.01, 0.12, 0.01, ['#ff6b6b', '#69db7c', '#4dabf7', '#c3a6ff'][k], dx + 0.05 + (k - 1.5) * 0.02, F2 + 0.95, dz + 0.45, 0, 0, (k - 1.5) * 0.15);
    box(g2, 0.4, 0.03, 0.3, WHITE, dx - 0.1, F2 + 0.8, dz + 0.05);
    cyl(g2, 0.03, 0.06, 0.35, '#7a5fd0', dx + 0.15, F2 + 0.8, dz + 0.25, 8);
    cyl(g2, 0.1, 0.06, 0.12, '#7a5fd0', dx + 0.05, F2 + 1.1, dz + 0.25, 8);
    cyl(g2, 0.03, 0.05, 0.1, WOOD_D, dx + 0.1, F2 + 0.8, dz - 0.05, 8);
    ball(g2, 0.13, '#4dabf7', dx + 0.1, F2 + 1.02, dz - 0.05);
    ball(g2, 0.07, '#69db7c', dx + 0.05, F2 + 1.06, dz - 0.02);
    // chair
    const cx = dx - 0.63;
    box(g2, 0.45, 0.06, 0.45, '#ff8fb1', cx, F2 + 0.42, dz);
    box(g2, 0.06, 0.5, 0.45, '#ff8fb1', cx - 0.24, F2 + 0.48, dz);
    for (const [a, b2] of [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ])
      box(g2, 0.04, 0.42, 0.04, '#d6608a', cx + a, F2, dz + b2);
    // shelf with books and a cork board with drawings
    box(g2, 0.3, 0.04, 1.2, WOOD, -2.75, F2 + 1.75, dz);
    for (let k = 0; k < 8; k++) box(g2, 0.22, 0.28, 0.08, ['#ff8fb1', '#4dabf7', '#ffd34d', '#69db7c'][k % 4], -2.75, F2 + 1.79, dz - 0.5 + k * 0.1);
    box(g2, 0.03, 0.7, 1.0, '#c99a62', -2.62, F2 + 0.95, dz);
    for (const [ey, ez, c] of [
      [1.0, -0.25, '#ffffff'],
      [1.3, 0.2, '#fff6c2'],
      [1.1, 0.3, '#ffe0ec'],
    ] as const)
      box(g2, 0.01, 0.22, 0.28, c, -2.6, F2 + ey, dz + ez, 0, 0.1);
  }
  // toy box with toys, doll's house, bean bag, the sheet stool
  box(g2, 0.6, 0.5, 1.0, '#ffd34d', -9.3, F2, 6.2);
  box(g2, 0.64, 0.08, 1.04, '#ff8fb1', -9.3, F2 + 0.5, 6.2);
  ball(g2, 0.12, '#69db7c', -9.3, F2 + 0.68, 6.0);
  ball(g2, 0.1, '#4dabf7', -9.35, F2 + 0.66, 6.45);
  box(g2, 0.2, 0.2, 0.2, '#ff6b6b', -9.2, F2 + 0.58, 6.65, 0.4);
  {
    const hx = -6.3;
    const hz = 6.55;
    box(g2, 1.3, 0.65, 0.6, '#ffe0ec', hx, F2, hz);
    box(g2, 1.3, 0.03, 0.6, WHITE, hx, F2 + 0.32, hz);
    for (const sd of [-1, 1]) box(g2, 0.8, 0.08, 0.66, '#e0605e', hx + sd * 0.32, F2 + 0.75, hz, 0, 0, -sd * 0.6);
    for (const x of [hx - 0.35, hx + 0.35])
      for (const y of [0.12, 0.42]) {
        box(g2, 0.25, 0.18, 0.02, '#bfe3ff', x, F2 + y, hz - 0.31);
      }
    box(g2, 0.2, 0.28, 0.02, '#e46a8c', hx, F2, hz - 0.31);
    ball(g2, 0.05, '#c98c4f', hx - 0.35, F2 + 0.4, hz - 0.1);
    ball(g2, 0.05, '#ffd34d', hx + 0.3, F2 + 0.08, hz - 0.1);
  }
  ball(g2, 0.5, '#9b84ea', -8.9, F2 + 0.32, -2.0, 0.65);
  ball(g2, 0.3, '#b9a6f5', -9.1, F2 + 0.55, -2.2, 0.8);
  box(g2, 0.3, 0.05, 0.22, '#ffd34d', -8.5, F2 + 0.02, -1.4, 0.4);
  box(g2, 0.3, 0.05, 0.22, '#ff8fb1', -8.45, F2 + 0.07, -1.38, 0.7);
  cyl(g2, 0.22, 0.22, 0.35, WOOD, SHEET_BASKET.x, F2, SHEET_BASKET.z);
  for (let i = 0; i < 3; i++) box(g2, 0.36, 0.07, 0.28, ['#8fb6ff', '#ffd34d', '#9be3a8'][i], SHEET_BASKET.x, F2 + 0.35 + i * 0.07, SHEET_BASKET.z);
  // the bedroom ceiling lamp: a big star
  cyl(g2, 0.01, 0.01, 0.4, '#555555', -6.2, F2 + 2.6, 0, 4);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    box(g2, 0.12, 0.1, 0.4, '#ffe066', -6.2 + Math.sin(a) * 0.2, F2 + 2.5, Math.cos(a) * 0.2, a);
  }
  ball(g2, 0.18, '#fff6c2', -6.2, F2 + 2.55, 0);

  // ---- landing: window seat with cushions, bean bags, the big plant, family photos, lamp
  box(g2, 2.0, 0.75, 0.4, WHITE, -1.2, F2, -6.7);
  for (let k = 0; k < 3; k++) box(g2, 0.55, 0.55, 0.02, '#f0e6d8', -1.85 + k * 0.65, F2 + 0.08, -6.49);
  box(g2, 2.0, 0.12, 0.42, '#8fb6ff', -1.2, F2 + 0.75, -6.7);
  ball(g2, 0.16, '#ffd34d', -1.8, F2 + 0.98, -6.75, 0.7);
  ball(g2, 0.16, '#ff8fb1', -0.6, F2 + 0.98, -6.75, 0.7);
  for (let k = 0; k < 9; k++) box(g2, 0.08, 0.26, 0.2, ['#ff8fb1', '#4dabf7', '#ffd34d', '#69db7c', '#c3a6ff'][k % 5], -2.0 + k * 0.1 + (k > 4 ? 0.7 : 0), F2 + 0.42, -6.62);
  ball(g2, 0.45, '#ff9f43', 1.4, F2 + 0.3, -5.8, 0.65);
  ball(g2, 0.45, '#69db7c', -1.9, F2 + 0.3, 4.3, 0.65);
  cyl(g2, 0.25, 0.2, 0.5, '#e46a8c', 1.5, F2, 6.5);
  ball(g2, 0.5, '#4fae5a', 1.5, F2 + 1.0, 6.5);
  ball(g2, 0.32, '#5bbf63', 1.35, F2 + 1.45, 6.4);
  for (const [z, w, h, c] of [
    [1.6, 0.5, 0.4, '#ffe0ec'],
    [2.4, 0.4, 0.55, '#d6ecff'],
    [3.2, 0.55, 0.4, '#fff6c2'],
    [2.8, 0.35, 0.3, '#d7f0dc'],
  ] as const) {
    const y = z === 2.8 ? 1.0 : 1.5;
    box(g2, 0.04, h + 0.08, w + 0.08, TRIM, -2.4, F2 + y, z);
    box(g2, 0.02, h, w, c, -2.37, F2 + y + 0.04, z);
    ball(g2, 0.05, '#c98c4f', -2.35, F2 + y + h * 0.55, z);
  }
  cyl(g2, 0.01, 0.01, 0.5, '#555555', -1.0, F2 + 2.5, -1.5, 4);
  ball(g2, 0.22, '#fff3c4', -1.0, F2 + 2.45, -1.5);

  // ---- bathroom: a clawfoot tub with bubbles, a glass shower, toilet, vanity + mirror, towels, shelves
  const GOLD = '#f2c04d';
  const bw = wallDecor[wallById('s2')];
  {
    const tx = TUB.x;
    const tz = TUB.z;
    // a hollow tub: rounded sides on golden claw feet, a rolled rim, pink outside
    rbox(g2, 0.95, 0.1, 1.85, 0.05, WHITE, tx, F2 + 0.14, tz);
    for (const sd of [-1, 1]) {
      rbox(g2, 0.08, 0.5, 1.85, 0.04, '#ffd6e6', tx + sd * 0.435, F2 + 0.14, tz);
      rbox(g2, 0.95, 0.5, 0.08, 0.04, '#ffd6e6', tx, F2 + 0.14, tz + sd * 0.885);
      rbox(g2, 0.012, 0.44, 1.7, 0.005, WHITE, tx + sd * 0.39, F2 + 0.2, tz);
      rbox(g2, 0.8, 0.44, 0.012, 0.005, WHITE, tx, F2 + 0.2, tz + sd * 0.84);
      roll(g2, 0.04, 1.9, WHITE, tx + sd * 0.45, F2 + 0.65, tz, 'z');
      roll(g2, 0.04, 0.95, WHITE, tx, F2 + 0.65, tz + sd * 0.9, 'x');
    }
    for (const x of [tx - 0.34, tx + 0.34])
      for (const z of [tz - 0.74, tz + 0.74]) {
        cyl(g2, 0.035, 0.05, 0.12, GOLD, x, F2 + 0.04, z, 8);
        ball(g2, 0.055, GOLD, x + Math.sign(x - tx) * 0.03, F2 + 0.04, z + Math.sign(z - tz) * 0.03, 0.6);
      }
    // bubbles heaped up, and a rubber duck family
    const br = mulberry32(51);
    for (let i = 0; i < 22; i++) ball(g2, 0.07 + br() * 0.07, WHITE, tx - 0.3 + br() * 0.6, F2 + 0.55 + br() * 0.05, tz - 0.2 + br() * 0.95);
    for (const [k, dz] of [
      [1, 0.55],
      [0.6, 0.35],
    ] as const) {
      ball(g2, 0.08 * k, '#ffd34d', tx - 0.18, F2 + 0.58, tz + dz, 0.8);
      ball(g2, 0.05 * k, '#ffd34d', tx - 0.18, F2 + 0.58 + 0.08 * k, tz + dz - 0.04 * k);
      box(g2, 0.04 * k, 0.015, 0.05 * k, '#ff8f3b', tx - 0.18, F2 + 0.58 + 0.07 * k, tz + dz - 0.1 * k);
    }
    // a golden faucet and two cross handles at the head end
    stick(g2, tx, F2 + 0.6, tz - 0.92, tx, F2 + 1.0, tz - 0.92, 0.045, GOLD);
    roll(g2, 0.025, 0.25, GOLD, tx, F2 + 1.0, tz - 0.81, 'z');
    cyl(g2, 0.03, 0.02, 0.06, GOLD, tx, F2 + 0.92, tz - 0.69, 8);
    for (const sd of [-1, 1]) {
      cyl(g2, 0.02, 0.02, 0.12, GOLD, tx + sd * 0.18, F2 + 0.66, tz - 0.92, 6);
      box(g2, 0.12, 0.02, 0.02, GOLD, tx + sd * 0.18, F2 + 0.78, tz - 0.92);
      box(g2, 0.02, 0.02, 0.12, GOLD, tx + sd * 0.18, F2 + 0.78, tz - 0.92);
      ball(g2, 0.022, sd < 0 ? '#ff6b6b' : '#4dabf7', tx + sd * 0.18, F2 + 0.8, tz - 0.92);
    }
    // a wooden caddy across the tub with a sponge, soap and a little bottle
    rbox(g2, 1.06, 0.03, 0.22, 0.012, '#d9a066', tx, F2 + 0.69, tz + 0.25);
    rbox(g2, 0.16, 0.07, 0.1, 0.03, '#ffd34d', tx - 0.26, F2 + 0.72, tz + 0.25);
    rbox(g2, 0.1, 0.04, 0.07, 0.02, '#ff8fb1', tx + 0.02, F2 + 0.72, tz + 0.25);
    cyl(g2, 0.035, 0.035, 0.13, '#c3a6ff', tx + 0.25, F2 + 0.72, tz + 0.25, 10);
    ball(g2, 0.02, WHITE, tx + 0.25, F2 + 0.87, tz + 0.25);
    // a shelf of bath toys and candles above the tub
    rbox(g2, 0.25, 0.04, 1.2, 0.015, WHITE, HW - 0.21, F2 + 1.4, tz);
    for (let i = 0; i < 3; i++) ball(g2, 0.06, ['#ff8fb1', '#ffd34d', '#69db7c'][i], HW - 0.22, F2 + 1.5, tz - 0.4 + i * 0.3);
    for (const z of [tz + 0.35, tz + 0.5]) {
      cyl(g2, 0.035, 0.035, 0.09, '#fff3c4', HW - 0.22, F2 + 1.44, z, 10);
      ball(g2, 0.012, '#ffb347', HW - 0.22, F2 + 1.55, z, 1.6);
    }
  }
  {
    const sx = SHOWER.x;
    const sz = SHOWER.z;
    // a tiled tray with a drain, golden frames on the glass, a big rain head, a niche with bottles
    rbox(g2, 1.24, 0.08, 1.24, 0.03, '#dceaf2', sx, F2, sz);
    rbox(g2, 1.1, 0.012, 1.1, 0.004, '#eef6fb', sx, F2 + 0.075, sz);
    cyl(g2, 0.06, 0.06, 0.006, '#9aa5ad', sx, F2 + 0.087, sz, 12);
    stick(g2, sx - 0.65, F2 + 2.2, sz + 0.62, sx + 0.05, F2 + 2.2, sz + 0.62, 0.03, GOLD);
    stick(g2, sx + 0.05, F2 + 0.05, sz + 0.62, sx + 0.05, F2 + 2.2, sz + 0.62, 0.03, GOLD);
    stick(g2, sx + 0.62, F2 + 2.2, sz - 0.6, sx + 0.62, F2 + 2.2, sz + 0.6, 0.03, GOLD);
    stick(g2, sx + 0.62, F2 + 0.05, sz + 0.6, sx + 0.62, F2 + 2.2, sz + 0.6, 0.03, GOLD);
    cyl(g2, 0.015, 0.015, 0.6, GOLD, sx + 0.03, F2 + 1.0, sz + 0.62, 8, [Math.PI / 2, 0, 0]); // a handle
    cyl(bw, 0.018, 0.018, 2.2, GOLD, sx - 0.57, F2, -HD + 0.14, 8);
    stick(bw, sx - 0.57, F2 + 2.2, -HD + 0.14, sx - 0.03, F2 + 2.2, sz - 0.1, 0.03, GOLD);
    cyl(g2, 0.22, 0.2, 0.04, GOLD, sx - 0.03, F2 + 2.15, sz, 24);
    cyl(g2, 0.19, 0.19, 0.008, '#d9d9d9', sx - 0.03, F2 + 2.145, sz, 24);
    // the mixer and a hand shower on its hose
    cyl(bw, 0.07, 0.07, 0.03, GOLD, sx - 0.57, F2 + 1.0, -HD + 0.16, 16, [Math.PI / 2, 0, 0]);
    box(bw, 0.03, 0.12, 0.04, GOLD, sx - 0.57, F2 + 1.02, -HD + 0.19, 0, 0, 0.5);
    cyl(bw, 0.035, 0.025, 0.2, GOLD, sx - 0.38, F2 + 1.25, -HD + 0.16, 10);
    // the niche: a little recessed white shelf with shampoo and a sponge
    rbox(bw, 0.5, 0.03, 0.13, 0.01, WHITE, sx - 0.05, F2 + 1.15, -HD + 0.16);
    cyl(bw, 0.04, 0.04, 0.17, '#ff8fb1', sx - 0.2, F2 + 1.18, -HD + 0.16, 10);
    cyl(bw, 0.015, 0.015, 0.04, WHITE, sx - 0.2, F2 + 1.35, -HD + 0.16, 6);
    cyl(bw, 0.04, 0.04, 0.13, '#69db7c', sx - 0.08, F2 + 1.18, -HD + 0.16, 10);
    rbox(bw, 0.12, 0.07, 0.08, 0.03, '#ffd34d', sx + 0.08, F2 + 1.18, -HD + 0.16);
  }
  // toilet against the bath | playroom wall
  {
    const tx = 6.2;
    const tz = -0.65;
    cyl(g2, 0.13, 0.17, 0.3, WHITE, tx, F2, tz + 0.02, 18);
    ball(g2, 0.26, WHITE, tx, F2 + 0.3, tz - 0.02, 0.42, 0.85);
    g2.push({ geo: new THREE.TorusGeometry(0.19, 0.045, 8, 22), color: '#9be3f8', pos: [tx, F2 + 0.43, tz - 0.02], scale: [0.95, 1.18, 1], rot: [Math.PI / 2, 0, 0] });
    g2.push({ geo: cylGeo(1, 1, 22), color: '#b8ecfb', pos: [tx, F2 + 0.75, tz + 0.37], scale: [0.21, 0.04, 0.24], rot: [-1.45, 0, 0] }); // lid, up
    rbox(g2, 0.5, 0.5, 0.2, 0.06, WHITE, tx, F2 + 0.4, -0.17);
    rbox(g2, 0.54, 0.05, 0.23, 0.02, WHITE, tx, F2 + 0.9, -0.17);
    cyl(g2, 0.035, 0.035, 0.02, GOLD, tx, F2 + 0.95, -0.17, 12);
    // a toilet-roll holder and a little brush
    stick(g2, tx + 0.48, F2 + 0.7, -0.1, tx + 0.48, F2 + 0.7, -0.25, 0.02, GOLD);
    cyl(g2, 0.06, 0.06, 0.12, WHITE, tx + 0.55, F2 + 0.7, -0.2, 12, [0, 0, Math.PI / 2]);
    cyl(g2, 0.06, 0.05, 0.14, '#c3a6ff', tx - 0.45, F2, -0.25, 10);
    cyl(g2, 0.012, 0.012, 0.18, GOLD, tx - 0.45, F2 + 0.14, -0.25, 6);
  }
  // vanity: a cabinet with drawers, a bowl basin, a golden tap, a mirror ringed with bulbs
  {
    const vx = 5.9;
    const vz = -6.65;
    for (const x of [vx - 0.72, vx + 0.72]) for (const z of [vz - 0.2, vz + 0.2]) cyl(g2, 0.025, 0.02, 0.1, GOLD, x, F2, z, 8);
    rbox(g2, 1.6, 0.76, 0.55, 0.04, '#7cc8f2', vx, F2 + 0.1, vz);
    for (const x of [vx - 0.4, vx + 0.4]) {
      rbox(g2, 0.72, 0.3, 0.03, 0.012, '#9fd8f7', x, F2 + 0.18, vz + 0.275);
      rbox(g2, 0.72, 0.3, 0.03, 0.012, '#9fd8f7', x, F2 + 0.52, vz + 0.275);
      for (const y of [F2 + 0.33, F2 + 0.67]) box(g2, 0.16, 0.025, 0.03, GOLD, x, y, vz + 0.3);
    }
    rbox(g2, 1.66, 0.05, 0.6, 0.02, WHITE, vx, F2 + 0.86, vz);
    cyl(g2, 0.22, 0.13, 0.14, WHITE, vx, F2 + 0.91, vz + 0.04, 24);
    cyl(g2, 0.19, 0.19, 0.005, '#bfe4ff', vx, F2 + 1.045, vz + 0.04, 24);
    stick(g2, vx, F2 + 0.91, vz - 0.16, vx, F2 + 1.17, vz - 0.16, 0.035, GOLD);
    stick(g2, vx, F2 + 1.17, vz - 0.16, vx, F2 + 1.13, vz - 0.04, 0.03, GOLD);
    for (const sd of [-1, 1]) ball(g2, 0.035, GOLD, vx + sd * 0.12, F2 + 0.94, vz - 0.16);
    // mirror: an arched white frame with round bulbs
    rbox(bw, 1.06, 0.95, 0.04, 0.02, WHITE, vx, F2 + 1.18, -HD + 0.12);
    bw.push({ geo: cylGeo(1, 1, 32), color: WHITE, pos: [vx, F2 + 2.13, -HD + 0.12], scale: [0.53, 0.04, 0.3], rot: [Math.PI / 2, 0, 0] });
    rbox(bw, 0.94, 0.85, 0.02, 0.01, '#e8f7ff', vx, F2 + 1.23, -HD + 0.14);
    bw.push({ geo: cylGeo(1, 1, 32), color: '#e8f7ff', pos: [vx, F2 + 2.08, -HD + 0.14], scale: [0.47, 0.02, 0.24], rot: [Math.PI / 2, 0, 0] });
    // round bulbs up both sides and over the arch
    for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) ball(bw, 0.04, '#fff3c4', vx + sd * 0.53, F2 + 1.3 + k * 0.26, -HD + 0.17);
    for (let k = 1; k < 6; k++) {
      const a = (k / 6) * Math.PI;
      ball(bw, 0.04, '#fff3c4', vx + Math.cos(a) * 0.53, F2 + 2.13 + Math.sin(a) * 0.3, -HD + 0.17);
    }
    // a little pink step stool (with a star) to stand on at the basin
    rbox(g2, 0.62, 0.05, 0.42, 0.02, '#ff8fb1', STEP_STOOL.x, F2 + STEP_STOOL.h - 0.05, STEP_STOOL.z);
    for (const sd of [-1, 1]) rbox(g2, 0.05, STEP_STOOL.h - 0.05, 0.38, 0.015, '#ff6b9a', STEP_STOOL.x + sd * 0.27, F2, STEP_STOOL.z);
    box(g2, 0.1, 0.1, 0.01, '#ffd34d', STEP_STOOL.x, F2 + 0.07, STEP_STOOL.z + 0.19, 0, 0, Math.PI / 4);
    // a cup of toothbrushes, a pump bottle, a little soap dish and a fluffy hand towel
    cyl(g2, 0.05, 0.04, 0.12, '#ff8fb1', vx - 0.55, F2 + 0.885, vz - 0.1, 12);
    for (const [k, c] of [
      [-0.02, '#4dabf7'],
      [0.02, '#ff6b9a'],
    ] as const)
      box(g2, 0.015, 0.18, 0.015, c, vx - 0.55 + k, F2 + 0.95, vz - 0.1, 0, 0, k * 6);
    cyl(g2, 0.04, 0.045, 0.14, '#69db7c', vx + 0.55, F2 + 0.885, vz - 0.12, 12);
    box(g2, 0.015, 0.05, 0.015, WHITE, vx + 0.55, F2 + 1.025, vz - 0.12);
    box(g2, 0.06, 0.012, 0.015, WHITE, vx + 0.575, F2 + 1.07, vz - 0.12);
    cyl(g2, 0.07, 0.06, 0.02, WHITE, vx + 0.55, F2 + 0.885, vz + 0.12, 14);
    rbox(g2, 0.08, 0.03, 0.05, 0.015, '#ffd6e6', vx + 0.55, F2 + 0.905, vz + 0.12);
    stick(g2, vx - 0.9, F2 + 0.75, vz - 0.2, vx - 0.9, F2 + 0.75, vz + 0.2, 0.02, GOLD);
    rbox(g2, 0.04, 0.4, 0.3, 0.015, '#ffd6e6', vx - 0.9, F2 + 0.4, vz);
  }
  // a golden towel ladder with fluffy striped towels, the wicker laundry basket
  for (const z of [-2.3, -1.3]) stick(g2, HW - 0.18, F2, z, HW - 0.12, F2 + 1.6, z, 0.035, GOLD);
  for (let k = 0; k < 4; k++) stick(g2, HW - 0.17 + k * 0.012, F2 + 0.35 + k * 0.38, -2.3, HW - 0.17 + k * 0.012, F2 + 0.35 + k * 0.38, -1.3, 0.025, GOLD);
  rbox(g2, 0.07, 0.75, 0.42, 0.03, '#ff8fb1', HW - 0.13, F2 + 0.66, -2.05);
  box(g2, 0.075, 0.05, 0.42, WHITE, HW - 0.13, F2 + 0.75, -2.05);
  rbox(g2, 0.07, 0.6, 0.38, 0.03, '#8fb6ff', HW - 0.12, F2 + 0.82, -1.55);
  box(g2, 0.075, 0.05, 0.38, WHITE, HW - 0.12, F2 + 0.92, -1.55);
  {
    cyl(g2, 0.22, 0.19, 0.55, '#d9a066', 9.5, F2, -1.0, 16);
    for (let k = 0; k < 6; k++) cyl(g2, 0.225 - k * 0.005, 0.225 - k * 0.005, 0.025, '#b9824a', 9.5, F2 + 0.06 + k * 0.09, -1.0, 16);
    for (const sd of [-1, 1]) g2.push({ geo: new THREE.TorusGeometry(0.06, 0.015, 6, 10, Math.PI), color: '#b9824a', pos: [9.5 + sd * 0.22, F2 + 0.5, -1.0], scale: 1, rot: [0, Math.PI / 2, 0] });
    rbox(g2, 0.3, 0.1, 0.22, 0.04, '#ffd34d', 9.48, F2 + 0.5, -1.02, 0.5);
    rbox(g2, 0.22, 0.08, 0.18, 0.04, '#ff8fb1', 9.55, F2 + 0.55, -0.95, -0.4, 0.3);
  }
  // shelves with plants, jars and a little lamp; a potted plant and a stool
  for (const y of [F2 + 1.45, F2 + 1.8]) rbox(g2, 0.9, 0.035, 0.2, 0.012, WHITE, 3.1, y, -0.2);
  cyl(g2, 0.07, 0.06, 0.12, '#ffd6e6', 2.85, F2 + 1.485, -0.2, 10);
  ball(g2, 0.1, '#5bbf63', 2.85, F2 + 1.66, -0.2);
  for (const [x, c] of [
    [3.15, '#bfe4ff'],
    [3.35, '#fff3c4'],
  ] as const) {
    cyl(g2, 0.05, 0.05, 0.13, c, x, F2 + 1.485, -0.2, 10);
    cyl(g2, 0.052, 0.052, 0.03, GOLD, x, F2 + 1.615, -0.2, 10);
  }
  for (let k = 0; k < 3; k++) rbox(g2, 0.22, 0.06, 0.16, 0.025, ['#ffffff', '#ffd6e6', '#bfe4ff'][k], 3.1, F2 + 1.835 + k * 0.06, -0.2);
  cyl(g2, 0.12, 0.1, 0.25, '#ffffff', 4.5, F2, -6.7, 14);
  for (let k = 0; k < 6; k++) stick(g2, 4.5, F2 + 0.22, -6.7, 4.5 + Math.cos(k) * 0.18, F2 + 0.6 + (k % 2) * 0.1, -6.7 + Math.sin(k) * 0.18, 0.05, '#5bbf63');
  cyl(g2, 0.2, 0.2, 0.06, '#ffd34d', 7.8, F2 + 0.28, -5.8, 18);
  for (let k = 0; k < 3; k++) stick(g2, 7.8 + Math.cos(k * 2.1) * 0.13, F2, -5.8 + Math.sin(k * 2.1) * 0.13, 7.8 + Math.cos(k * 2.1) * 0.08, F2 + 0.28, -5.8 + Math.sin(k * 2.1) * 0.08, 0.035, WOOD);
  // the bathroom ceiling lamp
  cyl(g2, 0.3, 0.3, 0.08, '#fff3c4', 6.2, F2 + 2.9, -3.4, 16);

  // ---- playroom: teepee, ball pit, tea party, toy shelf, easel, train track, bunting
  {
    const tx = TENT.x;
    const tz = TENT.z;
    cyl(g2, 0.0, 0.8, 1.8, '#ffe6c4', tx, F2, tz, 6);
    cyl(g2, 0.0, 0.81, 0.25, '#ff8fb1', tx, F2 + 0.55, tz, 6);
    cyl(g2, 0.0, 0.82, 0.12, '#4dabf7', tx, F2 + 1.05, tz, 6);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      stick(g2, tx + Math.cos(a) * 0.8, F2, tz + Math.sin(a) * 0.8, tx - Math.cos(a) * 0.15, F2 + 2.15, tz - Math.sin(a) * 0.15, 0.04, WOOD);
    }
    // the door flap (facing the room, -x)
    box(g2, 0.05, 0.9, 0.55, '#3b2f58', tx - 0.62, F2, tz, 0, 0, 0.42);
    box(g2, 0.04, 0.3, 0.02, '#ff6b6b', tx, F2 + 2.15, tz);
    box(g2, 0.02, 0.15, 0.25, '#ffd34d', tx, F2 + 2.25, tz + 0.12);
    ball(g2, 0.22, '#c98c4f', tx - 1.0, F2 + 0.22, tz + 0.4, 0.9); // a big teddy by the tent
    ball(g2, 0.16, '#c98c4f', tx - 1.0, F2 + 0.55, tz + 0.4);
  }
  {
    const bx = BALL_PIT.x;
    const bz = BALL_PIT.z;
    for (const [x, z, w, d] of [
      [0, -0.82, 2.1, 0.08],
      [0, 0.82, 2.1, 0.08],
      [-1.02, 0, 0.08, 1.7],
      [1.02, 0, 0.08, 1.7],
    ])
      box(g2, w, 0.45, d, '#4dabf7', bx + x, F2, bz + z);
    for (const [x, z] of [
      [-1.02, -0.82],
      [1.02, -0.82],
      [-1.02, 0.82],
      [1.02, 0.82],
    ])
      ball(g2, 0.08, '#ffd34d', bx + x, F2 + 0.47, bz + z);
    const rnd = mulberry32(31);
    const cols = ['#ff6b6b', '#ffd34d', '#69db7c', '#4dabf7', '#ff8fb1', '#c3a6ff'];
    for (let k = 0; k < 70; k++) ball(g2, 0.09, cols[k % 6], bx - 0.9 + rnd() * 1.8, F2 + 0.3 + rnd() * 0.1, bz - 0.7 + rnd() * 1.4);
    box(g2, 1.95, 0.25, 1.55, '#ff8fb1', bx, F2, bz);
  }
  {
    const tx = TEA.x;
    const tz = TEA.z;
    cyl(g2, 0.45, 0.45, 0.05, '#ffe0ec', tx, F2 + 0.45, tz, 18);
    cyl(g2, 0.06, 0.08, 0.45, WHITE, tx, F2, tz, 8);
    cyl(g2, 0.2, 0.25, 0.02, WHITE, tx, F2, tz, 12);
    cyl(g2, 0.1, 0.12, 0.14, '#ffffff', tx, F2 + 0.5, tz, 10);
    ball(g2, 0.04, '#ff8fb1', tx, F2 + 0.66, tz);
    box(g2, 0.12, 0.03, 0.03, WHITE, tx + 0.15, F2 + 0.58, tz, 0, 0, 0.6);
    for (const a of [0.5, 2.6, 4.2]) {
      cyl(g2, 0.05, 0.04, 0.06, '#ff8fb1', tx + Math.cos(a) * 0.3, F2 + 0.5, tz + Math.sin(a) * 0.3, 8);
      cyl(g2, 0.08, 0.08, 0.01, WHITE, tx + Math.cos(a) * 0.3, F2 + 0.5, tz + Math.sin(a) * 0.3, 10);
    }
    // two little chairs with a bunny and a bear
    for (const [sd, c, guest] of [
      [-1, '#ffd34d', '#ffffff'],
      [1, '#7bc8a4', '#c98c4f'],
    ] as const) {
      const cx = tx + sd * 0.72;
      box(g2, 0.32, 0.05, 0.32, c, cx, F2 + 0.28, tz);
      box(g2, 0.05, 0.35, 0.32, c, cx + sd * 0.15, F2 + 0.33, tz);
      for (const [a, b2] of [
        [-0.12, -0.12],
        [0.12, -0.12],
        [-0.12, 0.12],
        [0.12, 0.12],
      ])
        box(g2, 0.03, 0.28, 0.03, c, cx + a, F2, tz + b2);
      ball(g2, 0.13, guest, cx, F2 + 0.45, tz);
      ball(g2, 0.1, guest, cx, F2 + 0.65, tz);
      if (guest === '#ffffff')
        for (const k of [-0.04, 0.04]) box(g2, 0.03, 0.16, 0.05, guest, cx, F2 + 0.75, tz + k);
      else for (const k of [-0.07, 0.07]) ball(g2, 0.04, guest, cx, F2 + 0.74, tz + k);
    }
  }
  // toy shelf with coloured bins along the bath wall
  {
    const sx = 6.0;
    const sz = 0.35;
    box(g2, 2.4, 1.2, 0.45, WHITE, sx, F2, sz);
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 4; c++) {
        box(g2, 0.52, 0.42, 0.04, ['#ff6b6b', '#ffd34d', '#69db7c', '#4dabf7', '#c3a6ff', '#ff8fb1'][(r * 4 + c) % 6], sx - 0.87 + c * 0.58, F2 + 0.1 + r * 0.55, sz + 0.23);
      }
    ball(g2, 0.13, '#ff6b6b', sx - 0.8, F2 + 1.33, sz);
    box(g2, 0.3, 0.2, 0.2, '#ffd34d', sx - 0.2, F2 + 1.2, sz, 0.3);
    cyl(g2, 0.1, 0.12, 0.3, '#69db7c', sx + 0.35, F2 + 1.2, sz, 8);
    ball(g2, 0.12, '#c98c4f', sx + 0.85, F2 + 1.32, sz);
    ball(g2, 0.08, '#c98c4f', sx + 0.85, F2 + 1.5, sz);
  }
  // easel with a painting, paints on a stool
  {
    const ex = 3.4;
    const ez = 6.2;
    stick(g2, ex - 0.3, F2, ez + 0.15, ex - 0.05, F2 + 1.5, ez, 0.04, WOOD);
    stick(g2, ex + 0.3, F2, ez + 0.15, ex + 0.05, F2 + 1.5, ez, 0.04, WOOD);
    stick(g2, ex, F2, ez - 0.35, ex, F2 + 1.4, ez, 0.04, WOOD);
    box(g2, 0.75, 0.04, 0.08, WOOD, ex, F2 + 0.6, ez + 0.1);
  }
  // the toy train track (an oval of sleepers and rails), with an engine and two carriages
  {
    const cx = 5.7;
    const cz = 5.95;
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      box(g2, 0.06, 0.02, 0.22, WOOD, cx + Math.cos(a) * 1.05, F2, cz + Math.sin(a) * 0.5, -Math.atan2(Math.sin(a) * 0.5, Math.cos(a) * 1.05));
    }
    for (let k = 0; k < 56; k++) {
      const a = (k / 56) * Math.PI * 2;
      for (const r of [0.92, 1.18]) box(g2, 0.12, 0.02, 0.02, '#888888', cx + Math.cos(a) * r, F2 + 0.02, cz + Math.sin(a) * r * 0.48, Math.PI / 2 - a);
    }
    const tx = cx;
    const tz = cz + 0.5;
    box(g2, 0.35, 0.16, 0.16, '#ff6b6b', tx + 0.25, F2 + 0.04, tz);
    cyl(g2, 0.06, 0.06, 0.12, '#333333', tx + 0.38, F2 + 0.2, tz, 8);
    box(g2, 0.14, 0.14, 0.16, '#ff6b6b', tx + 0.13, F2 + 0.2, tz);
    box(g2, 0.3, 0.14, 0.15, '#4dabf7', tx - 0.12, F2 + 0.04, tz);
    box(g2, 0.3, 0.14, 0.15, '#ffd34d', tx - 0.46, F2 + 0.04, tz);
  }
  // bunting along the playroom walls, and the cloud lamp
  for (const [x0, z0, x1, z1] of [
    [2.8, HD - 0.12, HW - 0.2, HD - 0.12],
    [HW - 0.12, 0.3, HW - 0.12, HD - 0.3],
  ]) {
    const n = 14;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const sag = Math.sin(((k % 7) / 6) * Math.PI) * 0.2;
      box(g2, z0 === z1 ? 0.22 : 0.02, 0.24, z0 === z1 ? 0.02 : 0.22, ['#ff6b6b', '#ffd34d', '#69db7c', '#4dabf7', '#ff8fb1'][k % 5], x, F2 + 2.4 - sag, z, 0, 0, z0 === z1 ? 0.78 : 0);
    }
  }
  cyl(g2, 0.01, 0.01, 0.4, '#555555', 6.3, F2 + 2.6, 3.5, 4);
  ball(g2, 0.3, '#ffffff', 6.3, F2 + 2.5, 3.5, 0.6, 1.3);
  ball(g2, 0.22, '#ffffff', 6.0, F2 + 2.5, 3.45, 0.7);
  ball(g2, 0.22, '#ffffff', 6.6, F2 + 2.52, 3.55, 0.7);

  // ---- paint pots (one per room): the pot is part of the furniture, the paint is coloured live
  for (const s of PAINT_SPOTS) {
    const b = s.y > 1 ? g2 : g1;
    cyl(b, 0.2, 0.18, 0.32, '#c0c7cf', s.x, s.y, s.z, 12);
    box(b, 0.04, 0.45, 0.04, WOOD_D, s.x + 0.12, s.y + 0.15, s.z, 0, 0.35);
    box(b, 0.12, 0.08, 0.04, '#eeeeee', s.x + 0.2, s.y + 0.55, s.z, 0, 0.35);
  }

  return { g1, g2, out, porchTop, roof, walls, wallDecor, wallGlass, skins };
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
    g.fillStyle = '#4fae5a';
    g.beginPath();
    g.ellipse(60, 150, 130, 48, 0, 0, 7);
    g.ellipse(210, 160, 120, 52, 0, 0, 7);
    g.fill();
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
  const mk = (w: number, h: number, d: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const t = canvasTex(w, h, d);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const mountain = mk(160, 120, (g, w, h) => {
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
  const rainbow = mk(160, 120, (g, w, h) => {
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
  const flowers = mk(120, 160, (g, w, h) => {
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
  const moon = mk(100, 130, (g, w, h) => {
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
  const unicorn = mk(140, 120, (g, w, h) => {
    g.fillStyle = '#ffe0ec';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(70, 75, 34, 22, 0, 0, 7);
    g.ellipse(100, 48, 16, 14, 0, 0, 7);
    g.fill();
    g.fillRect(48, 85, 8, 26);
    g.fillRect(84, 85, 8, 26);
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.moveTo(104, 36);
    g.lineTo(112, 12);
    g.lineTo(110, 38);
    g.fill();
    ['#ff8fb1', '#c3a6ff', '#8fb6ff'].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(88 - i * 7, 46 + i * 8, 7, 12, 0.5, 0, 7);
      g.fill();
    });
    g.fillStyle = '#333';
    g.beginPath();
    g.arc(104, 46, 2, 0, 7);
    g.fill();
  });
  const abc = mk(200, 80, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    ['#ff6b6b', '#ffd34d', '#69db7c', '#4dabf7', '#c3a6ff'].forEach((c, i) => {
      g.fillStyle = c;
      g.font = 'bold 44px sans-serif';
      g.fillText('ABCDE'[i], 10 + i * 38, 56);
    });
  });
  const drawing = mk(120, 120, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.arc(90, 25, 14, 0, 7);
    g.fill();
    g.fillStyle = '#69db7c';
    g.fillRect(0, 90, w, 30);
    g.fillStyle = '#ff8fb1';
    g.fillRect(30, 55, 40, 35);
    g.fillStyle = '#e0605e';
    g.beginPath();
    g.moveTo(25, 57);
    g.lineTo(50, 35);
    g.lineTo(75, 57);
    g.fill();
    g.fillStyle = '#4dabf7';
    g.fillRect(44, 70, 12, 20);
  });
  const sign = mk(256, 64, (g, w) => {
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
  return { mountain, rainbow, flowers, moon, unicorn, abc, drawing, sign };
}
type PicId = Exclude<keyof ReturnType<typeof paintings>, 'sign'>;
/** pictures on the inside walls: which wall (they hide with it), where, facing (ry), size */
const PICS: { pic: PicId; wall: string; x: number; z: number; y: number; ry: number; w: number; h: number; frame?: boolean }[] = [
  { pic: 'mountain', wall: 'i1L', x: -2.62, z: -5.3, y: F1 + 1.55, ry: -Math.PI / 2, w: 1.3, h: 1.0 },
  { pic: 'rainbow', wall: 'n1', x: -9.0, z: HD - 0.12, y: F1 + 1.6, ry: Math.PI, w: 1.1, h: 0.85 },
  { pic: 'flowers', wall: 'i1K', x: 2.62, z: -5.3, y: F1 + 1.55, ry: Math.PI / 2, w: 0.6, h: 0.8 },
  { pic: 'drawing', wall: 'i1K', x: 2.62, z: 3.1, y: F1 + 1.6, ry: Math.PI / 2, w: 0.7, h: 0.7 },
  { pic: 'moon', wall: 'w2', x: -HW + 0.13, z: -5.6, y: F2 + 1.5, ry: Math.PI / 2, w: 1.0, h: 1.3 },
  { pic: 'unicorn', wall: 'i2L', x: -2.62, z: -4.2, y: F2 + 1.5, ry: -Math.PI / 2, w: 1.1, h: 0.95 },
  { pic: 'abc', wall: 'i2K', x: 2.62, z: 4.3, y: F2 + 1.7, ry: Math.PI / 2, w: 1.6, h: 0.64 },
  { pic: 'drawing', wall: 'i2B', x: 8.2, z: 0.12, y: F2 + 1.6, ry: 0, w: 0.6, h: 0.6 },
];

/** rugs: textured planes on the floor (floor 1 ones always show, floor 2 ones with the upper floor) */
type RugKind = Parameters<typeof rugTex>[0];
const RUGS: { kind: RugKind; x: number; z: number; w: number; d: number; floor: 1 | 2; ry?: number }[] = [
  { kind: 'living', x: SOFA.x - 0.3, z: SOFA.z - 1.7, w: 5.2, d: 3.6, floor: 1 },
  { kind: 'mat', x: 0, z: HD - 0.6, w: 1.4, d: 0.8, floor: 1 },
  { kind: 'play', x: 0.2, z: -5.3, w: 3.2, d: 2.6, floor: 1 },
  { kind: 'stripe', x: 6.25, z: DINING.z, w: 3.6, d: 2.8, floor: 1, ry: Math.PI / 2 },
  { kind: 'runner', x: 5.75, z: -5.75, w: 0.8, d: 4.5, floor: 1, ry: Math.PI / 2 },
  { kind: 'round', x: -6.0, z: 0.2, w: 3.6, d: 3.6, floor: 2 },
  { kind: 'runner', x: -1.0, z: 0, w: 1.2, d: 10, floor: 2 },
  { kind: 'bath', x: TUB.x - 0.95, z: TUB.z, w: 0.7, d: 1.2, floor: 2 },
  { kind: 'bath', x: SHOWER.x + 0.2, z: SHOWER.z + 1.05, w: 0.8, d: 0.6, floor: 2 },
];

/** the floors of the rooms (box tops at the floor level): x0, x1, z0, z1, which texture */
type FloorKind = 'parquet' | 'hall' | 'kitchen' | 'plank' | 'plankLight' | 'plankLanding' | 'mosaic' | 'foam';
const FLOORS: { x0: number; x1: number; z0: number; z1: number; kind: FloorKind; tile: number; floor: 1 | 2 }[] = [
  { x0: -HW, x1: -2.5, z0: -HD, z1: HD, kind: 'parquet', tile: 1.5, floor: 1 },
  { x0: -2.5, x1: 2.5, z0: -HD, z1: HD, kind: 'hall', tile: 1.6, floor: 1 },
  { x0: 2.5, x1: HW, z0: -HD, z1: 0.2, kind: 'kitchen', tile: 2, floor: 1 },
  { x0: 2.5, x1: HW, z0: 0.2, z1: HD, kind: 'plank', tile: 2, floor: 1 },
  { x0: -HW, x1: -2.5, z0: -HD, z1: HD, kind: 'plankLight', tile: 2, floor: 2 },
  { x0: -2.5, x1: WELL.x0, z0: -HD, z1: HD, kind: 'plankLanding', tile: 2, floor: 2 },
  { x0: WELL.x0, x1: 2.5, z0: -HD, z1: WELL.z0, kind: 'plankLanding', tile: 2, floor: 2 },
  { x0: WELL.x0, x1: 2.5, z0: WELL.z1, z1: HD, kind: 'plankLanding', tile: 2, floor: 2 },
  { x0: 2.5, x1: HW, z0: -HD, z1: 0, kind: 'mosaic', tile: 1.2, floor: 2 },
  { x0: 2.5, x1: HW, z0: 0, z1: HD, kind: 'foam', tile: 2, floor: 2 },
];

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
  const blanket = useRef<THREE.Group>(null!);
  const fire = useRef<THREE.Group>(null!);
  const fireK = useRef(0);
  const tv = useMemo(tvPainter, []);
  const pics = useMemo(paintings, []);
  const walls = useGame((s) => s.save.home?.walls);
  const sheet = useGame((s) => s.save.home?.sheet ?? '#ff8fb1');

  const data = useMemo(() => {
    const d = build();
    const m = vcMat();
    const glass = new THREE.MeshStandardMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.4, roughness: 0.08, depthWrite: false });
    const mk = (p: Piece[]) => mergeOrNull(p);
    const tex: Record<FloorKind, THREE.Texture> = {
      parquet: parquetTex(),
      hall: hallTex(),
      kitchen: checkerTex('#ffffff', '#9fdcc0', '#d8e4dc', 4, 3),
      plank: plankTex(['#d9a86c', '#d19c5f', '#ddb07a'], 1),
      plankLight: plankTex(['#efd3ac', '#e8c79c', '#f3dcba'], 2),
      plankLanding: plankTex(['#c58e58', '#bd8550', '#cc9862'], 4),
      mosaic: mosaicTex(),
      foam: foamTex(),
    };
    const floors = FLOORS.map((f) => {
      const t = rep(tex[f.kind], (f.x1 - f.x0) / f.tile, (f.z1 - f.z0) / f.tile);
      return { ...f, mat: new THREE.MeshStandardMaterial({ map: t, roughness: f.kind === 'mosaic' || f.kind === 'kitchen' || f.kind === 'hall' ? 0.45 : 0.8 }) };
    });
    const rugTexs = new Map<RugKind, THREE.Texture>();
    const rugs = RUGS.map((r) => {
      let t = rugTexs.get(r.kind);
      if (!t) rugTexs.set(r.kind, (t = rugTex(r.kind)));
      return { ...r, mat: new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, transparent: r.kind === 'round', alphaTest: r.kind === 'round' ? 0.5 : 0 }) };
    });
    const deck = rep(deckTex(), (PORCH.x1 - PORCH.x0) / 2, (PORCH.z1 - PORCH.z0) / 2);
    return {
      mat: m,
      glass,
      floors,
      rugs,
      deck,
      g1: mk(d.g1),
      g2: mk(d.g2),
      out: mk(d.out),
      porchTop: mk(d.porchTop),
      roofBits: mk(d.roof),
      walls: d.walls.map((p, i) => ({
        solid: mk(p),
        decor: mk(d.wallDecor[i]),
        glass: mk(d.wallGlass[i]),
        skins: [...d.skins[i].entries()].map(([room, b]) => ({ room, geo: mergeColored(b) })),
      })),
      roofGeo: (() => {
        const g = new THREE.ConeGeometry(15.3, 3.8, 4, 1);
        g.rotateY(Math.PI / 4);
        g.scale(1, 1, (HD + 0.8) / (HW + 0.8));
        return g;
      })(),
    };
  }, []);

  /** one material per room, so a pot of paint recolours all its walls */
  const roomMats = useMemo(() => Object.fromEntries(ROOM_IDS.map((r) => [r, new THREE.MeshStandardMaterial({ color: DEFAULT_WALLS[r], roughness: 0.9 })])) as Record<RoomId, THREE.MeshStandardMaterial>, []);
  useEffect(() => {
    for (const r of ROOM_IDS) roomMats[r].color.set(walls?.[r] ?? DEFAULT_WALLS[r]);
  }, [walls, roomMats]);
  const sheetMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8fb1', roughness: 0.9, map: quiltTex(), side: THREE.DoubleSide }), []);
  // the bathroom mirror really reflects (only while she stands at it brushing her teeth)
  const mirror = useMemo(() => {
    const m = new Reflector(new THREE.PlaneGeometry(0.9, 0.82), { textureWidth: 512, textureHeight: 512, color: 0xdfe9ee });
    m.visible = false;
    return m;
  }, []);
  useEffect(() => () => mirror.dispose(), [mirror]);
  const tap = useRef<THREE.Mesh>(null!);
  const quilt = useMemo(() => {
    const geo = quiltGeo(1.17, 1.03, -0.98, 0.3);
    const fold = new RoundedBoxGeometry(2.4, 0.06, 0.34, 3, 0.028);
    const foldMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
    return { geo, fold, foldMat };
  }, []);
  useEffect(() => void sheetMat.color.set(sheet), [sheet, sheetMat]);
  const paintMats = useMemo(() => PAINT_SPOTS.map(() => new THREE.MeshStandardMaterial({ roughness: 0.5 })), []);
  useEffect(() => PAINT_SPOTS.forEach((s, i) => paintMats[i].color.set(walls?.[s.room] ?? DEFAULT_WALLS[s.room])), [walls, paintMats]);
  const offMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#101020' }), []);
  const onMat = useMemo(() => new THREE.MeshBasicMaterial({ map: tv.tex }), [tv]);
  const dropMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.75 }), []);
  const dropGeo = useMemo(() => new THREE.CylinderGeometry(0.012, 0.012, 0.16, 4), []);
  const dropPos = useMemo(() => Array.from({ length: 36 }, (_, i) => [SHOWER.x - 0.03 + Math.sin(i * 2.3) * 0.16, Math.random() * 2, SHOWER.z + Math.cos(i * 1.7) * 0.16] as [number, number, number]), []);
  const fireMats = useMemo(() => ['#ff9f2e', '#ffd34d'].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9 })), []);

  const paintDisc = (i: number) => (
    <mesh key={`paint-${i}`} position={[PAINT_SPOTS[i].x, PAINT_SPOTS[i].y + 0.31, PAINT_SPOTS[i].z]} rotation-x={-Math.PI / 2} material={paintMats[i]}>
      <circleGeometry args={[0.18, 14]} />
    </mesh>
  );

  const st = useRef({ tvT: 0, tvDraw: 0, doorA: 0, wasIn: false });
  useFrame(({ camera, clock }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const near = Math.hypot(camera.position.x - HOME.x, camera.position.z - HOME.z) < 150;
    root.current.visible = near;
    if (!near) return;
    const s = st.current;
    const lp = toLocal(player.position.x, player.position.z);
    const ly = player.position.y - HOME_Y;
    const inside = insideHouse(lp.x, lp.z) && ly > -0.5 && ly < 7;
    const floor = ly > F2 - 0.6 ? 2 : 1;
    // the camera looks down on her like a doll's house while she is indoors
    if (inside) cameraState.indoor = house.act === 'brush' || house.act === 'comb' ? { pitch: 0.26, dist: 3.4 } : { pitch: 0.64, dist: 7.2 };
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
      g.visible = !(inside && floor === 1 && w.floor === 2);
      let cut = false;
      if (inside) {
        const onFloor = w.floor === floor;
        if (w.out) {
          // a shell wall the camera is outside of
          const off = w.out === 'n' ? cl.z - HD : w.out === 's' ? -HD - cl.z : w.out === 'e' ? cl.x - HW : -HW - cl.x;
          cut = off > -0.3 && (onFloor || floor === 2);
        } else if (onFloor) cut = crosses(cl.x, cl.z, lp.x, lp.z, w.x0, w.z0, w.x1, w.z1);
      }
      const want = cut ? 0.06 : 1;
      const cur = g.scale.y;
      const next = cur + (want - cur) * Math.min(1, dt * 12);
      g.scale.y = Math.abs(next - want) < 0.005 ? want : next;
      g.position.y = w.y * (1 - g.scale.y);
      // the window glass, curtains, pictures and outside trims of a lowered wall are hidden
      for (const c of g.children) if (c.userData.extra) c.visible = g.scale.y > 0.9;
    });
    // the front door swings open as she comes near (and shuts behind her)
    const dd = Math.hypot(lp.x - (DOOR.x0 + DOOR.x1) / 2, lp.z - DOOR.z);
    const want = dd < 2.8 && ly < 1.5 ? 1 : 0;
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
    // the fire flickers
    const t = clock.elapsedTime;
    // (it grows up from the logs when lit and dies down when put out)
    fireK.current += ((house.fire ? 1 : 0) - fireK.current) * Math.min(1, dt * (house.fire ? 1.6 : 2.5));
    const fk = fireK.current;
    fire.current.visible = fk > 0.02;
    fire.current.children.forEach((c, i) => {
      if ((c as THREE.PointLight).isPointLight) {
        (c as THREE.PointLight).intensity = 1.6 * fk * (1 + Math.sin(t * 11 + i) * 0.12);
        return;
      }
      c.scale.y = fk * (1 + Math.sin(t * (7 + i * 2.3) + i) * 0.18 + Math.sin(t * 13.1 + i * 3) * 0.08);
      c.scale.x = c.scale.z = (0.4 + fk * 0.6) * (1 + Math.sin(t * 5.3 + i) * 0.06);
    });
    // the shower runs
    drops.current.visible = house.shower;
    if (house.shower)
      for (const d of drops.current.children) {
        d.position.y -= dt * 4.5;
        if (d.position.y < F2 + 0.05) d.position.y = F2 + 2.0;
      }
    // tucked in: the blanket comes up over her while she sleeps
    mirror.visible = house.act === 'brush' || house.act === 'comb';
    // the tap runs to wet the brush, and again to fill the cup and rinse after spitting
    const bc = house.t % BRUSH_CYCLE;
    tap.current.visible = house.act === 'brush' && (bc < 1.2 || (bc > 5.6 && bc < 6.5) || (bc > 9.1 && bc < 9.9));
    blanket.current.position.y = F2 + 0.575 + (house.act === 'bed' ? 0.2 : 0);
  });

  return (
    <group ref={root} name="anet-house" position={[HOME.x, HOME_Y, HOME.z]} rotation-y={HOME.rot}>
      {/* always-there: foundation, porch deck, garden, fence */}
      {data.out && <mesh geometry={data.out} material={data.mat} castShadow receiveShadow />}
      <mesh position={[(PORCH.x0 + PORCH.x1) / 2, PORCH.top - 0.16, (PORCH.z0 + PORCH.z1) / 2]} receiveShadow>
        <boxGeometry args={[PORCH.x1 - PORCH.x0, 0.32, PORCH.z1 - PORCH.z0 + 0.1]} />
        <meshStandardMaterial map={data.deck} roughness={0.8} />
      </mesh>
      {/* the porch roof (lifted off with the house's roof while she is indoors) */}
      <group ref={(g) => void (grp.current.porch = g!)}>
        <mesh position={[(PORCH.x0 + PORCH.x1) / 2, 2.85, (PORCH.z0 + PORCH.z1) / 2 + 0.15]} rotation-x={0.16} castShadow>
          <boxGeometry args={[PORCH.x1 - PORCH.x0 + 0.7, 0.14, PORCH.z1 - PORCH.z0 + 0.8]} />
          <meshStandardMaterial color="#e0605e" roughness={0.7} />
        </mesh>
        {data.porchTop && <mesh geometry={data.porchTop} material={data.mat} castShadow />}
        <mesh position={[0, 3.25, HD + 0.2]}>
          <planeGeometry args={[2.2, 0.55]} />
          <meshBasicMaterial map={pics.sign} />
        </mesh>
      </group>

      {/* floor 1: floors, rugs and furniture, the TV, the fire */}
      {data.floors
        .filter((f) => f.floor === 1)
        .map((f, i) => (
          <mesh key={i} position={[(f.x0 + f.x1) / 2, F1 / 2, (f.z0 + f.z1) / 2]} material={f.mat} receiveShadow>
            <boxGeometry args={[f.x1 - f.x0, F1, f.z1 - f.z0]} />
          </mesh>
        ))}
      {data.rugs
        .filter((r) => r.floor === 1)
        .map((r, i) => (
          <mesh key={i} position={[r.x, F1 + 0.006 + i * 0.001, r.z]} rotation={[-Math.PI / 2, 0, r.ry ?? 0]} material={r.mat} receiveShadow>
            <planeGeometry args={[r.w, r.d]} />
          </mesh>
        ))}
      {data.g1 && <mesh geometry={data.g1} material={data.mat} castShadow receiveShadow />}
      <mesh ref={tvScreen} position={[TV.x, F1 + 1.875, -HD + 0.205]}>
        <planeGeometry args={[2.85, 1.6]} />
      </mesh>
      <group ref={fire} position={[FIREPLACE.x + 0.2, F1 + 0.22, FIREPLACE.z]}>
        {[-0.22, 0, 0.22, -0.1, 0.12].map((dz, i) => (
          <mesh key={i} position={[i > 2 ? 0.06 : 0, i > 2 ? 0.14 : 0.2, dz]} material={fireMats[i === 1 || i > 2 ? 1 : 0]}>
            <coneGeometry args={[i > 2 ? 0.07 : 0.14 - (i === 1 ? 0.03 : 0), i > 2 ? 0.28 : 0.45 - (i === 1 ? 0.12 : 0), 6]} />
          </mesh>
        ))}
        <pointLight color="#ffb35c" intensity={1.2} distance={5} decay={2} position={[0.4, 0.4, 0]} />
      </group>

      {/* the front door, hinged on its left side, swinging inward */}
      <group ref={door} position={[DOOR.x0, F1, DOOR.z - 0.02]}>
        <mesh position={[(DOOR.x1 - DOOR.x0) / 2, 1.15, 0]} castShadow>
          <boxGeometry args={[DOOR.x1 - DOOR.x0 - 0.04, 2.3, 0.08]} />
          <meshStandardMaterial color="#e46a8c" roughness={0.6} />
        </mesh>
        {[0.5, 1.4].map((y) => (
          <mesh key={y} position={[(DOOR.x1 - DOOR.x0) / 2, y, 0.045]}>
            <boxGeometry args={[DOOR.x1 - DOOR.x0 - 0.4, 0.6, 0.02]} />
            <meshStandardMaterial color="#d6587c" roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[DOOR.x1 - DOOR.x0 - 0.2, 1.05, 0.07]}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshStandardMaterial color="#ffd34d" metalness={0.4} roughness={0.3} />
        </mesh>
        <mesh position={[(DOOR.x1 - DOOR.x0) / 2, 1.95, 0.06]}>
          <circleGeometry args={[0.2, 20]} />
          <meshStandardMaterial color="#bfe3ff" roughness={0.1} />
        </mesh>
      </group>

      {/* the walls (each can drop to a ledge), their skins, window glass, trims, curtains, pictures */}
      {WALLS.map((w, i) => {
        const p = data.walls[i];
        return (
          <group key={i} ref={(g) => void (wallRefs.current[i] = g)}>
            {p.solid && <mesh geometry={p.solid} material={data.mat} castShadow receiveShadow />}
            {p.skins.map((s) => (
              <mesh key={s.room} geometry={s.geo} material={roomMats[s.room]} receiveShadow />
            ))}
            {p.decor && <mesh geometry={p.decor} material={data.mat} castShadow userData={{ extra: true }} />}
            {p.glass && <mesh geometry={p.glass} material={data.glass} userData={{ extra: true }} />}
            {PICS.filter((q) => q.wall === w.id).map((q, k) => (
              <group key={k} position={[q.x, q.y, q.z]} rotation-y={q.ry} userData={{ extra: true }}>
                <mesh position={[0, 0, -0.02]}>
                  <boxGeometry args={[q.w + 0.12, q.h + 0.12, 0.04]} />
                  <meshStandardMaterial color={TRIM} />
                </mesh>
                <mesh position={[0, 0, 0.002]}>
                  <planeGeometry args={[q.w, q.h]} />
                  <meshStandardMaterial map={pics[q.pic]} roughness={0.7} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {/* floor 2: floors, rugs, furniture, the bed's blanket, shower water, and the roof above */}
      <group ref={(g) => void (grp.current.g2 = g!)}>
        {data.floors
          .filter((f) => f.floor === 2)
          .map((f, i) => (
            <mesh key={i} position={[(f.x0 + f.x1) / 2, F2 - 0.1, (f.z0 + f.z1) / 2]} material={f.mat} receiveShadow>
              <boxGeometry args={[f.x1 - f.x0, 0.2, f.z1 - f.z0]} />
            </mesh>
          ))}
        {data.rugs
          .filter((r) => r.floor === 2)
          .map((r, i) => (
            <mesh key={i} position={[r.x, F2 + 0.006 + i * 0.001, r.z]} rotation={[-Math.PI / 2, 0, r.ry ?? 0]} material={r.mat} receiveShadow>
              <planeGeometry args={[r.w, r.d]} />
            </mesh>
          ))}
        {data.g2 && <mesh geometry={data.g2} material={data.mat} castShadow receiveShadow />}
        {PAINT_SPOTS.map((s, i) => (s.y > 1 ? paintDisc(i) : null))}
        <group ref={blanket} position={[BED.x, F2 + 0.575, BED.z + 0.47]}>
          <mesh geometry={quilt.geo} material={sheetMat} castShadow receiveShadow />
          {/* the white sheet folded back over the top of the quilt */}
          <mesh geometry={quilt.fold} material={quilt.foldMat} position={[0, 0.02, -0.86]} rotation={[0.04, 0, 0]} castShadow />
        </group>
        {/* the easel's painting */}
        <mesh position={[3.4, F2 + 1.0, 6.14]} rotation={[0.12, Math.PI, 0]}>
          <planeGeometry args={[0.7, 0.6]} />
          <meshStandardMaterial map={pics.drawing} roughness={0.7} side={THREE.DoubleSide} />
        </mesh>
        {/* the bathroom mirror (a live reflection while brushing) and the running tap */}
        <primitive object={mirror} position={[VANITY.x, F2 + 1.655, -HD + 0.162]} />
        <mesh ref={tap} position={[VANITY.x, F2 + 1.08, VANITY.z - 0.04]} visible={false}>
          <cylinderGeometry args={[0.012, 0.016, 0.07, 8]} />
          <meshStandardMaterial color="#bfe8ff" transparent opacity={0.7} roughness={0.05} />
        </mesh>
        {/* the shower's glass walls */}
        <mesh position={[SHOWER.x - 0.3, F2 + 1.1, SHOWER.z + 0.62]} material={data.glass}>
          <boxGeometry args={[0.7, 2.2, 0.03]} />
        </mesh>
        <mesh position={[SHOWER.x + 0.62, F2 + 1.1, SHOWER.z]} material={data.glass}>
          <boxGeometry args={[0.03, 2.2, 1.2]} />
        </mesh>
        {/* bath water */}
        <mesh position={[TUB.x, F2 + 0.52, TUB.z]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.8, 1.69]} />
          <meshStandardMaterial color="#7cc8f2" transparent opacity={0.8} roughness={0.05} />
        </mesh>
        <group ref={drops} visible={false}>
          {dropPos.map((p, i) => (
            <mesh key={i} geometry={dropGeo} material={dropMat} position={[p[0], F2 + p[1], p[2]]} />
          ))}
        </group>
        {/* roof */}
        <group ref={(g) => void (grp.current.roof = g!)}>
          <mesh geometry={data.roofGeo} position={[0, F2 + WALL_H + 1.9, 0]} castShadow>
            <meshStandardMaterial color="#e0605e" roughness={0.7} flatShading />
          </mesh>
          {data.roofBits && <mesh geometry={data.roofBits} material={data.mat} castShadow />}
        </group>
      </group>

      {/* the paint in each pot shows the room's colour */}
      {PAINT_SPOTS.map((s, i) => (s.y > 1 ? null : paintDisc(i)))}
    </group>
  );
}

/** the house's furniture boxes, for a debug overlay (?housebox) */
export const HOUSE_DEBUG = { FURNITURE };
