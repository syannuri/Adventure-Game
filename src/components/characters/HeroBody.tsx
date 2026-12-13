/**
 * The non-Anet hero the player can pick (and friends can show up as): Greg, the fuzzy purple monster.
 * Anet herself is the HD rig driven by AnettAnimator; Greg takes the BodyMotion feed.
 */
import type { BodyMotion } from './bodyMotion';
import { KusutBody } from './npc/KusutBody';
import type { Look } from '../../systems/net/session';

/** sizes the shared pieces need: name tag / emote bubble / champion crown heights, crown drop when seated, shadow */
export const HERO_DIMS: Record<Look, { tag: number; bubble: number; crown: number; seatDrop: number; blob: [number, number] }> = {
  anet: { tag: 2.02, bubble: 2.62, crown: 1.47, seatDrop: 0.1, blob: [0.62, 0.5] },
  kusut: { tag: 1.5, bubble: 1.95, crown: 1.08, seatDrop: -0.45, blob: [0.95, 0.75] },
};

export function HeroBody({ motion, eq }: { look: Exclude<Look, 'anet'>; motion: () => BodyMotion; eq?: Record<string, string> }) {
  return <KusutBody motion={motion} eq={eq} />;
}
