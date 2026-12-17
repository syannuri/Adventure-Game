/**
 * Local progress persistence (browser storage).
 * Everything is wrapped in try/catch: private windows or blocked storage must never break the game.
 */
/** one line on the race record board */
/** a best climb on a climbing tower (place: among the animal climbers, where they race) */
export interface ClimbBest {
  score: number;
  stars: number;
  time: number;
  place?: number;
}

export interface RaceRecord {
  /** unique key (race + player), so a finish is only written once */
  k: string;
  t: number;
  name: string;
  icon: string;
  kind: 'kusut' | 'friends';
  me?: boolean;
}

export interface SaveData {
  version: 1;
  completedWorlds: string[];
  magicStars: number;
  achievements: string[];
  bestCoins: Record<string, number>;
  seenIntro: boolean;
  settings: Settings;
  /** golden acorns kept in Anet's pouch (spent at Kiki's shop) */
  acorns: number;
  /** cosmetics bought at the shop, and which one is worn in each slot */
  owned: string[];
  equipped: Record<string, string>;
  /** the animal badge shown over Anet's head when playing online with friends */
  mpAnimal?: string;
  /** online play: show up as Anet or as Greg */
  mpChar?: string;
  /** Kiki gives a little welcome gift on the first visit */
  metKiki: boolean;
  /** animal stickers collected in the sticker book */
  stickers: string[];
  /** Anet's magic garden in the forest (keeps growing while she is away) */
  garden?: GardenSave;
  /** leaf race on the forest stream: best time (seconds), most bubbles and how many races */
  leafRace?: { best: number | null; bubbles: number; runs: number; wins: number };
  /** Anet's tree house: how many parts are built, the twig bundles picked up, and whether she found it */
  /** the first picnic gives a few acorns */
  picnicDone?: boolean;
  /** the first full rainbow gives a few acorns */
  rainbowDone?: boolean;
  /** first drive to the festival valley (gives acorns), and the best balloon rally */
  festivalDone?: boolean;
  balloonBest?: number;
  /** won the ring toss prize at the festival (the acorns are given once) */
  ringChamp?: boolean;
  /** jeep deliveries finished (they are done in order) */
  deliveries?: number;
  /** won the jeep race against Grumble (acorns once), best time in seconds */
  rallyWon?: boolean;
  rallyBest?: number;
  /** which version of the Mud Circuit the race records belong to (the long loop is 2) */
  rallyTrack?: number;
  /** most golden rings caught over the creek jump in one race */
  rallyRings?: number;
  /** the Rainbow Racecourse: met Kilau the unicorn, won the horse race (acorns once), best time */
  kilauMet?: boolean;
  horseWon?: boolean;
  horseBest?: number;
  /** Kilau's ribbons, saddle cloth and braids, and which kinds of care she has had (brush / feed / braid) */
  kilauStyle?: { ribbon: string; cloth: string; braid: boolean };
  kilauCared?: string[];
  /** apples picked with Kilau (all time); the riding-skills contest: best time (s) and best medal (3 gold .. 1 bronze) */
  apples?: number;
  agilityBest?: number;
  agilityMedal?: 'gold' | 'silver' | 'bronze';
  /** marshmallows toasted at the campfire */
  marshmallows?: number;
  /** Anet's house: the wall colour of each room and the bed sheet's colour */
  home?: { walls?: Record<string, string>; sheet?: string; visited?: boolean; slept?: number; brushed?: number; songs?: number; pancakes?: number; cakes?: number; served?: number };
  /** best time (s) down the rapids river from the pond to the lower lake */
  rapidsBest?: number;
  /** the Candy Slide Park: which slides Anet has been down */
  slidesDone?: string[];
  /** the giant spinning rope at the Party Field: best number of jumps, and whether 20 was reached */
  ropeBest?: number;
  ropeWon?: boolean;
  /** Taman Rimba: the fish album (biggest catch in cm per kind), the bug album (how many of each),
   *  the best bug-catching round, and the Root Run's best time in seconds */
  fishAlbum?: Record<string, number>;
  bugAlbum?: Record<string, number>;
  bugBest?: number;
  bugWon?: boolean;
  runBest?: number;
  /** the Candy Play Zone: Jelly Drop won and best time, best quiz score, Gumball Dodge won and best time */
  jellyWon?: boolean;
  jellyBest?: number;
  quizBest?: number;
  dodgeWon?: boolean;
  dodgeBest?: number;
  /** the Candy Tower: best climb per hero (score, stars, seconds) */
  towerBest?: Partial<Record<'anet' | 'kusut', ClimbBest>>;
  /** the Giant Tree climb in the forest: best climb per hero */
  treeBest?: Partial<Record<'anet' | 'kusut', ClimbBest>>;
  /** the Giant Tree night race (in the night forest): best climb per hero */
  /** the secret grotto behind the waterfall: its crystals are awake and the treasure is found */
  caveDone?: boolean;
  treeNightBest?: Partial<Record<'anet' | 'kusut', ClimbBest>>;
  /** the record board at the jeep race start: fastest finishes (yours and friends') */
  raceRecords?: RaceRecord[];
  /** let all the wish lanterns fly at the night festival (acorns once) */
  nightFest?: boolean;
  /** festival passport (Pak Bruno): ferris ride and maypole dance done, met Bruno, crowned festival champion */
  ferrisDone?: boolean;
  danceDone?: boolean;
  brunoMet?: boolean;
  festChamp?: boolean;
  /** Kiki's garage: the jeep's paint, bonnet decoration, horn and flag (ids from data/jeepParts) and what was bought */
  jeepStyle?: { paint: string; deco: string; horn: string; flag: string; owned: string[] };
  treehouse?: { stage: number; twigs: string[]; seen: boolean };
}

export interface GardenSave {
  /** stage: 0 empty, 1 seed, 2 sprout, 3 bud, 4 bloom; growUntil: watered and growing until this time */
  beds: { stage: number; growUntil: number | null }[];
  /** plant kinds that have bloomed at least once */
  bloomed: string[];
  harvests: number;
  seen: boolean;
}

export interface Settings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  quality: 'high' | 'low';
  /** UI / dialogue language (Bahasa Indonesia by default) */
  language: 'id' | 'en';
  /** how fast the camera turns (drag and auto-follow) */
  camSpeed?: 'slow' | 'normal' | 'fast';
  /** 'auto' eases round behind the hero; 'fixed' only moves when you drag it */
  camMode?: 'auto' | 'fixed';
}

const KEY = 'anett-magical-adventure-save-v1';

export const defaultSave = (): SaveData => ({
  version: 1,
  completedWorlds: [],
  magicStars: 0,
  achievements: [],
  bestCoins: {},
  seenIntro: false,
  settings: { musicVolume: 0.6, sfxVolume: 0.8, quality: detectQuality(), language: 'id', camSpeed: 'normal', camMode: 'auto' },
  acorns: 0,
  owned: [],
  equipped: {},
  metKiki: false,
  stickers: [],
});

function detectQuality(): 'high' | 'low' {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    return coarse ? 'low' : 'high';
  } catch {
    return 'high';
  }
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = defaultSave();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      version: 1,
    };
  } catch {
    return defaultSave();
  }
}

export function writeSave(data: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable – progress just won't persist */
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
