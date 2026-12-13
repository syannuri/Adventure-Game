/**
 * The Root Run (Taman Rimba): Coach Rio's obstacle course over a mud pit. From the green start deck,
 * hop across three stumps that get higher, bounce on the big mushroom up to the tall stump (a
 * checkpoint), balance along the log beam, hop over the stepping stones and land on the yellow finish
 * deck. Touching the mud is a "splash!" and puts Anet back on the last deck or checkpoint she reached,
 * nothing worse. The clock runs from "Go!" to the finish; the best time is kept and a medal shown.
 * The first finish gives the Root Runner badge and acorns.
 */
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { registerInteractable } from '../interaction/interactions';
import { COURSE_A, COURSE_B, COURSE_DEFS, COURSE_FINISH, COURSE_HALF, COURSE_PLATFORMS, distToCourse, RIO, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { hostPose } from '../../worlds/EnchantedForest/Wildwood';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { frozen, toast } from './wildCommon';

const COUNT = 3;
const GOLD = 25;
const SILVER = 40;

type Phase = 'idle' | 'count' | 'run' | 'done';
export const run = {
  phase: 'idle' as Phase,
  t: 0,
  /** index of the last checkpoint deck reached */
  check: 0,
  splashes: 0,
};
if (typeof window !== 'undefined') (window as unknown as { __anettRun: unknown }).__anettRun = { run, start: () => begin(), COURSE_PLATFORMS };

export const medal = (s: number) => (s <= GOLD ? '🥇' : s <= SILVER ? '🥈' : '🥉');

/** stand Anet on platform i, facing along the course (west) */
function placeOn(i: number) {
  const p = COURSE_PLATFORMS[i];
  player.teleport(p.x, p.top, p.z, -Math.PI / 2);
}

function begin() {
  run.phase = 'count';
  run.t = 0;
  run.check = 0;
  run.splashes = 0;
  placeOn(0);
  audio.sfx('whoosh');
}

function end(kind: 'win' | 'left') {
  run.phase = 'done';
  useRaceHud.setState({ hud: null });
  const g = useGame.getState();
  if (kind === 'left') {
    toast('🏃', tr().wild.runLeft, '🚶');
  } else {
    const s = run.t;
    const best = g.save.runBest;
    const first = best === undefined;
    audio.sfx('cheer');
    audio.sfx('achievement');
    g.playEmote('celebrate', 2);
    hostPose.rio.cheer = true;
    window.setTimeout(() => (hostPose.rio.cheer = false), 3500);
    const fin = COURSE_PLATFORMS[COURSE_FINISH];
    const colors = ['#ff5a6e', '#ffd23f', '#4aa8ff', '#9df07a'];
    for (let i = 0; i < 6; i++) window.setTimeout(() => spawnBurst(fin.x + (Math.random() - 0.5) * 3, fin.top + 2 + Math.random(), fin.z + (Math.random() - 0.5) * 3, colors[i % 4], 24, { speed: 3 }), i * 150);
    toast(tr().wild.runDone, tr().wild.runTime(s.toFixed(1), medal(s)), '🏁', 3200);
    if (!first && s < best) window.setTimeout(() => toast(tr().wild.runBest, tr().wild.runTime(s.toFixed(1), medal(s)), '⏱'), 1100);
    if (first) {
      g.unlockAchievement('root_runner', ACHIEVEMENTS.root_runner.title, ACHIEVEMENTS.root_runner.icon);
      rewardAcorns(6);
    }
    patchSave({ runBest: Math.round(Math.min(best ?? Infinity, s) * 10) / 10 });
  }
  window.setTimeout(() => {
    if (run.phase === 'done') run.phase = 'idle';
  }, 1500);
}

/** the platform Anet is standing on (or -1) */
function standingOn() {
  if (!player.grounded) return -1;
  const p = player.position;
  for (let i = 0; i < COURSE_PLATFORMS.length; i++) {
    const c = COURSE_PLATFORMS[i];
    if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < (c.r + 0.1) ** 2 && Math.abs(p.y - c.top) < 0.15) return i;
  }
  return -1;
}

const xMin = Math.min(COURSE_A.x, COURSE_B.x) - 0.6;
const xMax = Math.max(COURSE_A.x, COURSE_B.x) + 0.6;

export function RootRun() {
  const lastHud = useRef(0);
  useEffect(() => {
    const off = registerInteractable({
      id: 'rio',
      x: RIO.x,
      z: RIO.z,
      radius: 2.8,
      approach: 1.5,
      verb: 'talk',
      label: () => tr().wild.rioTalk,
      enabled: () => (run.phase === 'idle' || run.phase === 'done') && !useGame.getState().level.jeep.driving,
      onInteract: () => {
        const g = useGame.getState();
        const best = g.save.runBest;
        const lines = (best === undefined ? tr().wild.rioIntro : tr().wild.rioAgain(`${best.toFixed(1)} ${medal(best)}`)) as DialogueLine[];
        g.openDialogue(lines, begin);
      },
    });
    return () => {
      off();
      if (run.phase !== 'idle') {
        run.phase = 'idle';
        useRaceHud.setState({ hud: null });
      }
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (frozen()) return;
    if (run.phase === 'count') {
      const before = Math.ceil(COUNT - run.t);
      run.t += dt;
      const after = Math.ceil(COUNT - run.t);
      if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      // wait on the start deck
      const s = COURSE_PLATFORMS[0];
      if (Math.hypot(player.position.x - s.x, player.position.z - s.z) > s.r) placeOn(0);
      if (run.t >= COUNT) {
        run.phase = 'run';
        run.t = 0;
        audio.sfx('whoosh', { pitch: 1.2 });
      }
    } else if (run.phase === 'run') {
      run.t += dt;
      const p = player.position;
      const on = standingOn();
      if (on >= 0 && COURSE_DEFS[on].check && on > run.check) {
        run.check = on;
        audio.sfx('star', { pitch: 1.2 });
        spawnBurst(p.x, p.y + 1.2, p.z, '#9df07a', 16, { speed: 2 });
        toast('🚩', tr().wild.check, '🏃', 1400);
      }
      if (on === COURSE_FINISH) end('win');
      else if (player.grounded && on < 0 && p.y < terrainHeight(p.x, p.z) + 0.12 && distToCourse(p.x, p.z) < COURSE_HALF - 0.35 && p.x > xMin && p.x < xMax) {
        // into the mud: splash, back to the last checkpoint
        run.splashes++;
        audio.sfx('splash', { volume: 1 });
        spawnBurst(p.x, p.y + 0.2, p.z, '#7a5433', 26, { speed: 2.6 });
        toast('💦', tr().wild.splash, '🟤', 1300);
        placeOn(run.check);
      } else if (distToCourse(p.x, p.z) > 11) end('left');
    }
    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (run.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - run.t), time: '0', n: 0, total: 0, me: 0, duck: 0 } });
      else if (run.phase === 'run') useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: tr().wild.runHud(run.t.toFixed(1)) } });
    }
  });
  return null;
}
