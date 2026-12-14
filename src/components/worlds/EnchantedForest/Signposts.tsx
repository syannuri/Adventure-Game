/**
 * Signposts at the forks of the forest paths: a wooden post with a stack of colourful arrow boards,
 * each pointing down the way to a place (its icon and name), readable from both sides.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { SIGNPOSTS, terrainHeight, type PlaceId, type Signpost } from './layout';
import { PLACE_TEXT, placeName } from './places';

const CW = 512;
const LINE1 = 84;
const LINE2 = 56;
/** an arrow-shaped board drawn on a canvas: the tip on the right (or the left, for the back) */
function arrowTexture(lines: string[], color: string, tipRight: boolean) {
  const h = lines.length > 1 ? LINE1 + LINE2 + 24 : LINE1 + 24;
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = h;
  const g = c.getContext('2d')!;
  const tip = h * 0.5;
  const pad = 6;
  g.save();
  if (!tipRight) {
    g.translate(CW, 0);
    g.scale(-1, 1);
  }
  g.beginPath();
  g.moveTo(pad, pad);
  g.lineTo(CW - tip, pad);
  g.lineTo(CW - pad, h / 2);
  g.lineTo(CW - tip, h - pad);
  g.lineTo(pad, h - pad);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  // wood grain lines and a dark rim
  g.clip();
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 3;
  for (let y = 18; y < h; y += 22) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(CW, y + 4);
    g.stroke();
  }
  g.restore();
  g.save();
  if (!tipRight) {
    g.translate(CW, 0);
    g.scale(-1, 1);
  }
  g.beginPath();
  g.moveTo(pad, pad);
  g.lineTo(CW - tip, pad);
  g.lineTo(CW - pad, h / 2);
  g.lineTo(CW - tip, h - pad);
  g.lineTo(pad, h - pad);
  g.closePath();
  g.strokeStyle = '#4a2f18';
  g.lineWidth = 8;
  g.stroke();
  g.restore();
  // a nail where it is fixed to the post
  g.fillStyle = '#4a2f18';
  g.beginPath();
  g.arc(tipRight ? 26 : CW - 26, h / 2, 7, 0, Math.PI * 2);
  g.fill();
  // the text, centred in the board's straight part
  const x0 = tipRight ? 44 : tip + 6;
  const x1 = tipRight ? CW - tip - 6 : CW - 44;
  const cx = (x0 + x1) / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  lines.forEach((l, i) => {
    let size = i === 0 ? 60 : 38;
    do g.font = `900 ${size}px "Baloo 2", sans-serif`;
    while (g.measureText(l).width > x1 - x0 && --size > 12);
    const y = i === 0 ? 12 + LINE1 / 2 + 4 : 12 + LINE1 + LINE2 / 2 - 2;
    g.strokeStyle = 'rgba(40,24,10,0.85)';
    g.lineWidth = i === 0 ? 10 : 7;
    g.strokeText(l, cx, y);
    g.fillStyle = '#fffaf0';
    g.fillText(l, cx, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { t, aspect: h / CW };
}

const BOARD_W = 1.75;
const POST = new THREE.MeshStandardMaterial({ color: '#7a5232', roughness: 0.9 });
const CAP = new THREE.MeshStandardMaterial({ color: '#4f9e45', roughness: 0.8 });
const STONE = new THREE.MeshStandardMaterial({ color: '#a8a296', roughness: 0.95 });

function Board({ to, y, angle }: { to: PlaceId[]; y: number; angle: number }) {
  const lang = useGame((s) => s.save.settings.language);
  const { front, back, h } = useMemo(() => {
    const lines = [`${PLACE_TEXT[to[0]].icon} ${placeName(to[0])}`];
    if (to.length > 1) lines.push(to.slice(1).map((p) => `${PLACE_TEXT[p].icon} ${placeName(p)}`).join('  ·  '));
    const color = PLACE_TEXT[to[0]].color;
    const f = arrowTexture(lines, color, true);
    const b = arrowTexture(lines, color, false);
    const mat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.85 });
    return { front: mat(f.t), back: mat(b.t), h: BOARD_W * f.aspect };
  }, [to.join(','), lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position-y={y} rotation-y={angle}>
      <mesh position={[0.08 + BOARD_W / 2, 0, 0.022]} material={front} castShadow>
        <planeGeometry args={[BOARD_W, h]} />
      </mesh>
      <mesh position={[0.08 + BOARD_W / 2, 0, -0.022]} rotation-y={Math.PI} material={back}>
        <planeGeometry args={[BOARD_W, h]} />
      </mesh>
    </group>
  );
}

/** the height of each board (two lines of text make a taller board) */
const boardH = (n: number) => BOARD_W * ((n > 1 ? LINE1 + LINE2 + 24 : LINE1 + 24) / CW);

function Post({ s, i }: { s: Signpost; i: number }) {
  const boards = useMemo(() => {
    let y = 0;
    return s.arrows.map((a) => {
      const h = boardH(a.to.length);
      const top = y;
      y += h + 0.06;
      // three.js: turning by φ about y takes +x to (cos φ, -sin φ)
      return { ...a, y: -top - h / 2, angle: Math.atan2(-(a.az - s.z), a.ax - s.x) };
    });
  }, [s]);
  const stack = -boards[boards.length - 1].y + boardH(boards[boards.length - 1].to.length) / 2;
  const top = Math.max(2.5, stack + 1.05);
  return (
    <group position={[s.x, terrainHeight(s.x, s.z), s.z]} name={`signpost-${i}`}>
      <mesh position-y={top / 2} material={POST} castShadow>
        <cylinderGeometry args={[0.075, 0.1, top, 8]} />
      </mesh>
      {/* a leafy cap on top, and a ring of stones round the foot */}
      <mesh position-y={top + 0.08} material={CAP} castShadow>
        <coneGeometry args={[0.2, 0.3, 7]} />
      </mesh>
      {Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * Math.PI * 2 + i;
        return (
          <mesh key={k} position={[Math.cos(a) * 0.24, 0.04, Math.sin(a) * 0.24]} scale={[0.11, 0.07, 0.09]} material={STONE}>
            <dodecahedronGeometry args={[1, 0]} />
          </mesh>
        );
      })}
      <group position-y={top - 0.12}>
        {boards.map((b, k) => (
          <Board key={k} to={b.to} y={b.y} angle={b.angle} />
        ))}
      </group>
    </group>
  );
}

export function Signposts() {
  return (
    <>
      {SIGNPOSTS.map((s, i) => (
        <Post key={i} s={s} i={i} />
      ))}
    </>
  );
}
