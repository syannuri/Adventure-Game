/** Ribbons (pita) and hair clips (jepit) Anet picks at her bathroom mirror. Free, worn everywhere. */
export interface HairBow {
  id: string;
  /** the loops, and the tails / knot */
  color: string;
  tail: string;
  /** white polka dots on the loops */
  dots?: boolean;
}
export interface HairClip {
  id: string;
  kind: 'star' | 'heart' | 'flower' | 'butterfly' | 'strawberry';
  color: string;
  icon: string;
}

export const HAIR_BOWS: HairBow[] = [
  { id: 'pita-pink', color: '#ff6fae', tail: '#e2508f' },
  { id: 'pita-red', color: '#ff4d5e', tail: '#d8323f' },
  { id: 'pita-blue', color: '#5aa9ff', tail: '#3b86dc' },
  { id: 'pita-yellow', color: '#ffd23f', tail: '#f0b400' },
  { id: 'pita-purple', color: '#b78cff', tail: '#946be6' },
  { id: 'pita-polka', color: '#ff8fbf', tail: '#ff6fae', dots: true },
];
export const HAIR_CLIPS: HairClip[] = [
  { id: 'jepit-star', kind: 'star', color: '#ffd23f', icon: '⭐' },
  { id: 'jepit-heart', kind: 'heart', color: '#ff4f7b', icon: '❤️' },
  { id: 'jepit-flower', kind: 'flower', color: '#ffffff', icon: '🌼' },
  { id: 'jepit-butterfly', kind: 'butterfly', color: '#7cc8f2', icon: '🦋' },
  { id: 'jepit-strawberry', kind: 'strawberry', color: '#ff4d5e', icon: '🍓' },
];
export const hairBow = (id: string | undefined) => HAIR_BOWS.find((b) => b.id === id);
export const hairClip = (id: string | undefined) => HAIR_CLIPS.find((c) => c.id === id);
