/**
 * Gumball Dodge (Candy Play Zone): giant gumballs roll across a round arena from the fence, faster and
 * more often as time goes on. Run out of the way or jump over them. A bump knocks Anet back a little and
 * costs one of three hearts (with a short moment of safety after). Last 40 seconds to win.
 * The three rivals play too; a rival who is bumped three times sits down at the fence to cheer.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { DODGE, DODGE_BTN, terrainHeight } from '../../worlds/CandyVillage/layout';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { CandyButton, Rival, RIVALS, rivalState, frozen, mochiCheer, toast } from './zoneCommon';

const COUNT = 3;
const ROUND = 40;
const BALL_R = 0.55;
const MAX_BALLS = 12;
const HEARTS = 3;
const SAFE = 1.2;
const COLORS = ['#ff5a6e', '#ffcf3a', '#5ab8ff', '#9df07a', '#c9a7ff', '#ff9f43', '#ff8fd0'];
const Y = terrainHeight(DODGE.x, DODGE.z);
/** the gap in the fence faces the start button */
export const GATE = Math.atan2(DODGE_BTN.z - DODGE.z, DODGE_BTN.x - DODGE.x);
const GATE_HALF = 0.32;

type Phase = 'idle' | 'count' | 'run' | 'done';
interface Ball {
  on: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  spin: number;
  color: number;
}
interface RivalRun {
  s: ReturnType<typeof rivalState>;
  hearts: number;
  safe: number;
  tx: number;
  tz: number;
  think: number;
}

export const dodge = {
  phase: 'idle' as Phase,
  t: 0,
  hearts: HEARTS,
  safe: 0,
  spawn: 0,
  balls: Array.from({ length: MAX_BALLS }, (): Ball => ({ on: false, x: 0, z: 0, vx: 0, vz: 0, spin: 0, color: 0 })),
  rivals: RIVALS.map((): RivalRun => ({ s: rivalState(DODGE.x, Y, DODGE.z), hearts: HEARTS, safe: 0, tx: 0, tz: 0, think: 0 })),
};
if (typeof window !== 'undefined') (window as unknown as { __anettDodge: unknown }).__anettDodge = { dodge, start: () => begin(), DODGE, roll: (a: number) => roll(a, 0) };

/** rivals sit by the fence and watch while nobody plays */
function rivalsHome() {
  dodge.rivals.forEach((r, i) => {
    const a = GATE + 0.75 + i * 0.32;
    Object.assign(r.s, { x: DODGE.x + Math.cos(a) * (DODGE.r + 1.2), y: Y, z: DODGE.z + Math.sin(a) * (DODGE.r + 1.2), mood: 'idle', visible: true });
    r.s.face = Math.atan2(DODGE.x - r.s.x, DODGE.z - r.s.z);
  });
}
rivalsHome();

/** roll a gumball in from the fence at angle a, aimed across the arena (offset sideways by `aim`) */
function roll(a: number, aim: number) {
  const b = dodge.balls.find((x) => !x.on);
  if (!b) return;
  const speed = 3 + (dodge.t / ROUND) * 4;
  b.on = true;
  b.x = DODGE.x + Math.cos(a) * (DODGE.r - 0.4);
  b.z = DODGE.z + Math.sin(a) * (DODGE.r - 0.4);
  const tx = DODGE.x - Math.sin(a) * aim;
  const tz = DODGE.z + Math.cos(a) * aim;
  const d = Math.hypot(tx - b.x, tz - b.z) || 1;
  b.vx = ((tx - b.x) / d) * speed;
  b.vz = ((tz - b.z) / d) * speed;
  b.color = Math.floor(Math.random() * COLORS.length);
  audio.sfx('pop', { pitch: 1.3 + Math.random() * 0.4, volume: 0.5 });
}

function begin() {
  dodge.phase = 'count';
  dodge.t = 0;
  dodge.hearts = HEARTS;
  dodge.safe = 0;
  dodge.spawn = 0;
  dodge.balls.forEach((b) => (b.on = false));
  player.teleport(DODGE.x, Y, DODGE.z, GATE + Math.PI / 2);
  dodge.rivals.forEach((r, i) => {
    const a = GATE + Math.PI + (i - 1) * 1.2;
    r.hearts = HEARTS;
    r.safe = 0;
    r.think = 0;
    Object.assign(r.s, { x: DODGE.x + Math.cos(a) * 2.6, z: DODGE.z + Math.sin(a) * 2.6, y: Y, mood: 'idle' });
    r.tx = r.s.x;
    r.tz = r.s.z;
  });
  audio.sfx('whoosh');
}

function end(kind: 'win' | 'over' | 'left') {
  dodge.phase = 'done';
  useRaceHud.setState({ hud: null });
  const g = useGame.getState();
  const s = Math.floor(dodge.t);
  const best = g.save.dodgeBest ?? 0;
  if (kind === 'win') {
    const first = !g.save.dodgeWon;
    audio.sfx('cheer');
    audio.sfx('achievement');
    g.playEmote('celebrate', 2);
    mochiCheer();
    const colors = COLORS;
    for (let i = 0; i < 6; i++) window.setTimeout(() => spawnBurst(DODGE.x + (Math.random() - 0.5) * 6, Y + 2.5 + Math.random(), DODGE.z + (Math.random() - 0.5) * 6, colors[i % colors.length], 24, { speed: 3 }), i * 150);
    toast(tr().candyZone.dodgeWinTitle, tr().candyZone.dodgeWinText, '🍬', 3200);
    if (first) {
      g.unlockAchievement('gumball_dodger', ACHIEVEMENTS.gumball_dodger.title, ACHIEVEMENTS.gumball_dodger.icon);
      rewardAcorns(6);
    }
    patchSave({ dodgeWon: true, dodgeBest: Math.max(best, ROUND) });
  } else if (kind === 'over') {
    audio.sfx('tapPlay');
    toast(tr().candyZone.dodgeOver, tr().candyZone.dodgeOverText(s), '💔', 2800);
    if (s > best) patchSave({ dodgeBest: s });
  } else toast('🍬', tr().candyZone.dodgeLeft, '🚶');
  dodge.rivals.forEach((r) => (r.s.mood = r.hearts > 0 ? 'cheer' : 'idle'));
  window.setTimeout(() => {
    if (dodge.phase !== 'done') return;
    dodge.phase = 'idle';
    dodge.balls.forEach((b) => (b.on = false));
    rivalsHome();
  }, 3000);
}

/** does a ball at (bx, bz) hit someone standing at (x, y, z)? Jumping high enough clears it */
const hits = (b: Ball, x: number, y: number, z: number) => (b.x - x) ** 2 + (b.z - z) ** 2 < (BALL_R + 0.32) ** 2 && y - Y < BALL_R * 1.55;

function Fence() {
  const posts = useMemo(() => {
    const out: { x: number; z: number; a: number }[] = [];
    const n = 30;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a - GATE), Math.cos(a - GATE))) < GATE_HALF) continue;
      out.push({ x: DODGE.x + Math.cos(a) * (DODGE.r + 0.3), z: DODGE.z + Math.sin(a) * (DODGE.r + 0.3), a });
    }
    return out;
  }, []);
  return (
    <group name="gumball-fence">
      {posts.map((p, i) => (
        <group key={i} position={[p.x, Y, p.z]}>
          <mesh position={[0, 0.5, 0]} castShadow>
            <cylinderGeometry args={[0.09, 0.09, 1, 10]} />
            <meshStandardMaterial color="#ffffff" roughness={0.35} />
          </mesh>
          {[0.2, 0.5, 0.8].map((h) => (
            <mesh key={h} position={[0, h, 0]} rotation-z={0.5}>
              <cylinderGeometry args={[0.095, 0.095, 0.1, 10]} />
              <meshStandardMaterial color={i % 2 ? '#ff5a6e' : '#5fd35f'} roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0, 1.08, 0]}>
            <sphereGeometry args={[0.15, 12, 10]} />
            <meshStandardMaterial color={COLORS[i % COLORS.length]} roughness={0.25} />
          </mesh>
        </group>
      ))}
      {/* a striped gumball machine by the gate */}
      <group position={[DODGE.x + Math.cos(GATE + 0.5) * (DODGE.r + 1.3), Y, DODGE.z + Math.sin(GATE + 0.5) * (DODGE.r + 1.3)]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <cylinderGeometry args={[0.45, 0.55, 0.9, 18]} />
          <meshStandardMaterial color="#ff5a6e" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.45, 0]} castShadow>
          <sphereGeometry args={[0.7, 22, 16]} />
          <meshPhysicalMaterial color="#ffffff" transmission={0.6} roughness={0.05} thickness={0.3} transparent opacity={0.55} />
        </mesh>
        {Array.from({ length: 14 }, (_, k) => (
          <mesh key={k} position={[Math.cos(k * 2.4) * 0.35 * ((k % 3) / 3 + 0.4), 1.15 + (k % 4) * 0.15, Math.sin(k * 2.4) * 0.35 * ((k % 3) / 3 + 0.4)]}>
            <sphereGeometry args={[0.13, 10, 8]} />
            <meshStandardMaterial color={COLORS[k % COLORS.length]} roughness={0.3} />
          </mesh>
        ))}
        <mesh position={[0, 2.2, 0]}>
          <cylinderGeometry args={[0.18, 0.25, 0.16, 14]} />
          <meshStandardMaterial color="#ff5a6e" />
        </mesh>
      </group>
    </group>
  );
}

function Balls() {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => COLORS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.18, clearcoat: 1 })), []);
  const axis = useMemo(() => new THREE.Vector3(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    dodge.balls.forEach((b, i) => {
      const m = refs.current[i];
      if (!m) return;
      m.visible = b.on;
      if (!b.on) return;
      m.position.set(b.x, Y + BALL_R, b.z);
      m.material = mats[b.color];
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0.01 && !frozen()) {
        axis.set(b.vz / v, 0, -b.vx / v);
        q.setFromAxisAngle(axis, (v * dt) / BALL_R);
        m.quaternion.premultiply(q);
      }
    });
  });
  return (
    <>
      {dodge.balls.map((_, i) => (
        <mesh key={i} ref={(m) => (refs.current[i] = m)} visible={false} castShadow>
          <sphereGeometry args={[BALL_R, 22, 16]} />
          <meshStandardMaterial />
        </mesh>
      ))}
    </>
  );
}

export function GumballDodge() {
  const lastHud = useRef(0);
  useEffect(() => {
    const w = getWorldPhysics();
    // the fence posts are solid, so the arena is entered through the gate
    const cols: CircleCollider[] = [];
    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a - GATE), Math.cos(a - GATE))) < GATE_HALF) continue;
      cols.push({ x: DODGE.x + Math.cos(a) * (DODGE.r + 0.3), z: DODGE.z + Math.sin(a) * (DODGE.r + 0.3), r: 0.42 });
    }
    w.colliders.push(...cols);
    const off = registerInteractable({
      id: 'dodge-btn',
      x: DODGE_BTN.x,
      z: DODGE_BTN.z,
      radius: 1.6,
      approach: 1.0,
      verb: 'touch',
      label: () => tr().candyZone.dodgeTalk,
      enabled: () => dodge.phase === 'idle',
      onInteract: () => {
        const g = useGame.getState();
        g.openDialogue((g.save.dodgeBest === undefined ? tr().candyZone.dodgeIntro : tr().candyZone.dodgeAgain) as DialogueLine[], begin);
      },
    });
    return () => {
      off();
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      if (dodge.phase !== 'idle') useRaceHud.setState({ hud: null });
      dodge.phase = 'idle';
      dodge.balls.forEach((b) => (b.on = false));
      rivalsHome();
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (frozen()) return;
    const p = player.position;
    if (dodge.phase === 'count') {
      const before = Math.ceil(COUNT - dodge.t);
      dodge.t += dt;
      const after = Math.ceil(COUNT - dodge.t);
      if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      if (dodge.t >= COUNT) {
        dodge.phase = 'run';
        dodge.t = 0;
        dodge.spawn = 0.6;
        audio.sfx('whoosh', { pitch: 1.2 });
      }
    } else if (dodge.phase === 'run') {
      dodge.t += dt;
      dodge.safe = Math.max(0, dodge.safe - dt);
      // a new gumball every 1.6 s at first, every 0.6 s at the end (sometimes two at once)
      dodge.spawn -= dt;
      if (dodge.spawn <= 0) {
        const k = dodge.t / ROUND;
        dodge.spawn = 1.6 - k * 1.0;
        // aim most balls near Anet so she has to move, the rest anywhere
        const a = Math.random() * Math.PI * 2;
        const toMe = Math.atan2(p.z - DODGE.z, p.x - DODGE.x);
        roll(Math.random() < 0.55 ? toMe + Math.PI + (Math.random() - 0.5) * 0.5 : a, (Math.random() - 0.5) * 3);
        if (k > 0.5 && Math.random() < 0.35) roll(a + Math.PI / 2, (Math.random() - 0.5) * 4);
      }
      // move the balls; they leave at the far fence
      dodge.balls.forEach((b) => {
        if (!b.on) return;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        if (Math.hypot(b.x - DODGE.x, b.z - DODGE.z) > DODGE.r + 0.2) {
          b.on = false;
          spawnBurst(b.x, Y + 0.5, b.z, COLORS[b.color], 6, { speed: 1.2 });
          return;
        }
        if (dodge.safe <= 0 && hits(b, p.x, p.y, p.z)) {
          dodge.hearts--;
          dodge.safe = SAFE;
          const v = Math.hypot(b.vx, b.vz) || 1;
          player.knock = { vx: (b.vx / v) * 4.5, vy: 4, vz: (b.vz / v) * 4.5 };
          audio.sfx('pop', { pitch: 0.5, volume: 1 });
          spawnBurst(p.x, p.y + 0.9, p.z, COLORS[b.color], 18, { speed: 2.6 });
          if (dodge.hearts > 0) toast(tr().candyZone.dodgeHit, '❤️'.repeat(dodge.hearts), '💥', 1300);
        }
        dodge.rivals.forEach((r) => {
          if (r.hearts > 0 && r.safe <= 0 && hits(b, r.s.x, r.s.y, r.s.z)) {
            r.hearts--;
            r.safe = SAFE;
            spawnBurst(r.s.x, Y + 0.9, r.s.z, COLORS[b.color], 12, { speed: 2 });
            r.tx = r.s.x + b.vx * 0.35;
            r.tz = r.s.z + b.vz * 0.35;
          }
        });
      });
      // rivals: step away from the nearest ball coming at them, sometimes a little late
      dodge.rivals.forEach((r) => {
        r.safe = Math.max(0, r.safe - dt);
        if (r.hearts <= 0) {
          // out: walk to the fence and cheer from there
          const a = Math.atan2(r.s.z - DODGE.z, r.s.x - DODGE.x);
          r.tx = DODGE.x + Math.cos(a) * (DODGE.r - 0.6);
          r.tz = DODGE.z + Math.sin(a) * (DODGE.r - 0.6);
        } else {
          r.think -= dt;
          if (r.think <= 0) {
            r.think = 0.25 + Math.random() * 0.5;
            let threat: Ball | null = null;
            let best = Infinity;
            for (const b of dodge.balls) {
              if (!b.on) continue;
              const rx = r.s.x - b.x;
              const rz = r.s.z - b.z;
              const v = Math.hypot(b.vx, b.vz);
              const along = (rx * b.vx + rz * b.vz) / v;
              const side = Math.abs((rx * b.vz - rz * b.vx) / v);
              if (along > 0 && along < 4 && side < 1.1 && along < best) {
                best = along;
                threat = b;
              }
            }
            if (threat && Math.random() < 0.9 - dodge.t / ROUND / 4) {
              const v = Math.hypot(threat.vx, threat.vz);
              const sx = -threat.vz / v;
              const sz = threat.vx / v;
              const sgn = (r.s.x - threat.x) * sx + (r.s.z - threat.z) * sz > 0 ? 1 : -1;
              r.tx = r.s.x + sx * sgn * 1.8;
              r.tz = r.s.z + sz * sgn * 1.8;
            } else if (!threat && Math.random() < 0.3) {
              const a = Math.random() * Math.PI * 2;
              const d = Math.random() * (DODGE.r - 2);
              r.tx = DODGE.x + Math.cos(a) * d;
              r.tz = DODGE.z + Math.sin(a) * d;
            }
          }
        }
        // keep the targets inside the arena
        const d0 = Math.hypot(r.tx - DODGE.x, r.tz - DODGE.z);
        if (d0 > DODGE.r - 0.8) {
          r.tx = DODGE.x + ((r.tx - DODGE.x) / d0) * (DODGE.r - 0.8);
          r.tz = DODGE.z + ((r.tz - DODGE.z) / d0) * (DODGE.r - 0.8);
        }
        const dx = r.tx - r.s.x;
        const dz = r.tz - r.s.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.08) {
          const step = Math.min(d, dt * 4.2);
          r.s.x += (dx / d) * step;
          r.s.z += (dz / d) * step;
          r.s.face = Math.atan2(dx, dz);
          r.s.mood = 'run';
        } else r.s.mood = r.hearts > 0 ? 'idle' : 'cheer';
        r.s.y = Y;
      });
      if (dodge.hearts <= 0) end('over');
      else if (dodge.t >= ROUND) end('win');
      else if (Math.hypot(p.x - DODGE.x, p.z - DODGE.z) > DODGE.r + 1.2) end('left');
    } else if (dodge.phase === 'done') {
      // the last balls roll out
      dodge.balls.forEach((b) => {
        if (!b.on) return;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        if (Math.hypot(b.x - DODGE.x, b.z - DODGE.z) > DODGE.r + 0.2) b.on = false;
      });
    }

    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (dodge.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - dodge.t), time: '0', n: 0, total: 0, me: 0, duck: 0 } });
      else if (dodge.phase === 'run') useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: tr().candyZone.dodgeHud(Math.max(0, Math.ceil(ROUND - dodge.t)), dodge.hearts) } });
    }
  });

  return (
    <group name="gumball-dodge">
      <Fence />
      <Balls />
      <CandyButton x={DODGE_BTN.x} y={terrainHeight(DODGE_BTN.x, DODGE_BTN.z)} z={DODGE_BTN.z} color="#5ab8ff" />
      {dodge.rivals.map((r, i) => (
        <Rival key={i} i={i} s={r.s} />
      ))}
    </group>
  );
}
