/**
 * The climbing-tower engine shared by the Candy Tower (Candy Village) and the Giant Tree (Enchanted
 * Forest). A tall core stands in a clearing; pads spiral round it from balcony to balcony, and each
 * floor has its own trick:
 *
 * - step: plain pads
 * - bounce: springy pads that throw you high
 * - crumble: pads that fall a moment after you land, then come back
 * - slide: pads that slide to and fro round the core (and carry you along)
 * - sweep: a bar spins over each pad: jump it
 * - roll: balls roll across the pads: jump them
 * - lift: pads that bob up and down: time your jump
 * - web: springy webs (every landing bounces you on) with a friendly spider bobbing on its thread above
 * - swing: no pad, but a rope swinging across the gap: jump to grab it and it carries you over
 *
 * A theme can also have a night race (faster hazards, quicker rivals, its own record), and every tower
 * has a champion board at its foot showing the best climb of Anet and of Greg.
 *
 * Climb to the summit and ring the bell. Points for floors, mints and speed; a fall only takes you back
 * to the last balcony. The hero you are not playing climbs too, as a rival, and a theme can add animal
 * climbers that race (and now and then slip). A cloud on the summit floats you back down.
 * Each theme supplies its look (core, pads, bars, balls, mints, the cloud, the start button), its texts,
 * the save key and the badges.
 */
import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { getWorldPhysics, type Platform } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { Sign } from '../../worlds/EnchantedForest/Wildwood';
import { VillagerModel, type Parts, type Species } from '../../worlds/EnchantedForest/Festival';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { heroLook } from '../../characters/Anett/AnettController';
import { AnetBody } from '../multiplayer/RemotePlayers';
import { HeroBody } from '../../characters/HeroBody';
import type { BodyMotion } from '../../characters/bodyMotion';
import { frozen, toast } from '../sidequests/wildCommon';
import { angleDelta, damp } from '../../../utils/math';

export type Kind = 'step' | 'bounce' | 'crumble' | 'slide' | 'sweep' | 'roll' | 'lift' | 'web' | 'swing';

/** the words a climb shows (each theme keeps its own in the i18n files) */
export interface ClimbTexts {
  tower: string;
  towerSub: string;
  towerTalk: string;
  towerIntro: readonly { speaker: string; text: string }[];
  towerAgain: readonly { speaker: string; text: string }[];
  towerRivalIntro: (n: string) => string;
  towerHud: (score: number, t: string, floor: number, mints: number) => string;
  floors: string[];
  towerFloor: (n: number, name: string) => string;
  towerFall: string;
  towerTop: string;
  towerResult: (score: number, t: string, mints: number, hits: number, falls: number) => string;
  towerStars: (stars: string) => string;
  towerRivalFirst: (n: string) => string;
  towerBeatRival: (n: string) => string;
  towerLeft: string;
  towerDown: string;
  best: string;
  /** with animal climbers: the place you finished in */
  towerPlace?: (place: number, of: number) => string;
  /** with animal climbers: one of them slipped back to a balcony */
  towerSlip?: (name: string) => string;
  /** with animal climbers: one of them reached the top */
  towerAnimalTop?: (name: string, place: number) => string;
  /** the champion board: its title, and the line for a hero with no climb yet */
  boardTitle: string;
  boardNone: string;
  /** with a night race: the board's night line label */
  boardNight?: string;
  /** a hint on the board while no night race is saved */
  boardNightHint?: string;
}

export interface PadInfo {
  kind: Kind;
  floor: number;
  j: number;
  r: number;
  base: number;
  color: string;
}

export interface ClimbConfig {
  /** window test hook name (window.__anett + this) */
  hook: string;
  idPrefix: string;
  centre: { x: number; z: number; r: number };
  ground: (x: number, z: number) => number;
  floors: { kinds: Kind[]; heights?: number[]; pad: string }[];
  /** core and pad-ring radius, floor height, summit radius */
  core: number;
  ring: number;
  fh: number;
  summitR: number;
  /** the angle the climb starts at (x = cos a, z = sin a): face the way visitors come from */
  th0: number;
  texts: () => ClimbTexts;
  saveKey: 'towerBest' | 'treeBest' | 'treeNightBest';
  badges: { top: keyof typeof ACHIEVEMENTS; mints: keyof typeof ACHIEVEMENTS; clean?: keyof typeof ACHIEVEMENTS; champ?: keyof typeof ACHIEVEMENTS };
  /** how quick the hero rival is (1 = about a minute for six floors) */
  heroSpeed?: number;
  /** points needed for two and three stars */
  stars: [number, number];
  /** time bonus = timeBonus - 4 x seconds */
  timeBonus: number;
  /** bounce speed of the springy pads (and of the webs) */
  bounce: number;
  webBounce?: number;
  /** the swing ropes and the arms they hang from */
  rope?: { color: string; arm: string };
  /** the friendly spider over a web */
  Spider?: FC;
  /** a night race: faster hazards and rivals, its own texts, record and champion badge */
  night?: { active: () => boolean; hazard: number; rivals: number; saveKey: 'treeNightBest'; texts: () => Partial<ClimbTexts>; champ?: keyof typeof ACHIEVEMENTS };
  /** extra animal climbers (racing alongside the hero rival) */
  animals?: { species: Species; cloth: string; emoji: string; name: () => string; speed: number }[];
  balcony: { top: string; flagPole: string };
  bell: { x: number; z: number; post: string };
  cloud: { dx: number; dz: number };
  sign: { bg: string; fg: string; wood: string; frame: string };
  /** host cheer when someone finishes */
  cheer: () => void;
  Structure: FC<{ g0: number; n: number }>;
  PadBody: FC<{ p: PadInfo }>;
  Sweep: FC;
  Ball: FC<{ i: number }>;
  ballColors: number;
  Mint: FC;
  Cloud: FC;
  Button: FC<{ x: number; y: number; z: number }>;
  Extra?: FC<{ g0: number }>;
}

interface Pad extends PadInfo {
  a: number;
  x: number;
  z: number;
  top: number;
  cur: number;
  st: number;
  tm: number;
  dx: number;
  dz: number;
  dy: number;
  boing: number;
  plat: Platform;
}
interface Ball {
  live: boolean;
  p: Pad | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** the pad top it started on (it is gone once it has fallen well below) */
  y0: number;
  color: number;
}
interface Climber {
  /** -1 the hero rival, else an animal */
  who: number;
  k: number;
  u: number;
  wait: number;
  x: number;
  y: number;
  z: number;
  face: number;
  sp: number;
  air: boolean;
  vy: number;
  done: boolean;
  place: number;
  pose: string | null;
  mood: 'idle' | 'hop' | 'cheer' | 'sad';
  look: 'anet' | 'kusut';
  speed: number;
  /** where the current hop started */
  sx: number;
  sy: number;
  sz: number;
}
type Phase = 'idle' | 'count' | 'run' | 'done';

/** a flat ring sector (a balcony) between angles a0..a1, extruded downwards from y = 0 by depth */
export function sector(a0: number, a1: number, rin: number, rout: number, depth: number) {
  const s = new THREE.Shape();
  // shape y becomes world -z after the rotation, so the angles are mirrored
  s.absarc(0, 0, rout, -a1, -a0, false);
  s.absarc(0, 0, rin, -a0, -a1, true);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** a striped canvas texture (candy canes, mints) */
export function stripeTexture(a: string, b: string, n = 8) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? a : b;
    g.save();
    g.translate(0, (i * 256) / n);
    g.transform(1, 0.4, 0, 1, 0, 0);
    g.fillRect(-40, 0, 160, 256 / n);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createClimb(cfg: ClimbConfig) {
  const { centre: C, fh: FH, ring: R, core: CORE, summitR: SUMMIT_R } = cfg;
  const N = cfg.floors.length;
  const COUNT = 3;
  const th = (i: number) => cfg.th0 - i * 2.85;
  const G0 = cfg.ground(C.x, C.z);
  const TOP = G0 + FH * N;
  const at = (a: number, r = R) => ({ x: C.x + Math.cos(a) * r, z: C.z + Math.sin(a) * r });

  const PADS: Pad[] = [];
  cfg.floors.forEach((fl, f) => {
    const hs = fl.heights ?? [1, 2, 3, 4];
    fl.kinds.forEach((kind, j) => {
      // the pads sit between the balconies so that none is tucked under the balcony above
      // (there your head would bump its underside and push you off the pad)
      const a = th(f) - 0.62 - j * 0.5;
      const { x, z } = at(a);
      // generous pads (the gap to the next one is short, so a small hop is enough)
      // (the first pad of a floor keeps its old size: it sits right beside the balcony below it)
      const r = j === 0 ? (kind === 'sweep' || kind === 'roll' ? 1.2 : kind === 'lift' || kind === 'web' ? 1.1 : 1.0) : kind === 'step' || kind === 'crumble' || kind === 'bounce' || kind === 'slide' ? 1.25 : 1.3;
      const top = G0 + f * FH + hs[j];
      PADS.push({ kind, floor: f, j, base: a, color: fl.pad, a, x, z, r, top, cur: top, st: 0, tm: 0, dx: 0, dz: 0, dy: 0, boing: 0, plat: { x, z, r, top: kind === 'swing' ? -99 : top, bottom: top - 0.5, ...(kind === 'bounce' ? { bounce: cfg.bounce } : kind === 'web' ? { bounce: cfg.webBounce ?? 10.5 } : {}) } });
    });
  });
  /** balconies: 0 is the clearing, 1..N-1 the balconies, N the summit */
  /** balcony discs: shifted back from the last pad of the floor below */
  const BALC_OFFS = [-0.3, -0.05, 0.18];
  const BALCONIES = Array.from({ length: N + 1 }, (_, i) => {
    const a = th(i);
    const top = G0 + i * FH;
    const discs = i === 0 || i === N ? [] : BALC_OFFS.map((d) => ({ ...at(a + d), r: 1.4 }));
    return { i, a, top, discs };
  });
  const BALC_PLATS: Platform[] = BALCONIES.flatMap((b) => b.discs.map((d) => ({ x: d.x, z: d.z, r: d.r, top: b.top, bottom: b.top - 0.5 })));
  const CORE_PLAT: Platform = { x: C.x, z: C.z, r: CORE, top: TOP };
  const SUMMIT_PLAT: Platform = { x: C.x, z: C.z, r: SUMMIT_R, top: TOP, bottom: TOP - 0.6 };
  const MINTS = PADS.filter((p) => p.j < 3).map((p) => ({ ...at(p.a - 0.27), y: p.top + 1.3 }));
  const BARS = PADS.filter((p) => p.kind === 'sweep').map((p) => ({ p, ang: p.j, sp: (p.j % 2 ? -1 : 1) * (0.85 + p.j * 0.08), L: 1.65 }));
  const EMITTERS = PADS.filter((p) => p.kind === 'roll').map((p) => ({ p, t: 0.5 + p.j * 0.8 }));
  /** the route the rivals hop along: the start, every pad, each balcony, the summit */
  const ROUTE = (() => {
    const out: { x: number; z: number; y: number; pad?: Pad; floor: number; balc?: number }[] = [];
    out.push({ ...at(th(0) + 0.15, 6.2), y: G0, floor: 0, balc: 0 });
    for (let f = 0; f < N; f++) {
      PADS.filter((p) => p.floor === f).forEach((p) => out.push({ x: p.x, y: p.top, z: p.z, pad: p, floor: f }));
      if (f < N - 1) out.push({ ...at(th(f + 1) + 0.15), y: G0 + (f + 1) * FH, floor: f + 1, balc: f + 1 });
    }
    out.push({ ...at(th(N) + 0.6, 1.6), y: TOP, floor: N, balc: N });
    return out;
  })();
  const animals = cfg.animals ?? [];

  /** the swing ropes: each carries you from the pad (or balcony) before its slot to the one after */
  const SWINGS = PADS.filter((p) => p.kind === 'swing').map((p, i) => {
    const prev = PADS.find((q) => q.floor === p.floor && q.j === p.j - 1);
    const next = PADS.find((q) => q.floor === p.floor && q.j === p.j + 1);
    const src = prev ? { x: prev.x, z: prev.z, y: prev.top } : { ...at(th(p.floor) + BALC_OFFS[0]), y: G0 + p.floor * FH };
    const dst = next ? { x: next.x, z: next.z, y: next.top } : p.floor + 1 === N ? { ...at(p.base - 0.6, 3.2), y: TOP } : { ...at(th(p.floor + 1) + BALC_OFFS[2]), y: G0 + (p.floor + 1) * FH };
    const l = Math.hypot(dst.x - src.x, dst.z - src.z) || 1;
    const dx = (dst.x - src.x) / l;
    const dz = (dst.z - src.z) / l;
    const a = { x: src.x + dx * 0.75, y: src.y + 1.2, z: src.z + dz * 0.75 };
    const b = { x: dst.x - dx * 0.35, y: dst.y + 1.4, z: dst.z - dz * 0.35 };
    const pivot = { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 2.6, z: (a.z + b.z) / 2 };
    return { p, src, dst, a, b, pivot, face: Math.atan2(dx, dz), phase: i * 1.3 };
  });
  const SWING_W = (Math.PI * 2) / 3.4;
  /** where a rope's hand-hold is at swing amount s (0 at the start side, 1 over the far pad) */
  const ropeEnd = (w: (typeof SWINGS)[number], s: number) => ({
    x: w.a.x + (w.b.x - w.a.x) * s,
    y: w.a.y + (w.b.y - w.a.y) * s - Math.sin(s * Math.PI) * 0.8,
    z: w.a.z + (w.b.z - w.a.z) * s,
  });
  /** the spiders over the webs: a little to the outside of each web */
  const SPIDERS = PADS.filter((p) => p.kind === 'web').map((p) => ({ p, x: p.x + Math.cos(p.base) * 0.55, z: p.z + Math.sin(p.base) * 0.55 }));
  const spiderY = (k: number, time: number) => SPIDERS[k].p.top + 1.25 + Math.sin(time * 1.6 + k * 1.1) * 0.85;
  const isNight = () => !!cfg.night?.active();
  const saveKey = () => (isNight() ? cfg.night!.saveKey : cfg.saveKey);

  const newClimber = (who: number): Climber => ({ who, k: 0, u: 0, wait: 0, x: 0, y: G0, z: 0, face: 0, sp: 0, air: false, vy: 0, done: false, place: 0, pose: null, mood: 'idle', look: 'kusut', speed: who < 0 ? (cfg.heroSpeed ?? 1) : animals[who].speed, sx: 0, sy: 0, sz: 0 });
  const state = {
    phase: 'idle' as Phase,
    t: 0,
    time: 0,
    floor: 0,
    ck: 0,
    mints: MINTS.map(() => false),
    got: 0,
    hits: 0,
    falls: 0,
    hitCool: 0,
    finished: 0,
    balls: Array.from({ length: 10 }, (): Ball => ({ live: false, p: null, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, y0: 0, color: 0 })),
    climbers: [newClimber(-1), ...animals.map((_, i) => newClimber(i))],
    cam: null as null | { distance: number },
    invul: false,
    bell: 0,
    /** hazard time (runs faster in the night race) */
    htime: 0,
    hz: 1,
    rz: 1,
    night: false,
    riding: null as null | { i: number; s: number },
    swingS: SWINGS.map(() => 0),
    /** the last steady pad she stood on: a fall brings her back there, not all the way to the balcony */
    safe: null as null | { x: number; y: number; z: number; face: number },
  };
  const T = (): ClimbTexts => (isNight() ? { ...cfg.texts(), ...cfg.night!.texts() } : cfg.texts());
  const score = () => {
    let s = state.floor * 100 + state.got * 25;
    if (state.phase === 'done' && state.floor >= N) s += Math.max(0, Math.round(cfg.timeBonus - 4 * state.t)) + (state.hits + state.falls === 0 ? 200 : 0);
    return s;
  };
  const starsOf = (s: number) => (s >= cfg.stars[1] ? 3 : s >= cfg.stars[0] ? 2 : 1);
  const starStr = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
  const fmt = (t: number) => (useGame.getState().save.settings.language === 'id' ? t.toFixed(1).replace('.', ',') : t.toFixed(1));
  const heroName = (look: 'anet' | 'kusut') => (look === 'anet' ? tr().dialogue.speakers.anett : tr().dialogue.speakers.kusut);
  const nameOf = (c: Climber) => (c.who < 0 ? heroName(c.look) : animals[c.who].name());
  const iconOf = (c: Climber) => (c.who < 0 ? (c.look === 'anet' ? '👧' : '🌿') : animals[c.who].emoji);
  /** the player's place right now: 1 + climbers further up the route */
  const place = () => {
    const mine = state.floor * 10 + 5;
    return 1 + state.climbers.filter((c) => c.done || ROUTE[c.k].floor * 10 + (ROUTE[c.k].balc !== undefined ? 0 : 5) > mine).length;
  };

  const resetCourse = () => {
    PADS.forEach((p) => {
      p.st = 0;
      p.tm = 0;
      p.a = p.base;
      p.x = p.plat.x = C.x + Math.cos(p.base) * R;
      p.z = p.plat.z = C.z + Math.sin(p.base) * R;
      p.cur = p.plat.top = p.top;
      p.plat.bottom = p.top - 0.5;
    });
    state.balls.forEach((b) => (b.live = false));
  };
  const climbersHome = () => {
    state.climbers.forEach((c, i) => {
      if (c.who < 0) c.look = heroLook.current === 'anet' ? 'kusut' : 'anet';
      const s = at(th(0) + 0.45 + i * 0.22, 7.2 + (i % 2) * 0.6);
      Object.assign(c, { k: 0, u: 0, wait: 0, x: s.x, y: cfg.ground(s.x, s.z), z: s.z, sp: 0, air: false, vy: 0, done: false, place: 0, pose: null, mood: 'idle' });
      c.face = Math.atan2(C.x - s.x, C.z - s.z);
    });
  };
  climbersHome();

  const begin = () => {
    resetCourse();
    climbersHome();
    const night = isNight();
    Object.assign(state, { safe: null, phase: 'count', t: 0, floor: 0, ck: 0, got: 0, hits: 0, falls: 0, hitCool: 0, finished: 0, night, hz: night ? cfg.night!.hazard : 1, rz: night ? cfg.night!.rivals : 1 });
    state.mints = MINTS.map(() => false);
    const s = at(th(0) + 0.05, 6.4);
    const first = PADS[0];
    player.teleport(s.x, G0, s.z, Math.atan2(first.x - s.x, first.z - s.z));
    // the climbers line up beside the player at the start
    state.climbers.forEach((c, i) => {
      const q = at(th(0) + 0.22 + i * 0.16, 6.0 + (i % 2) * 1.1);
      Object.assign(c, { x: q.x, z: q.z, y: G0, wait: 0.15 * i });
      c.face = Math.atan2(first.x - q.x, first.z - q.z);
    });
    audio.sfx('whoosh');
    const hero = state.climbers[0];
    toast('🏁', T().towerRivalIntro(nameOf(hero)), iconOf(hero), 2600);
  };

  const back = () => {
    const sf = state.safe;
    if (sf && sf.y > BALCONIES[state.ck].top - 0.5) {
      player.teleport(sf.x, sf.y + 0.05, sf.z, sf.face);
      state.falls++;
      state.hitCool = 1.2;
      audio.sfx('pop', { pitch: 0.8 });
      toast('🍃', T().towerFall, '💫', 1400);
      return;
    }
    const b = BALCONIES[state.ck];
    const s = state.ck === 0 ? at(th(0) + 0.05, 6.4) : at(b.a);
    const next = PADS.find((p) => p.floor === state.ck) ?? PADS[PADS.length - 1];
    player.teleport(s.x, b.top + 0.05, s.z, Math.atan2(next.x - s.x, next.z - s.z));
    state.falls++;
    state.hitCool = 1;
    audio.sfx('pop', { pitch: 0.8 });
    toast('🍃', T().towerFall, '💫', 1400);
  };

  const hit = (dx: number, dz: number) => {
    if (state.hitCool > 0 || state.invul || state.riding) return;
    state.hitCool = 1;
    state.hits++;
    player.knock = { vx: dx * 1.6, vy: 3, vz: dz * 1.6 };
    audio.sfx('pop', { pitch: 1.3, volume: 0.9 });
    spawnBurst(player.position.x, player.position.y + 1, player.position.z, '#ffffff', 10, { speed: 2 });
  };

  const end = (kind: 'top' | 'left') => {
    const g = useGame.getState();
    useRaceHud.setState({ hud: null });
    if (kind === 'left') {
      state.phase = 'idle';
      toast('🏁', T().towerLeft, '🚶');
      resetCourse();
      climbersHome();
      return;
    }
    state.phase = 'done';
    state.finished++;
    const myPlace = state.finished;
    const sc = score();
    const st = starsOf(sc);
    const look = heroLook.current;
    const key = saveKey();
    const prev = g.save[key];
    const best = prev?.[look];
    audio.sfx('cheer');
    audio.sfx('achievement');
    g.playEmote('celebrate', 2.5);
    cfg.cheer();
    const colors = ['#ff6fae', '#ffcf3a', '#5ab8ff', '#9df07a'];
    for (let i = 0; i < 8; i++) window.setTimeout(() => spawnBurst(C.x + (Math.random() - 0.5) * 5, TOP + 2 + Math.random() * 2, C.z + (Math.random() - 0.5) * 5, colors[i % 4], 26, { speed: 3 }), i * 140);
    const isNew = !best || sc > best.score;
    const hero = state.climbers[0];
    let line = hero.done ? T().towerRivalFirst(nameOf(hero)) : T().towerBeatRival(nameOf(hero));
    if (animals.length && T().towerPlace) line = T().towerPlace!(myPlace, state.climbers.length + 1);
    toast(T().towerTop, T().towerResult(sc, fmt(state.t), state.got, state.hits, state.falls), '🔔', 4200);
    window.setTimeout(() => toast(T().towerStars(starStr(st)) + (isNew ? ' · ' + T().best : ''), line, '🏆', 4000), 900);
    if (!g.save.achievements.includes(cfg.badges.top)) rewardAcorns(8);
    const B = cfg.badges;
    g.unlockAchievement(B.top, ACHIEVEMENTS[B.top].title, ACHIEVEMENTS[B.top].icon);
    if (B.clean && state.hits + state.falls === 0) g.unlockAchievement(B.clean, ACHIEVEMENTS[B.clean].title, ACHIEVEMENTS[B.clean].icon);
    const champ = state.night ? cfg.night?.champ : B.champ;
    if (champ && myPlace === 1) g.unlockAchievement(champ, ACHIEVEMENTS[champ].title, ACHIEVEMENTS[champ].icon);
    if (state.got === MINTS.length) g.unlockAchievement(B.mints, ACHIEVEMENTS[B.mints].title, ACHIEVEMENTS[B.mints].icon);
    if (isNew) patchSave({ [key]: { ...(prev ?? {}), [look]: { score: sc, stars: st, time: Math.round(state.t * 10) / 10, place: animals.length ? myPlace : undefined } } });
    window.setTimeout(() => {
      if (state.phase !== 'done') return;
      state.phase = 'idle';
      resetCourse();
      climbersHome();
    }, 7000);
  };

  /** a climber hops from route point to route point, pausing to think between hops */
  const climberLogic = (c: Climber, dt: number) => {
    if (c.done) {
      c.sp = 0;
      c.air = false;
      c.pose = 'celebrate';
      c.mood = 'cheer';
      return;
    }
    if (c.wait > 0) {
      c.wait -= dt;
      const a = ROUTE[c.k];
      c.x = a.pad ? a.pad.x : a.x;
      c.z = a.pad ? a.pad.z : a.z;
      c.y = c.k === 0 && state.phase === 'count' ? c.y : a.pad ? a.pad.cur : a.y;
      c.sp = 0;
      c.air = false;
      c.vy = 0;
      if (c.mood === 'hop') c.mood = 'idle';
      return;
    }
    if (state.phase !== 'run') return;
    const a = ROUTE[c.k];
    const b = ROUTE[c.k + 1];
    if (!b) {
      c.done = true;
      state.finished++;
      c.place = state.finished;
      audio.sfx('star', { pitch: 0.8, volume: 0.6 });
      const text = c.who >= 0 && T().towerAnimalTop ? T().towerAnimalTop!(nameOf(c), c.place) : T().towerRivalFirst(nameOf(c));
      toast('🔔', text, iconOf(c), 2200);
      state.bell = 1;
      return;
    }
    const ax = c.u === 0 ? c.x : a.pad ? a.pad.x : a.x;
    const az = c.u === 0 ? c.z : a.pad ? a.pad.z : a.z;
    const ay = c.u === 0 ? c.y : a.pad ? a.pad.cur : a.y;
    const bx = b.pad ? b.pad.x : b.x;
    const bz = b.pad ? b.pad.z : b.z;
    const by = b.pad ? b.pad.cur : b.y;
    const dur = 0.62;
    if (c.u === 0) Object.assign(c, { sx: ax, sz: az, sy: ay });
    const s = c;
    c.u += dt / dur;
    const u = Math.min(1, c.u);
    c.x = s.sx + (bx - s.sx) * u;
    c.z = s.sz + (bz - s.sz) * u;
    const lift = (b.pad?.kind === 'bounce' || a.pad?.kind === 'bounce' ? 1.8 : 1.0) + Math.max(0, by - s.sy) * 0.3;
    c.y = s.sy + (by - s.sy) * u + Math.sin(u * Math.PI) * lift;
    c.vy = Math.cos(u * Math.PI) * lift * 4;
    c.air = u > 0.02 && u < 0.98;
    c.mood = 'hop';
    c.pose = null;
    c.sp = Math.hypot(bx - s.sx, bz - s.sz) / dur;
    c.face += angleDelta(c.face, Math.atan2(bx - s.sx, bz - s.sz)) * damp(10, dt);
    if (u >= 1) {
      c.k++;
      c.u = 0;
      c.x = bx;
      c.z = bz;
      c.y = by;
      // the pauses add up to about a minute for a six-floor climb; a longer think now and then
      c.wait = (1.0 + Math.random() * 0.55 + (b.floor >= 2 && Math.random() < 0.12 ? 2.2 : 0)) / (c.speed * state.rz);
      // animals sometimes slip on the harder floors and start again from their last balcony
      if (c.who >= 0 && b.pad && b.floor >= 2 && Math.random() < 0.05) {
        let k = c.k;
        while (k > 0 && ROUTE[k].balc === undefined) k--;
        c.k = k;
        c.mood = 'sad';
        c.wait = 1.6;
        const r = ROUTE[k];
        Object.assign(c, { x: r.x, z: r.z, y: r.y });
        spawnBurst(bx, by, bz, '#ffffff', 10, { speed: 2 });
        audio.sfx('pop', { pitch: 0.7, volume: 0.5 });
        if (T().towerSlip && Math.hypot(player.position.x - bx, player.position.z - bz) < 14) toast('💫', T().towerSlip!(nameOf(c)), iconOf(c), 1500);
      }
    }
  };

  const hookObj = { state, start: () => begin(), PADS, BALCONIES, MINTS, ROUTE, G0, TOP, score, place, N, SWINGS, ropeEnd, SPIDERS };
  if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>)[cfg.hook] = hookObj;

  // --------------------------------------------------------------- drawing helpers

  function HeroClimber({ c }: { c: Climber }) {
    const g = useRef<THREE.Group>(null!);
    const [look, setLook] = useState(c.look);
    const motion = useMemo(() => (): BodyMotion => ({ sp: c.sp, air: c.air, vy: c.vy, pose: c.pose, emote: null }), [c]);
    const eq = useMemo(() => ({}), []);
    useFrame(() => {
      if (c.look !== look) setLook(c.look);
      if (!g.current) return;
      g.current.position.set(c.x, c.y, c.z);
      g.current.rotation.y = c.face;
    });
    return <group ref={g}>{look === 'anet' ? <AnetBody motion={motion} eq={eq} /> : <HeroBody look="kusut" motion={motion} eq={eq} />}</group>;
  }

  function AnimalClimber({ c }: { c: Climber }) {
    const parts = useRef<Parts | null>(null);
    const root = useRef<THREE.Group>(null!);
    const an = animals[c.who];
    const v = useMemo(() => ({ species: an.species, x: 0, z: 0, face: 0, act: 'watch' as const, scale: 1.1, cloth: an.cloth, phase: c.who }), [an, c.who]);
    const face = useRef(c.face);
    useFrame(({ clock }, dt) => {
      const p = parts.current;
      const g = root.current;
      if (!p || !g) return;
      const t = clock.elapsedTime + c.who * 1.3;
      face.current += angleDelta(face.current, c.face) * damp(8, dt);
      g.position.set(c.x, c.y, c.z);
      g.rotation.y = face.current;
      let bob = Math.abs(Math.sin(t * 2)) * 0.03;
      let arm = 0.35;
      if (c.mood === 'cheer') {
        bob = Math.abs(Math.sin(t * 9)) * 0.2;
        arm = 2.6 + Math.sin(t * 12) * 0.3;
      } else if (c.mood === 'hop') arm = 1.6 + Math.sin(t * 20) * 0.3;
      else if (c.mood === 'sad') arm = 0.1;
      p.root.position.set(0, bob, 0);
      p.armL.rotation.set(0, 0, arm);
      p.armR.rotation.set(0, 0, -arm);
      p.head.rotation.set(c.mood === 'sad' ? 0.35 : Math.sin(t * 0.9) * 0.06, 0, 0);
    });
    return (
      <group ref={root}>
        <VillagerModel v={v} onParts={(p) => (parts.current = p)} />
      </group>
    );
  }

  function Balconies({ flags }: { flags: React.MutableRefObject<(THREE.MeshStandardMaterial | null)[]> }) {
    const geos = useMemo(() => BALCONIES.slice(1, N).map((b) => sector(b.a - 0.56, b.a + 0.44, CORE - 0.1, 7.0, 0.5)), []);
    return (
      <group position={[C.x, 0, C.z]}>
        {BALCONIES.slice(1, N).map((b, i) => {
          const f = { x: Math.cos(b.a + 0.34) * 6.5, z: Math.sin(b.a + 0.34) * 6.5 };
          return (
            <group key={b.i}>
              <mesh geometry={geos[i]} position={[0, b.top - 0.5, 0]} castShadow receiveShadow>
                <meshStandardMaterial color={cfg.balcony.top} roughness={0.5} />
              </mesh>
              <mesh position={[f.x, b.top + 1.1, f.z]}>
                <cylinderGeometry args={[0.06, 0.06, 2.2, 6]} />
                <meshStandardMaterial color={cfg.balcony.flagPole} />
              </mesh>
              <mesh position={[f.x, b.top + 1.85, f.z]} rotation-z={-Math.PI / 2}>
                <coneGeometry args={[0.4, 0.9, 3]} />
                <meshStandardMaterial ref={(m) => (flags.current[b.i] = m)} color="#bbbbbb" />
              </mesh>
            </group>
          );
        })}
      </group>
    );
  }

  function Bell({ bell }: { bell: React.RefObject<THREE.Group | null> }) {
    const { x, z, post } = cfg.bell;
    return (
      <group position={[C.x + x, TOP, C.z + z]}>
        <mesh position={[0, 1.7, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 3.4, 8]} />
          <meshStandardMaterial color={post} />
        </mesh>
        <mesh position={[0, 3.4, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.06, 0.06, 0.9, 6]} />
          <meshStandardMaterial color={post} />
        </mesh>
        <group ref={bell} position={[0, 3.4, 0]}>
          <mesh position={[0, -0.75, 0]} castShadow>
            <cylinderGeometry args={[0.35, 0.85, 1.1, 24, 1, true]} />
            <meshStandardMaterial color="#ffc21a" metalness={0.5} roughness={0.25} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, -0.25, 0]}>
            <sphereGeometry args={[0.36, 16, 10]} />
            <meshStandardMaterial color="#ffc21a" metalness={0.5} roughness={0.25} />
          </mesh>
          <mesh position={[0, -1.25, 0]}>
            <sphereGeometry args={[0.14, 10, 8]} />
            <meshStandardMaterial color="#b07a10" />
          </mesh>
        </group>
      </group>
    );
  }

  const UP = new THREE.Vector3(0, 1, 0);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  /** a round, friendly spider: a fuzzy body, big eyes and a smile */
  function DefaultSpider() {
    return (
      <group>
        <mesh castShadow>
          <sphereGeometry args={[0.28, 14, 10]} />
          <meshStandardMaterial color="#3a2a4a" roughness={0.9} />
        </mesh>
        {[-0.1, 0.1].map((x) => (
          <group key={x} position={[x, 0.06, 0.22]}>
            <mesh>
              <sphereGeometry args={[0.08, 10, 8]} />
              <meshStandardMaterial color="#ffffff" />
            </mesh>
            <mesh position={[0, 0, 0.06]}>
              <sphereGeometry args={[0.04, 8, 6]} />
              <meshBasicMaterial color="#111111" />
            </mesh>
          </group>
        ))}
        {[-1, 1].flatMap((side) =>
          [0.5, 0, -0.5].map((a) => (
            <mesh key={side + ':' + a} position={[side * 0.3, -0.05, a * 0.3]} rotation={[0, 0, side * 0.9]}>
              <cylinderGeometry args={[0.025, 0.025, 0.36, 5]} />
              <meshStandardMaterial color="#3a2a4a" />
            </mesh>
          )),
        )}
      </group>
    );
  }

  /** the champion board at the foot of the tower: the best climb of Anet and of Greg (and the night race) */
  function boardTexture(lines: { text: string; size: number; color: string }[], bg: string, frame: string) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 384;
    const g = c.getContext('2d')!;
    g.fillStyle = frame;
    g.fillRect(0, 0, 512, 384);
    g.fillStyle = bg;
    g.fillRect(14, 14, 484, 356);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let y = 62;
    lines.forEach((l) => {
      let size = l.size;
      do g.font = `bold ${size}px sans-serif`;
      while (g.measureText(l.text).width > 460 && --size > 12);
      g.fillStyle = l.color;
      g.fillText(l.text, 256, y);
      y += l.size * 1.45 + 8;
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  function Board() {
    const lang = useGame((s) => s.save.settings.language);
    const day = useGame((s) => s.save[cfg.saveKey]);
    const nightBest = useGame((s) => (cfg.night ? s.save[cfg.night.saveKey] : undefined));
    const tex = useMemo(() => {
      const t = cfg.texts();
      const line = (b: { score: number; stars: number; time: number; place?: number } | undefined, look: 'anet' | 'kusut') =>
        `${heroName(look)}: ${b ? `${b.score} ${starStr(b.stars)}${b.place ? ` · #${b.place}` : ''} · ${fmt(b.time)}s` : t.boardNone}`;
      const lines = [
        { text: t.boardTitle, size: 40, color: cfg.sign.fg },
        { text: line(day?.anet, 'anet'), size: 30, color: cfg.sign.fg },
        { text: line(day?.kusut, 'kusut'), size: 30, color: cfg.sign.fg },
      ];
      if (cfg.night && t.boardNight) {
        const n = (look: 'anet' | 'kusut') => `${heroName(look)} ${nightBest?.[look] ? `${nightBest[look]!.score} ${starStr(nightBest[look]!.stars)}` : '–'}`;
        lines.push({ text: t.boardNight, size: 30, color: '#ffe27a' });
        lines.push({ text: nightBest ? `${n('anet')} · ${n('kusut')}` : (t.boardNightHint ?? '–'), size: 26, color: '#ffe27a' });
      }
      return boardTexture(lines, cfg.sign.bg, cfg.sign.frame);
    }, [lang, day, nightBest]);
    const b = at(cfg.th0 - 0.2, 9.0);
    const y = cfg.ground(b.x, b.z);
    const rot = Math.atan2(b.x - C.x, b.z - C.z);
    return (
      <group position={[b.x, y, b.z]} rotation-y={rot}>
        {[-1.15, 1.15].map((x) => (
          <mesh key={x} position={[x, 1.1, -0.02]} castShadow>
            <cylinderGeometry args={[0.07, 0.08, 2.2, 6]} />
            <meshStandardMaterial color={cfg.sign.wood} />
          </mesh>
        ))}
        <mesh position={[0, 1.55, 0.03]} castShadow>
          <boxGeometry args={[2.5, 1.85, 0.06]} />
          <meshStandardMaterial color={cfg.sign.frame} />
        </mesh>
        <mesh position={[0, 1.55, 0.065]}>
          <planeGeometry args={[2.4, 1.8]} />
          <meshStandardMaterial map={tex} roughness={0.8} />
        </mesh>
      </group>
    );
  }

  // --------------------------------------------------------------- the component

  function Climb() {
    const lang = useGame((s) => s.save.settings.language);
    const nightNow = useGame(() => isNight());
    const t = useMemo(() => T(), [lang, nightNow]); // eslint-disable-line react-hooks/exhaustive-deps
    const padRefs = useRef<(THREE.Group | null)[]>([]);
    const barRefs = useRef<(THREE.Group | null)[]>([]);
    const ballRefs = useRef<(THREE.Group | null)[]>([]);
    const mintRefs = useRef<(THREE.Group | null)[]>([]);
    const ropeRefs = useRef<(THREE.Mesh | null)[]>([]);
    const knotRefs = useRef<(THREE.Mesh | null)[]>([]);
    const spiderRefs = useRef<(THREE.Group | null)[]>([]);
    const flags = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
    const bell = useRef<THREE.Group>(null);
    const cloud = useRef<THREE.Group>(null);
    const lastHud = useRef(0);
    const btn = at(cfg.th0, 8.6);
    const signP = at(cfg.th0 + 0.17, 8.8);
    const cloudP = { x: C.x + cfg.cloud.dx, z: C.z + cfg.cloud.dz };

    useEffect(() => {
      const w = getWorldPhysics();
      const mine = [CORE_PLAT, SUMMIT_PLAT, ...BALC_PLATS, ...PADS.map((p) => p.plat)];
      w.platforms.push(...mine);
      resetCourse();
      const offs = [
        registerInteractable({
          id: cfg.idPrefix + '-btn',
          x: btn.x,
          z: btn.z,
          radius: 1.6,
          approach: 1.0,
          verb: 'touch',
          label: () => T().towerTalk,
          enabled: () => state.phase === 'idle' && player.position.y < G0 + 1.5,
          onInteract: () => {
            const g = useGame.getState();
            g.openDialogue((g.save[saveKey()] === undefined ? T().towerIntro : T().towerAgain) as unknown as DialogueLine[], begin);
          },
        }),
        registerInteractable({
          id: cfg.idPrefix + '-cloud',
          x: cloudP.x,
          z: cloudP.z,
          radius: 2.2,
          approach: 0.9,
          verb: 'touch',
          label: () => T().towerDown,
          enabled: () => player.position.y > TOP - 1 && state.phase !== 'run' && state.phase !== 'count',
          onInteract: () => {
            const s = at(cfg.th0 + 0.3, 9.5);
            audio.sfx('whoosh', { pitch: 0.8 });
            spawnBurst(player.position.x, player.position.y + 0.6, player.position.z, '#ffffff', 20, { speed: 2 });
            player.teleport(s.x, cfg.ground(s.x, s.z), s.z, Math.atan2(s.x - C.x, s.z - C.z));
          },
        }),
      ];
      return () => {
        if (state.riding) {
          state.riding = null;
          player.ride = null;
        }
        offs.forEach((o) => o());
        w.platforms = w.platforms.filter((p) => !mine.includes(p));
        if (state.phase === 'count' || state.phase === 'run') useRaceHud.setState({ hud: null });
        state.phase = 'idle';
        if (state.cam) {
          cameraState.orbit = null;
          cameraState.distance = state.cam.distance;
          state.cam = null;
        }
        climbersHome();
      };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useFrame((_, rawDt) => {
      const dt = Math.min(rawDt, 0.05);
      const p = player.position;
      // only once she is up on the tower (or racing): walking round its foot keeps the normal camera
      const near = (Math.hypot(p.x - C.x, p.z - C.z) < R + 2.5 && p.y > G0 + 1.5) || state.phase === 'run' || state.phase === 'count';
      // the camera swings round to look in at the core while the player is at the tower
      if (near && !state.cam) {
        state.cam = { distance: cameraState.distance };
        cameraState.orbit = { x: C.x, z: C.z };
        cameraState.distance = Math.max(cameraState.distance, 7);
        // a little higher, so the next pad shows over her shoulder
        cameraState.pitch = Math.max(cameraState.pitch, 0.42);
      } else if (!near && state.cam) {
        cameraState.orbit = null;
        cameraState.distance = state.cam.distance;
        state.cam = null;
      }
      if (state.phase === 'idle' && state.climbers[0].look === heroLook.current) climbersHome();
      if (frozen()) return;
      state.time += dt;
      const hz = state.phase === 'idle' ? (isNight() ? cfg.night!.hazard : 1) : state.hz;
      const hdt = dt * hz;
      state.htime += hdt;
      state.hitCool = Math.max(0, state.hitCool - dt);

      // ---------------------------------------------------- the course moves
      for (const pad of PADS) {
        const standing = player.grounded && Math.abs(p.y - pad.cur) < 0.06 && Math.hypot(p.x - pad.x, p.z - pad.z) < pad.r;
        if (pad.kind === 'slide') {
          // small, slow and nearly in step with its neighbours, so the gap to the next pad hardly changes
          const na = pad.base + Math.sin(state.htime * 0.8 + pad.j * 0.35) * 0.12;
          const nx = C.x + Math.cos(na) * R;
          const nz = C.z + Math.sin(na) * R;
          pad.dx = nx - pad.x;
          pad.dz = nz - pad.z;
          pad.a = na;
          pad.x = pad.plat.x = nx;
          pad.z = pad.plat.z = nz;
          if (standing) {
            p.x += pad.dx;
            p.z += pad.dz;
          }
        } else if (pad.kind === 'lift') {
          const ny = pad.top + Math.sin(state.htime * 1.0 + pad.j * 1.9 + pad.floor) * 0.45;
          pad.dy = ny - pad.cur;
          pad.cur = pad.plat.top = ny;
          pad.plat.bottom = ny - 0.5;
          if (standing) p.y += pad.dy;
        } else if (pad.kind === 'crumble') {
          if (pad.st === 0 && standing) {
            pad.st = 1;
            pad.tm = 0;
            audio.sfx('tap', { pitch: 0.6, volume: 0.6 });
          } else if (pad.st === 1) {
            pad.tm += hdt;
            if (pad.tm > 1.5) {
              pad.st = 2;
              pad.tm = 0;
              pad.plat.top = -99;
              audio.sfx('pop', { pitch: 0.6, volume: 0.7 });
            }
          } else if (pad.st === 2) {
            pad.tm += dt;
            if (pad.tm > 1.8) {
              pad.st = 0;
              pad.tm = 0;
              pad.plat.top = pad.top;
            }
          }
        } else if (pad.kind === 'bounce' || pad.kind === 'web') {
          if (Math.hypot(p.x - pad.x, p.z - pad.z) < pad.r && Math.abs(p.y - pad.top) < 0.3) pad.boing = 1;
          pad.boing = Math.max(0, pad.boing - dt * 3);
        }
      }
      for (const b of BARS) b.ang += b.sp * hdt;

      // balls roll across the pads during a climb
      for (const e of EMITTERS) {
        e.t -= dt;
        if (e.t <= 0 && (state.phase === 'run' || state.phase === 'count')) {
          e.t = (3.3 + Math.random() * 0.8) / hz;
          const ball = state.balls.find((b) => !b.live);
          if (ball) {
            const tx = -Math.sin(e.p.a);
            const tz = Math.cos(e.p.a);
            const dir = e.p.j % 2 ? 1 : -1;
            Object.assign(ball, { live: true, p: e.p, x: e.p.x - tx * dir * 1.2, z: e.p.z - tz * dir * 1.2, y: e.p.top + 0.42, vx: tx * dir * 1.9 * hz, vz: tz * dir * 1.9 * hz, vy: 0, y0: e.p.top, color: Math.floor(Math.random() * cfg.ballColors) });
          }
        }
      }
      for (const b of state.balls) {
        if (!b.live) continue;
        if (b.p && (b.x - b.p.x) ** 2 + (b.z - b.p.z) ** 2 > (b.p.r + 0.3) ** 2) b.p = null;
        if (!b.p) {
          b.vy -= 24 * dt;
          b.y += b.vy * dt;
        }
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        if (b.y < b.y0 - 6) b.live = false;
      }

      // swing ropes: swing to and fro; jump at a hand-hold and it carries you across
      SWINGS.forEach((w, i) => (state.swingS[i] = (1 - Math.cos(state.htime * SWING_W + w.phase)) / 2));
      if (state.riding) {
        const r = state.riding;
        const w = SWINGS[r.i];
        r.s = Math.min(1, r.s + dt * 0.8 * hz);
        state.swingS[r.i] = r.s;
        const e = ropeEnd(w, r.s);
        player.ride = { x: e.x, y: e.y - 1.15, z: e.z, facing: w.face, pose: 'climb' };
        if (r.s >= 1) {
          state.riding = null;
          player.ride = null;
          // the rope swings on from the far side
          w.phase = Math.PI - state.htime * SWING_W;
          player.teleport(w.b.x, w.dst.y + 0.12, w.b.z, w.face);
          audio.sfx('land', { volume: 0.7 });
        }
      } else if (!player.ride) {
        for (let i = 0; i < SWINGS.length; i++) {
          const w = SWINGS[i];
          const sNow = state.swingS[i];
          if (sNow > 0.85) continue;
          const e = ropeEnd(w, sNow);
          if (Math.hypot(p.x - e.x, p.y + 1.15 - e.y, p.z - e.z) > 1.5) continue;
          state.riding = { i, s: sNow };
          audio.sfx('whoosh', { pitch: 1.3 });
          spawnBurst(e.x, e.y, e.z, '#ffffff', 8, { speed: 1.4 });
          break;
        }
      }

      // ---------------------------------------------------- the climb
      if (state.phase === 'count') {
        const before = Math.ceil(COUNT - state.t);
        state.t += dt;
        const after = Math.ceil(COUNT - state.t);
        if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
        state.climbers.forEach((c) => climberLogic(c, 0));
        if (state.t >= COUNT) {
          state.phase = 'run';
          state.t = 0;
          audio.sfx('whoosh', { pitch: 1.2 });
          // everyone sets off from where they stand
          state.climbers.forEach((c) => (c.wait = 0.05 + Math.random() * 0.4));
        }
      } else if (state.phase === 'run') {
        state.t += dt;
        state.climbers.forEach((c) => climberLogic(c, dt));
        if (player.grounded) {
          for (const b of BALCONIES) {
            if (b.i <= state.floor || Math.abs(p.y - b.top) > 0.12) continue;
            const onIt = b.i === N ? Math.hypot(p.x - C.x, p.z - C.z) < SUMMIT_R + 0.1 : b.discs.some((d) => Math.hypot(p.x - d.x, p.z - d.z) < d.r + 0.1);
            if (!onIt) continue;
            state.floor = b.i;
            state.ck = b.i;
            if (b.i === N) {
              state.bell = 1;
              audio.sfx('star', { pitch: 1.6 });
              audio.sfx('magic', { pitch: 1.2 });
              end('top');
            } else {
              flags.current[b.i]?.color.set('#2fbf8f');
              audio.sfx('star', { pitch: 1 + b.i * 0.08 });
              spawnBurst(p.x, p.y + 1, p.z, '#2fbf8f', 14, { speed: 2 });
              toast('🚩', t.towerFloor(b.i + 1, t.floors[b.i]), '🏁', 1800);
            }
            break;
          }
        }
        if (state.phase === 'run') {
          // remember the last steady pad (not one that falls, slides or bobs) as her checkpoint
          if (player.grounded) {
            for (const pad of PADS) {
              if (pad.kind === 'crumble' || pad.kind === 'lift' || pad.kind === 'slide' || pad.kind === 'swing') continue;
              if (Math.abs(p.y - pad.top) > 0.08 || Math.hypot(p.x - pad.x, p.z - pad.z) > pad.r - 0.2) continue;
              if (pad.top < BALCONIES[state.ck].top - 0.5) continue;
              if (!state.safe || state.safe.y !== pad.top || Math.hypot(state.safe.x - pad.x, state.safe.z - pad.z) > 0.01) {
                const next = PADS.find((q) => q.floor === pad.floor && q.j === pad.j + 1);
                const to = next ?? { x: C.x + Math.cos(th(pad.floor + 1)) * R, z: C.z + Math.sin(th(pad.floor + 1)) * R };
                state.safe = { x: pad.x, y: pad.top, z: pad.z, face: Math.atan2(to.x - pad.x, to.z - pad.z) };
              }
              break;
            }
          }
          if (p.y < Math.max(BALCONIES[state.ck].top, (state.safe?.y ?? -99)) - 3.5) back();
          for (const b of BARS) {
            const by = b.p.top + 0.55;
            if (p.y > by + 0.25 || p.y + 1.4 < by) continue;
            const ex = Math.cos(b.ang) * b.L;
            const ez = -Math.sin(b.ang) * b.L;
            const u = Math.max(-1, Math.min(1, ((p.x - b.p.x) * ex + (p.z - b.p.z) * ez) / (b.L * b.L)));
            const cx = b.p.x + ex * u;
            const cz = b.p.z + ez * u;
            if (Math.hypot(p.x - cx, p.z - cz) < 0.4) {
              const s = Math.sign(b.sp) * (u >= 0 ? 1 : -1);
              hit((-ez / b.L) * s, (ex / b.L) * s);
            }
          }
          for (const b of state.balls)
            if (b.live && Math.hypot(p.x - b.x, p.z - b.z) < 0.65 && p.y < b.y + 0.25 && p.y + 1.2 > b.y - 0.4) {
              const l = Math.hypot(b.vx, b.vz) || 1;
              hit(b.vx / l, b.vz / l);
            }
          SPIDERS.forEach((sp, k) => {
            const sy = spiderY(k, state.htime);
            if (Math.hypot(p.x - sp.x, p.z - sp.z) < 0.35 && p.y < sy && p.y + 1.4 > sy) hit(Math.cos(sp.p.base), Math.sin(sp.p.base));
          });
          MINTS.forEach((m, i) => {
            if (state.mints[i] || Math.hypot(p.x - m.x, p.z - m.z) > 0.8 || Math.abs(p.y + 0.6 - m.y) > 1) return;
            state.mints[i] = true;
            state.got++;
            audio.sfx('coin', { pitch: 1.1 + (state.got % 3) * 0.1 });
            spawnBurst(m.x, m.y, m.z, '#ffd23f', 10, { speed: 1.6 });
          });
          if (Math.hypot(p.x - C.x, p.z - C.z) > C.r + 3 && p.y < G0 + 1) end('left');
        }
      } else if (state.phase === 'done') {
        state.climbers.forEach((c) => !c.done && climberLogic(c, dt * 2));
      }

      const now = performance.now();
      if (now - lastHud.current > 100) {
        lastHud.current = now;
        if (state.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - state.t), time: '0', n: 0, total: 0, me: 0, duck: 0 } });
        else if (state.phase === 'run') {
          let line = t.towerHud(score(), fmt(state.t), Math.min(N, state.floor + 1), state.got);
          if (animals.length) line += ` · 🏁 ${place()}/${state.climbers.length + 1}`;
          useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: line } });
        }
      }
    });

    // ------------------------------------------------------ drawing
    useFrame(({ clock }, rawDt) => {
      const dt = Math.min(rawDt, 0.05);
      const time = clock.elapsedTime;
      PADS.forEach((pad, i) => {
        const g = padRefs.current[i];
        if (!g) return;
        let y = pad.cur;
        let x = pad.x;
        if (pad.kind === 'crumble') {
          if (pad.st === 1) x += Math.sin(time * 50) * 0.06;
          else if (pad.st === 2) y -= pad.tm * 6;
          g.visible = !(pad.st === 2 && pad.tm > 0.6);
        }
        g.position.set(x, y, pad.z);
        if (pad.kind === 'bounce') {
          const s = Math.sin(time * 6 + i) * 0.03;
          g.scale.set(1 + pad.boing * 0.25 + s, 1 - pad.boing * 0.4 - s, 1 + pad.boing * 0.25 + s);
        }
      });
      BARS.forEach((b, i) => {
        const g = barRefs.current[i];
        if (g) g.rotation.y = b.ang;
      });
      state.balls.forEach((b, i) => {
        const m = ballRefs.current[i];
        if (!m) return;
        m.visible = b.live;
        if (!b.live) return;
        m.position.set(b.x, b.y, b.z);
        m.rotation.x += dt * 6;
        m.children.forEach((ch, k) => (ch.visible = k === b.color));
      });
      SWINGS.forEach((w, i) => {
        const rope = ropeRefs.current[i];
        const knot = knotRefs.current[i];
        if (!rope || !knot) return;
        const e = ropeEnd(w, state.swingS[i]);
        tmpA.set(w.pivot.x, w.pivot.y, w.pivot.z);
        tmpB.set(e.x, e.y, e.z);
        rope.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
        const len = tmpA.distanceTo(tmpB);
        rope.scale.set(1, len, 1);
        rope.quaternion.setFromUnitVectors(UP, tmpB.sub(tmpA).normalize());
        knot.position.set(e.x, e.y, e.z);
      });
      SPIDERS.forEach((sp, k) => {
        const g = spiderRefs.current[k];
        if (!g) return;
        const y = spiderY(k, state.htime);
        g.position.set(sp.x, y, sp.z);
        const thread = g.children[0];
        const top = sp.p.top + 3.4;
        thread.scale.set(1, top - y, 1);
        thread.position.set(0, (top - y) / 2, 0);
      });
      const show = state.phase === 'run' || state.phase === 'count';
      MINTS.forEach((_, i) => {
        const g = mintRefs.current[i];
        if (!g) return;
        g.visible = show && !state.mints[i];
        g.rotation.y = time * 2.5 + i;
      });
      if (state.phase === 'idle') flags.current.forEach((m) => m?.color.set('#bbbbbb'));
      if (bell.current) {
        state.bell = Math.max(0, state.bell - dt * 0.35);
        bell.current.rotation.z = Math.sin(time * 9) * 0.5 * state.bell;
      }
      if (cloud.current) cloud.current.position.y = TOP + 0.6 + Math.sin(time * 1.5) * 0.12;
    });

    const { Structure, PadBody, Sweep, Ball, Mint, Cloud, Button, Extra, Spider } = cfg;
    return (
      <group name={cfg.idPrefix}>
        <group position={[C.x, G0, C.z]}>
          <Structure g0={G0} n={N} />
        </group>
        <Balconies flags={flags} />
        <Bell bell={bell} />
        <group ref={cloud} position={[cloudP.x, TOP + 0.6, cloudP.z]}>
          <Cloud />
        </group>
        {PADS.map((pad, i) => (
          <group key={i}>
            <group ref={(g) => (padRefs.current[i] = g)} position={[pad.x, pad.top, pad.z]}>
              <PadBody p={pad} />
              {pad.kind === 'sweep' && (
                <>
                  <mesh position={[0, 0.3, 0]}>
                    <cylinderGeometry args={[0.08, 0.08, 0.6, 8]} />
                    <meshStandardMaterial color="#5a2a4a" />
                  </mesh>
                  <group ref={(g) => (barRefs.current[BARS.findIndex((b) => b.p === pad)] = g)} position={[0, 0.55, 0]}>
                    <Sweep />
                  </group>
                </>
              )}
            </group>
          </group>
        ))}
        {state.balls.map((_, i) => (
          <group key={i} ref={(m) => (ballRefs.current[i] = m)} visible={false}>
            {Array.from({ length: cfg.ballColors }, (_, k) => (
              <group key={k}>
                <Ball i={k} />
              </group>
            ))}
          </group>
        ))}
        {SWINGS.map((w, i) => {
          const armLen = Math.hypot(w.pivot.x - C.x, w.pivot.z - C.z) - CORE + 0.3;
          const armA = Math.atan2(w.pivot.z - C.z, w.pivot.x - C.x);
          return (
            <group key={i}>
              <mesh position={[C.x + Math.cos(armA) * (CORE + armLen / 2 - 0.3), w.pivot.y + 0.1, C.z + Math.sin(armA) * (CORE + armLen / 2 - 0.3)]} rotation={[0, -armA, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.13, 0.18, armLen, 8]} />
                <meshStandardMaterial color={cfg.rope?.arm ?? '#8a5a33'} roughness={0.9} />
              </mesh>
              <mesh ref={(m) => (ropeRefs.current[i] = m)}>
                <cylinderGeometry args={[0.05, 0.05, 1, 6]} />
                <meshStandardMaterial color={cfg.rope?.color ?? '#c9955e'} roughness={0.8} />
              </mesh>
              <mesh ref={(m) => (knotRefs.current[i] = m)} castShadow>
                <sphereGeometry args={[0.16, 10, 8]} />
                <meshStandardMaterial color={cfg.rope?.color ?? '#c9955e'} emissive="#ffd23f" emissiveIntensity={0.35} roughness={0.6} />
              </mesh>
            </group>
          );
        })}
        {SPIDERS.map((_, k) => (
          <group key={k} ref={(g) => (spiderRefs.current[k] = g)}>
            <mesh>
              <cylinderGeometry args={[0.012, 0.012, 1, 4]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
            </mesh>
            {Spider ? <Spider /> : <DefaultSpider />}
          </group>
        ))}
        <Board />
        {MINTS.map((m, i) => (
          <group key={i} ref={(g) => (mintRefs.current[i] = g)} position={[m.x, m.y, m.z]} visible={false}>
            <Mint />
          </group>
        ))}
        <Button x={btn.x} y={cfg.ground(btn.x, btn.z)} z={btn.z} />
        <Sign x={signP.x} z={signP.z} rot={Math.atan2(signP.x - C.x, signP.z - C.z)} lines={[t.tower, t.towerSub]} w={2.6} h={1.2} {...cfg.sign} ground={cfg.ground} />
        {state.climbers.map((c, i) => (c.who < 0 ? <HeroClimber key={i} c={c} /> : <AnimalClimber key={i} c={c} />))}
        {Extra && <Extra g0={G0} />}
      </group>
    );
  }

  return { Climb, state, hook: hookObj, at, th, G0, TOP, N, PADS };
}

/** a stick from the core out to a pad (for themes whose pads are held up by sticks or branches) */
export function padStick(p: PadInfo, core: number, ring: number, child: ReactNode) {
  const mid = (core + ring) / 2 - ring;
  return (
    <group rotation-y={-p.base} position={[0, -0.35, 0]}>
      <group position={[mid, 0, 0]}>{child}</group>
    </group>
  );
}
