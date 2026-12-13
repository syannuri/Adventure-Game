/** What the race overlay shows (written by the leaf race in the 3D scene, read by the HUD). */
import { create } from 'zustand';

export type RacePhase = 'idle' | 'count' | 'race' | 'glide';
export interface RaceHudState {
  phase: RacePhase;
  count: number;
  time: string;
  n: number;
  total: number;
  /** progress 0..1 of Anet's leaf and of the duck */
  me: number;
  duck: number;
  /** other races (the jeep race) choose their own icons */
  meIcon?: string;
  rivalIcon?: string;
  countIcon?: string;
  /** the rival is Grumble ("Kusut di depan!") */
  kusut?: boolean;
  /** friends' jeep race: every friend's progress (animal icons) */
  friends?: boolean;
  rivals?: { icon: string; p: number }[];
  /** the giant spinning rope at the Party Field: jumps so far, hearts left, and the animals' hearts */
  rope?: { n: number; goal: number; hearts: number; others: { icon: string; hearts: number }[] };
  /** the horse race: its own "someone is ahead" text and Anet's place */
  behindText?: string;
  place?: string;
  /** a simple one-line overlay (the Taman Rimba games) */
  simple?: string;
}

/** the race champion's crown (this play session): won the last friends' race, or beat Grumble */
export const champion = { crown: false };

export const useRaceHud = create<{ hud: RaceHudState | null }>(() => ({ hud: null }));
