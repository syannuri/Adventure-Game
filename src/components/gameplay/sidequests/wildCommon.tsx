/** Little helpers shared by the Taman Rimba games (fishing, bug catching, the Root Run). */
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { player } from '../../../systems/playerState';

export function toast(title: string, text: string, icon: string, ms = 2400) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

/** is the game frozen (paused, talking, menus)? */
export function frozen() {
  const g = useGame.getState();
  return g.paused || !!g.dialogue || g.screen !== 'playing';
}

/** Anet's forward and right directions on the ground */
export function heroAxes() {
  const f = player.facing;
  return { fx: Math.sin(f), fz: Math.cos(f), rx: -Math.cos(f), rz: Math.sin(f) };
}

/** a canvas sprite texture with one big emoji / symbol */
export function emojiTexture(text: string, color = '#ffffff', bg: string | null = null) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  if (bg) {
    g.fillStyle = bg;
    g.beginPath();
    g.arc(64, 64, 58, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = color;
  g.font = 'bold 90px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
