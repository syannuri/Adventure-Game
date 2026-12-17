/** What is going on in Anet's house right now (shared by the house, its activities and the camera). */
export const house = {
  /** the TV is on */
  tv: false,
  /** the shower is running */
  shower: false,
  /** what Anet is doing: the seat / spot id kind she is using, or null */
  act: null as null | 'sofa' | 'dining' | 'desk' | 'bench' | 'bed' | 'shower' | 'tub' | 'brush' | 'comb' | 'piano' | 'stool' | 'fireside',
  /** the fire in the living-room fireplace is lit */
  fire: false,
  /** seconds since she started */
  t: 0,
  /** the mirror panel asked her to step down (its Done button) */
  wantUp: false,
};
