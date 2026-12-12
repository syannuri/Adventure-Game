/**
 * Giant Spinning Rope (World 1, the Party Field): a party game with the forest animals.
 *
 * Pak Bruno hosts. A long, soft striped rope sweeps round and round just above the sand from a
 * colourful post in the middle of the field. Everyone stands in the ring and jumps when the rope
 * comes. Each rope cleared counts one jump; the rope speeds up a little every turn. Being bumped
 * costs a heart (three hearts) and gives a little hop backwards, never anything worse. Jump 20 times
 * to be the rope champion (an achievement and acorns the first time). The three animals play too:
 * they are good jumpers but now and then they trip, and when their hearts are gone they sit at the
 * edge and cheer. Walking off the field stops the game.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { PARTY, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { Bruno, brunoPose } from '../../characters/npc/Bruno';
import { VillagerModel, type Parts, type Species, type Villager } from '../../worlds/EnchantedForest/Festival';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst, spawnDust } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, damp } from '../../../utils/math';

const GOAL = 20;
const HEARTS = 3;
const ROPE_IN = 0.95;
const ROPE_OUT = 6.6;
/** the rope's height above the sand; anything lower than CLEAR above the ground gets bumped */
const ROPE_Y = 0.3;
const CLEAR = 0.34;
const COUNT = 3;
const W0 = 1.45;
const W_MAX = 3.0;
const W_STEP = 0.1;

/** the path into the field arrives from the north-east: Bruno stands there */
const ENTRY = Math.atan2(-1, 1);
const at = (a: number, r: number) => ({ x: PARTY.x + Math.cos(a) * r, z: PARTY.z + Math.sin(a) * r });
const BRUNO = { ...at(ENTRY + 0.62, PARTY.r + 1.3), rot: 0 };
BRUNO.rot = Math.atan2(PARTY.x - BRUNO.x, PARTY.z - BRUNO.z);
const PLAYER_START = at(ENTRY, 4);

const ANIMALS: { species: Species; cloth: string; a: number; skill: number }[] = [
  { species: 'bunny', cloth: '#ff6f91', a: ENTRY + Math.PI / 2, skill: 0.95 },
  { species: 'bear', cloth: '#4aa8ff', a: ENTRY + Math.PI, skill: 0.9 },
  { species: 'frog', cloth: '#ffd23f', a: ENTRY + (Math.PI * 3) / 2, skill: 0.93 },
];
const ICON: Record<string, string> = { bunny: '🐰', bear: '🐻', frog: '🐸' };

type Phase = 'idle' | 'count' | 'play' | 'done';
interface Npc {
  a: number;
  r: number;
  hearts: number;
  /** time since this animal's jump began (-1 = on the ground) */
  jumpT: number;
  /** will trip on the next rope (decided once per turn) */
  trip: boolean;
  passed: boolean;
  hitT: number;
  /** sitting at the edge after the last heart */
  out: boolean;
}

/** game state (kept out of React: it changes every frame); tests read it */
export const rope = {
  phase: 'idle' as Phase,
  t: 0,
  angle: 0,
  w: W0,
  n: 0,
  hearts: HEARTS,
  hitT: -10,
  npcs: [] as Npc[],
};
if (typeof window !== 'undefined') (window as unknown as { __anettRope: unknown }).__anettRope = { rope, PARTY, start: () => begin(), PLAYER_START };

export function ropeStatus() {
  if (rope.phase !== 'play') return null;
  return '➰ ' + tr().hud.rope(rope.n, GOAL, rope.hearts);
}

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2400);
}

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function begin() {
  rope.phase = 'count';
  rope.t = 0;
  rope.angle = ENTRY + Math.PI * 0.25;
  rope.w = W0;
  rope.n = 0;
  rope.hearts = HEARTS;
  rope.hitT = -10;
  rope.npcs = ANIMALS.map((a) => ({ a: a.a, r: 4, hearts: HEARTS, jumpT: -1, trip: false, passed: false, hitT: -10, out: false }));
  // Anet steps into the ring, facing the middle
  const y = terrainHeight(PLAYER_START.x, PLAYER_START.z);
  player.teleport(PLAYER_START.x, y, PLAYER_START.z, Math.atan2(PARTY.x - PLAYER_START.x, PARTY.z - PLAYER_START.z));
  audio.sfx('whoosh');
}

function end(kind: 'win' | 'over' | 'left') {
  rope.phase = 'done';
  useRaceHud.setState({ hud: null });
  const g = useGame.getState();
  const n = rope.n;
  if (kind === 'left') {
    toast('➰', tr().party.left, '🚶');
  } else if (kind === 'win') {
    brunoPose.cheer = true;
    window.setTimeout(() => (brunoPose.cheer = false), 3500);
    audio.sfx('cheer');
    audio.sfx('achievement');
    toast(tr().party.winTitle, tr().party.winText, '🏆');
    const colors = ['#ff8fb3', '#ffd23f', '#9df07a', '#7fd6ff', '#c9a7ff'];
    for (let i = 0; i < 8; i++) window.setTimeout(() => spawnBurst(PARTY.x + (Math.random() - 0.5) * 8, terrainHeight(PARTY.x, PARTY.z) + 2 + Math.random() * 2, PARTY.z + (Math.random() - 0.5) * 8, colors[i % 5], 30, { speed: 3 }), i * 170);
    if (!g.save.ropeWon) {
      g.unlockAchievement('rope_jumper', ACHIEVEMENTS.rope_jumper.title, ACHIEVEMENTS.rope_jumper.icon);
      rewardAcorns(5);
    }
  } else {
    audio.sfx('pop', { pitch: 0.8 });
    toast(tr().party.over, tr().party.overText(n), '➰');
  }
  if (kind !== 'left') {
    const best = Math.max(g.save.ropeBest ?? 0, n);
    if (n > (g.save.ropeBest ?? 0) && n > 0 && kind !== 'win') window.setTimeout(() => toast(tr().party.best, tr().party.overText(n), '📋'), 900);
    const save = { ...useGame.getState().save, ropeBest: best, ropeWon: g.save.ropeWon || kind === 'win' };
    writeSave(save);
    useGame.setState({ save });
  }
  window.setTimeout(() => {
    if (rope.phase === 'done') rope.phase = 'idle';
  }, 1500);
}

// ------------------------------------------------------------------ scenery

/** the colourful post in the middle that turns the rope */
function Machine({ spin }: { spin: React.RefObject<THREE.Group | null> }) {
  const y = terrainHeight(PARTY.x, PARTY.z);
  return (
    <group position={[PARTY.x, y, PARTY.z]} name="rope-machine">
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.75, 0.85, 0.6, 20]} />
        <meshStandardMaterial color="#9b6bff" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.62, 0]}>
        <torusGeometry args={[0.72, 0.07, 8, 24]} />
        <meshStandardMaterial color="#ffd23f" roughness={0.4} />
      </mesh>
      <group ref={spin} position={[0, ROPE_Y, 0]}>
        {/* the turning hub with a striped mushroom cap */}
        <mesh position={[0, 0.65, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.4, 0.9, 14]} />
          <meshStandardMaterial color="#fff4e0" roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.2, 0]} castShadow>
          <sphereGeometry args={[0.75, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#ff5a6e" roughness={0.5} />
        </mesh>
        {Array.from({ length: 6 }, (_, k) => {
          const a = (k / 6) * Math.PI * 2;
          return (
            <mesh key={k} position={[Math.cos(a) * 0.48, 1.5, Math.sin(a) * 0.48]}>
              <sphereGeometry args={[0.11, 10, 8]} />
              <meshStandardMaterial color="#ffffff" />
            </mesh>
          );
        })}
        {/* the rope: soft foam in rainbow stripes, with a fuzzy ball at the tip */}
        {Array.from({ length: 8 }, (_, k) => {
          const len = (ROPE_OUT - ROPE_IN) / 8;
          return (
            <mesh key={k} position={[ROPE_IN + len * (k + 0.5), 0, 0]} rotation-z={Math.PI / 2} castShadow name="rope">
              <cylinderGeometry args={[0.16, 0.16, len, 12]} />
              <meshStandardMaterial color={['#ff5a6e', '#ff9f43', '#ffd23f', '#7be07a', '#4aa8ff', '#9b6bff', '#ff7ad9', '#ffffff'][k]} roughness={0.7} />
            </mesh>
          );
        })}
        <mesh position={[0.5, 0, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.1, 0.1, 1, 8]} />
          <meshStandardMaterial color="#c9c9d6" metalness={0.4} roughness={0.4} />
        </mesh>
        <mesh position={[ROPE_OUT + 0.1, 0, 0]} castShadow>
          <sphereGeometry args={[0.24, 14, 10]} />
          <meshStandardMaterial color="#ffd23f" roughness={0.8} />
        </mesh>
      </group>
    </group>
  );
}

/** flag posts and pennant strings round the field, and log benches */
function FieldDecor() {
  const posts = useMemo(() => {
    const out: { x: number; z: number; a: number }[] = [];
    for (let k = 0; k < 10; k++) {
      const a = ENTRY + 0.32 + (k / 10) * Math.PI * 2;
      out.push({ ...at(a, PARTY.r + 0.9), a });
    }
    return out;
  }, []);
  const flags = useMemo(() => {
    const out: { x: number; y: number; z: number; rot: number; c: string }[] = [];
    const colors = ['#ff5a6e', '#ffd23f', '#4aa8ff', '#7be07a', '#c58bff', '#ff9f43'];
    posts.forEach((p, i) => {
      const q = posts[(i + 1) % posts.length];
      if (i === posts.length - 1) return; // leave the entrance open
      const ya = terrainHeight(p.x, p.z) + 2.3;
      const yb = terrainHeight(q.x, q.z) + 2.3;
      for (let k = 1; k < 7; k++) {
        const t = k / 7;
        out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, y: ya + (yb - ya) * t - Math.sin(t * Math.PI) * 0.35, rot: Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2, c: colors[(i + k) % colors.length] });
      }
    });
    return out;
  }, [posts]);
  return (
    <group name="party-field">
      {posts.map((p, i) => (
        <group key={i} position={[p.x, terrainHeight(p.x, p.z), p.z]}>
          <mesh position={[0, 1.2, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.08, 2.4, 8]} />
            <meshStandardMaterial color="#fff4e0" />
          </mesh>
          <mesh position={[0, 2.45, 0]}>
            <sphereGeometry args={[0.13, 10, 8]} />
            <meshStandardMaterial color={['#ff5a6e', '#ffd23f', '#4aa8ff'][i % 3]} />
          </mesh>
        </group>
      ))}
      {flags.map((f, i) => (
        <mesh key={'f' + i} position={[f.x, f.y, f.z]} rotation={[0, f.rot, Math.PI]}>
          <coneGeometry args={[0.14, 0.34, 3]} />
          <meshStandardMaterial color={f.c} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ the animals

function npcVillager(i: number): Villager {
  const a = ANIMALS[i];
  const p = at(a.a, 4);
  return { species: a.species, x: p.x, z: p.z, face: 0, act: 'watch', scale: 1.25, cloth: a.cloth, phase: i * 2.3 };
}

// ------------------------------------------------------------------ component

export function PartyRope() {
  const spin = useRef<THREE.Group>(null);
  const parts = useRef<(Parts | null)[]>([]);
  const villagers = useMemo(() => ANIMALS.map((_, i) => npcVillager(i)), []);
  const lastHud = useRef(0);
  const kusut = useGame((s) => s.kusut);

  useEffect(() => {
    const off = registerInteractable({
      id: 'party-rope',
      x: BRUNO.x,
      z: BRUNO.z,
      radius: 3.2,
      approach: 1.7,
      label: () => tr().party.start,
      verb: 'talk',
      enabled: () => (rope.phase === 'idle' || rope.phase === 'done') && !useGame.getState().level.jeep.driving,
      onInteract: () => {
        const g = useGame.getState();
        const lines = (g.save.ropeBest ? tr().party.again : tr().party.intro) as DialogueLine[];
        g.openDialogue(lines, begin);
      },
    });
    const w = getWorldPhysics();
    const cols: CircleCollider[] = [
      { x: PARTY.x, z: PARTY.z, r: 0.85 },
      { x: BRUNO.x, z: BRUNO.z, r: 0.6 },
    ];
    w.colliders.push(...cols);
    return () => {
      off();
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      if (rope.phase !== 'idle') {
        rope.phase = 'idle';
        useRaceHud.setState({ hud: null });
      }
    };
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = useGame.getState();
    const t = clock.elapsedTime;
    const paused = g.paused || !!g.dialogue || g.screen !== 'playing';
    const gy0 = terrainHeight(PARTY.x, PARTY.z);

    if (!paused) {
      if (rope.phase === 'count') {
        const before = Math.ceil(COUNT - rope.t);
        rope.t += dt;
        const after = Math.ceil(COUNT - rope.t);
        if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
        if (rope.t >= COUNT) {
          rope.phase = 'play';
          rope.t = 0;
          audio.sfx('whoosh', { pitch: 1.2 });
        }
      } else if (rope.phase === 'play') {
        rope.t += dt;
        const prev = rope.angle;
        rope.angle += rope.w * dt;
        // every full turn the rope gets a little faster
        if (Math.floor(rope.angle / (Math.PI * 2)) !== Math.floor(prev / (Math.PI * 2))) rope.w = Math.min(W_MAX, rope.w + W_STEP);
        const crossed = (px: number, pz: number) => {
          const phi = Math.atan2(pz - PARTY.z, px - PARTY.x);
          const a0 = wrapPi(phi - prev);
          const a1 = wrapPi(phi - rope.angle);
          return a0 > 0 && a1 <= 0 && a0 < 1.5;
        };
        // ---- Anet
        const p = player.position;
        const pr = Math.hypot(p.x - PARTY.x, p.z - PARTY.z);
        if (pr > PARTY.r + 1.2) {
          end('left');
        } else if (pr > ROPE_IN - 0.3 && pr < ROPE_OUT + 0.35 && crossed(p.x, p.z)) {
          const air = p.y - terrainHeight(p.x, p.z);
          if (air > CLEAR) {
            rope.n++;
            audio.sfx('coin', { pitch: 1 + Math.min(rope.n, 20) * 0.03 });
            spawnBurst(p.x, p.y + 1.4, p.z, rope.n % 5 === 0 ? '#ff8fb3' : '#ffd23f', rope.n % 5 === 0 ? 30 : 14, { speed: 2 });
            if (rope.n % 5 === 0 && rope.n < GOAL) audio.sfx('cheer', { volume: 0.5 });
            if (rope.n >= GOAL) end('win');
          } else if (clock.elapsedTime - rope.hitT > 0.6) {
            rope.hitT = clock.elapsedTime;
            rope.hearts--;
            const ox = (p.x - PARTY.x) / (pr || 1);
            const oz = (p.z - PARTY.z) / (pr || 1);
            // pushed along with the rope, and a little outwards
            const tx = -Math.sin(rope.angle);
            const tz = Math.cos(rope.angle);
            player.knock = { vx: tx * 3.2 + ox * 1.5, vy: 5.5, vz: tz * 3.2 + oz * 1.5 };
            audio.sfx('land', { pitch: 0.6, volume: 1.2 });
            audio.sfx('pop', { pitch: 0.9 });
            spawnBurst(p.x, p.y + 1.2, p.z, '#ffffff', 16, { speed: 2.5 });
            if (rope.hearts <= 0) end('over');
            else toast('💥', tr().party.hit, '➰');
          }
        }
        // ---- the animals
        rope.npcs.forEach((n, i) => {
          if (n.out) return;
          const pos = at(n.a, n.r);
          const phi = Math.atan2(pos.z - PARTY.z, pos.x - PARTY.x);
          const ahead = wrapPi(phi - rope.angle);
          // the rope is coming: jump at the right moment (they wait ~0.2 s before it reaches them)
          if (n.jumpT < 0 && ahead > 0 && ahead < rope.w * 0.2) {
            if (!n.passed) {
              n.passed = true;
              // the faster the rope, the more often they trip
              n.trip = Math.random() > ANIMALS[i].skill - (rope.w - W0) * 0.03;
            }
            if (!n.trip) n.jumpT = 0;
          }
          if (ahead < -0.5) n.passed = false;
          if (crossed(pos.x, pos.z)) {
            const hy = n.jumpT >= 0 ? 4 * 0.75 * (n.jumpT / 0.55) * (1 - n.jumpT / 0.55) : 0;
            if (hy < CLEAR) {
              n.hearts--;
              n.hitT = t;
              audio.sfx('pop', { pitch: 1.3, volume: 0.6 });
              spawnBurst(pos.x, gy0 + 1.2, pos.z, '#ffffff', 12, { speed: 2 });
              if (n.hearts <= 0) {
                n.out = true;
                toast('💤', tr().party.out(tr().party.names[ANIMALS[i].species]), ICON[ANIMALS[i].species]);
              }
            }
          }
        });
      }
    }
    if (rope.phase !== 'play' && rope.phase !== 'count') {
      // resting: the rope lies still, pointing away from the entrance
      rope.angle += angleDelta(rope.angle, ENTRY + Math.PI) * damp(1, dt);
    }
    if (spin.current) spin.current.rotation.y = -rope.angle;

    // ---- animate the animals
    const playing = rope.phase === 'play' || rope.phase === 'count';
    villagers.forEach((v, i) => {
      const pr = parts.current[i];
      if (!pr) return;
      const n = rope.npcs[i];
      let x = v.x;
      let z = v.z;
      let hop = 0;
      let armL = 0.3;
      let armR = -0.3;
      let face = Math.atan2(PARTY.x - x, PARTY.z - z);
      let tilt = 0;
      if (n && playing) {
        if (n.out) {
          // walk to the edge and sit there cheering
          n.r = Math.min(PARTY.r + 1.4, n.r + dt * 2);
          armL = 2.5 + Math.sin(t * 9 + i) * 0.25;
          armR = -2.5 - Math.sin(t * 9 + i) * 0.25;
          hop = n.r >= PARTY.r + 1.4 ? Math.abs(Math.sin(t * 6 + i)) * 0.1 : Math.abs(Math.sin(t * 10)) * 0.06;
        } else {
          if (n.jumpT >= 0 && !paused) {
            n.jumpT += dt;
            if (n.jumpT >= 0.55) {
              n.jumpT = -1;
              spawnDust(x, gy0, z, 4, 0.6);
            }
          }
          const k = n.jumpT >= 0 ? n.jumpT / 0.55 : 0;
          hop = n.jumpT >= 0 ? 4 * 0.75 * k * (1 - k) : 0;
          armL = n.jumpT >= 0 ? 2.2 : 0.4 + Math.sin(t * 3 + i) * 0.1;
          armR = n.jumpT >= 0 ? -2.2 : -0.4 - Math.sin(t * 3 + i) * 0.1;
          // bumped: a dizzy wobble
          const since = t - n.hitT;
          if (since < 0.8) tilt = Math.sin(since * 25) * 0.3 * (1 - since / 0.8);
        }
        const p = at(n.a, n.r);
        x = p.x;
        z = p.z;
        face = Math.atan2(PARTY.x - x, PARTY.z - z);
      } else {
        // waiting for a game: bouncing on the spot, waving at Anet when she is near
        const near = Math.hypot(player.position.x - x, player.position.z - z) < 5;
        hop = Math.abs(Math.sin(t * 2.2 + i * 1.7)) * 0.08;
        if (near) {
          armR = -2.5 + Math.sin(t * 9 + i) * 0.35;
          face = Math.atan2(player.position.x - x, player.position.z - z);
        }
      }
      pr.root.position.set(x, terrainHeight(x, z) + hop, z);
      pr.root.rotation.set(0, face, tilt);
      pr.armL.rotation.set(0, 0, armL);
      pr.armR.rotation.set(0, 0, armR);
    });

    // ---- HUD
    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (rope.phase === 'count' || rope.phase === 'play') {
        useRaceHud.setState({
          hud: {
            phase: rope.phase === 'count' ? 'count' : 'race',
            count: Math.ceil(COUNT - rope.t),
            time: rope.t.toFixed(1),
            n: rope.n,
            total: GOAL,
            me: 0,
            duck: 0,
            rope: { n: rope.n, goal: GOAL, hearts: rope.hearts, others: rope.npcs.map((n, i) => ({ icon: ICON[ANIMALS[i].species], hearts: n.hearts })) },
          },
        });
      }
    }
  });

  if (kusut) return null;
  return (
    <>
      <Machine spin={spin} />
      <FieldDecor />
      <Bruno x={BRUNO.x} y={terrainHeight(BRUNO.x, BRUNO.z)} z={BRUNO.z} rot={BRUNO.rot} />
      {villagers.map((v, i) => (
        <VillagerModel key={i} v={v} onParts={(p) => (parts.current[i] = p)} />
      ))}
    </>
  );
}

