import type { Object3D } from 'three';

/**
 * Anchors in the player's own hands (set by the HD model), so props can be held for real: the reins
 * run to these points and the fishing rod sits in the right fist. Null while the HD model isn't
 * loaded; check `handsActive()` (false when another hero is played and Anet's body is hidden).
 */
export const heroHands: { L: Object3D | null; R: Object3D | null } = { L: null, R: null };

export function handsActive() {
  if (!heroHands.L || !heroHands.R) return false;
  for (let o: Object3D | null = heroHands.R; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** what the hands are doing while fishing (read by the 'fish' pose): 0..1 each */
export const heroHold = { cast: 0, reel: 0, pull: 0, show: 0 };

if (typeof window !== 'undefined') (window as unknown as { __anettHands: unknown }).__anettHands = { heroHands, heroHold };
