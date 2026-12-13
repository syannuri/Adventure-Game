/** Fish in Fern Lake and bugs in the Butterfly Meadow (Taman Rimba). Names live in i18n (wild.fish / wild.bugs). */
export interface FishKind {
  id: string;
  emoji: string;
  /** body, fin and spot colours for the little 3D fish shown after a catch */
  body: string;
  fin: string;
  spots?: string;
  /** how often it bites (relative) and its size range in cm */
  weight: number;
  cm: [number, number];
  glow?: boolean;
}
export const FISH: FishKind[] = [
  { id: 'leaf', emoji: '🐟', body: '#7bcf5a', fin: '#4f9e45', weight: 30, cm: [12, 22] },
  { id: 'moss', emoji: '🐟', body: '#5f8f4a', fin: '#a3c46a', spots: '#3f6a35', weight: 26, cm: [18, 34] },
  { id: 'acorn', emoji: '🦀', body: '#c77a3a', fin: '#8a5232', weight: 14, cm: [8, 14] },
  { id: 'mushroom', emoji: '🐠', body: '#ef5a5a', fin: '#fff4e0', spots: '#ffffff', weight: 12, cm: [15, 26] },
  { id: 'rainbow', emoji: '🐠', body: '#4aa8ff', fin: '#ff8fb3', spots: '#ffd23f', weight: 9, cm: [20, 38] },
  { id: 'blossom', emoji: '🐡', body: '#ffb3d1', fin: '#ff6f91', weight: 5, cm: [22, 40] },
  { id: 'moon', emoji: '🐟', body: '#d9e2ff', fin: '#9b6bff', weight: 3, cm: [30, 52] },
  { id: 'firefly', emoji: '✨', body: '#ffe27a', fin: '#b6ff6a', spots: '#fffbe0', weight: 1.4, cm: [10, 18], glow: true },
];

export interface BugKind {
  id: string;
  emoji: string;
  kind: 'butterfly' | 'beetle' | 'dragonfly';
  wing: string;
  body: string;
  weight: number;
  /** how fast it flies (m/s) */
  speed: number;
}
export const BUGS: BugKind[] = [
  { id: 'blue', emoji: '🦋', kind: 'butterfly', wing: '#4aa8ff', body: '#2a2a40', weight: 30, speed: 1.2 },
  { id: 'orange', emoji: '🦋', kind: 'butterfly', wing: '#ff9f43', body: '#3a2a20', weight: 26, speed: 1.3 },
  { id: 'ladybug', emoji: '🐞', kind: 'beetle', wing: '#e8343c', body: '#1d1d24', weight: 20, speed: 0.8 },
  { id: 'dragonfly', emoji: '🪰', kind: 'dragonfly', wing: '#bff4ff', body: '#2fbf8f', weight: 14, speed: 2.0 },
  { id: 'rhino', emoji: '🪲', kind: 'beetle', wing: '#5a3a8a', body: '#2a1c30', weight: 8, speed: 0.7 },
  { id: 'moonwing', emoji: '🦋', kind: 'butterfly', wing: '#c9f0b0', body: '#2a3a2a', weight: 3, speed: 1.5 },
];

export function pickWeighted<T extends { weight: number }>(list: T[], boost: (t: T) => number = () => 1): T {
  const total = list.reduce((s, x) => s + x.weight * boost(x), 0);
  let r = Math.random() * total;
  for (const x of list) {
    r -= x.weight * boost(x);
    if (r <= 0) return x;
  }
  return list[0];
}
