/**
 * Per-world data for the HUD and the level-complete screen: counters, minimap drawing,
 * the current objective (text + map marker) and the gentle hint shown when a child seems stuck.
 */
import type { Spot } from '../components/worlds/EnchantedForest/layout';
import * as Forest from '../components/worlds/EnchantedForest/layout';
import * as Slides from '../components/worlds/CandyVillage/slides';
import * as Candy from '../components/worlds/CandyVillage/layout';
import * as Cave from '../components/worlds/CrystalCave/layout';
import { caveObjective } from '../components/gameplay/missions/caveObjective';
import { useGame } from '../systems/store';
import { forestObjective, FOREST_HINTS, type Objective } from '../components/gameplay/missions/forestObjective';
import { candyObjective } from '../components/gameplay/missions/candyObjective';
import { matchedCount } from '../components/gameplay/puzzles/FlowerPuzzle';
import { tr } from '../i18n';
import { duckStatus } from '../components/gameplay/sidequests/DucklingQuest';
import { riddleStatus } from '../components/gameplay/sidequests/OlliRiddles';
import { nightObjective } from '../components/gameplay/missions/NightQuest';
import { kusutObjective } from '../components/gameplay/missions/KusutQuest';
import { gardenStatus } from '../components/gameplay/sidequests/MagicGarden';
import { treehouseStatus } from '../components/gameplay/sidequests/TreeHouse';
import { picnicStatus } from '../components/gameplay/sidequests/PicnicQuest';
import { rainStatus } from '../components/gameplay/sidequests/RainbowQuest';
import { jeepStatus } from '../components/gameplay/vehicles/Jeep';
import { festivalFunStatus } from '../components/gameplay/sidequests/FestivalFun';
import { nightFestStatus } from '../components/gameplay/sidequests/NightFestival';
import { deliveryStatus, deliveryTarget } from '../components/gameplay/sidequests/JeepDelivery';
import { ropeStatus } from '../components/gameplay/sidequests/PartyRope';
import { fishStatus } from '../components/gameplay/sidequests/Fishing';
import type { ForestStage } from '../systems/store';
import { FOREST_PLACES } from '../components/worlds/EnchantedForest/places';

export interface MapPlace {
  id: string;
  x: number;
  z: number;
  icon: string;
  color: string;
  name: () => string;
  desc: () => string;
}

export interface WorldHud {
  index: number;
  stars: Spot[];
  coins: Spot[];
  treasures: Spot[];
  starIcon: string;
  starColor: string;
  coinIcon: string;
  coinColor: string;
  map: {
    ground: string;
    paths: [number, number][][];
    pathColor: string;
    /** extra map lines (e.g. the chocolate river) */
    lines?: { pts: [number, number][]; color: string; width: number }[];
    /** radius of the main ground circle (default 42) */
    radius?: number;
    /** the whole explorable world, drawn under everything (a slightly darker green) */
    rect?: { x0: number; z0: number; x1: number; z1: number; fill: string };
    /** extra ground beyond the main circle (e.g. the festival valley) */
    areas?: { x: number; z: number; r: number }[];
    /** a second, side-activity target (e.g. where the jeep delivery goes next) */
    marker?: () => { x: number; z: number } | null;
    landmarks: { x: number; z: number; r: number; fill: string }[];
    /** named places, shown (and tappable) on the big map */
    places?: MapPlace[];
  };
  objective: () => Objective;
  hint: () => string;
  /** side activities in progress, each "<emoji> <text>" (shown as small chips beside the counters) */
  side?: () => string[];
}

const level = () => useGame.getState().level;

export const WORLD_HUD: Record<string, WorldHud> = {
  'enchanted-forest': {
    index: 1,
    stars: Forest.STARS,
    coins: Forest.COINS,
    treasures: Forest.TREASURES,
    starIcon: '★',
    starColor: '#f2a900',
    coinIcon: '●',
    coinColor: '#c77a10',
    map: {
      ground: '#bfe6a8',
      paths: Forest.PATHS,
      pathColor: '#e7cd98',
      radius: Forest.MAIN_R + 2,
      rect: { x0: Forest.WORLD_BOX.x0 - 2, x1: Forest.WORLD_BOX.x1 + 2, z0: Forest.WORLD_BOX.z0 - 2, z1: Forest.WORLD_BOX.z1 + 2, fill: '#a9d995' },
      areas: [Forest.WILD, Forest.GIANT, Forest.VALLEY, { x: Forest.PARK.x - 14, z: Forest.PARK.z - 6, r: 30 }, { x: Forest.PARK.x + 14, z: Forest.PARK.z - 6, r: 30 }, { x: Forest.PARK.x, z: Forest.PARK.z + 10, r: 30 }, { x: Forest.HIPPO.x - 20, z: Forest.HIPPO.z, r: 30 }, { x: Forest.HIPPO.x + 20, z: Forest.HIPPO.z, r: 30 }, { x: Forest.CAMP.x, z: Forest.CAMP.z, r: Forest.CAMP.rx }],
      marker: deliveryTarget,
      places: FOREST_PLACES,
      lines: [
        { pts: Forest.STREAM.filter((_, i) => i % 4 === 0).map((p) => [p.x, p.z] as [number, number]), color: '#7fd0e0', width: Forest.STREAM_HALF * 2 },
        { pts: Forest.TRAIL, color: '#bfe6a8', width: 7 },
        { pts: [[Forest.COURSE_A.x, Forest.COURSE_A.z], [Forest.COURSE_B.x, Forest.COURSE_B.z]], color: '#8a6040', width: Forest.COURSE_HALF * 2 },
        ...Forest.CAMP_PATHS.map((p) => ({ pts: p, color: '#e7cd98', width: Forest.CAMP_PATH_HALF * 2.4 })),
        { pts: Forest.CAMP_RIVER.filter((_, i) => i % 3 === 0), color: '#7fd0e0', width: Forest.RIVER_HALF * 2 },
        { pts: Forest.RAPIDS_RIVER.filter((_, i, a) => i % 3 === 0 || i === a.length - 1), color: '#7fd0e0', width: Forest.RIVER_HALF * 2 },
        { pts: Forest.ROAD, color: '#bfe6a8', width: 9 },
        { pts: Forest.ROAD, color: '#d9b27a', width: Forest.ROAD_HALF * 2 },
        { pts: Forest.PARK_LANE, color: '#d9b27a', width: Forest.ROAD_HALF * 2 },
        { pts: Forest.HIPPO_LANE, color: '#bfe6a8', width: 9 },
        { pts: Forest.HIPPO_LANE, color: '#d9b27a', width: Forest.ROAD_HALF * 2 },
        { pts: Array.from({ length: 61 }, (_, i) => { const p = Forest.ovalAt((i / 60) * Forest.OVAL_LEN); return [p.x, p.z] as [number, number]; }), color: '#d9b27c', width: Forest.OVAL.half * 2 },
        { pts: [...Forest.TRACK.filter((_, i) => i % 3 === 0).map((p) => [p.x, p.z] as [number, number]), [Forest.TRACK[0].x, Forest.TRACK[0].z]], color: '#c08a56', width: Forest.TRACK_HALF * 2 },
      ],
      landmarks: [
        { x: Forest.POND.x, z: Forest.POND.z, r: Forest.POND.r, fill: '#7fd0e0' },
        { x: Forest.GIANT.x, z: Forest.GIANT.z, r: 4.2, fill: '#2f7a3a' },
        { x: Forest.GIANT.x, z: Forest.GIANT.z, r: 2.2, fill: '#8a5a33' },
        { x: Forest.FAIRY_POS.x, z: Forest.FAIRY_POS.z, r: 1.6, fill: '#b8a2ff' },
        { x: Forest.GARDEN.x, z: Forest.GARDEN.z, r: 2.3, fill: '#c9a26b' },
        { x: Forest.TREEHOUSE.x, z: Forest.TREEHOUSE.z, r: 2.4, fill: '#e0625a' },
        { x: Forest.PICNIC.x, z: Forest.PICNIC.z, r: 1.6, fill: '#ff8fb3' },
        { x: Forest.PARTY.x, z: Forest.PARTY.z, r: Forest.PARTY.r, fill: '#f3d79c' },
        { x: Forest.PARTY.x, z: Forest.PARTY.z, r: 1.4, fill: '#ff9f43' },
        { x: Forest.LAKE.x, z: Forest.LAKE.z, r: Forest.LAKE.r, fill: '#7fd0e0' },
        { x: Forest.BUG_MEADOW.x, z: Forest.BUG_MEADOW.z, r: Forest.BUG_MEADOW.r * 0.7, fill: '#a6e07a' },
        { x: Forest.PLAZA.x, z: Forest.PLAZA.z, r: Forest.PLAZA.r, fill: '#f1d9a0' },
        { x: Forest.PLAZA.x, z: Forest.PLAZA.z, r: 1.6, fill: '#ff6f91' },
        { x: Forest.STABLE.x, z: Forest.STABLE.z, r: 2.2, fill: '#c0563f' },
        { x: Forest.STAND.x, z: Forest.STAND.z, r: 3, fill: '#ffffff' },
        { x: Forest.CAMP_POND.x, z: Forest.CAMP_POND.z, r: Forest.CAMP_POND.r, fill: '#7fd0e0' },
        { x: Forest.LOW_POOL.x, z: Forest.LOW_POOL.z, r: Forest.LOW_POOL.r, fill: '#7fd0e0' },
        { x: Forest.CAMP_HILL.x, z: Forest.CAMP_HILL.z, r: 6, fill: '#8fcf62' },
        { x: Forest.CAMP_ROCK.x, z: Forest.CAMP_ROCK.z, r: Forest.CAMP_ROCK.r, fill: '#9a9488' },
        { x: Forest.CAMPFIRE.x, z: Forest.CAMPFIRE.z, r: 1.8, fill: '#ff7a2f' },
        ...Forest.TENTS.map((t) => ({ x: t.x, z: t.z, r: 1.3 * t.s, fill: t.color })),
      ],
    },
    objective: () => {
      const l = level();
      if (useGame.getState().night) return nightObjective();
      if (useGame.getState().kusut) return kusutObjective();
      return forestObjective(l.stage as ForestStage, l.stars, l.puzzleSolved, matchedCount(l.flowers));
    },
    hint: () => (useGame.getState().kusut ? (['match', 'done'].includes(level().kusutStage) ? '' : tr().kusut.hint) : useGame.getState().night ? (level().nightStage === 'collect' ? tr().night.hint : '') : (FOREST_HINTS()[level().stage as ForestStage] ?? '')),
    side: () => {
      const l = level();
      const parts = [nightFestStatus(), festivalFunStatus(), deliveryStatus(), jeepStatus(), ropeStatus(), fishStatus(), riddleStatus(), duckStatus(), gardenStatus(), treehouseStatus(), picnicStatus(), rainStatus(), l.bunnyQuest === 'active' ? '🐰 ' + tr().hud.bunnies(l.bunnies.length, 3) : null].filter(Boolean);
      return parts as string[];
    },
  },
  'candy-village': {
    index: 2,
    stars: Candy.INGREDIENTS,
    coins: Candy.CANDIES,
    treasures: Candy.GIFTS,
    starIcon: '❀',
    starColor: '#ff5fa2',
    coinIcon: '✺',
    coinColor: '#e8344c',
    map: {
      ground: '#ffd6e8',
      paths: Candy.PATHS,
      pathColor: '#fff3dc',
      areas: [Candy.ZONE, Candy.TOWER, Slides.SLIDE_PARK],
      lines: [
        { pts: Candy.RIVER, color: '#8a5232', width: Candy.RIVER_W * 1.6 },
        { pts: Candy.ZONE_PATH, color: '#ffd6e8', width: 7 },
        { pts: Candy.ZONE_PATH, color: '#fff3dc', width: 3.2 },
        { pts: Slides.SLIDE_PATH, color: '#ffd6e8', width: 7 },
        { pts: Slides.SLIDE_PATH, color: '#fff3dc', width: 3.2 },
        ...Slides.SLIDES.map((sl) => ({ pts: sl.pts.map((p) => [p[0], p[2]] as [number, number]), color: sl.color, width: 1.4 })),
      ],
      landmarks: [
        { x: Candy.JELLY.x, z: Candy.JELLY.z, r: Candy.JELLY.r, fill: '#ff8fc8' },
        { x: Candy.DODGE.x, z: Candy.DODGE.z, r: Candy.DODGE.r, fill: '#bfe3ff' },
        { x: Candy.QUIZ.x - Candy.QUIZ.w / 4, z: Candy.QUIZ.z, r: 2.6, fill: '#5fd35f' },
        { x: Candy.QUIZ.x + Candy.QUIZ.w / 4, z: Candy.QUIZ.z, r: 2.6, fill: '#ff5a6e' },
        { x: Candy.MOCHI.x, z: Candy.MOCHI.z, r: 1.4, fill: '#e0458f' },
        { x: Candy.TOWER.x, z: Candy.TOWER.z, r: 4.3, fill: '#ff8fc8' },
        { x: Candy.TOWER.x, z: Candy.TOWER.z, r: 1.6, fill: '#ffd23f' },
        { x: Slides.SLIDE_TOWER.x, z: Slides.SLIDE_TOWER.z, r: Slides.SLIDE_TOWER.deck, fill: '#ffb3d9' },
        ...Slides.SLIDES.map((sl) => ({ x: sl.pool.x, z: sl.pool.z, r: sl.pool.r, fill: '#8fe6ff' })),
        { x: Candy.BAKERY.x, z: Candy.BAKERY.z, r: 3.2, fill: '#ff8fbf' },
        { x: Candy.SORT.x, z: Candy.SORT.z, r: 1.4, fill: '#5ab8ff' },
        { x: Candy.FIELD.x, z: Candy.FIELD.z, r: Candy.FIELD.r, fill: '#c2f0a8' },
      ],
    },
    objective: () => {
      const l = level();
      return candyObjective(l.stage, l.stars, l.sorted, l.holding);
    },
    hint: () => tr().candyHints[level().stage] ?? '',
  },
};

WORLD_HUD['crystal-cave'] = {
  index: 3,
  stars: Cave.CRYSTALS,
  coins: Cave.GEMS,
  treasures: Cave.CAVE_CHESTS,
  starIcon: '◇',
  starColor: '#9b6bff',
  coinIcon: '◆',
  coinColor: '#2fb6d9',
  map: {
    ground: '#6a5f96',
    paths: Cave.PATHS,
    pathColor: '#b6a8ec',
    lines: [{ pts: [[Cave.SOURCE.x, Cave.SOURCE.z], ...Cave.MIRRORS.map((m) => [m.x, m.z] as [number, number]), [Cave.HEART.x, Cave.HEART.z]], color: '#fff3b0', width: 0.6 }],
    landmarks: [
      { x: Cave.LAKE.x, z: Cave.LAKE.z, r: Cave.LAKE.r, fill: '#5fe0e8' },
      { x: Cave.HEART.x, z: Cave.HEART.z, r: 1.8, fill: '#c9a7ff' },
    ],
  },
  objective: () => {
    const l = level();
    return caveObjective(l.stage, l.stars, l.mirrors);
  },
  hint: () => tr().caveHints[level().stage] ?? '',
};

export const worldHud = (id: string | null) => WORLD_HUD[id ?? 'enchanted-forest'] ?? WORLD_HUD['enchanted-forest'];
