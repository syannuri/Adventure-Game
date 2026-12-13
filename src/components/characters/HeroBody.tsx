/**
 * The non-Anet heroes the player can pick (and friends can show up as): the leafy monster and Si Kusut.
 * Anet herself is the HD rig driven by AnettAnimator; these two take the same BodyMotion feed.
 */
import { MonsterBody, type BodyMotion } from './Monster/Monster';
import { KusutBody } from './npc/KusutBody';
import type { Look } from '../../systems/net/session';

/** sizes the shared pieces need: name tag / emote bubble / champion crown heights, crown drop when seated, shadow */
export const HERO_DIMS: Record<Look, { tag: number; bubble: number; crown: number; seatDrop: number; blob: [number, number] }> = {
  anet: { tag: 2.02, bubble: 2.62, crown: 1.47, seatDrop: 0.1, blob: [0.62, 0.5] },
  monster: { tag: 1.66, bubble: 2.1, crown: 1.26, seatDrop: -0.3, blob: [0.85, 0.6] },
  kusut: { tag: 1.5, bubble: 1.95, crown: 1.08, seatDrop: -0.45, blob: [0.95, 0.75] },
};

export function HeroBody({ look, motion, eq }: { look: Exclude<Look, 'anet'>; motion: () => BodyMotion; eq?: Record<string, string> }) {
  return look === 'kusut' ? <KusutBody motion={motion} eq={eq} /> : <MonsterBody motion={motion} eq={eq} />;
}
