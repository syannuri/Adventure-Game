/**
 * Lomba Ketangkasan (the agility course), south-east of Kilau's stable.
 *
 * Ridden on Kilau against the clock: weave through five striped poles (the glowing arrow shows which
 * side), loop round the blue barrel, then jump three rainbow bars on the way back to the finish arch.
 * A pole passed on the wrong side costs 2 s, brushing one 1 s; Kilau hops a bar by herself, but a jump
 * pressed just before it is perfect (-0.5 s) and a bar crossed on the ground falls (+2 s).
 * Gold, silver or bronze by time; the first finish gives a badge and acorns.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../../systems/store';
import { cameraState, player } from '../../../../systems/playerState';
import { AG_BARREL, AG_BARS, AG_FINISH, AG_POLES, AG_START, AGILITY, terrainHeight } from '../../../worlds/EnchantedForest/layout';
import { useRaceHud } from '../../../../systems/raceHud';
import { audio } from '../../../audio/audioEngine';
import { spawnBurst } from '../../../effects/Bursts';
import { tr } from '../../../../i18n';
import { ACHIEVEMENTS } from '../../../../data/achievements';
import { writeSave } from '../../../../systems/save';
import { rewardAcorns } from '../../shop/KikiShopQuest';
import { kilau } from './horseState';

const COUNT = 3;
const JUMP_V = 5.4 * 0.8;
const PERFECT = 0.75;
export const MEDAL_TIMES = { gold: 28, silver: 38 };
/** the steps of a run: 0-4 poles, 5 barrel, 6-8 bars, 9 finish */
const BARREL_STEP = AG_POLES.length;
const BAR0 = BARREL_STEP + 1;
const FINISH_STEP = BAR0 + AG_BARS.length;

export const agility = {
  phase: 'idle' as 'idle' | 'count' | 'run' | 'done',
  t: 0,
  time: 0,
  step: 0,
  penalty: 0,
  poles: 0,
  bars: 0,
  px: 0,
  pz: 0,
  /** pole wobble (s since hit), bar fall (0..1), whether a bar's jump was already taken */
  wobble: AG_POLES.map(() => -1),
  fall: AG_BARS.map(() => 0),
  jumped: AG_BARS.map(() => false),
};

const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2000) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

export const nearAgilityStart = () => Math.hypot(player.position.x - AG_START.x, player.position.z - (AG_START.z + 1.5)) < 5.5;
export const agilityActive = () => agility.phase === 'count' || agility.phase === 'run';

export function startAgility() {
  kilau.x = AG_START.x;
  kilau.z = AG_START.z + 2.5;
  kilau.heading = Math.PI;
  kilau.speed = 0;
  kilau.vy = 0;
  kilau.air = false;
  kilau.boost = 0;
  kilau.stumble = 0;
  Object.assign(agility, { phase: 'count', t: 0, time: 0, step: 0, penalty: 0, poles: 0, bars: 0, px: kilau.x, pz: kilau.z });
  agility.wobble.fill(-1);
  agility.fall.fill(0);
  agility.jumped.fill(false);
  cameraState.yaw = kilau.heading + Math.PI;
  cameraState.pitch = 0.36;
  audio.sfx('bugle');
  toast('🏇', tr().agility.howTo, '🦄', 4200);
}

export function stopAgility(quiet = false) {
  if (agilityActive() && !quiet) toast('🏁', tr().agility.stopped, '🦄');
  agility.phase = 'idle';
  useRaceHud.setState({ hud: null });
}

function penalty(s: number, text: string, icon: string) {
  agility.penalty += s;
  toast(icon, text, '⏱', 1500);
}

function finish() {
  agility.phase = 'done';
  const t = Math.round((agility.time + agility.penalty) * 10) / 10;
  const medal = t <= MEDAL_TIMES.gold ? 'gold' : t <= MEDAL_TIMES.silver ? 'silver' : 'bronze';
  const s0 = g().save;
  const best = Math.min(s0.agilityBest ?? Infinity, t);
  const rank = { gold: 3, silver: 2, bronze: 1 } as const;
  const old = s0.agilityMedal as keyof typeof rank | undefined;
  const first = !s0.achievements.includes('agility_star');
  const s = { ...s0, agilityBest: best, agilityMedal: old && rank[old] >= rank[medal] ? old : medal };
  writeSave(s);
  useGame.setState({ save: s });
  useRaceHud.setState({ hud: null });
  audio.sfx('cheer');
  audio.sfx('achievement');
  window.setTimeout(() => audio.sfx('neigh', { pitch: 1.2 }), 400);
  toast(tr().agility.finishTitle, tr().agility.finish(t.toFixed(1), tr().agility.medals[medal]), ['🥇', '🥈', '🥉'][3 - rank[medal]], 3600);
  const colors = ['#ff8fc8', '#ffe27a', '#9df0b4', '#8fd6ff', '#c9a7ff'];
  for (let i = 0; i < 8; i++)
    window.setTimeout(() => spawnBurst(AG_FINISH.x + (Math.random() - 0.5) * 5, terrainHeight(AG_FINISH.x, AG_FINISH.z) + 3 + Math.random() * 2, AG_FINISH.z + (Math.random() - 0.5) * 3, colors[i % 5], 30, { speed: 3 }), i * 160);
  if (best === t && s0.agilityBest !== undefined) window.setTimeout(() => toast(tr().records.newRecord, tr().agility.best(t.toFixed(1)), '📋'), 1000);
  if (first) {
    window.setTimeout(() => {
      g().unlockAchievement('agility_star', ACHIEVEMENTS.agility_star.title, ACHIEVEMENTS.agility_star.icon);
      rewardAcorns(4);
    }, 1400);
  }
  window.setTimeout(() => {
    if (agility.phase === 'done') agility.phase = 'idle';
  }, 2500);
}

/** where the glowing marker goes for the current step */
function targetOf(step: number) {
  if (step < BARREL_STEP) {
    const p = AG_POLES[step];
    return { x: p.x + p.side * 1.1, z: p.z };
  }
  if (step === BARREL_STEP) return { x: AG_BARREL.x, z: AG_BARREL.z - 1.8 };
  if (step < FINISH_STEP) return { x: AG_BARS[step - BAR0].x, z: AG_BARS[step - BAR0].z };
  return { x: AG_FINISH.x, z: AG_FINISH.z };
}

/** one frame of the run (called from the component's useFrame) */
function runStep(dt: number, now: number) {
  if (agility.phase === 'count') {
    agility.t += dt;
    const left = COUNT - agility.t;
    useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(left), time: '0.0', n: 0, total: 0, me: 0, duck: 0 } });
    if (left <= 0) {
      agility.phase = 'run';
      agility.px = kilau.x;
      agility.pz = kilau.z;
      audio.sfx('cheer', { volume: 0.6 });
      audio.sfx('neigh');
    }
    return;
  }
  if (agility.phase !== 'run') return;
  agility.time += dt;
  const { pz } = agility;
  const x = kilau.x;
  const z = kilau.z;
  const s = agility.step;
  if (s < BARREL_STEP) {
    // a pole: crossing its line on the way south
    const p = AG_POLES[s];
    if (pz > p.z && z <= p.z) {
      const off = x - p.x;
      if (Math.abs(off) < 0.5) {
        agility.wobble[s] = 0;
        audio.sfx('tap', { pitch: 0.7 });
        penalty(1, tr().agility.hitPole, '🚩');
      }
      if (Math.sign(off) === p.side && Math.abs(off) < 4.5) {
        agility.poles++;
        audio.sfx('coin', { pitch: 1.1 + s * 0.08, volume: 0.6 });
      } else penalty(2, tr().agility.missPole, '🚩');
      agility.step++;
    }
  } else if (s === BARREL_STEP) {
    // round the barrel: get past its far (south) side
    if (z < AG_BARREL.z - 0.4 && Math.abs(x - AG_BARREL.x) < 5) {
      agility.step++;
      audio.sfx('star', { pitch: 1.2 });
      spawnBurst(AG_BARREL.x, terrainHeight(AG_BARREL.x, AG_BARREL.z) + 1.4, AG_BARREL.z, '#8fd6ff', 18, { speed: 1.6 });
    }
  } else if (s < FINISH_STEP) {
    // a bar: crossing its line on the way north
    const k = s - BAR0;
    const b = AG_BARS[k];
    const inside = Math.abs(x - b.x) < b.half + 0.3;
    // Kilau hops it by herself when she is close and on the ground
    const ahead = b.z - z;
    // (timed so she is near the top of her hop when she reaches the bar, at any speed)
    if (inside && ahead > 0 && ahead < Math.min(2, Math.max(0.5, kilau.speed * 0.27)) && !kilau.air && kilau.speed > 1.5) {
      const again = agility.jumped[k];
      agility.jumped[k] = true;
      kilau.vy = JUMP_V;
      kilau.air = true;
      audio.sfx('jump', { pitch: 0.8 });
      if (!again && now - kilau.jumpAtT < PERFECT) {
        agility.penalty -= 0.5;
        toast('✨', tr().agility.perfect, '🌈', 1500);
        audio.sfx('magic', { volume: 0.6 });
        spawnBurst(x, kilau.y + 1.2, z, '#ffe27a', 22, { speed: 2 });
      }
    }
    if (pz < b.z && z >= b.z) {
      if (inside) {
        if (kilau.y - terrainHeight(x, z) > 0.3) {
          agility.bars++;
          audio.sfx('coin', { pitch: 1.4 + k * 0.1, volume: 0.6 });
          spawnBurst(b.x, terrainHeight(b.x, b.z) + 0.9, b.z, '#ff8fc8', 14, { speed: 1.4 });
        } else {
          agility.fall[k] = 0.01;
          audio.sfx('tap', { pitch: 0.5 });
          penalty(2, tr().agility.knockBar, '🚧');
        }
      } else penalty(2, tr().agility.knockBar, '🚧');
      agility.step++;
    }
  } else if (pz < AG_FINISH.z && z >= AG_FINISH.z && Math.abs(x - AG_FINISH.x) < AG_FINISH.half + 1.5) {
    agility.px = x;
    agility.pz = z;
    finish();
    return;
  }
  agility.px = x;
  agility.pz = z;
  // wandered far away (or got off): the run ends
  if (Math.hypot(x - AGILITY.x, z - AGILITY.z) > 32 || !kilau.riding) {
    stopAgility();
    return;
  }
  useRaceHud.setState({
    hud: { phase: 'race', count: 0, time: '', n: 0, total: 0, me: 0, duck: 0, simple: tr().agility.hud(agility.time.toFixed(1), agility.poles, agility.bars, Math.round(agility.penalty * 10) / 10) },
  });
}

// ------------------------------------------------------------------ the course

function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? '#222' : '#fff';
      x.fillRect(i * 8, j * 8, 8, 8);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}
function signTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff4dc';
  x.fillRect(0, 0, 512, 192);
  x.fillStyle = '#7a4a9a';
  x.textAlign = 'center';
  x.font = 'bold 52px sans-serif';
  x.fillText('🏇 ' + tr().agility.title, 256, 80);
  x.font = 'bold 34px sans-serif';
  x.fillStyle = '#b0507a';
  x.fillText('🚩 → 🛢️ → 🌈', 256, 150);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function Arch({ x, z, half, color }: { x: number; z: number; half: number; color: string }) {
  const y = terrainHeight(x, z);
  const chk = useMemo(checkerTexture, []);
  return (
    <group position={[x, y, z]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * half, 1.4, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.11, 2.8, 10]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
      <mesh position={[0, 2.85, 0]}>
        <boxGeometry args={[half * 2 + 0.3, 0.42, 0.08]} />
        <meshStandardMaterial map={chk} />
      </mesh>
      {/* a line on the grass */}
      <mesh position={[0, 0.03, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[half * 2, 0.3]} />
        <meshStandardMaterial map={chk} />
      </mesh>
    </group>
  );
}

function Pole({ i }: { i: number }) {
  const p = AG_POLES[i];
  const y = terrainHeight(p.x, p.z);
  const ref = useRef<THREE.Group>(null!);
  const flag = useRef<THREE.Group>(null!);
  const colors = ['#ff5a7a', '#ffb02e', '#4fc3f7', '#9d6bff', '#5ccf6a'];
  useFrame(({ clock }, raw) => {
    const w = agility.wobble[i];
    if (w >= 0) {
      agility.wobble[i] = w + Math.min(raw, 1 / 20);
      const a = Math.exp(-w * 3) * 0.35;
      ref.current.rotation.z = Math.sin(w * 18) * a;
      if (w > 2) agility.wobble[i] = -1;
    } else ref.current.rotation.z = 0;
    flag.current.rotation.y = Math.sin(clock.elapsedTime * 3 + i) * 0.35;
  });
  return (
    <group position={[p.x, y, p.z]}>
      <group ref={ref}>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} position={[0, 0.2 + k * 0.4, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.07, 0.4, 10]} />
            <meshStandardMaterial color={k % 2 ? '#ffffff' : colors[i]} />
          </mesh>
        ))}
        <mesh position={[0, 1.66, 0]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color="#ffe27a" />
        </mesh>
        <group ref={flag} position={[0, 1.45, 0]}>
          <mesh position={[0.2, 0, 0]} rotation-z={-Math.PI / 2}>
            <coneGeometry args={[0.13, 0.4, 3]} />
            <meshStandardMaterial color={colors[i]} />
          </mesh>
        </group>
      </group>
      {/* a plate on the grass */}
      <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.3, 16]} />
        <meshStandardMaterial color="#fff4dc" />
      </mesh>
    </group>
  );
}

const RAINBOW = ['#ff5a5a', '#ffa53a', '#ffe14a', '#5ccf6a', '#4fa8ff', '#9d6bff'];
function Bar({ k }: { k: number }) {
  const b = AG_BARS[k];
  const y = terrainHeight(b.x, b.z);
  const bar = useRef<THREE.Group>(null!);
  useFrame((_, raw) => {
    const f = agility.fall[k];
    if (f > 0 && f < 1) agility.fall[k] = Math.min(1, f + Math.min(raw, 1 / 20) * 2.5);
    const e = agility.fall[k];
    // the rail tips off its cups and lands on the grass
    bar.current.position.set(0, 0.55 - e * 0.45, -e * 0.5);
    bar.current.rotation.x = -e * 0.6;
    bar.current.rotation.z = e * 0.25;
  });
  const seg = (b.half * 2) / RAINBOW.length;
  return (
    <group position={[b.x, y, b.z]}>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * b.half, 0, 0]}>
          <mesh position={[0, 0.5, 0]} castShadow>
            <boxGeometry args={[0.12, 1.0, 0.12]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.4, 0.06, 0.5]} />
            <meshStandardMaterial color="#c98a4a" />
          </mesh>
        </group>
      ))}
      <group ref={bar} position={[0, 0.55, 0]}>
        {RAINBOW.map((c, i) => (
          <mesh key={i} position={[-b.half + seg * (i + 0.5), 0, 0]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.05, 0.05, seg, 8]} />
            <meshStandardMaterial color={c} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Marker() {
  const ref = useRef<THREE.Group>(null!);
  const arrow = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    const on = agility.phase === 'run' || agility.phase === 'count';
    ref.current.visible = on;
    if (!on) return;
    const p = targetOf(agility.step);
    const t = clock.elapsedTime;
    ref.current.position.set(p.x, terrainHeight(p.x, p.z) + 0.05, p.z);
    ref.current.scale.setScalar(1 + Math.sin(t * 5) * 0.08);
    arrow.current.position.y = 2.1 + Math.sin(t * 4) * 0.15;
    arrow.current.rotation.y = t * 2;
  });
  return (
    <group ref={ref} visible={false}>
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.55, 0.75, 28]} />
        <meshBasicMaterial color="#ffe27a" transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <mesh ref={arrow} rotation-x={Math.PI}>
        <coneGeometry args={[0.22, 0.45, 4]} />
        <meshBasicMaterial color="#ffe27a" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Sign() {
  const tex = useMemo(signTexture, []);
  const x = AG_START.x - 4.2;
  const z = AG_START.z + 2.2;
  return (
    <group position={[x, terrainHeight(x, z), z]} rotation-y={0.5}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.9, 0.7, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 1.4, 8]} />
          <meshStandardMaterial color="#8a5a33" />
        </mesh>
      ))}
      <mesh position={[0, 1.4, 0.03]}>
        <planeGeometry args={[2.2, 0.82]} />
        <meshStandardMaterial map={tex} />
      </mesh>
      <mesh position={[0, 1.4, 0]}>
        <boxGeometry args={[2.3, 0.92, 0.04]} />
        <meshStandardMaterial color="#c98a4a" />
      </mesh>
    </group>
  );
}

export function Agility() {
  useEffect(() => {
    (window as unknown as { __anettAgility: unknown }).__anettAgility = { agility, startAgility, stopAgility, AG_POLES, AG_BARS, AG_BARREL, AG_START, AG_FINISH };
    return () => stopAgility(true);
  }, []);
  useFrame(({ clock }, raw) => {
    const gs = g();
    if (gs.paused || gs.dialogue || gs.screen !== 'playing') return;
    runStep(Math.min(raw, 1 / 20), clock.elapsedTime);
  });
  const by = terrainHeight(AG_BARREL.x, AG_BARREL.z);
  return (
    <group name="agility-course">
      <Arch x={AG_START.x} z={AG_START.z} half={AG_START.half} color="#5ccf6a" />
      <Arch x={AG_FINISH.x} z={AG_FINISH.z} half={AG_FINISH.half} color="#ff8fc8" />
      {AG_POLES.map((_, i) => (
        <Pole key={i} i={i} />
      ))}
      {AG_BARS.map((_, k) => (
        <Bar key={k} k={k} />
      ))}
      <group position={[AG_BARREL.x, by, AG_BARREL.z]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.42, 0.42, 1.0, 18]} />
          <meshStandardMaterial color="#3d8bff" roughness={0.5} />
        </mesh>
        {[0.15, 0.85].map((h) => (
          <mesh key={h} position={[0, h, 0]}>
            <torusGeometry args={[0.43, 0.03, 6, 20]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
        ))}
        <mesh position={[0, 1.02, 0]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.4, 18]} />
          <meshStandardMaterial color="#ffe27a" />
        </mesh>
      </group>
      <Sign />
      <Marker />
    </group>
  );
}
