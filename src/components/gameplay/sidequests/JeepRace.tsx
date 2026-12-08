/**
 * Jeep race against Grumble (World 1).
 *
 * Grumble waits beside his purple "Grumble-kart" at the festival end of the road. Talk to him and
 * both cars line up just past the balloon arch, facing the forest. 3-2-1, go: drive down the road,
 * through the flag gates in order (the next one shines), round the turning flag near the forest and
 * back under the balloon arch. Grumble drives his kart along the road; he eases off when he is far
 * ahead and pushes on when Anet is far ahead, so the race stays close. Winning the first time gives
 * acorns; losing just means "race again?". Getting out of the jeep stops the race.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { terrainHeight } from '../../worlds/EnchantedForest/layout';
import { jeepControl, jeepEvents, jeepState, roadPoint } from '../vehicles/Jeep';
import { Kusut } from '../../characters/npc/Kusut';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, clamp, damp } from '../../../utils/math';

// ------------------------------------------------------------------ the course

const dirAt = (f: number) => {
  const p = roadPoint(f);
  return { ...p, dx: p.nz, dz: -p.nx };
};
/** the order of flag gates: down the road, the turning flag, back up, the finish under the arch */
const GATE_F = [0.66, 0.46, 0.26, 0.07, 0.26, 0.46, 0.66, 0.935];
const TURN = 3;
const UNIQUE_F = [...new Set(GATE_F)];
const START_F = 0.8;
const LANE = 1.0;
const startGrid = (side: number) => {
  const p = dirAt(START_F);
  return { x: p.x + p.nx * LANE * side, z: p.z + p.nz * LANE * side, heading: Math.atan2(-p.dx, -p.dz) };
};
/** Grumble's line: down the road in his lane, round the turning flag, back up the other lane */
const PATH: { x: number; z: number }[] = (() => {
  const out: { x: number; z: number }[] = [];
  const step = 0.006;
  for (let f = START_F; f > GATE_F[TURN]; f -= step) {
    const p = dirAt(f);
    out.push({ x: p.x - p.nx * LANE, z: p.z - p.nz * LANE });
  }
  const c = dirAt(GATE_F[TURN] - 0.01);
  for (let k = 0; k <= 12; k++) {
    const th = (k / 12) * Math.PI;
    out.push({ x: c.x - c.nx * LANE * Math.cos(th) - c.dx * Math.sin(th) * 1.8, z: c.z - c.nz * LANE * Math.cos(th) - c.dz * Math.sin(th) * 1.8 });
  }
  for (let f = GATE_F[TURN]; f < 0.985; f += step) {
    const p = dirAt(f);
    out.push({ x: p.x + p.nx * LANE, z: p.z + p.nz * LANE });
  }
  return out;
})();
const PATH_S: number[] = (() => {
  const s = [0];
  for (let i = 1; i < PATH.length; i++) s.push(s[i - 1] + Math.hypot(PATH[i].x - PATH[i - 1].x, PATH[i].z - PATH[i - 1].z));
  return s;
})();
const PATH_LEN = PATH_S[PATH_S.length - 1];
/** where the finish gate lies along Grumble's line */
const FINISH_S = (() => {
  const g = roadPoint(GATE_F[GATE_F.length - 1]);
  let best = 0;
  let bd = Infinity;
  PATH.forEach((p, i) => {
    const d = Math.hypot(p.x - g.x, p.z - g.z);
    if (i > PATH.length / 2 && d < bd) {
      bd = d;
      best = PATH_S[i];
    }
  });
  return best;
})();
function pathAt(s: number) {
  const c = clamp(s, 0, PATH_LEN - 0.001);
  let i = 0;
  while (i < PATH.length - 2 && PATH_S[i + 1] < c) i++;
  const a = PATH[i];
  const b = PATH[i + 1];
  const t = (c - PATH_S[i]) / (PATH_S[i + 1] - PATH_S[i] || 1);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(b.x - a.x, b.z - a.z) };
}
/** Grumble waits here (on the grass beside the road) until someone races him */
const WAIT = (() => {
  const p = dirAt(0.76);
  return { x: p.x - p.nx * 3.2, z: p.z - p.nz * 3.2, heading: Math.atan2(-p.dx, -p.dz) };
})();

type Phase = 'idle' | 'count' | 'race' | 'done';
export const race = {
  phase: 'idle' as Phase,
  t: 0,
  time: 0,
  gate: 0,
  ks: 0,
  kv: 0,
  me: 0,
  meIdx: 0,
  kusutDone: false,
  meDone: false,
  missedAt: 0,
};
const COUNT = 3;

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2200);
}

function begin() {
  const me = startGrid(1);
  jeepControl.place?.(me.x, me.z, me.heading);
  jeepControl.enter?.();
  jeepControl.hold = true;
  jeepControl.onExit = stop;
  jeepControl.busy = true;
  race.phase = 'count';
  race.t = 0;
  race.time = 0;
  race.gate = 0;
  race.ks = 0;
  race.kv = 0;
  race.me = 0;
  race.meIdx = 0;
  race.kusutDone = false;
  race.meDone = false;
  cameraState.yaw = me.heading + Math.PI;
  cameraState.pitch = 0.3;
}

function stop() {
  if (race.phase === 'count' || race.phase === 'race') toast('🏁', tr().jeepRace.quit, '👾');
  race.phase = 'idle';
  jeepControl.hold = false;
  jeepControl.busy = false;
  jeepControl.onExit = null;
  useRaceHud.setState({ hud: null });
}

function finish(won: boolean) {
  race.phase = 'done';
  jeepControl.onExit = null;
  jeepControl.busy = false;
  const g = useGame.getState();
  useRaceHud.setState({ hud: null });
  if (won) {
    jeepEvents.cheer = performance.now();
    audio.sfx('cheer');
    audio.sfx('achievement');
    toast(tr().jeepRace.winTitle, `⏱ ${race.time.toFixed(1)} ${tr().race.sec}`, '🏆');
    const best = Math.min(g.save.rallyBest ?? Infinity, Math.round(race.time * 10) / 10);
    const save = { ...useGame.getState().save, rallyWon: true, rallyBest: best };
    writeSave(save);
    useGame.setState({ save });
    if (!g.save.rallyWon) rewardAcorns(4);
    const p = roadPoint(GATE_F[GATE_F.length - 1]);
    const colors = ['#ff8fb3', '#ffd23f', '#9df07a', '#7fd6ff', '#c9a7ff'];
    for (let i = 0; i < 8; i++) window.setTimeout(() => spawnBurst(p.x + (Math.random() - 0.5) * 4, terrainHeight(p.x, p.z) + 2 + Math.random() * 2, p.z + (Math.random() - 0.5) * 4, colors[i % 5], 30, { speed: 3 }), i * 180);
  } else audio.sfx('pop', { pitch: 0.7 });
  g.openDialogue((won ? tr().jeepRace.win : tr().jeepRace.lose) as DialogueLine[], () => {
    race.phase = 'idle';
  });
}

// ------------------------------------------------------------------ models

function GrumbleKart({ kartRef, kusutRef }: { kartRef: React.RefObject<THREE.Group | null>; kusutRef: React.RefObject<THREE.Group | null> }) {
  const m = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: '#8f5ad8', roughness: 0.45 }),
      trim: new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.5 }),
      dark: new THREE.MeshStandardMaterial({ color: '#2b2238', roughness: 0.85 }),
      hub: new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4, metalness: 0.2 }),
      flame: new THREE.MeshStandardMaterial({ color: '#ff8a3c', emissive: '#ff6a1c', emissiveIntensity: 0.5 }),
    }),
    [],
  );
  return (
    <group ref={kartRef}>
      {[
        [0.72, 0.85],
        [-0.72, 0.85],
        [0.75, -0.8],
        [-0.75, -0.8],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.34, z]} name="wheel">
          <mesh material={m.dark} rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.34, 0.34, 0.3, 14]} />
          </mesh>
          <mesh material={m.hub} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.15, 0.15, 0.32, 10]} />
          </mesh>
        </group>
      ))}
      {/* low purple kart body with a yellow stripe and stubby horns on the nose */}
      <mesh material={m.body} position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[1.3, 0.34, 2.3]} />
      </mesh>
      <mesh material={m.trim} position={[0, 0.6, 0]}>
        <boxGeometry args={[1.32, 0.07, 2.32]} />
      </mesh>
      <mesh material={m.body} position={[0, 0.66, 0.85]} rotation-x={0.25}>
        <boxGeometry args={[1.1, 0.2, 0.7]} />
      </mesh>
      {[0.3, -0.3].map((x) => (
        <mesh key={x} material={m.trim} position={[x, 0.85, 1.05]} rotation-x={0.6}>
          <coneGeometry args={[0.09, 0.28, 8]} />
        </mesh>
      ))}
      {/* spoiler + exhaust puffs */}
      <mesh material={m.trim} position={[0, 1.0, -1.05]}>
        <boxGeometry args={[1.2, 0.06, 0.32]} />
      </mesh>
      {[0.45, -0.45].map((x) => (
        <mesh key={x} material={m.dark} position={[x, 0.82, -1.05]}>
          <boxGeometry args={[0.06, 0.32, 0.12]} />
        </mesh>
      ))}
      {[0.3, -0.3].map((x) => (
        <mesh key={x} material={m.flame} position={[x, 0.45, -1.2]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.07, 0.07, 0.15, 8]} />
        </mesh>
      ))}
      {/* steering wheel */}
      <mesh material={m.dark} position={[0, 0.95, 0.38]} rotation-x={-1.1}>
        <torusGeometry args={[0.14, 0.025, 6, 16]} />
      </mesh>
      <group ref={kusutRef} position={[0, 1.08, -0.15]}>
        <Kusut scale={0.82} happy lively />
      </group>
    </group>
  );
}

function Gate({ f, idx }: { f: number; idx: number }) {
  const p = dirAt(f);
  const y = terrainHeight(p.x, p.z);
  const glow = useRef<THREE.MeshStandardMaterial>(null!);
  const flags = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const next = race.phase === 'race' || race.phase === 'count' ? GATE_F[race.gate] === f : false;
    const t = clock.elapsedTime;
    glow.current.emissiveIntensity = next ? 0.9 + Math.sin(t * 6) * 0.4 : 0.05;
    flags.current.rotation.y = Math.sin(t * 3 + idx) * 0.1;
  });
  const half = 2.9;
  const isTurn = f === GATE_F[TURN];
  const isFinish = f === GATE_F[GATE_F.length - 1];
  const color = isFinish ? '#ffffff' : isTurn ? '#ff6f91' : '#ffd23f';
  return (
    <group position={[p.x, y, p.z]} rotation-y={Math.atan2(p.dx, p.dz)}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * half, 1.4, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, 2.8, 8]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
      ))}
      <group ref={flags} position={[0, 2.65, 0]}>
        <mesh>
          <boxGeometry args={[half * 2, 0.42, 0.06]} />
          <meshStandardMaterial ref={glow} color={color} emissive={color} emissiveIntensity={0.05} />
        </mesh>
        {/* chequered blocks */}
        {Array.from({ length: 10 }, (_, k) => (
          <mesh key={k} position={[-half + 0.3 + k * ((half * 2 - 0.6) / 9), 0, 0.04]}>
            <boxGeometry args={[0.2, 0.2, 0.02]} />
            <meshStandardMaterial color={k % 2 ? '#2b2238' : '#ffffff'} />
          </mesh>
        ))}
      </group>
      {isTurn && (
        <mesh position={[0, 3.3, 0]}>
          <sphereGeometry args={[0.25, 12, 10]} />
          <meshStandardMaterial color="#ff6f91" emissive="#ff6f91" emissiveIntensity={0.6} />
        </mesh>
      )}
    </group>
  );
}

// ------------------------------------------------------------------ component

export function JeepRace() {
  const kart = useRef<THREE.Group>(null);
  const kusut = useRef<THREE.Group>(null);
  const k = useRef({ x: WAIT.x, z: WAIT.z, heading: WAIT.heading, y: 0, spin: 0 });
  const lastHud = useRef(0);
  const kusutMode = useGame((s) => s.kusut);

  useEffect(() => {
    if (kusutMode) return;
    const off = registerInteractable({
      id: 'jeep-race',
      x: WAIT.x,
      z: WAIT.z,
      radius: 3.0,
      approach: 1.6,
      label: () => tr().jeepRace.talk,
      verb: 'talk',
      enabled: () => race.phase === 'idle' && !useGame.getState().level.jeep.driving,
      onInteract: () => {
        const friend = useGame.getState().save.achievements.includes('kusut_friend') || useGame.getState().save.rallyWon;
        useGame.getState().openDialogue((friend ? tr().jeepRace.introFriend : tr().jeepRace.intro) as DialogueLine[], begin);
      },
    });
    // the kart is solid while it is parked
    const w = getWorldPhysics();
    const cols: CircleCollider[] = [{ x: WAIT.x, z: WAIT.z, r: 1.1 }];
    w.colliders.push(...cols);
    (window as unknown as { __anettRace2: unknown }).__anettRace2 = { race, WAIT, GATE_F, gateAt: (i: number) => roadPoint(GATE_F[i]), begin, PATH_LEN, FINISH_S };
    return () => {
      off();
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      if (race.phase !== 'idle') stop();
    };
  }, [kusutMode]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = useGame.getState();
    const t = clock.elapsedTime;
    const kk = k.current;
    const paused = g.paused || !!g.dialogue || g.screen !== 'playing';

    if (race.phase === 'idle') {
      // back at his parking spot, waiting for the next race
      kk.x = WAIT.x;
      kk.z = WAIT.z;
      kk.heading = WAIT.heading;
    }
    if (!paused && race.phase === 'count') {
      const before = Math.ceil(COUNT - race.t);
      race.t += dt;
      const after = Math.ceil(COUNT - race.t);
      if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      const grid = startGrid(-1);
      kk.x = grid.x;
      kk.z = grid.z;
      kk.heading = grid.heading;
      if (race.t >= COUNT) {
        race.phase = 'race';
        jeepControl.hold = false;
        audio.sfx('horn');
      }
    } else if (!paused && race.phase === 'race') {
      race.time += dt;
      // ---- Anet: gates in order
      const gp = roadPoint(GATE_F[race.gate]);
      if (Math.hypot(jeepState.x - gp.x, jeepState.z - gp.z) < 3.4) {
        race.gate++;
        audio.sfx('coin', { pitch: 1 + race.gate * 0.05 });
        spawnBurst(gp.x, terrainHeight(gp.x, gp.z) + 2.6, gp.z, race.gate === TURN + 1 ? '#ff6f91' : '#ffd23f', 20, { speed: 2 });
        if (race.gate >= GATE_F.length) {
          race.meDone = true;
          finish(!race.kusutDone);
        }
      }
      // where Anet is along the course (for Grumble's pacing and the HUD bar)
      let bi = race.meIdx;
      let bd = Infinity;
      const lo = Math.max(0, race.meIdx - 6);
      const hi = Math.min(PATH.length - 1, race.meIdx + 40);
      for (let i = lo; i <= hi; i++) {
        const d = Math.hypot(PATH[i].x - jeepState.x, PATH[i].z - jeepState.z);
        // stay on the right half of the course: out leg until the turning gate is passed
        const half = i < PATH.length / 2;
        if ((race.gate <= TURN) !== half && i !== race.meIdx) continue;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      race.meIdx = bi;
      race.me = PATH_S[bi];
      // ---- Grumble: drives his line; eases off when far ahead, pushes on when behind
      if (!race.kusutDone) {
        const lead = race.ks - race.me;
        const want = lead > 14 ? 5.2 : lead > 6 ? 6.6 : lead < -10 ? 8.4 : 7.4;
        const corner = race.ks > PATH_S[Math.floor(PATH.length * 0.46)] && race.ks < PATH_S[Math.floor(PATH.length * 0.56)] ? 0.55 : 1;
        race.kv += (want * corner - race.kv) * damp(1.2, dt);
        race.ks += race.kv * dt;
        if (race.ks >= FINISH_S) {
          race.kusutDone = true;
          audio.sfx('giggle', { pitch: 0.8 });
        }
      } else race.kv = Math.max(0, race.kv - dt * 6);
      if (race.kusutDone) race.ks = Math.min(PATH_LEN - 0.01, race.ks + race.kv * dt);
      const kp = pathAt(race.ks);
      kk.x = kp.x;
      kk.z = kp.z;
      kk.heading += angleDelta(kk.heading, kp.heading) * damp(8, dt);
      kk.spin += (race.kv / 0.34) * dt;
      // Grumble lost? keep the race from running forever
      if (race.kusutDone && race.time > 120) finish(false);
    }

    // ---- place the kart
    if (kart.current) {
      const h = (a: number, b: number) => terrainHeight(kk.x + Math.sin(kk.heading) * a + Math.cos(kk.heading) * b, kk.z + Math.cos(kk.heading) * a - Math.sin(kk.heading) * b);
      const gy = (h(0.8, 0.7) + h(0.8, -0.7) + h(-0.8, 0.7) + h(-0.8, -0.7)) / 4;
      kk.y = kk.y === 0 ? gy : kk.y + (gy - kk.y) * damp(16, dt);
      const pitch = -Math.atan2((h(0.8, 0) - h(-0.8, 0)), 1.6);
      kart.current.position.set(kk.x, kk.y + (race.phase === 'race' ? Math.abs(Math.sin(t * 20)) * 0.015 : 0), kk.z);
      kart.current.rotation.set(pitch, kk.heading, 0, 'YXZ');
      kart.current.children.forEach((c) => {
        if (c.name === 'wheel') c.rotation.x = kk.spin;
      });
    }
    if (kusut.current) {
      // Grumble bounces in his seat; after winning he jumps for joy
      const joy = race.kusutDone || race.phase === 'idle';
      kusut.current.position.y = 1.08 + (joy ? Math.abs(Math.sin(t * (race.kusutDone ? 7 : 2))) * (race.kusutDone ? 0.25 : 0.05) : Math.abs(Math.sin(t * 14)) * 0.03);
    }

    // ---- HUD
    const now = performance.now();
    if (now - lastHud.current > 120) {
      lastHud.current = now;
      if (race.phase === 'count' || race.phase === 'race') {
        useRaceHud.setState({
          hud: {
            phase: race.phase === 'count' ? 'count' : 'race',
            count: Math.ceil(COUNT - race.t),
            time: race.time.toFixed(1),
            n: race.gate,
            total: GATE_F.length,
            me: clamp(race.me / FINISH_S, 0, 1),
            duck: clamp(race.ks / FINISH_S, 0, 1),
            meIcon: '🚙',
            rivalIcon: '👾',
            countIcon: '🚩',
            kusut: true,
          },
        });
      }
    }
  });

  if (kusutMode) return null;
  return (
    <>
      {UNIQUE_F.map((f, i) => (
        <Gate key={f} f={f} idx={i} />
      ))}
      <GrumbleKart kartRef={kart} kusutRef={kusut} />
    </>
  );
}
