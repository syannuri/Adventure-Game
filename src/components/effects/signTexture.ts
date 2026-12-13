/** A wooden (or candy) sign board drawn on a canvas: a big first line and an optional smaller second line. */
import * as THREE from 'three';

export function signTexture(lines: string[], bg = '#7a4a2a', fg = '#fff4d6') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 6;
  for (let y = 40; y < 256; y += 64) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    // shrink the text until it fits the board
    let size = i === 0 ? 76 : 44;
    do g.font = `bold ${size}px sans-serif`;
    while (g.measureText(l).width > 470 && --size > 12);
    g.fillText(l, 256, lines.length === 1 ? 128 : 88 + i * 92);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
