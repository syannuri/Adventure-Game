/**
 * Jeep race against Grumble (World 1).
 *
 * Grumble waits beside his purple "Grumble-kart" at the festival end of the road. Talk to him and
 * both cars line up just past the balloon arch, facing the forest. 3-2-1, go: drive down the road,
 * through the flag gates in order (the next one shines), round the turning flag near the forest and
 * back under the balloon arch. Grumble drives his kart along the road; he eases off when he is far
 * ahead and pushes on when Anet is far ahead, so the race stays close. Winning the first time gives
 * acorns; losing just means "race again?". Getting out of the jeep stops the race.
 *
 * Online play adds the friends' race: the flag on the other side of the road invites everyone in
 * the room. Friends who join line up on the grid in their own jeeps and the race starts at the
 * same moment for all of them (Grumble stays parked). Each player drives their own jeep through
 * the gates; the HUD shows everyone's progress and your place when you cross the finish.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { terrainHeight } from '../../worlds/EnchantedForest/layout';
import { jeepControl, jeepEvents, jeepState, roadPoint } from '../vehicles/Jeep';
import { Kusut } from '../../characters/npc/Kusut';
import { champion, useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { writeSave, type RaceRecord } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, clamp, damp } from '../../../utils/math';
import { animalInfo, friendName, myAnimal, netHooks, netRace, raceSlot, remotes, sendRaceInvite, useNet, worldKey, type RaceInvite } from '../../../systems/net/session';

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
/** the friends' race flag, across the road from Grumble */
const FLAG = (() => {
  const p = dirAt(0.76);
  return { x: p.x + p.nx * 3.4, z: p.z + p.nz * 3.4, heading: Math.atan2(-p.dx, -p.dz) };
})();
/** friends' grid: two lanes, rows of two behind each other */
const friendGrid = (slot: number) => {
  const p = dirAt(START_F);
  const side = slot % 2 ? -1 : 1;
  const row = Math.floor(slot / 2);
  return { x: p.x + p.nx * LANE * side + p.dx * 3.8 * row, z: p.z + p.nz * LANE * side + p.dz * 3.8 * row, heading: Math.atan2(-p.dx, -p.dz) };
};
/** the record board, on Grumble's side of the road just before the start */
const BOARD = (() => {
  const p = dirAt(0.73);
  return { x: p.x - p.nx * 5.6, z: p.z - p.nz * 5.6, heading: Math.atan2(p.nx, p.nz) };
})();
/** time to get ready before a friends' race starts */
const FRIEND_WAIT = 12000;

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
  /** racing Grumble, or friends online */
  mode: 'kusut' as 'kusut' | 'friends',
  rid: '',
  /** performance.now() when the friends' race starts */
  startAt: 0,
};
const COUNT = 3;

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2200);
}

function begin() {
  race.mode = 'kusut';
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

/** add a finish to the record board (keeps the fastest few); returns true for a new best */
function addRecord(r: RaceRecord) {
  const save = useGame.getState().save;
  const list = save.raceRecords ?? [];
  if (list.some((x) => x.k === r.k)) return false;
  const next = [...list, { ...r, t: Math.round(r.t * 10) / 10 }].sort((a, b) => a.t - b.t).slice(0, 6);
  if (!next.some((x) => x.k === r.k)) return false;
  const s = { ...useGame.getState().save, raceRecords: next };
  writeSave(s);
  useGame.setState({ save: s });
  return next[0].k === r.k;
}
const meOnBoard = () => (useNet.getState().status === 'online' ? { name: friendName({ animal: myAnimal() }), icon: animalInfo(myAnimal()).emoji } : { name: 'Anet', icon: '🚙' });

function crownMe(on: boolean) {
  if (on && !champion.crown) window.setTimeout(() => toast(tr().records.crown, tr().records.crownText, '👑'), 1600);
  champion.crown = on;
}

/** line up for a friends' race (started by me or by a friend) */
function beginFriends(rid: string, startAt: number) {
  const g = useGame.getState();
  if (g.dialogue) g.advanceDialogue();
  begin();
  race.mode = 'friends';
  race.rid = rid;
  race.startAt = startAt;
  const me = friendGrid(raceSlot());
  jeepControl.place?.(me.x, me.z, me.heading);
  cameraState.yaw = me.heading + Math.PI;
  netRace.id = rid;
  netRace.p = 0;
  netRace.ft = -1;
  seen.clear();
}

/** friends' latest progress in the current race, remembered even after they stop sending it */
const seen = new Map<string, { icon: string; p: number; ft: number }>();

/** everyone in this friends' race and how far along they are */
function rivals() {
  const friends = useNet.getState().friends;
  for (const [id, r] of remotes) {
    const rc = r.samples[r.samples.length - 1]?.rc;
    if (!rc || rc[0] !== race.rid) continue;
    const prev = seen.get(id);
    const icon = friends[id] ? animalInfo(friends[id].animal).emoji : (prev?.icon ?? '🚗');
    const ft = prev && prev.ft >= 0 ? prev.ft : rc[2];
    seen.set(id, { icon, p: rc[1], ft });
    if (ft >= 0 && !(prev && prev.ft >= 0) && friends[id]) addRecord({ k: `${race.rid}-${id}`, t: ft, kind: 'friends', name: friendName(friends[id]), icon });
  }
  return [...seen.values()];
}

function finishFriends() {
  race.phase = 'done';
  jeepControl.onExit = null;
  jeepControl.busy = false;
  useRaceHud.setState({ hud: null });
  netRace.ft = race.time;
  netRace.p = 1;
  const place = 1 + rivals().filter((r) => r.ft >= 0 && r.ft < race.time).length;
  const medal = ['🥇', '🥈', '🥉', '🏅'][Math.min(3, place - 1)];
  toast(tr().together.racePlace(place), `⏱ ${race.time.toFixed(1)} ${tr().race.sec}`, medal);
  if (addRecord({ k: `${race.rid}-me`, t: race.time, kind: 'friends', me: true, ...meOnBoard() })) window.setTimeout(() => toast(tr().records.newRecord, `⏱ ${race.time.toFixed(1)} ${tr().race.sec}`, '📋'), 800);
  crownMe(place === 1);
  if (place === 1) {
    jeepEvents.cheer = performance.now();
    audio.sfx('cheer');
    audio.sfx('achievement');
    const p = roadPoint(GATE_F[GATE_F.length - 1]);
    const colors = ['#ff8fb3', '#ffd23f', '#9df07a', '#7fd6ff', '#c9a7ff'];
    for (let i = 0; i < 8; i++) window.setTimeout(() => spawnBurst(p.x + (Math.random() - 0.5) * 4, terrainHeight(p.x, p.z) + 2 + Math.random() * 2, p.z + (Math.random() - 0.5) * 4, colors[i % 5], 30, { speed: 3 }), i * 180);
  } else audio.sfx('star', { pitch: 0.9 });
  const rid = race.rid;
  window.setTimeout(() => {
    if (race.phase === 'done' && race.rid === rid) race.phase = 'idle';
  }, 1500);
  // keep telling friends our finish time for a while, so their places come out right
  window.setTimeout(() => {
    if (netRace.id === rid) netRace.id = null;
  }, 120000);
}

function stop() {
  if (race.phase === 'count' || race.phase === 'race') toast('🏁', tr().jeepRace.quit, race.mode === 'friends' ? '🚙' : '👾');
  if (race.mode === 'friends') netRace.id = null;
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
    if (addRecord({ k: `kusut-${Date.now()}`, t: race.time, kind: 'kusut', me: true, ...meOnBoard() })) toast(tr().records.newRecord, `⏱ ${race.time.toFixed(1)} ${tr().race.sec}`, '📋');
    crownMe(true);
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
  const online = useNet((s) => s.status === 'online');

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
    const cols: CircleCollider[] = [
      { x: WAIT.x, z: WAIT.z, r: 1.1 },
      { x: BOARD.x, z: BOARD.z, r: 1.2 },
    ];
    w.colliders.push(...cols);
    // friends' race (online play): the flag across the road invites everyone in the room
    const friendHere = () => {
      const me = worldKey();
      return Object.values(useNet.getState().friends).some((f) => f.world === me);
    };
    const offFlag = registerInteractable({
      id: 'jeep-race-friends',
      x: FLAG.x,
      z: FLAG.z,
      radius: 3.0,
      approach: 1.4,
      label: () => tr().together.raceFlag,
      verb: 'touch',
      enabled: () => useNet.getState().status === 'online' && friendHere() && race.phase === 'idle',
      onInteract: () => {
        const rid = `${useNet.getState().myId}-${Date.now().toString(36)}`;
        sendRaceInvite(rid, FRIEND_WAIT);
        beginFriends(rid, performance.now() + FRIEND_WAIT);
        toast('🏁', tr().together.raceSent, '🚙');
      },
    });
    netHooks.joinRace = (inv: RaceInvite) => {
      if (race.phase !== 'idle' && race.phase !== 'done') return;
      if (inv.startAt - performance.now() < 1200) return;
      beginFriends(inv.rid, inv.startAt);
    };
    (window as unknown as { __anettRace2: unknown }).__anettRace2 = { race, WAIT, FLAG, GATE_F, gateAt: (i: number) => roadPoint(GATE_F[i]), begin, beginFriends, champion, BOARD, PATH_LEN, FINISH_S };
    return () => {
      off();
      offFlag();
      netHooks.joinRace = null;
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

    if (race.phase === 'idle' || race.mode === 'friends') {
      // back at his parking spot, waiting for the next race (or watching the friends race)
      kk.x = WAIT.x;
      kk.z = WAIT.z;
      kk.heading = WAIT.heading;
    }
    // after my finish, keep listening for friends crossing the line (record board)
    if (race.mode === 'friends' && netRace.id === race.rid && (race.phase === 'done' || race.phase === 'idle')) rivals();
    if (race.phase === 'count' && race.mode === 'friends') {
      // friends' race: everyone counts down to the same moment
      const left = (race.startAt - performance.now()) / 1000;
      const before = Math.ceil(COUNT - race.t);
      race.t = COUNT - left;
      const after = Math.ceil(left);
      if (after !== before && after <= 3) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
      if (left <= 0) {
        race.phase = 'race';
        jeepControl.hold = false;
        audio.sfx('horn');
      }
    } else if (!paused && race.phase === 'count') {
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
    } else if ((!paused || race.mode === 'friends') && race.phase === 'race') {
      race.time = race.mode === 'friends' ? (performance.now() - race.startAt) / 1000 : race.time + dt;
      // ---- Anet: gates in order
      const gp = roadPoint(GATE_F[race.gate]);
      if (Math.hypot(jeepState.x - gp.x, jeepState.z - gp.z) < 3.4) {
        race.gate++;
        audio.sfx('coin', { pitch: 1 + race.gate * 0.05 });
        spawnBurst(gp.x, terrainHeight(gp.x, gp.z) + 2.6, gp.z, race.gate === TURN + 1 ? '#ff6f91' : '#ffd23f', 20, { speed: 2 });
        if (race.gate >= GATE_F.length) {
          race.meDone = true;
          if (race.mode === 'friends') finishFriends();
          else finish(!race.kusutDone);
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
      if (race.mode === 'friends') {
        if (race.phase === 'race') netRace.p = clamp(race.me / FINISH_S, 0, 0.99);
        if (race.time > 240) stop();
      }
      // ---- Grumble: drives his line; eases off when far ahead, pushes on when behind
      if (race.mode === 'friends') {
        /* Grumble stays parked and watches */
      } else if (!race.kusutDone) {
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
      if (race.kusutDone && race.mode === 'kusut') race.ks = Math.min(PATH_LEN - 0.01, race.ks + race.kv * dt);
      if (race.mode === 'kusut') {
        const kp = pathAt(race.ks);
        kk.x = kp.x;
        kk.z = kp.z;
        kk.heading += angleDelta(kk.heading, kp.heading) * damp(8, dt);
        kk.spin += (race.kv / 0.34) * dt;
      }
      // Grumble lost? keep the race from running forever
      if (race.mode === 'kusut' && race.kusutDone && race.time > 120) finish(false);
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
      if ((race.phase === 'count' || race.phase === 'race') && race.mode === 'friends') {
        const rv = rivals();
        const lead = rv.reduce((m, r) => Math.max(m, r.ft >= 0 ? 1 : r.p), 0);
        useRaceHud.setState({
          hud: {
            phase: race.phase === 'count' ? 'count' : 'race',
            count: Math.ceil((race.startAt - performance.now()) / 1000),
            time: Math.max(0, race.time).toFixed(1),
            n: race.gate,
            total: GATE_F.length,
            me: clamp(race.me / FINISH_S, 0, 1),
            duck: lead,
            meIcon: '🚙',
            rivalIcon: '🚗',
            countIcon: '🚩',
            friends: true,
            rivals: rv.map((r) => ({ icon: r.icon, p: r.ft >= 0 ? 1 : r.p })),
          },
        });
      } else if (race.phase === 'count' || race.phase === 'race') {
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
      {online && <FriendsFlag />}
      <RecordBoard />
    </>
  );
}

/** the record board: a wooden sign with the fastest finishes */
function RecordBoard() {
  const records = useGame((s) => s.save.raceRecords);
  const lang = useGame((s) => s.save.settings.language);
  const [fontsIn, setFontsIn] = useState(0);
  useEffect(() => {
    document.fonts?.ready.then(() => setFontsIn(1));
  }, []);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 400;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  useEffect(() => {
    const c = tex.image as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    const tt = tr();
    g.fillStyle = '#fff4d6';
    g.fillRect(0, 0, 512, 400);
    g.fillStyle = '#ffcf3a';
    g.fillRect(0, 0, 512, 76);
    g.fillStyle = '#5a3515';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const EMO = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    g.font = `46px ${EMO}`;
    g.fillText('🏆', 52, 40);
    g.fillText('🏆', 460, 40);
    g.font = "800 44px 'Luckiest Guy', 'Baloo 2', Nunito, sans-serif";
    g.fillText(tt.records.title, 256, 42);
    const list = records ?? [];
    if (!list.length) {
      g.font = "800 32px 'Baloo 2', Nunito, sans-serif";
      g.fillStyle = '#8a6a45';
      g.fillText(tt.records.empty, 256, 230);
    }
    list.forEach((r, i) => {
      const y = 112 + i * 52;
      if (i % 2 === 0) {
        g.fillStyle = 'rgba(255, 207, 58, 0.22)';
        g.fillRect(14, y - 25, 484, 50);
      }
      g.font = `34px ${EMO}`;
      g.textAlign = 'center';
      g.fillText(i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`, 46, y + 2);
      g.fillText(r.icon, 100, y + 2);
      g.textAlign = 'left';
      g.fillStyle = r.me ? '#c2185b' : '#4a2c10';
      g.font = "800 32px 'Baloo 2', Nunito, sans-serif";
      g.fillText(r.me ? `${r.name} (${tt.records.you})` : r.name, 132, y + 2);
      g.textAlign = 'right';
      g.fillStyle = '#2f5d2a';
      g.fillText(`${r.t.toFixed(1)} ${tt.race.sec}`, 490, y + 2);
    });
    tex.needsUpdate = true;
  }, [records, lang, tex, fontsIn]);
  const y = terrainHeight(BOARD.x, BOARD.z);
  return (
    <group position={[BOARD.x, y, BOARD.z]} rotation-y={BOARD.heading} name="race-record-board">
      {[-1.05, 1.05].map((x) => (
        <mesh key={x} position={[x, 1.0, -0.04]} castShadow>
          <cylinderGeometry args={[0.07, 0.09, 2.0, 8]} />
          <meshStandardMaterial color="#8c6a43" roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 1.75, -0.06]} castShadow>
        <boxGeometry args={[2.42, 1.92, 0.08]} />
        <meshStandardMaterial color="#a8743f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.75, 0]}>
        <planeGeometry args={[2.2, 1.72]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      <mesh position={[0, 2.86, -0.04]}>
        <coneGeometry args={[0.16, 0.3, 5]} />
        <meshStandardMaterial color="#ffcf3a" metalness={0.4} roughness={0.3} />
      </mesh>
    </group>
  );
}

const CHECKER = (() => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 48;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = (x + y) % 2 ? '#222' : '#fff';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
})();

/** the checkered flag where friends start a race together (only shown when playing online) */
function FriendsFlag() {
  const cloth = useRef<THREE.Mesh>(null);
  const y = terrainHeight(FLAG.x, FLAG.z);
  useFrame(({ clock }) => {
    const m = cloth.current;
    if (!m) return;
    const t = clock.elapsedTime;
    m.rotation.y = Math.sin(t * 2.4) * 0.18;
    m.scale.y = 1 + Math.sin(t * 3.1) * 0.04;
  });
  return (
    <group position={[FLAG.x, y, FLAG.z]} name="friends-race-flag">
      <mesh position={[0, 1.2, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 2.4, 8]} />
        <meshStandardMaterial color="#c9b07a" roughness={0.7} />
      </mesh>
      <mesh position={[0, 2.45, 0]}>
        <sphereGeometry args={[0.12, 10, 8]} />
        <meshStandardMaterial color="#ffd23f" roughness={0.4} />
      </mesh>
      <group position={[0, 2.05, 0]}>
        <mesh ref={cloth} position={[0.5, 0, 0]}>
          <planeGeometry args={[1.0, 0.72]} />
          <meshStandardMaterial map={CHECKER} side={THREE.DoubleSide} roughness={0.8} />
        </mesh>
      </group>
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <cylinderGeometry args={[0.45, 0.55, 0.12, 12]} />
        <meshStandardMaterial color="#8c6a43" roughness={0.9} />
      </mesh>
    </group>
  );
}
