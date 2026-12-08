/**
 * Kiki's garage: things Anet can buy with golden acorns to make the jeep her own.
 * The first item of each slot is what the jeep comes with (free).
 */
export type JeepSlot = 'paint' | 'deco' | 'horn' | 'flag';
export interface JeepPart {
  id: string;
  slot: JeepSlot;
  price: number;
  /** paint colour, or the main colour of the item's picture */
  color: string;
  /** a little picture for the panel */
  icon?: string;
}

export const JEEP_SLOTS: JeepSlot[] = ['paint', 'deco', 'horn', 'flag'];

export const JEEP_PARTS: JeepPart[] = [
  { id: 'paint-yellow', slot: 'paint', price: 0, color: '#ffc23d' },
  { id: 'paint-red', slot: 'paint', price: 4, color: '#ff5a5a' },
  { id: 'paint-blue', slot: 'paint', price: 4, color: '#4aa8ff' },
  { id: 'paint-pink', slot: 'paint', price: 4, color: '#ff8fc8' },
  { id: 'paint-mint', slot: 'paint', price: 4, color: '#4fd1a5' },
  { id: 'paint-purple', slot: 'paint', price: 4, color: '#a77bff' },

  { id: 'deco-flower', slot: 'deco', price: 0, color: '#ff7fb0', icon: '🌸' },
  { id: 'deco-star', slot: 'deco', price: 3, color: '#ffd23f', icon: '⭐' },
  { id: 'deco-heart', slot: 'deco', price: 3, color: '#ff5a8a', icon: '💖' },
  { id: 'deco-paw', slot: 'deco', price: 3, color: '#8a5a3a', icon: '🐾' },
  { id: 'deco-rainbow', slot: 'deco', price: 3, color: '#4aa8ff', icon: '🌈' },

  { id: 'horn-tin', slot: 'horn', price: 0, color: '#ffd23f', icon: '📯' },
  { id: 'horn-duck', slot: 'horn', price: 3, color: '#ffd23f', icon: '🦆' },
  { id: 'horn-tune', slot: 'horn', price: 3, color: '#c58bff', icon: '🎵' },
  { id: 'horn-moo', slot: 'horn', price: 3, color: '#ffffff', icon: '🐮' },

  { id: 'flag-pink', slot: 'flag', price: 0, color: '#ff7fb0' },
  { id: 'flag-star', slot: 'flag', price: 3, color: '#ffd23f' },
  { id: 'flag-rainbow', slot: 'flag', price: 3, color: '#ff5a5a' },
  { id: 'flag-checker', slot: 'flag', price: 3, color: '#2b2b33' },
  { id: 'flag-blue', slot: 'flag', price: 3, color: '#4aa8ff' },
];

export const DEFAULT_JEEP = { paint: 'paint-yellow', deco: 'deco-flower', horn: 'horn-tin', flag: 'flag-pink' } as const;
export type JeepStyle = Record<JeepSlot, string> & { owned: string[] };

export function partById(id: string) {
  return JEEP_PARTS.find((p) => p.id === id);
}
