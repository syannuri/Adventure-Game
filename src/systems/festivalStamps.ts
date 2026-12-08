/**
 * Pak Bruno's festival passport: one stamp for each thing to do at the Happy Valley festival.
 * Six day stamps earn the champion's ceremony on the stage; the lantern stamp (night) is a bonus.
 */
import { useGame } from './store';
import { writeSave, type SaveData } from './save';

export interface Stamp {
  id: 'balloons' | 'ferris' | 'ring' | 'dance' | 'delivery' | 'race' | 'lanterns';
  icon: string;
  bonus?: boolean;
  done: (s: SaveData) => boolean;
}
/** balloons to catch in one drive for the balloon stamp */
export const BALLOON_GOAL = 8;

export const STAMPS: Stamp[] = [
  { id: 'balloons', icon: '🎈', done: (s) => (s.balloonBest ?? 0) >= BALLOON_GOAL },
  { id: 'ferris', icon: '🎡', done: (s) => !!s.ferrisDone },
  { id: 'ring', icon: '🎯', done: (s) => !!s.ringChamp },
  { id: 'dance', icon: '💃', done: (s) => !!s.danceDone },
  { id: 'delivery', icon: '📦', done: (s) => (s.deliveries ?? 0) >= 3 },
  { id: 'race', icon: '🏁', done: (s) => !!s.rallyWon },
  { id: 'lanterns', icon: '🏮', bonus: true, done: (s) => !!s.nightFest },
];

export const DAY_STAMPS = STAMPS.filter((s) => !s.bonus).length;
export const dayStampsDone = (s: SaveData) => STAMPS.filter((x) => !x.bonus && x.done(s)).length;
export const ceremonyReady = (s: SaveData) => dayStampsDone(s) >= DAY_STAMPS && !s.festChamp;

/** set some save fields and store them */
export function patchSave(patch: Partial<SaveData>) {
  const save = { ...useGame.getState().save, ...patch };
  writeSave(save);
  useGame.setState({ save });
}

/** the passport's "go on stage" button asks for the ceremony through this */
export const ceremonyRequest = { at: 0 };
