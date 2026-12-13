/**
 * True-or-False Candy Quiz (Candy Play Zone): MC Mochi reads a sentence on the big board, and
 * everybody runs to the green ✔ half of the stage if it is true or the red ✘ half if it is false.
 * When the time runs out the answer is shown. Eight questions from a list of twenty; 6 right wins.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { registerInteractable } from '../interaction/interactions';
import { MOCHI, QUIZ, terrainHeight } from '../../worlds/CandyVillage/layout';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { Rival, RIVALS, rivalState, frozen, mochiCheer, mochiPose, toast } from './zoneCommon';

const COUNT = 3;
const ANSWER = 7;
const REVEAL = 2.4;
const ROUNDS = 8;
const WIN = 6;
const Y = terrainHeight(QUIZ.x, QUIZ.z);

type Phase = 'idle' | 'count' | 'ask' | 'reveal' | 'done';
export const quiz = {
  phase: 'idle' as Phase,
  t: 0,
  /** indexes into the question list */
  order: [] as number[],
  k: 0,
  score: 0,
  /** what Anet answered for the current question */
  answer: null as boolean | null,
  rivals: RIVALS.map((_, i) => ({ s: rivalState(QUIZ.x - 3 + i * 3, Y, QUIZ.z - QUIZ.d / 2 - 1.6, 0), pick: null as boolean | null, when: 0, tx: 0, tz: 0 })),
};
if (typeof window !== 'undefined') (window as unknown as { __anettQuiz: unknown }).__anettQuiz = { quiz, start: () => begin(), QUIZ, q: () => question() };

export const question = () => tr().candyZone.questions[quiz.order[quiz.k]];
/** which half is Anet standing on: true (✔, west), false (✘, east) or null (off the stage) */
export function sideAt(x: number, z: number): boolean | null {
  if (Math.abs(x - QUIZ.x) > QUIZ.w / 2 || Math.abs(z - QUIZ.z) > QUIZ.d / 2) return null;
  if (Math.abs(x - QUIZ.x) < 0.35) return null; // the middle line counts as no answer
  return x < QUIZ.x;
}

function rivalsHome() {
  quiz.rivals.forEach((r, i) => {
    Object.assign(r.s, { x: QUIZ.x - 4.6 + i * 1.5, y: Y, z: QUIZ.z - QUIZ.d / 2 - 1.8, face: Math.PI + 0.3, mood: 'idle', visible: true });
    r.pick = null;
  });
}
rivalsHome();

function ask() {
  quiz.phase = 'ask';
  quiz.t = 0;
  quiz.answer = null;
  audio.sfx('magic', { pitch: 1.2, volume: 0.6 });
  quiz.rivals.forEach((r) => {
    r.pick = null;
    r.when = 1.2 + Math.random() * 3.8;
  });
}

function begin() {
  const all = tr().candyZone.questions.map((_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  quiz.order = all.slice(0, ROUNDS);
  quiz.k = 0;
  quiz.score = 0;
  quiz.phase = 'count';
  quiz.t = 0;
  player.teleport(QUIZ.x, Y, QUIZ.z - QUIZ.d / 2 + 0.6, 0);
  quiz.rivals.forEach((r, i) => Object.assign(r.s, { x: QUIZ.x - 1.2 + i * 1.2, z: QUIZ.z - QUIZ.d / 2 + 0.9, face: 0, mood: 'idle' }));
  audio.sfx('whoosh');
}

function reveal() {
  quiz.phase = 'reveal';
  quiz.t = 0;
  const truth = question()[1];
  const mine = sideAt(player.position.x, player.position.z);
  quiz.answer = mine;
  const p = player.position;
  if (mine === truth) {
    quiz.score++;
    audio.sfx('star', { pitch: 1.2 });
    spawnBurst(p.x, p.y + 1.4, p.z, '#9df07a', 22, { speed: 2.4 });
    useGame.getState().playEmote('collect', 1.2);
    toast(tr().candyZone.quizRight, truth ? tr().candyZone.quizTrue : tr().candyZone.quizFalse, '✔', 1800);
  } else {
    audio.sfx('pop', { pitch: 0.6 });
    toast(mine === null ? tr().candyZone.quizNone : tr().candyZone.quizWrong, truth ? tr().candyZone.quizTrue : tr().candyZone.quizFalse, mine === null ? '❓' : '✘', 1800);
  }
  quiz.rivals.forEach((r) => (r.s.mood = r.pick === truth ? 'cheer' : 'sad'));
  // confetti over the right half
  const cx = QUIZ.x + (truth ? -1 : 1) * QUIZ.w / 4;
  spawnBurst(cx, Y + 2.5, QUIZ.z, truth ? '#5fd35f' : '#ff5a6e', 26, { speed: 3 });
}

function end(kind: 'done' | 'left') {
  quiz.phase = 'done';
  useRaceHud.setState({ hud: null });
  mochiPose.face = undefined;
  const g = useGame.getState();
  if (kind === 'left') toast('❓', tr().candyZone.quizLeft, '🚶');
  else {
    const n = quiz.score;
    const best = g.save.quizBest ?? 0;
    if (n >= WIN) {
      audio.sfx('cheer');
      audio.sfx('achievement');
      g.playEmote('celebrate', 2);
      mochiCheer();
      toast(tr().candyZone.quizWinTitle, tr().candyZone.quizScore(n, ROUNDS), '🏆', 3200);
      if (best < WIN) {
        g.unlockAchievement('quiz_whiz', ACHIEVEMENTS.quiz_whiz.title, ACHIEVEMENTS.quiz_whiz.icon);
        rewardAcorns(6);
      }
    } else {
      audio.sfx('tapPlay');
      toast(tr().candyZone.quizDone, tr().candyZone.quizScore(n, ROUNDS), '❓', 3000);
    }
    if (n > best) {
      patchSave({ quizBest: n });
      if (best > 0) window.setTimeout(() => toast(tr().candyZone.best, tr().candyZone.quizScore(n, ROUNDS), '⭐'), 1200);
    }
  }
  window.setTimeout(() => {
    if (quiz.phase !== 'done') return;
    quiz.phase = 'idle';
    rivalsHome();
  }, 2500);
}

/** the big question board behind the stage */
function Board() {
  const c = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = 1024;
    el.height = 512;
    return el;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [c]);
  const shown = useRef('');
  useFrame(() => {
    const g = c.getContext('2d')!;
    let key: string;
    const t = tr().candyZone;
    let text = t.quizSign;
    let sub = '';
    let color = '#ffffff';
    if (quiz.phase === 'ask' || quiz.phase === 'reveal') {
      text = question()[0];
      sub = quiz.phase === 'ask' ? `${quiz.k + 1}/${ROUNDS}  ·  ⏱ ${Math.max(0, Math.ceil(ANSWER - quiz.t))}` : question()[1] ? t.quizTrue : t.quizFalse;
      if (quiz.phase === 'reveal') color = question()[1] ? '#b9ffb0' : '#ffc0c8';
    } else if (quiz.phase === 'count') sub = String(Math.max(1, Math.ceil(COUNT - quiz.t)));
    key = text + '|' + sub + '|' + color;
    if (key === shown.current) return;
    shown.current = key;
    g.fillStyle = '#7a3fbf';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#9b5fe0';
    g.fillRect(24, 24, 976, 464);
    // ✘ on the left of the board and ✔ on the right: the board faces the crowd, so they match the halves
    g.font = 'bold 120px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ff5a6e';
    g.fillText('✘', 90, 256);
    g.fillStyle = '#5fd35f';
    g.fillText('✔', 934, 256);
    // the sentence, wrapped onto up to three lines
    g.fillStyle = color;
    let size = 64;
    let lines: string[] = [];
    for (; size >= 36; size -= 4) {
      g.font = `bold ${size}px sans-serif`;
      lines = [];
      let cur = '';
      for (const w of text.split(' ')) {
        const next = cur ? cur + ' ' + w : w;
        if (g.measureText(next).width > 740 && cur) {
          lines.push(cur);
          cur = w;
        } else cur = next;
      }
      lines.push(cur);
      if (lines.length <= 3) break;
    }
    const top = 220 - ((lines.length - 1) * size * 1.15) / 2;
    lines.forEach((l, i) => g.fillText(l, 512, top + i * size * 1.15));
    if (sub) {
      g.font = 'bold 58px sans-serif';
      g.fillStyle = '#ffe36b';
      g.fillText(sub, 512, 420);
    }
    tex.needsUpdate = true;
  });
  const bz = QUIZ.z + QUIZ.d / 2 + 0.9;
  return (
    <group position={[QUIZ.x, Y, bz]}>
      {[-3.3, 3.3].map((x) => (
        <mesh key={x} position={[x, 1.9, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.18, 3.8, 12]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
      ))}
      <mesh position={[0, 3.1, 0]} rotation-y={Math.PI} castShadow>
        <boxGeometry args={[6.4, 3.2, 0.14]} />
        <meshStandardMaterial color="#5a2a9a" />
      </mesh>
      <mesh position={[0, 3.1, -0.08]} rotation-y={Math.PI}>
        <planeGeometry args={[6.2, 3.1]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** the two halves of the stage: green ✔ (west) and red ✘ (east); the wrong half dims at the answer */
function Halves() {
  const mats = useMemo(() => [new THREE.MeshStandardMaterial({ color: '#5fd35f', roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: '#ff5a6e', roughness: 0.6 })], []);
  const marks = useMemo(() => {
    const make = (s: string, col: string) => {
      const el = document.createElement('canvas');
      el.width = 256;
      el.height = 256;
      const g = el.getContext('2d')!;
      g.fillStyle = col;
      g.font = 'bold 210px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(s, 128, 140);
      const t = new THREE.CanvasTexture(el);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    return [make('✔', '#ffffff'), make('✘', '#ffffff')];
  }, []);
  const signs = useRef<(THREE.Sprite | null)[]>([]);
  useFrame(({ clock }) => {
    const truth = quiz.phase === 'reveal' ? question()[1] : null;
    [true, false].forEach((side, i) => {
      const dim = truth !== null && truth !== side;
      const lit = truth === side;
      mats[i].emissive.set(side ? '#5fd35f' : '#ff5a6e');
      mats[i].emissiveIntensity = lit ? 0.5 + Math.sin(clock.elapsedTime * 12) * 0.2 : 0;
      mats[i].color.set(dim ? '#8a8a8a' : side ? '#5fd35f' : '#ff5a6e');
      const s = signs.current[i];
      if (s) s.position.y = Y + 2.4 + Math.sin(clock.elapsedTime * 2 + i) * 0.12;
    });
  });
  const hw = QUIZ.w / 2;
  return (
    <group name="quiz-stage">
      {[true, false].map((side, i) => (
        <group key={i}>
          <mesh position={[QUIZ.x + (side ? -1 : 1) * (hw / 2 + 0.1), Y + 0.025, QUIZ.z]} material={mats[i]} receiveShadow>
            <boxGeometry args={[hw - 0.2, 0.05, QUIZ.d]} />
          </mesh>
          <sprite ref={(s) => (signs.current[i] = s)} position={[QUIZ.x + (side ? -1 : 1) * (hw / 2 + 0.1), Y + 2.4, QUIZ.z + 0.4]} scale={1.4}>
            <spriteMaterial map={marks[i]} color={side ? '#5fd35f' : '#ff5a6e'} />
          </sprite>
        </group>
      ))}
      {/* a white line down the middle */}
      <mesh position={[QUIZ.x, Y + 0.03, QUIZ.z]}>
        <boxGeometry args={[0.3, 0.06, QUIZ.d]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

export function CandyQuiz() {
  const lastHud = useRef(0);
  useEffect(() => {
    const off = registerInteractable({
      id: 'mochi',
      x: MOCHI.x,
      z: MOCHI.z,
      radius: 2.6,
      approach: 1.4,
      verb: 'talk',
      label: () => tr().candyZone.quizTalk,
      enabled: () => quiz.phase === 'idle',
      onInteract: () => {
        const g = useGame.getState();
        g.openDialogue((g.save.quizBest === undefined ? tr().candyZone.quizIntro : tr().candyZone.quizAgain) as DialogueLine[], begin);
      },
    });
    return () => {
      off();
      if (quiz.phase !== 'idle') useRaceHud.setState({ hud: null });
      quiz.phase = 'idle';
      rivalsHome();
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (frozen()) return;
    const p = player.position;
    if (quiz.phase === 'count') {
      const before = Math.ceil(COUNT - quiz.t);
      quiz.t += dt;
      const after = Math.ceil(COUNT - quiz.t);
      if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      if (quiz.t >= COUNT) ask();
    } else if (quiz.phase === 'ask') {
      const before = Math.ceil(ANSWER - quiz.t);
      quiz.t += dt;
      const after = Math.ceil(ANSWER - quiz.t);
      if (after !== before && after <= 3 && after > 0) audio.sfx('tap', { pitch: 1.4 });
      // the rivals make up their minds and run to a half (right about 70% of the time)
      const truth = question()[1];
      quiz.rivals.forEach((r, i) => {
        if (r.pick === null && quiz.t > r.when) {
          r.pick = Math.random() < 0.7 ? truth : !truth;
          r.tx = QUIZ.x + (r.pick ? -1 : 1) * (1.2 + Math.random() * 3.2);
          r.tz = QUIZ.z - QUIZ.d / 2 + 1 + ((i * 1.9 + Math.random()) % (QUIZ.d - 2));
        }
      });
      if (quiz.t >= ANSWER) reveal();
    } else if (quiz.phase === 'reveal') {
      quiz.t += dt;
      if (quiz.t >= REVEAL) {
        quiz.rivals.forEach((r) => (r.s.mood = 'idle'));
        quiz.k++;
        if (quiz.k >= ROUNDS) end('done');
        else ask();
      }
    }
    // rivals walk to their target
    if (quiz.phase === 'ask' || quiz.phase === 'reveal') {
      quiz.rivals.forEach((r) => {
        if (r.pick === null) {
          r.s.face = 0;
          return;
        }
        const dx = r.tx - r.s.x;
        const dz = r.tz - r.s.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.1) {
          const step = Math.min(d, dt * 3.4);
          r.s.x += (dx / d) * step;
          r.s.z += (dz / d) * step;
          r.s.face = Math.atan2(dx, dz);
          if (quiz.phase === 'ask') r.s.mood = 'run';
        } else if (quiz.phase === 'ask') {
          r.s.mood = 'idle';
          r.s.face = 0;
        }
      });
      // Mochi watches the stage
      mochiPose.face = Math.atan2(QUIZ.x - MOCHI.x, QUIZ.z - MOCHI.z);
    }
    if (quiz.phase !== 'idle' && quiz.phase !== 'done' && Math.hypot(p.x - QUIZ.x, p.z - QUIZ.z) > QUIZ.w / 2 + 6) end('left');

    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (quiz.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - quiz.t), time: '0', n: 0, total: 0, me: 0, duck: 0 } });
      else if (quiz.phase === 'ask' || quiz.phase === 'reveal') {
        const secs = quiz.phase === 'ask' ? Math.max(0, Math.ceil(ANSWER - quiz.t)) : 0;
        useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: `${tr().candyZone.quizHud(quiz.k + 1, ROUNDS, secs)} · ⭐ ${quiz.score}  —  ${question()[0]}` } });
      }
    }
  });

  return (
    <group name="candy-quiz">
      <Halves />
      <Board />
      {quiz.rivals.map((r, i) => (
        <Rival key={i} i={i} s={r.s} />
      ))}
    </group>
  );
}
