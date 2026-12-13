/**
 * Jelly Drop (Candy Play Zone): a party-survival game on wobbly jelly tiles over a syrup pool.
 * A tile wobbles as soon as someone stands on it, then drops into the syrup a moment later, and more
 * tiles crumble by themselves as the round goes on. Anet and three animal rivals keep hopping to fresh
 * tiles. Stay up for 45 seconds, or be the last one standing, to win. Falling in is only a "plop!":
 * Anet climbs out on the rim. The tiles come back after every round.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { getWorldPhysics, type Platform } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { JELLY, JELLY_BTN, SYRUP_LEVEL, terrainHeight } from '../../worlds/CandyVillage/layout';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { CandyButton, Rival, RIVALS, rivalName, rivalState, frozen, mochiCheer, toast, type RivalState } from './zoneCommon';

const COUNT = 3;
const ROUND = 45;
const WOBBLE = 1.1;
const TILE_R = 0.9;
const GAP = 1.75;
const COLORS = ['#ff6fae', '#ffcf3a', '#5ab8ff', '#9df07a', '#c9a7ff', '#ff9f43'];

/** the rim height around the pool, and the tile tops a little above it */
const RIM = terrainHeight(JELLY.x + JELLY.r + 1.2, JELLY.z);
export const TILE_TOP = RIM + 0.3;

/** a hexagon of tiles: centre, then rings 1..3 (37 tiles) */
export const TILES = (() => {
  const out: { x: number; z: number; ring: number; color: string }[] = [];
  for (let q = -3; q <= 3; q++)
    for (let r = -3; r <= 3; r++) {
      const s = -q - r;
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
      if (ring > 3) continue;
      out.push({ x: JELLY.x + GAP * (q + r / 2), z: JELLY.z + GAP * r * (Math.sqrt(3) / 2), ring, color: COLORS[(q * 2 + r * 5 + 60) % COLORS.length] });
    }
  return out;
})();
const NEIGHBOURS = TILES.map((a) => TILES.map((b, j) => ({ b, j })).filter(({ b }) => b !== a && Math.hypot(a.x - b.x, a.z - b.z) < GAP * 1.1).map(({ j }) => j));

type TileState = 'solid' | 'wobble' | 'fall' | 'gone';
type Phase = 'idle' | 'count' | 'run' | 'done';

interface Racer {
  s: RivalState;
  alive: boolean;
  tile: number;
  /** hop from tile a to tile b, 0..1 */
  hop: null | { a: number; b: number; t: number };
  think: number;
}

export const jelly = {
  phase: 'idle' as Phase,
  t: 0,
  tiles: TILES.map(() => ({ state: 'solid' as TileState, timer: 0, y: 0 })),
  crumble: 0,
  rivals: RIVALS.map((_, i): Racer => ({ s: rivalState(JELLY.x - 3 + i * 3, RIM, JELLY.z - JELLY.r - 2.2, 0), alive: true, tile: -1, hop: null, think: 0 })),
};
if (typeof window !== 'undefined') (window as unknown as { __anettJelly: unknown }).__anettJelly = { jelly, start: () => begin(), TILES, TILE_TOP };

/** the physics platforms of the tiles (their tops drop away when a tile falls) */
let platforms: Platform[] = [];

function resetTiles() {
  jelly.tiles.forEach((t, i) => {
    t.state = 'solid';
    t.timer = 0;
    t.y = 0;
    if (platforms[i]) platforms[i].top = TILE_TOP;
  });
}

function wobble(i: number) {
  const t = jelly.tiles[i];
  if (t.state !== 'solid') return;
  t.state = 'wobble';
  t.timer = 0;
  audio.sfx('tap', { pitch: 0.7 + Math.random() * 0.3, volume: 0.5 });
}

/** the rivals stand by the pool while nobody plays */
function rivalsHome() {
  jelly.rivals.forEach((r, i) => {
    const a = -Math.PI / 2 - 0.5 + i * 0.5;
    Object.assign(r.s, { x: JELLY.x + Math.cos(a) * (JELLY.r + 2), y: RIM, z: JELLY.z + Math.sin(a) * (JELLY.r + 2), mood: 'idle', visible: true });
    r.s.face = Math.atan2(JELLY.x - r.s.x, JELLY.z - r.s.z);
    r.alive = true;
    r.tile = -1;
    r.hop = null;
  });
}
rivalsHome();

const START_TILES = [0, 0, 0].map((_, k) => TILES.findIndex((t) => t.ring === 2 && Math.abs(Math.atan2(t.z - JELLY.z, t.x - JELLY.x) - (k * 2 * Math.PI) / 3 + Math.PI) < 0.3));

function begin() {
  resetTiles();
  jelly.phase = 'count';
  jelly.t = 0;
  jelly.crumble = 0;
  const c = TILES.findIndex((t) => t.ring === 0);
  player.teleport(TILES[c].x, TILE_TOP, TILES[c].z, Math.PI);
  jelly.rivals.forEach((r, i) => {
    const k = START_TILES[i] >= 0 ? START_TILES[i] : (i + 1) * 5;
    r.tile = k;
    r.alive = true;
    r.hop = null;
    r.think = 0.1 + Math.random() * 0.3;
    Object.assign(r.s, { x: TILES[k].x, y: TILE_TOP, z: TILES[k].z, mood: 'idle', visible: true });
  });
  audio.sfx('whoosh');
}

function end(kind: 'win' | 'fall' | 'left') {
  jelly.phase = 'done';
  useRaceHud.setState({ hud: null });
  const g = useGame.getState();
  const s = Math.floor(jelly.t);
  const best = g.save.jellyBest ?? 0;
  if (kind === 'win') {
    const first = !g.save.jellyWon;
    audio.sfx('cheer');
    audio.sfx('achievement');
    g.playEmote('celebrate', 2);
    mochiCheer();
    const colors = ['#ff6fae', '#ffcf3a', '#5ab8ff', '#9df07a'];
    for (let i = 0; i < 6; i++) window.setTimeout(() => spawnBurst(JELLY.x + (Math.random() - 0.5) * 6, TILE_TOP + 2 + Math.random(), JELLY.z + (Math.random() - 0.5) * 6, colors[i % 4], 24, { speed: 3 }), i * 150);
    const alive = jelly.rivals.some((r) => r.alive);
    toast(tr().candyZone.jellyWinTitle, alive ? tr().candyZone.jellyWinText : tr().candyZone.jellyLast, '🍮', 3200);
    if (first) {
      g.unlockAchievement('jelly_jumper', ACHIEVEMENTS.jelly_jumper.title, ACHIEVEMENTS.jelly_jumper.icon);
      rewardAcorns(6);
    }
    patchSave({ jellyWon: true, jellyBest: Math.max(best, s) });
  } else if (kind === 'fall') {
    toast(tr().candyZone.jellyFall, tr().candyZone.jellyFallText(s), '💦', 2800);
    if (s > best) patchSave({ jellyBest: s });
  } else toast('🍮', tr().candyZone.jellyLeft, '🚶');
  jelly.rivals.forEach((r) => r.alive && (r.s.mood = 'cheer'));
  window.setTimeout(() => {
    if (jelly.phase !== 'done') return;
    jelly.phase = 'idle';
    resetTiles();
    rivalsHome();
  }, 3000);
}

/** lift Anet out of the syrup onto the rim, nearest point */
function climbOut() {
  const p = player.position;
  const a = Math.atan2(p.z - JELLY.z, p.x - JELLY.x);
  const x = JELLY.x + Math.cos(a) * (JELLY.r + 1.3);
  const z = JELLY.z + Math.sin(a) * (JELLY.r + 1.3);
  player.teleport(x, terrainHeight(x, z), z, Math.atan2(Math.cos(a), Math.sin(a)));
}

function splash(x: number, z: number) {
  audio.sfx('splash', { volume: 0.9 });
  spawnBurst(x, SYRUP_LEVEL + 0.2, z, '#ff9fcf', 22, { speed: 2.4 });
}

/** which tile is under (x, z) at tile height (or -1) */
function tileAt(x: number, z: number) {
  for (let i = 0; i < TILES.length; i++) if ((x - TILES[i].x) ** 2 + (z - TILES[i].z) ** 2 < TILE_R * TILE_R) return i;
  return -1;
}

function rivalLogic(r: Racer, i: number, dt: number) {
  if (!r.alive) return;
  if (r.hop) {
    r.hop.t += dt / 0.42;
    const a = TILES[r.hop.a];
    const b = TILES[r.hop.b];
    const u = Math.min(1, r.hop.t);
    r.s.x = a.x + (b.x - a.x) * u;
    r.s.z = a.z + (b.z - a.z) * u;
    r.s.y = TILE_TOP + Math.sin(u * Math.PI) * 0.8;
    r.s.face = Math.atan2(b.x - a.x, b.z - a.z);
    r.s.mood = 'hop';
    if (u >= 1) {
      r.tile = r.hop.b;
      r.hop = null;
      r.s.mood = 'idle';
      r.think = 0.15 + Math.random() * 0.45;
      if (jelly.tiles[r.tile].state === 'gone' || jelly.tiles[r.tile].state === 'fall') return fallRival(r, i);
      wobble(r.tile);
    }
    return;
  }
  const here = jelly.tiles[r.tile];
  if (here.state === 'fall' || here.state === 'gone') return fallRival(r, i);
  if (here.state === 'solid') wobble(r.tile);
  r.s.y = TILE_TOP + jelly.tiles[r.tile].y;
  r.think -= dt;
  if (r.think > 0) return;
  // hop to a solid neighbour, preferring tiles nobody else stands on and that are nearer the middle
  const p = player.position;
  const options = NEIGHBOURS[r.tile]
    .filter((j) => jelly.tiles[j].state === 'solid')
    .filter((j) => !jelly.rivals.some((o) => o !== r && o.alive && (o.tile === j || o.hop?.b === j)))
    .filter((j) => Math.hypot(TILES[j].x - p.x, TILES[j].z - p.z) > 1.1);
  if (!options.length) {
    r.think = 0.2;
    return;
  }
  // a small slip now and then, so the rivals are beatable (more slips late in the round)
  if (Math.random() < 0.012 + (jelly.t / ROUND) * 0.03) {
    r.think = 0.9;
    return;
  }
  options.sort((a, b) => TILES[a].ring - TILES[b].ring + (Math.random() - 0.5) * 1.6);
  r.hop = { a: r.tile, b: options[0], t: 0 };
}

function fallRival(r: Racer, i: number) {
  r.alive = false;
  r.hop = null;
  r.s.mood = 'sad';
  splash(r.s.x, r.s.z);
  toast('💦', tr().candyZone.jellyOut(rivalName(i)), RIVALS[i].emoji, 1600);
  // swim to the rim and watch from there
  window.setTimeout(() => {
    const a = Math.atan2(r.s.z - JELLY.z, r.s.x - JELLY.x);
    Object.assign(r.s, { x: JELLY.x + Math.cos(a) * (JELLY.r + 1.6), z: JELLY.z + Math.sin(a) * (JELLY.r + 1.6), y: RIM });
    r.s.face = a + Math.PI;
  }, 500);
}

function Tiles() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const geo = useMemo(() => new THREE.CylinderGeometry(TILE_R, TILE_R * 0.92, 0.5, 6), []);
  const mats = useMemo(() => TILES.map((t) => new THREE.MeshPhysicalMaterial({ color: t.color, roughness: 0.15, transmission: 0.25, thickness: 0.5, clearcoat: 1, emissive: t.color, emissiveIntensity: 0.12 })), []);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    TILES.forEach((t, i) => {
      const g = refs.current[i];
      if (!g) return;
      const st = jelly.tiles[i];
      g.visible = st.state !== 'gone';
      const w = st.state === 'wobble' ? st.timer / WOBBLE : 0;
      g.position.set(t.x + Math.sin(time * 40 + i) * 0.04 * w, TILE_TOP - 0.25 + st.y, t.z + Math.cos(time * 37 + i) * 0.04 * w);
      const sq = 1 + Math.sin(time * 30 + i) * 0.06 * w;
      g.scale.set(sq, 1 / sq, sq);
      mats[i].emissiveIntensity = 0.12 + w * 0.5;
    });
  });
  return (
    <group name="jelly-tiles">
      {TILES.map((_, i) => (
        <group key={i} ref={(g) => (refs.current[i] = g)} rotation-y={Math.PI / 6}>
          <mesh geometry={geo} material={mats[i]} castShadow receiveShadow />
          <mesh position={[0, 0.26, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[TILE_R * 0.45, 6]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function JellyDrop() {
  const lastHud = useRef(0);
  useEffect(() => {
    const w = getWorldPhysics();
    platforms = TILES.map((t) => ({ x: t.x, z: t.z, r: TILE_R, top: TILE_TOP }));
    w.platforms.push(...platforms);
    resetTiles();
    const off = registerInteractable({
      id: 'jelly-btn',
      x: JELLY_BTN.x,
      z: JELLY_BTN.z,
      radius: 1.6,
      approach: 1.0,
      verb: 'touch',
      label: () => tr().candyZone.jellyTalk,
      enabled: () => jelly.phase === 'idle',
      onInteract: () => {
        const g = useGame.getState();
        g.openDialogue((g.save.jellyBest === undefined ? tr().candyZone.jellyIntro : tr().candyZone.jellyAgain) as DialogueLine[], begin);
      },
    });
    return () => {
      off();
      w.platforms = w.platforms.filter((p) => !platforms.includes(p));
      if (jelly.phase !== 'idle') useRaceHud.setState({ hud: null });
      jelly.phase = 'idle';
      rivalsHome();
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (frozen()) return;
    const p = player.position;
    // tiles wobble, then fall
    jelly.tiles.forEach((t, i) => {
      if (t.state === 'wobble') {
        t.timer += dt;
        if (t.timer >= WOBBLE) {
          t.state = 'fall';
          t.timer = 0;
          platforms[i].top = -99;
          audio.sfx('pop', { pitch: 0.6, volume: 0.6 });
        }
      } else if (t.state === 'fall') {
        t.timer += dt;
        t.y -= dt * (2 + t.timer * 10);
        if (t.y < -1.6) {
          t.state = 'gone';
          spawnBurst(TILES[i].x, SYRUP_LEVEL + 0.1, TILES[i].z, TILES[i].color, 8, { speed: 1.5 });
        }
      }
    });

    if (jelly.phase === 'count') {
      const before = Math.ceil(COUNT - jelly.t);
      jelly.t += dt;
      const after = Math.ceil(COUNT - jelly.t);
      if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      if (jelly.t >= COUNT) {
        jelly.phase = 'run';
        jelly.t = 0;
        audio.sfx('whoosh', { pitch: 1.2 });
      }
    } else if (jelly.phase === 'run') {
      jelly.t += dt;
      // Anet's tile starts to wobble when she stands on it
      if (player.grounded && Math.abs(p.y - TILE_TOP) < 0.2) {
        const k = tileAt(p.x, p.z);
        if (k >= 0) wobble(k);
      }
      // more and more tiles crumble on their own
      jelly.crumble += dt * (0.4 + jelly.t / 30);
      while (jelly.crumble > 1) {
        jelly.crumble -= 1;
        const solid = jelly.tiles.map((t, i) => (t.state === 'solid' ? i : -1)).filter((i) => i >= 0 && TILES[i].ring >= (jelly.t < 20 ? 2 : 0));
        if (solid.length > 6) wobble(solid[Math.floor(Math.random() * solid.length)]);
      }
      jelly.rivals.forEach((r, i) => rivalLogic(r, i, dt));
      if (p.y < SYRUP_LEVEL + 0.35 && Math.hypot(p.x - JELLY.x, p.z - JELLY.z) < JELLY.r) {
        splash(p.x, p.z);
        climbOut();
        end('fall');
      } else if (jelly.t >= ROUND || (jelly.t > 4 && jelly.rivals.every((r) => !r.alive))) end('win');
      else if (Math.hypot(p.x - JELLY.x, p.z - JELLY.z) > JELLY.r + 2) end('left');
    } else if (p.y < SYRUP_LEVEL + 0.35 && Math.hypot(p.x - JELLY.x, p.z - JELLY.z) < JELLY.r - 0.3) {
      // wandered into the syrup outside a round: climb straight out again
      splash(p.x, p.z);
      climbOut();
    }

    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (jelly.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - jelly.t), time: '0', n: 0, total: 0, me: 0, duck: 0 } });
      else if (jelly.phase === 'run') {
        const others = jelly.rivals.map((r, i) => (r.alive ? RIVALS[i].emoji : '💦')).join(' ');
        useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: tr().candyZone.jellyHud(Math.max(0, Math.ceil(ROUND - jelly.t)), others) } });
      }
    }
  });

  return (
    <group name="jelly-drop">
      <Tiles />
      <CandyButton x={JELLY_BTN.x} y={terrainHeight(JELLY_BTN.x, JELLY_BTN.z)} z={JELLY_BTN.z} color="#ff6fae" />
      {jelly.rivals.map((r, i) => (
        <Rival key={i} i={i} s={r.s} />
      ))}
    </group>
  );
}
