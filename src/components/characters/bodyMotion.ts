/** the motion feed the playable non-Anet hero (Greg) is animated from, for the player and for friends online */
/** what the body is doing this frame */
export interface BodyMotion {
  /** horizontal speed (m/s) */
  sp: number;
  air: boolean;
  vy: number;
  /** riding pose (the jeep's 'drive', ...) or null */
  pose: string | null;
  /** the last emote and when it was sent (performance.now ms) */
  emote: { e: string | null; at: number } | null;
  /** the player's own body only: the current story action ('wave', 'celebrate', 'talk', ...) */
  act?: string | null;
  /** the player's own body only: the stride phase (so steps match the footstep sounds) */
  phase?: number;
  /** 0..1 crouch before a jump */
  crouch?: number;
  /** 0..1 landing squash */
  land?: number;
}
