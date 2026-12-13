/**
 * Shared state of the Rainbow Racecourse (Pacuan Kuda Pelangi): where Kilau is, the race, the five
 * rival riders and their horses, the starting gate, the rainbow horseshoes. The 3D parts read it each
 * frame; HorseRace.tsx writes it.
 */
import { HEDGES, OVAL, OVAL_LEN, ovalAt } from '../../../worlds/EnchantedForest/layout';
import type { HorseLook } from './HorseModel';
import type { Species } from '../../../worlds/EnchantedForest/Festival';

export const LAPS = 2;
/** the gate stands 8 m before the finish line; the race is two laps from there */
export const START_S = -8;
export const RACE_LEN = LAPS * OVAL_LEN - START_S;
/** stall lanes across the turf (+ = toward the infield); Anet's stall is the fourth */
export const STALLS = [-3.0, -1.8, -0.6, 0.6, 1.8, 3.0];
export const ME_STALL = 3;
/** how far a horse may go from the centre line (the rails) */
export const RAIL = OVAL.half - 0.45;

export const KILAU_LOOK: HorseLook = {
  coat: '#fbf7ff',
  light: '#ffffff',
  mane: ['#ff8fc8', '#ffb38a', '#ffe27a', '#9df0b4', '#8fd6ff', '#c9a7ff'],
  hoof: '#ffd23f',
  cloth: '#ff6fae',
  saddle: '#ff9fcf',
  num: 4,
  unicorn: true,
};

export interface RivalDef {
  species: Species;
  /** silks (the jockey's shirt and cap) */
  silk: string;
  look: HorseLook;
  icon: string;
  /** top speed m/s, how often they jump a hedge perfectly */
  top: number;
  skill: number;
}
export const RIVALS: RivalDef[] = [
  { species: 'bunny', silk: '#4aa8ff', icon: '🐰', top: 10.3, skill: 0.5, look: { coat: '#b5653a', light: '#f3d6b8', mane: '#6a3418', hoof: '#3a2a20', cloth: '#4aa8ff', saddle: '#5a3a28', num: 1, blaze: true, socks: true } },
  { species: 'fox', silk: '#ffd23f', icon: '🦊', top: 10.9, skill: 0.7, look: { coat: '#2e2a33', light: '#5a5460', mane: '#121016', hoof: '#1a1a1a', cloth: '#ffd23f', saddle: '#3a2a20', num: 2 } },
  { species: 'bear', silk: '#2fbf8f', icon: '🐻', top: 10.6, skill: 0.55, look: { coat: '#7a4a2a', light: '#d9b48a', mane: '#2a1a12', hoof: '#2a2020', cloth: '#2fbf8f', saddle: '#4a3020', num: 3, blaze: true } },
  { species: 'cat', silk: '#9b6bff', icon: '🐱', top: 11.1, skill: 0.75, look: { coat: '#c9ccd6', light: '#f4f4f8', mane: '#8a8e9c', hoof: '#4a4a52', cloth: '#9b6bff', saddle: '#3a2a20', num: 5, dapple: '#a3a7b5' } },
  { species: 'frog', silk: '#ff9f43', icon: '🐸', top: 10.5, skill: 0.6, look: { coat: '#e0b25a', light: '#fff2d0', mane: '#fff6e6', hoof: '#5a4030', cloth: '#ff9f43', saddle: '#5a3a28', num: 6, blaze: true, socks: true } },
];
/** rivals' stalls (Anet has stall 3) */
export const RIVAL_STALL = [0, 1, 2, 4, 5];

export interface Runner {
  /** race distance (from the start line, can go past RACE_LEN while cooling down) */
  s: number;
  off: number;
  v: number;
  y: number;
  vy: number;
  air: boolean;
  phase: number;
  boost: number;
  finish: number;
  /** a lane it is steering for */
  want: number;
  /** last hedge it jumped (race distance), so it jumps each one once */
  hedge: number;
  /** waiting in the paddock: angle round the ring */
  idleA: number;
}

export type Phase = 'idle' | 'count' | 'race' | 'done';
export const race = {
  phase: 'idle' as Phase,
  t: 0,
  time: 0,
  /** Anet's race distance */
  me: START_S,
  /** her loop position last frame */
  loop: 0,
  lap: 1,
  finished: false,
  place: 0,
  /** the starting gate: 0 = across the track, 1 = rolled off into the infield; doors 0 = shut .. 1 = open */
  gate: 0,
  doors: 0,
  runners: RIVALS.map((_, i) => ({ s: START_S, off: STALLS[RIVAL_STALL[i]], v: 0, y: 0, vy: 0, air: false, phase: i, boost: 0, finish: -1, want: STALLS[RIVAL_STALL[i]], hedge: -999, idleA: (i / RIVALS.length) * Math.PI * 2 })) as Runner[],
  /** when the crowd should cheer (performance.now()) */
  cheer: 0,
};

/** Kilau, Anet's unicorn: where she is, whether Anet rides her */
export const kilau = {
  x: 0,
  z: 0,
  y: 0,
  heading: 0,
  speed: 0,
  vy: 0,
  air: false,
  phase: 0,
  riding: false,
  boost: 0,
  /** jump pressed (seconds ago, for the perfect hedge jump) */
  jumpAt: -9,
  /** clock time of the last jump press */
  jumpAtT: -9,
  /** last hedge jumped (race distance) */
  hedge: -999,
  /** stumbled into a hedge (seconds of slow-down left) */
  stumble: 0,
};

/** rainbow horseshoes floating over the turf: race distance on the loop, offset across */
export const SHOES = [
  { s: 38, off: 2.2 },
  { s: 60, off: -1.6 },
  { s: 96, off: 0 },
  { s: 130, off: 2.4 },
  { s: 150, off: -2 },
].map((p) => {
  const a = ovalAt(p.s);
  return { ...p, x: a.x + a.nx * p.off, z: a.z + a.nz * p.off, takenAt: -1e9 };
});
export const SHOE_BACK = 6000;

export { HEDGES };
/** gap from a to b round the loop (-L/2 .. L/2) */
export const loopGap = (a: number, b: number) => {
  let d = (((a - b) % OVAL_LEN) + OVAL_LEN) % OVAL_LEN;
  if (d > OVAL_LEN / 2) d -= OVAL_LEN;
  return d;
};
export const loopS = (s: number) => ((s % OVAL_LEN) + OVAL_LEN) % OVAL_LEN;
