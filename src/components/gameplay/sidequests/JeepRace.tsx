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
import { BOOSTS, CREEK, inCreek, mudAt, RAMPS, RINGS, TRACK_HALF, TRACK_LEN, trackAt, trackQuery, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { jeepControl, jeepEvents, jeepState, kartState, JeepShape, plateTexture, useJeepMaterials } from '../vehicles/Jeep';
import { Kusut } from '../../characters/npc/Kusut';
import { champion, useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { writeSave, type RaceRecord } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, clamp, damp } from '../../../utils/math';
import { animalInfo, friendName, myAnimal, netHooks, netRace, raceSlot, remotes, sendRaceInvite, useNet, worldKey, type RaceInvite } from '../../../systems/net/session';

// ------------------------------------------------------------------ the course

/** two laps of the Mud Circuit, through the flag gates in order; the last one is the finish line */
const LAPS = 2;
const GATE_FR = [46, 88, 138, 170, 200].map((s) => s / TRACK_LEN).concat(1);
const GATE_S = Array.from({ length: LAPS }, (_, l) => GATE_FR.map((f) => (l + f) * TRACK_LEN)).flat();
/** where the gates stand on the loop (the finish line is at s = 0) */
const UNIQUE_S = GATE_FR.map((f) => (f % 1) * TRACK_LEN);
const RACE_LEN = LAPS * TRACK_LEN;
const FINISH_S = RACE_LEN;
const START_S = -6;
const LANE = 1.6;
const loopS = (s: number) => ((s % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
const sGap = (a: number, b: number) => {
  let d = loopS(a - b);
  if (d > TRACK_LEN / 2) d -= TRACK_LEN;
  return d;
};
const headingAt = (s: number) => {
  const p = trackAt(s);
  return Math.atan2(p.dx, p.dz);
};
const startGrid = (side: number) => {
  const p = trackAt(START_S);
  return { x: p.x + p.nx * LANE * side, z: p.z + p.nz * LANE * side, heading: headingAt(START_S) };
};
/** Grumble's line: round the loop in the outer lane */
function pathAt(s: number) {
  const p = trackAt(s);
  return { x: p.x - p.nx * LANE, z: p.z - p.nz * LANE, heading: Math.atan2(p.dx, p.dz) };
}
/** how much Grumble brakes for the bend ahead (1 = not at all) */
const BEND = (() => {
  const n = Math.ceil(TRACK_LEN);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let worst = 1;
    for (const ahead of [0, 3, 6]) {
      const a = trackAt(i + ahead - 3);
      const b = trackAt(i + ahead + 3);
      const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)) / 6;
      const r = 1 / Math.max(turn, 1e-3);
      worst = Math.min(worst, clamp(r / 16, 0.5, 1));
    }
    out[i] = worst;
  }
  return out;
})();
const bendSlow = (s: number) => BEND[Math.floor(loopS(s)) % BEND.length];
/** the creek jump: Grumble flies from the ramp's top to the far bank */
const JUMP = (() => {
  const r = RAMPS.find((x) => x.s < CREEK.s0 && x.s > CREEK.s0 - 2)!;
  return { s0: r.s, s1: CREEK.s1 + 1.2, h: r.h };
})();
const kartJump = (s: number) => s > JUMP.s0 && s < JUMP.s1;
/** where the golden rings hang (world position) */
const RING_POS = RINGS.map((r) => {
  const p = trackAt(r.s);
  const top = trackAt(JUMP.s0);
  return { x: p.x, z: p.z, y: terrainHeight(top.x, top.z) + r.y + 0.9, heading: Math.atan2(p.dx, p.dz) };
});
/** the side of the road away from the infield (the lane and the parking spots are out there) */
const beside = (s: number, off: number) => {
  const p = trackAt(s);
  return { x: p.x - p.nx * off, z: p.z - p.nz * off };
};
/** Grumble waits here (on the grass beside the start straight) until someone races him */
const WAIT = { ...beside(-13, TRACK_HALF + 3.2), heading: headingAt(-13) + Math.PI };
/** the friends' race flag, on the infield across from Grumble */
const FLAG = (() => {
  const p = trackAt(-13);
  return { x: p.x + p.nx * (TRACK_HALF + 2.6), z: p.z + p.nz * (TRACK_HALF + 2.6), heading: headingAt(-13) };
})();
/** friends' grid: two lanes, rows of two behind each other */
const friendGrid = (slot: number) => {
  const side = slot % 2 ? -1 : 1;
  const row = Math.floor(slot / 2);
  const s = START_S - row * 4;
  const p = trackAt(s);
  return { x: p.x + p.nx * LANE * side, z: p.z + p.nz * LANE * side, heading: headingAt(s) };
};
/** the record board, on Grumble's side of the road just before the start */
const BOARD = (() => {
  const p = trackAt(-21);
  const b = beside(-21, TRACK_HALF + 4.2);
  return { ...b, heading: Math.atan2(p.nx, p.nz) };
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
  /** where Anet was on the loop last frame (to count the distance driven round it) */
  loop: 0,
  kusutDone: false,
  meDone: false,
  /** Grumble's turbo left (seconds) */
  kboost: 0,
  /** golden rings caught this race */
  rings: 0,
  ringGot: [] as boolean[],
  missedAt: 0,
  /** racing Grumble, or friends online */
  mode: 'kusut' as 'kusut' | 'friends',
  rid: '',
  /** performance.now() when the friends' race starts */
  startAt: 0,
};
const COUNT = 3;
/** when each golden ring was last caught (it spins away and comes back) */
export const ringEvents = { at: [] as number[] };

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
  race.loop = loopS(START_S);
  race.me = START_S;
  race.ks = START_S;
  race.kusutDone = false;
  race.meDone = false;
  race.kboost = 0;
  race.rings = 0;
  race.ringGot = [];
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
  saveRings();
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
    const p = trackAt(0);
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

function saveRings() {
  const save = useGame.getState().save;
  if (race.rings > (save.rallyRings ?? 0)) {
    const next = { ...save, rallyRings: race.rings };
    writeSave(next);
    useGame.setState({ save: next });
  }
}

function finish(won: boolean) {
  saveRings();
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
    const p = trackAt(0);
    const colors = ['#ff8fb3', '#ffd23f', '#9df07a', '#7fd6ff', '#c9a7ff'];
    for (let i = 0; i < 8; i++) window.setTimeout(() => spawnBurst(p.x + (Math.random() - 0.5) * 4, terrainHeight(p.x, p.z) + 2 + Math.random() * 2, p.z + (Math.random() - 0.5) * 4, colors[i % 5], 30, { speed: 3 }), i * 180);
  } else audio.sfx('pop', { pitch: 0.7 });
  g.openDialogue((won ? tr().jeepRace.win : tr().jeepRace.lose) as DialogueLine[], () => {
    race.phase = 'idle';
  });
}

// ------------------------------------------------------------------ models

/** where Grumble sits: the driver's bucket seat of his jeep */
const KUSUT_SEAT = { x: -0.36, y: 1.22, z: -0.16 };

function monsterBadge() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffd23f';
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = '#2b2238';
  g.stroke();
  // a grinning monster face: two eyes and a toothy smile
  g.fillStyle = '#2b2238';
  for (const x of [42, 86]) {
    g.beginPath();
    g.arc(x, 52, 12, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath();
  g.arc(64, 70, 34, 0.15 * Math.PI, 0.85 * Math.PI);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  for (const x of [48, 64, 80]) {
    g.beginPath();
    g.moveTo(x - 7, 78);
    g.lineTo(x + 7, 78);
    g.lineTo(x, 92);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const GRUMBLE_STYLE = { deco: 'none', flag: 'flag-monster' };

/** Grumble's jeep: the festival jeep's full model in monster purple, with horns, googly headlamp eyes, fangs,
 *  a spiky roll bar, side exhausts with flames, mud flaps, mud splats and his monster badge on the doors */
function GrumbleJeep({ kartRef, kusutRef, spins }: { kartRef: React.RefObject<THREE.Group | null>; kusutRef: React.RefObject<THREE.Group | null>; spins: React.RefObject<(THREE.Group | null)[]> }) {
  const m = useJeepMaterials();
  const x = useMemo(() => {
    m.body.color.set('#8f5ad8');
    m.trim.color.set('#ffd23f');
    m.seat.color.set('#4a2f6e');
    m.hub.color.set('#ffd23f');
    m.bar.color.set('#3a2a52');
    m.stitch.color.set('#ffd23f');
    m.plate.map = plateTexture('GREG');
    return {
      horn: new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: 0.5 }),
      pupil: new THREE.MeshStandardMaterial({ color: '#1d1626', roughness: 0.3 }),
      brow: new THREE.MeshStandardMaterial({ color: '#5b3796', roughness: 0.6 }),
      tooth: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }),
      mud: new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 1 }),
      flame: new THREE.MeshStandardMaterial({ color: '#ffb03c', emissive: '#ff6a1c', emissiveIntensity: 0.9, transparent: true, opacity: 0.9 }),
      badge: new THREE.MeshStandardMaterial({ map: monsterBadge(), roughness: 0.6, transparent: true }),
    };
  }, [m]);
  const flames = useRef<THREE.Group>(null);
  const eyes = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const go = race.phase === 'race' && race.mode === 'kusut' ? 1 : 0.35;
    if (flames.current)
      flames.current.children.forEach((f, i) => {
        const k = go * (0.75 + Math.abs(Math.sin(t * 23 + i * 1.7)) * 0.5);
        f.scale.set(1, k, 1);
      });
    // the googly pupils wobble round the headlamps
    eyes.current.forEach((e, i) => {
      if (!e) return;
      const a = t * 3 + i * 2.1;
      e.position.x = Math.cos(a) * 0.035;
      e.position.y = Math.sin(a * 1.3) * 0.035;
    });
  });
  return (
    <group ref={kartRef}>
      <JeepShape m={m} style={GRUMBLE_STYLE} lights={false} refs={{ spins }} />
      {/* curly monster horns on the bonnet */}
      {[1, -1].map((s) => (
        <group key={s} position={[s * 0.45, 1.0, 1.0]} rotation-z={-s * 0.5} rotation-x={0.25}>
          <mesh material={x.horn} position={[0, 0.12, 0]} castShadow>
            <coneGeometry args={[0.08, 0.26, 10]} />
          </mesh>
          <mesh material={x.horn} position={[s * -0.03, 0.28, 0.02]} rotation-z={s * 0.7}>
            <coneGeometry args={[0.05, 0.16, 8]} />
          </mesh>
          <mesh material={m.trim} position={[0, 0.0, 0]}>
            <cylinderGeometry args={[0.095, 0.11, 0.05, 12]} />
          </mesh>
        </group>
      ))}
      {/* headlamps become googly eyes with grumpy eyebrows */}
      {[0.52, -0.52].map((ex, i) => (
        <group key={ex} position={[ex, 0.84, 1.44]}>
          <mesh ref={(e) => { eyes.current[i] = e; }} material={x.pupil} scale={[1, 1, 0.45]}>
            <sphereGeometry args={[0.06, 12, 8]} />
          </mesh>
          <mesh material={x.brow} position={[0, 0.2, -0.02]} rotation-z={(ex > 0 ? 1 : -1) * 0.35}>
            <boxGeometry args={[0.3, 0.06, 0.06]} />
          </mesh>
        </group>
      ))}
      {/* fangs on the front bumper */}
      {[-0.42, -0.25, 0.25, 0.42].map((fx, i) => (
        <mesh key={fx} material={x.tooth} position={[fx, 0.61 + (i === 1 || i === 2 ? 0.02 : 0), 1.48]} castShadow>
          <coneGeometry args={[0.05, i === 1 || i === 2 ? 0.17 : 0.12, 8]} />
        </mesh>
      ))}
      {/* spikes along the roll bar and a row of amber roof lamps */}
      {[-0.56, -0.28, 0, 0.28, 0.56].map((sx) => (
        <mesh key={sx} material={m.trim} position={[sx, 1.76, -0.58]}>
          <coneGeometry args={[0.05, 0.15, 8]} />
        </mesh>
      ))}
      {[-0.36, 0.36].map((sx) => (
        <mesh key={sx} material={m.amber} position={[sx, 1.7, -0.47]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.055, 0.055, 0.06, 12]} />
        </mesh>
      ))}
      {/* side exhaust pipes with flickering flames */}
      {[0.9, -0.9].map((sx) => (
        <group key={sx}>
          <mesh material={m.chrome} position={[sx, 0.52, -0.75]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.06, 0.07, 1.0, 10]} />
          </mesh>
          <mesh material={m.dark} position={[sx, 0.52, -1.26]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.05, 0.05, 0.03, 10]} />
          </mesh>
        </group>
      ))}
      <group ref={flames}>
        {[0.9, -0.9].map((sx) => (
          <group key={sx} position={[sx, 0.52, -1.27]} rotation-x={-Math.PI / 2}>
            <mesh material={x.flame} position={[0, 0.12, 0]}>
              <coneGeometry args={[0.06, 0.24, 8]} />
            </mesh>
          </group>
        ))}
      </group>
      {/* mud flaps behind the rear wheels */}
      {[0.86, -0.86].map((sx) => (
        <mesh key={sx} material={m.dark} position={[sx, 0.3, -1.45]}>
          <boxGeometry args={[0.3, 0.32, 0.03]} />
        </mesh>
      ))}
      {/* the monster badge on both doors */}
      {[0.826, -0.826].map((sx) => (
        <mesh key={sx} material={x.badge} position={[sx, 0.56, -0.18]} rotation-y={sx > 0 ? Math.PI / 2 : -Math.PI / 2}>
          <planeGeometry args={[0.24, 0.24]} />
        </mesh>
      ))}
      {/* mud splats from the circuit */}
      {[
        [0.83, 0.5, 0.55, 0.09],
        [0.83, 0.62, -0.62, 0.07],
        [-0.83, 0.48, 0.5, 0.08],
        [-0.83, 0.58, -0.7, 0.1],
        [0.3, 0.44, 1.55, 0.06],
        [-0.5, 0.5, -1.55, 0.07],
      ].map(([sx, sy, sz, r], i) => (
        <mesh key={i} material={x.mud} position={[sx, sy, sz]} scale={[Math.abs(sz) > 1.4 ? 1 : 0.25, 0.8, Math.abs(sz) > 1.4 ? 0.25 : 1]}>
          <sphereGeometry args={[r, 8, 6]} />
        </mesh>
      ))}
      <group ref={kusutRef} position={[KUSUT_SEAT.x, KUSUT_SEAT.y, KUSUT_SEAT.z]}>
        <Kusut scale={0.72} happy lively />
      </group>
    </group>
  );
}

function Gate({ at, idx }: { at: number; idx: number }) {
  const p = trackAt(at);
  const y = terrainHeight(p.x, p.z);
  const glow = useRef<THREE.MeshStandardMaterial>(null!);
  const flags = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const next = race.phase === 'race' || race.phase === 'count' ? Math.abs(sGap(GATE_S[race.gate] ?? -99, at)) < 0.5 : false;
    const t = clock.elapsedTime;
    glow.current.emissiveIntensity = next ? 0.9 + Math.sin(t * 6) * 0.4 : 0.05;
    flags.current.rotation.y = Math.sin(t * 3 + idx) * 0.06;
  });
  const half = TRACK_HALF + 0.7;
  const isFinish = at === 0;
  const color = isFinish ? '#ffffff' : idx === 1 ? '#ff6f91' : '#ffd23f';
  const h = isFinish ? 3.6 : 3.1;
  return (
    <group position={[p.x, y, p.z]} rotation-y={Math.atan2(p.dx, p.dz)} name={isFinish ? 'circuit-finish' : 'circuit-gate'}>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * half, 0, 0]}>
          <mesh position={[0, h / 2, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.15, h, 10]} />
            <meshStandardMaterial color={isFinish ? '#e8584f' : '#ffffff'} />
          </mesh>
          {/* tyre stacks round the foot of the posts */}
          {[0.18, 0.5].map((yy) => (
            <mesh key={yy} position={[0, yy, 0]} rotation-x={Math.PI / 2} castShadow>
              <torusGeometry args={[0.42, 0.17, 8, 16]} />
              <meshStandardMaterial color="#2b2b30" roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
      <group ref={flags} position={[0, h - 0.25, 0]}>
        <mesh>
          <boxGeometry args={[half * 2, isFinish ? 0.7 : 0.45, 0.08]} />
          <meshStandardMaterial ref={glow} color={color} emissive={color} emissiveIntensity={0.05} />
        </mesh>
        {/* chequered blocks */}
        {Array.from({ length: isFinish ? 28 : 14 }, (_, k) => {
          const n = isFinish ? 14 : 14;
          const col = k % n;
          const row = Math.floor(k / n);
          return (
            <mesh key={k} position={[-half + 0.35 + col * ((half * 2 - 0.7) / (n - 1)), isFinish ? (row ? -0.15 : 0.15) : 0, 0.05]}>
              <boxGeometry args={[0.24, isFinish ? 0.26 : 0.22, 0.02]} />
              <meshStandardMaterial color={(col + row) % 2 ? '#2b2238' : '#ffffff'} />
            </mesh>
          );
        })}
      </group>
      {/* little pennants on top */}
      {Array.from({ length: 7 }, (_, k) => (
        <mesh key={'p' + k} position={[-half + (k + 0.5) * ((half * 2) / 7), h + 0.12, 0]} rotation-z={Math.PI}>
          <coneGeometry args={[0.13, 0.32, 3]} />
          <meshStandardMaterial color={['#ff5a6e', '#ffd23f', '#4aa8ff', '#7be07a'][k % 4]} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ component

export function JeepRace() {
  const kart = useRef<THREE.Group>(null);
  const kusut = useRef<THREE.Group>(null);
  const spins = useRef<(THREE.Group | null)[]>([]);
  const k = useRef({ x: WAIT.x, z: WAIT.z, heading: WAIT.heading, y: 0, spin: 0 });
  const lastHud = useRef(0);
  const kusutMode = useGame((s) => s.kusut);
  const online = useNet((s) => s.status === 'online');

  useEffect(() => {
    // the circuit got longer: old lap times no longer compare, so the record board starts afresh
    const sv = useGame.getState().save;
    if ((sv.rallyTrack ?? 1) < 2) {
      const had = (sv.raceRecords?.length ?? 0) > 0 || sv.rallyBest !== undefined;
      const next = { ...sv, rallyTrack: 2, raceRecords: [], rallyBest: undefined };
      writeSave(next);
      useGame.setState({ save: next });
      if (had) window.setTimeout(() => toast('🏁', tr().jeepRace.newTrack, '🚙'), 2500);
    }
  }, []);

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
    // Grumble's jeep is solid while it is parked
    const w = getWorldPhysics();
    const cols: CircleCollider[] = [
      // the parked jeep: one circle over each axle
      { x: WAIT.x + Math.sin(WAIT.heading) * 0.75, z: WAIT.z + Math.cos(WAIT.heading) * 0.75, r: 1.05 },
      { x: WAIT.x - Math.sin(WAIT.heading) * 0.75, z: WAIT.z - Math.cos(WAIT.heading) * 0.75, r: 1.05 },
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
    (window as unknown as { __anettRace2: unknown }).__anettRace2 = { race, RING_POS, JUMP, ringEvents, WAIT, FLAG, GATE_S, gateAt: (i: number) => trackAt(GATE_S[i]), begin, beginFriends, champion, BOARD, RACE_LEN, FINISH_S, startGrid, trackAt, trackQuery };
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
      const gp = trackAt(GATE_S[race.gate]);
      if (Math.hypot(jeepState.x - gp.x, jeepState.z - gp.z) < TRACK_HALF + 1.4) {
        race.gate++;
        audio.sfx('coin', { pitch: 1 + race.gate * 0.05 });
        spawnBurst(gp.x, terrainHeight(gp.x, gp.z) + 2.8, gp.z, race.gate === GATE_FR.length ? '#ffffff' : '#ffd23f', 24, { speed: 2.2 });
        if (race.gate === GATE_FR.length && race.gate < GATE_S.length) toast(tr().jeepRace.lastLap, '', '🏁');
        if (race.gate >= GATE_S.length) {
          race.meDone = true;
          if (race.mode === 'friends') finishFriends();
          else finish(!race.kusutDone);
        }
      }
      // golden rings over the creek jump (only reachable flying)
      for (let i = 0; i < RING_POS.length; i++) {
        const r = RING_POS[i];
        const lap = race.gate >= GATE_FR.length ? 1 : 0;
        const key = lap * RING_POS.length + i;
        if (race.ringGot[key]) continue;
        if (Math.hypot(jeepState.x - r.x, jeepState.z - r.z) < 1.7 && Math.abs(jeepState.y + 0.9 - r.y) < 1.25) {
          race.ringGot[key] = true;
          race.rings++;
          ringEvents.at[i] = performance.now();
          audio.sfx('coin', { pitch: 1.3 + race.rings * 0.08 });
          audio.sfx('star', { pitch: 1.2, volume: 0.6 });
          spawnBurst(r.x, r.y, r.z, '#ffd23f', 30, { speed: 3 });
          toast(tr().jeepRace.ring, tr().jeepRace.ringCount.replace('{n}', String(race.rings)).replace('{t}', String(RING_POS.length * LAPS)), '💫');
          if (race.rings === RING_POS.length * LAPS) {
            const gs = useGame.getState();
            if (!gs.save.achievements.includes('ring_jumper')) {
              gs.unlockAchievement('ring_jumper', ACHIEVEMENTS.ring_jumper.title, ACHIEVEMENTS.ring_jumper.icon);
              rewardAcorns(3);
              window.setTimeout(() => toast(tr().jeepRace.allRings, tr().jeepRace.allRingsText, '🌟'), 900);
            } else window.setTimeout(() => toast(tr().jeepRace.allRings, '', '🌟'), 900);
          }
        }
      }
      // how far Anet has driven round the loop (for Grumble's pacing and the HUD bar)
      const q = trackQuery(jeepState.x, jeepState.z, 30);
      if (q) {
        const d = sGap(q.s, race.loop);
        // a jump across the infield would skip ahead: only count driving along the road
        if (Math.abs(d) < 12) race.me += d;
        race.loop = q.s;
      }
      if (race.mode === 'friends') {
        if (race.phase === 'race') netRace.p = clamp(race.me / FINISH_S, 0, 0.99);
        if (race.time > 480) stop();
      }
      // ---- Grumble: drives his line; eases off when far ahead, pushes on when behind; the mud and the big hill slow him too
      if (race.mode === 'friends') {
        /* Grumble stays parked and watches */
      } else if (!race.kusutDone) {
        const lead = race.ks - race.me;
        const want = lead > 16 ? 5.4 : lead > 7 ? 6.8 : lead < -12 ? 8.8 : 7.6;
        const kp0 = pathAt(race.ks);
        const ls = loopS(race.ks);
        // mud and the creek slow him, sharp bends make him brake, turbo pads push him on
        let slow = 1 - 0.5 * mudAt(kp0.x, kp0.z);
        if (inCreek(kp0.x, kp0.z) && !kartJump(ls)) slow *= 0.55;
        slow *= bendSlow(ls);
        if (BOOSTS.some((b) => Math.abs(ls - b) < 1.4)) race.kboost = 1.3;
        race.kboost = Math.max(0, race.kboost - dt);
        const push = race.kboost > 0 ? 4.5 : 0;
        race.kv += (want * slow + push - race.kv) * damp(race.kboost > 0 ? 4 : 1.4, dt);
        race.ks += race.kv * dt;
        if (race.ks >= FINISH_S) {
          race.kusutDone = true;
          audio.sfx('giggle', { pitch: 0.8 });
        }
      } else race.kv = Math.max(0, race.kv - dt * 6);
      if (race.kusutDone && race.mode === 'kusut') race.ks += race.kv * dt;
      if (race.mode === 'kusut') {
        const kp = pathAt(race.ks);
        kk.x = kp.x;
        kk.z = kp.z;
        kk.heading += angleDelta(kk.heading, kp.heading) * damp(8, dt);
        kk.spin += (race.kv / 0.38) * dt;
      }
      // Grumble lost? keep the race from running forever
      if (race.mode === 'kusut' && race.kusutDone && race.time > 300) finish(false);
    }

    // ---- place the kart
    if (kart.current) {
      const h = (a: number, b: number) => terrainHeight(kk.x + Math.sin(kk.heading) * a + Math.cos(kk.heading) * b, kk.z + Math.cos(kk.heading) * a - Math.sin(kk.heading) * b);
      const gy = (h(0.8, 0.7) + h(0.8, -0.7) + h(-0.8, 0.7) + h(-0.8, -0.7)) / 4;
      kk.y = kk.y === 0 ? gy : kk.y + (gy - kk.y) * damp(16, dt);
      // over the creek he flies in an arc from the ramp's top to the far bank
      const ls = loopS(race.ks);
      if (race.phase === 'race' && kartJump(ls)) {
        const a = trackAt(JUMP.s0);
        const b = trackAt(JUMP.s1);
        const ya = terrainHeight(a.x, a.z);
        const yb = terrainHeight(b.x, b.z);
        const u = (ls - JUMP.s0) / (JUMP.s1 - JUMP.s0);
        kk.y = ya + (yb - ya) * u + Math.sin(u * Math.PI) * 1.1;
      }
      const pitch = -Math.atan2((h(0.8, 0) - h(-0.8, 0)), 1.6);
      kart.current.position.set(kk.x, kk.y + (race.phase === 'race' ? Math.abs(Math.sin(t * 20)) * 0.015 : 0), kk.z);
      kartState.x = kk.x;
      kartState.z = kk.z;
      kartState.speed = race.phase === 'race' ? race.kv : 0;
      kart.current.rotation.set(pitch, kk.heading, 0, 'YXZ');
      spins.current.forEach((w) => {
        if (w) w.rotation.x = kk.spin;
      });
    }
    if (kusut.current) {
      // Grumble bounces in his seat; after winning he jumps for joy
      const joy = race.kusutDone || race.phase === 'idle';
      kusut.current.position.y = KUSUT_SEAT.y + (joy ? Math.abs(Math.sin(t * (race.kusutDone ? 7 : 2))) * (race.kusutDone ? 0.25 : 0.05) : Math.abs(Math.sin(t * 14)) * 0.03);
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
            total: GATE_S.length,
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
            total: GATE_S.length,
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
      {UNIQUE_S.map((at, i) => (
        <Gate key={at} at={at} idx={i} />
      ))}
      <GoldenRings />
      <GrumbleJeep kartRef={kart} kusutRef={kusut} spins={spins} />
      {online && <FriendsFlag />}
      <RecordBoard />
    </>
  );
}

/** the golden rings over the creek jump: they spin and glow; a caught ring spins away and comes back */
function GoldenRings() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb300', emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.25 }), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const now = performance.now();
    RING_POS.forEach((r, i) => {
      const g = refs.current[i];
      if (!g) return;
      const since = (now - (ringEvents.at[i] ?? -1e9)) / 1000;
      // caught: grow, spin fast and fade out, then return after a few seconds
      const gone = since < 0.6 ? since / 0.6 : since < 4 ? 1 : since < 4.6 ? 1 - (since - 4) / 0.6 : 0;
      g.visible = gone < 0.98;
      const k = 1 + gone * 0.6;
      g.scale.setScalar(k * (1 - gone * 0.9));
      g.rotation.set(0, r.heading + Math.sin(t * 2 + i) * 0.25 + gone * 8, 0);
      g.position.set(r.x, r.y + Math.sin(t * 2.4 + i * 1.3) * 0.08 + gone * 0.8, r.z);
    });
    mat.emissiveIntensity = 0.5 + Math.sin(t * 5) * 0.2;
  });
  return (
    <>
      {RING_POS.map((r, i) => (
        <group key={i} ref={(e) => { refs.current[i] = e; }} position={[r.x, r.y, r.z]} name="golden-ring">
          <mesh material={mat} castShadow>
            <torusGeometry args={[1.05, 0.13, 12, 32]} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((k2) => (
            <mesh key={k2} material={mat} position={[Math.cos((k2 / 6) * Math.PI * 2) * 1.05, Math.sin((k2 / 6) * Math.PI * 2) * 1.05, 0]}>
              <octahedronGeometry args={[0.16, 0]} />
            </mesh>
          ))}
        </group>
      ))}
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
