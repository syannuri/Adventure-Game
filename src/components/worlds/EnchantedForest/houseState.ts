/** What is going on in Anet's house right now (shared by the house, its activities and the camera). */
export const house = {
  /** the TV is on */
  tv: false,
  /** the shower is running */
  shower: false,
  /** what Anet is doing: the seat / spot id kind she is using, or null */
  act: null as null | 'sofa' | 'dining' | 'desk' | 'bench' | 'bed' | 'shower' | 'tub' | 'brush' | 'comb' | 'piano' | 'stool' | 'fireside' | 'marsh' | 'cook',
  /** the fire in the living-room fireplace is lit */
  fire: false,
  /** seconds since she started */
  t: 0,
  /** the mirror panel asked her to step down (its Done button) */
  wantUp: false,
  /** the piano: how it is played (the panel picks), the key lit now (for the panel), and notes the
   *  panel played that the 3D side has not shown yet */
  piano: { song: 0, mode: 'listen' as 'listen' | 'follow' | 'free', lit: null as number | null, litAt: 0, queue: [] as number[], hits: 0, hitAt: -9, step: 0 },
  /** the marshmallow on a stick at the hearth: 0 (white) .. 1 (golden) */
  toast: 0,
  /** the pancake on the hob: stage, how cooked each side is (0..1), when it was flipped, and how
   *  many are stacked on the plate */
  cook: { stage: 'empty' as 'empty' | 'side1' | 'flip' | 'side2', k1: 0, k2: 0, flipAt: 0, stack: 0 },
};
