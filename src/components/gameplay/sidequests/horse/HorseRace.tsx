/**
 * Pacuan Kuda Pelangi (the Rainbow Horse Race), World 1.
 *
 * Kilau, Anet's own white unicorn, waits in front of her stable at the racecourse north of the
 * forest. Anet can climb on and ride her anywhere (push to trot, push further or hold run to gallop,
 * jump to leap). Pak Sena the fox starts the races: two laps of the oval against five animal riders
 * on their horses. Everyone starts from the stalls of the starting gate; the doors spring open on
 * "Go!" and the gate rolls off into the infield. Hedges cross the turf: a jump pressed just before a
 * hedge is a perfect jump (a burst of speed), without it Kilau still hops over but slows down.
 * Rainbow horseshoes float over the turf for a sprint. The other riders keep the race close: they
 * ease off when far ahead and push on when far behind. Winning the first time gives acorns and a
 * badge; every finish goes on the board with the best time.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Sparkles } from '@react-three/drei';
import { useGame, type DialogueLine } from '../../../../systems/store';
import { cameraState, player } from '../../../../systems/playerState';
import { input } from '../../../../systems/input';
import { getWorldPhysics, resolveCollisions } from '../../../../systems/physics';
import { registerInteractable, rideAction } from '../../interaction/interactions';
import { HEDGES, inHippo, KILAU_HOME, OVAL, OVAL_LEN, ovalAt, ovalQuery, PADDOCK, SENA, terrainHeight } from '../../../worlds/EnchantedForest/layout';
import { VillagerModel, type Parts } from '../../../worlds/EnchantedForest/Festival';
import { useRaceHud } from '../../../../systems/raceHud';
import { audio } from '../../../audio/audioEngine';
import { spawnBurst, spawnDust } from '../../../effects/Bursts';
import { tr } from '../../../../i18n';
import { ACHIEVEMENTS } from '../../../../data/achievements';
import { writeSave } from '../../../../systems/save';
import { rewardAcorns } from '../../shop/KikiShopQuest';
import { angleDelta, clamp, damp } from '../../../../utils/math';
import { HorseModel, poseHorse, SADDLE, type HorseRig } from './HorseModel';
import { kilau, LAPS, loopGap, loopS, ME_STALL, race, RACE_LEN, RAIL, RIVAL_STALL, RIVALS, SHOE_BACK, SHOES, STALLS, START_S } from './horseState';
import { Racecourse } from './Racecourse';
import { care, KilauCare, kilauLook, kilauMood, kilauRig, kilauStyleOf, leadStep, stopLead } from './KilauCare';
import { Brook } from './Brook';
import { Meadow } from './Meadow';
import { Agility, agility, agilityActive, nearAgilityStart, startAgility, stopAgility } from './Agility';

const G = 16;
const JUMP_V = 5.4;
const HIP = 0.5;
const WALK = 2.6;
const CANTER = 8.2;
const GALLOP = 11.4;
const SPRINT = 14.5;
const COUNT = 3;
/** a perfect jump: pressed this long (s) before reaching the hedge */
const PERFECT = 0.75;
/** horses further from the camera than this (m) are not drawn */
const HORSE_LOD = 62;

const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2200) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}
const save = (patch: Partial<ReturnType<typeof g>['save']>) => {
  const s = { ...g().save, ...patch };
  writeSave(s);
  useGame.setState({ save: s });
};
const stallPos = (k: number) => {
  const p = ovalAt(START_S);
  return { x: p.x + p.nx * STALLS[k], z: p.z + p.nz * STALLS[k], heading: Math.atan2(p.dx, p.dz) };
};
const nearSena = () => Math.hypot(player.position.x - SENA.x, player.position.z - SENA.z) < 5;

// ------------------------------------------------------------------ riding Kilau

/** Kilau's two collision circles while she stands (moved far away while she is ridden) */
const kilauCols = [
  { x: 1e4, z: 0, r: 0.5 },
  { x: 1e4, z: 0, r: 0.5 },
];
function placeCols() {
  const far = kilau.riding || care.lead ? 1e4 : 0;
  kilauCols[0].x = kilau.x + Math.sin(kilau.heading) * 0.45 + far;
  kilauCols[0].z = kilau.z + Math.cos(kilau.heading) * 0.45;
  kilauCols[1].x = kilau.x - Math.sin(kilau.heading) * 0.45 + far;
  kilauCols[1].z = kilau.z - Math.cos(kilau.heading) * 0.45;
}

function mount() {
  stopLead();
  kilau.riding = true;
  placeCols();
  kilau.speed = 0;
  audio.sfx('neigh', { pitch: 1.15 });
  spawnBurst(kilau.x, kilau.y + 1.6, kilau.z, '#ffd6f5', 26, { speed: 2 });
  rideAction.current = {
    label: () =>
      race.phase === 'count' || race.phase === 'race'
        ? tr().horse.quit
        : agilityActive()
          ? tr().agility.stop
          : nearSena()
            ? tr().horse.startRace
            : nearAgilityStart()
              ? tr().agility.start
              : tr().horse.dismount,
    verb: 'drive',
    onPress: () => {
      if (race.phase === 'count' || race.phase === 'race') stop();
      else if (agilityActive()) stopAgility();
      else if (nearSena()) askRace();
      else if (nearAgilityStart()) startAgility();
      else dismount();
    },
  };
  if (!g().save.achievements.includes('unicorn_rider')) {
    g().unlockAchievement('unicorn_rider', ACHIEVEMENTS.unicorn_rider.title, ACHIEVEMENTS.unicorn_rider.icon);
    g().openDialogue(tr().horse.firstRide as DialogueLine[]);
  }
}

function dismount() {
  if (race.phase === 'count' || race.phase === 'race') stop();
  if (agilityActive()) stopAgility();
  kilau.riding = false;
  kilau.speed = 0;
  placeCols();
  rideAction.current = null;
  player.ride = null;
  // step down on Kilau's left side (or the right if something is in the way)
  const c = Math.cos(kilau.heading);
  const sn = Math.sin(kilau.heading);
  for (const side of [1, -1]) {
    const p = { x: kilau.x + c * 1.0 * side, y: 0, z: kilau.z - sn * 1.0 * side };
    const before = { ...p };
    resolveCollisions(p, 0.35);
    if (side === -1 || Math.hypot(p.x - before.x, p.z - before.z) < 0.05) {
      player.teleport(p.x, getWorldPhysics().height(p.x, p.z), p.z, kilau.heading);
      break;
    }
  }
}

// ------------------------------------------------------------------ the race

function askRace() {
  const first = !g().save.horseWon && !(g().save.horseBest ?? 0);
  g().openDialogue((first ? tr().horse.intro : tr().horse.introAgain) as DialogueLine[], begin);
}

function begin() {
  if (!kilau.riding) mount();
  const me = stallPos(ME_STALL);
  kilau.x = me.x;
  kilau.z = me.z;
  kilau.heading = me.heading;
  kilau.speed = 0;
  kilau.boost = 0;
  kilau.stumble = 0;
  kilau.hedge = -999;
  kilau.vy = 0;
  kilau.air = false;
  race.phase = 'count';
  race.t = 0;
  race.time = 0;
  race.me = START_S;
  race.loop = loopS(START_S);
  race.lap = 1;
  race.finished = false;
  race.place = 0;
  race.gate = 0;
  race.doors = 0;
  race.runners.forEach((r, i) => {
    r.s = START_S;
    r.off = STALLS[RIVAL_STALL[i]];
    r.want = r.off;
    r.v = 0;
    r.y = 0;
    r.vy = 0;
    r.air = false;
    r.boost = 0;
    r.finish = -1;
    r.hedge = -999;
  });
  SHOES.forEach((s) => (s.takenAt = -1e9));
  cameraState.yaw = me.heading + Math.PI;
  cameraState.pitch = 0.32;
  audio.sfx('bugle');
}

function stop() {
  if (race.phase === 'count' || race.phase === 'race') toast('🏁', tr().horse.quitToast, '🦄');
  race.phase = 'idle';
  useRaceHud.setState({ hud: null });
}

function finish() {
  race.phase = 'done';
  race.finished = true;
  useRaceHud.setState({ hud: null });
  const place = 1 + race.runners.filter((r) => r.finish >= 0 && r.finish < race.time).length;
  race.place = place;
  const t = Math.round(race.time * 10) / 10;
  const best = Math.min(g().save.horseBest ?? Infinity, t);
  const firstWin = place === 1 && !g().save.horseWon;
  save({ horseBest: best, horseWon: g().save.horseWon || place === 1 });
  race.cheer = performance.now();
  const p = ovalAt(0);
  if (place === 1) {
    audio.sfx('cheer');
    audio.sfx('achievement');
    window.setTimeout(() => audio.sfx('neigh', { pitch: 1.2 }), 500);
    toast(tr().horse.winTitle, `⏱ ${t.toFixed(1)} ${tr().race.sec}`, '🏆', 3200);
    const colors = ['#ff8fc8', '#ffe27a', '#9df0b4', '#8fd6ff', '#c9a7ff'];
    for (let i = 0; i < 10; i++) window.setTimeout(() => spawnBurst(p.x + (Math.random() - 0.5) * 6, 3 + Math.random() * 3, p.z + (Math.random() - 0.5) * 6, colors[i % 5], 34, { speed: 3.4 }), i * 170);
    if (!g().save.achievements.includes('unicorn_champion')) g().unlockAchievement('unicorn_champion', ACHIEVEMENTS.unicorn_champion.title, ACHIEVEMENTS.unicorn_champion.icon);
    if (firstWin) window.setTimeout(() => rewardAcorns(5), 1200);
  } else {
    audio.sfx('star', { pitch: 0.9 });
    toast(tr().horse.placeTitle(place), `⏱ ${t.toFixed(1)} ${tr().race.sec}`, ['🥇', '🥈', '🥉', '🏅'][Math.min(3, place - 1)], 3200);
  }
  if (best === t) window.setTimeout(() => toast(tr().records.newRecord, tr().horse.best(t.toFixed(1)), '📋'), 900);
  window.setTimeout(() => {
    g().openDialogue((place === 1 ? tr().horse.win : tr().horse.lose(place)) as DialogueLine[], () => {
      race.phase = 'idle';
    });
  }, 1400);
}

// ------------------------------------------------------------------ rival riders

/** a rider sitting on a horse: the animal villager in racing silks and a cap, leaning forward */
function Jockey({ i }: { i: number }) {
  const d = RIVALS[i];
  const v = useMemo(() => ({ species: d.species, x: 0, z: 0, face: 0, act: 'watch' as const, scale: 0.92, cloth: d.silk, phase: 0.1 }), [d]);
  const onParts = useMemo(
    () => (p: Parts) => {
      // arms forward on the reins, a racing cap on the head
      p.armL.rotation.set(-1.15, 0, 0.25);
      p.armR.rotation.set(-1.15, 0, -0.25);
      p.body.rotation.x = 0.28;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: d.silk, roughness: 0.5 }));
      cap.position.set(0, 0.05, 0);
      cap.scale.set(1.02, 0.9, 1.05);
      const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 14, 1, false, -Math.PI / 2, Math.PI), cap.material);
      peak.position.set(0, 0.03, 0.15);
      p.head.add(cap, peak);
    },
    [d],
  );
  return (
    <group position={[0, SADDLE.y - 0.08, SADDLE.z]}>
      <VillagerModel v={v} onParts={onParts} />
    </group>
  );
}

function RivalHorse({ i }: { i: number }) {
  const root = useRef<THREE.Group>(null!);
  const rig = useRef<HorseRig | null>(null);
  const step = useRef(0);
  useFrame(({ clock, camera }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const r = race.runners[i];
    const t = clock.elapsedTime;
    const racing = race.phase !== 'idle';
    let x: number;
    let z: number;
    let heading: number;
    let speed = r.v;
    if (racing) {
      const p = ovalAt(r.s);
      x = p.x + p.nx * r.off;
      z = p.z + p.nz * r.off;
      heading = Math.atan2(p.dx, p.dz);
    } else {
      // walking round the parade ring
      r.idleA += dt * 0.28;
      const a = r.idleA;
      x = PADDOCK.x + Math.cos(a) * PADDOCK.r;
      z = PADDOCK.z + Math.sin(a) * PADDOCK.r;
      heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
      speed = 1.3;
    }
    const y = terrainHeight(x, z) + (racing ? r.y : 0);
    root.current.position.set(x, y, z);
    root.current.rotation.y = heading;
    // a horse is a lot of little pieces: far away (tiny, in the haze) she is not drawn
    root.current.visible = camera.position.distanceToSquared(root.current.position) < HORSE_LOD * HORSE_LOD;
    r.phase += dt * (1.6 + speed * 0.78);
    if (rig.current && root.current.visible) poseHorse(rig.current, r.phase, speed, racing && r.air, t + i);
    // hoof beats near Anet
    const near = Math.hypot(player.position.x - x, player.position.z - z);
    const st = Math.floor(r.phase / Math.PI);
    if (st !== step.current) {
      step.current = st;
      if (near < 18 && speed > 1) audio.sfx('hoof', { pitch: 0.85 + Math.random() * 0.3, volume: Math.max(0, 1 - near / 18) * Math.min(1, speed / 6) * 0.6 });
      if (speed > 6 && !r.air && near < 40) spawnDust(x, y, z, 2, 0.8);
    }
  });
  return (
    <group ref={root} name={`rival-horse-${i}`}>
      <HorseModel look={RIVALS[i].look} onRig={(rg) => (rig.current = rg)} />
      <Jockey i={i} />
    </group>
  );
}

// ------------------------------------------------------------------ Kilau

function Kilau() {
  const root = useRef<THREE.Group>(null!);
  const rig = useRef<HorseRig | null>(null);
  const glow = useRef<THREE.PointLight>(null!);
  const step = useRef(0);
  const seat = useMemo(() => new THREE.Vector3(), []);
  // her ribbons, saddle cloth and braids (chosen while caring for her)
  const style = useGame((s) => s.save.kilauStyle);
  const look = useMemo(() => kilauLook(kilauStyleOf(g().save)), [style]);
  useFrame(({ clock, camera }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const t = clock.elapsedTime;
    const gs = g();
    const locked = gs.paused || !!gs.dialogue || !!gs.cinematic || gs.screen !== 'playing';
    const world = getWorldPhysics();
    const racing = race.phase === 'race';
    const holding = race.phase === 'count' || race.phase === 'done' || agility.phase === 'count';

    // ------------------------------------------------ input -> speed and heading
    let target = 0;
    let turn = 0;
    if (kilau.riding && !locked && !holding) {
      const yaw = cameraState.yaw;
      const mx = input.move.x;
      const my = input.move.y;
      const mlen = Math.min(1, Math.hypot(mx, my));
      if (mlen > 0.12) {
        const dx = Math.cos(yaw) * mx - Math.sin(yaw) * my;
        const dz = -Math.sin(yaw) * mx - Math.cos(yaw) * my;
        const want = Math.atan2(dx, dz);
        const diff = angleDelta(kilau.heading, want);
        turn = clamp(diff * 3, -2.6, 2.6);
        const top = racing ? GALLOP : input.run ? GALLOP : mlen > 0.85 ? CANTER : mlen > 0.45 ? CANTER * 0.6 : WALK;
        // turning on the spot slows her down
        target = top * mlen * (Math.abs(diff) > 1.6 ? 0.25 : 1);
      }
      if (player.rideJump) {
        player.rideJump = false;
        kilau.jumpAt = race.time + 0.0001;
        kilau.jumpAtT = t;
        if (!kilau.air && !racing) {
          kilau.vy = JUMP_V;
          kilau.air = true;
          audio.sfx('jump', { pitch: 0.8 });
        }
      }
    } else if (kilau.riding) player.rideJump = false;
    if (kilau.boost > 0) {
      kilau.boost -= dt;
      target = Math.max(target, SPRINT);
    }
    if (kilau.stumble > 0) {
      kilau.stumble -= dt;
      target = Math.min(target, GALLOP * 0.55);
    }
    kilau.speed += (target - kilau.speed) * damp(target > kilau.speed ? 1.6 : 2.6, dt);
    if (Math.abs(kilau.speed) < 0.02) kilau.speed = 0;
    kilau.heading += turn * dt * (kilau.speed > 6 ? 0.75 : 1);

    // ------------------------------------------------ move
    if (kilau.riding && !holding) {
      const nx = kilau.x + Math.sin(kilau.heading) * kilau.speed * dt;
      const nz = kilau.z + Math.cos(kilau.heading) * kilau.speed * dt;
      if (racing) {
        // on the turf between the rails
        const q = ovalQuery(nx, nz);
        const off = clamp(q.off, -RAIL, RAIL);
        const p = ovalAt(q.s);
        kilau.x = p.x + p.nx * off;
        kilau.z = p.z + p.nz * off;
        if (Math.abs(q.off) > RAIL + 0.05) kilau.speed *= 1 - dt * 1.5; // brushing the rail
      } else {
        const pos = { x: nx, y: kilau.y, z: nz };
        resolveCollisions(pos, 0.6);
        kilau.x = pos.x;
        kilau.z = pos.z;
      }
    }
    // out for a walk on the lead rope
    if (!kilau.riding && care.lead && !locked) leadStep(dt, (p) => resolveCollisions(p, 0.6));
    const ground = world.height(kilau.x, kilau.z);
    if (kilau.air) {
      kilau.vy -= G * dt;
      kilau.y += kilau.vy * dt;
      if (kilau.y <= ground) {
        kilau.y = ground;
        kilau.air = false;
        kilau.vy = 0;
        audio.sfx('land', { pitch: 0.7, volume: 0.6 });
        spawnDust(kilau.x, ground, kilau.z, 8, 1.2);
      }
    } else kilau.y = ground;

    // ------------------------------------------------ the race: progress, hedges, horseshoes, rivals
    if (race.phase === 'count') {
      race.t += dt;
      const left = COUNT - race.t;
      useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(left), time: '0.0', n: 1, total: LAPS, me: 0, duck: 0 } });
      if (left <= 0) {
        race.phase = 'race';
        race.doors = 0.01;
        audio.sfx('cheer', { volume: 0.7 });
        audio.sfx('neigh');
        race.cheer = performance.now();
      }
    }
    if (race.doors > 0 && race.doors < 1) race.doors = Math.min(1, race.doors + dt * 3);
    if (race.phase === 'race' && race.time > 1.2) race.gate = Math.min(1, race.gate + dt * 0.45);
    if (race.phase === 'idle' && race.gate > 0) {
      race.gate = Math.max(0, race.gate - dt * 0.3);
      if (race.gate === 0) race.doors = 0;
    }
    if (racing && !locked) {
      race.time += dt;
      const q = ovalQuery(kilau.x, kilau.z);
      const step = loopGap(q.s, race.loop);
      race.me += step;
      race.loop = q.s;
      const lap = Math.min(LAPS, 1 + Math.floor((race.me - START_S + 8) / OVAL_LEN));
      if (lap > race.lap) {
        race.lap = lap;
        toast('🏁', tr().horse.lastLap, '🦄');
        audio.sfx('star', { pitch: 1.1 });
      }
      // hedges: a jump pressed just before one is perfect
      for (const h of HEDGES) {
        const ahead = loopGap(h, q.s);
        const hs = race.me + ahead;
        if (ahead > 0 && ahead < 2.4 && !kilau.air && Math.abs(hs - kilau.hedge) > 5) {
          kilau.hedge = hs;
          kilau.vy = JUMP_V * 0.82;
          kilau.air = true;
          const perfect = t - (kilau.jumpAtT ?? -9) < PERFECT;
          if (perfect) {
            kilau.boost = Math.max(kilau.boost, 1.6);
            toast('✨', tr().horse.perfect, '🦄', 1400);
            audio.sfx('magic', { volume: 0.5 });
            spawnBurst(kilau.x, kilau.y + 1.2, kilau.z, '#ffe27a', 30, { speed: 2.6 });
          } else {
            kilau.stumble = 0.9;
            toast('🌿', tr().horse.clip, '🦄', 1200);
            audio.sfx('pop', { pitch: 0.7 });
            spawnBurst(kilau.x, kilau.y + 0.6, kilau.z, '#4f9e45', 18, { speed: 2 });
          }
        }
      }
      // rainbow horseshoes
      const now = performance.now();
      for (const sh of SHOES) {
        if (now - sh.takenAt < SHOE_BACK) continue;
        if (Math.hypot(kilau.x - sh.x, kilau.z - sh.z) < 1.25) {
          sh.takenAt = now;
          kilau.boost = Math.max(kilau.boost, 2.2);
          toast('🌈', tr().horse.shoe, '🦄', 1400);
          audio.sfx('coin', { pitch: 1.3 });
          spawnBurst(sh.x, kilau.y + 1.4, sh.z, '#ff8fc8', 26, { speed: 2.4 });
        }
      }
      stepRivals(dt);
      // the HUD: time, lap, everyone's progress, place
      const place = 1 + race.runners.filter((r) => r.s > race.me).length;
      useRaceHud.setState({
        hud: {
          phase: 'race',
          count: 0,
          time: race.time.toFixed(1),
          n: race.lap,
          total: LAPS,
          me: clamp((race.me - START_S) / RACE_LEN, 0, 1),
          duck: Math.max(...race.runners.map((r) => clamp((r.s - START_S) / RACE_LEN, 0, 1))),
          meIcon: '🦄',
          countIcon: '🏁',
          rivals: race.runners.map((r, i) => ({ icon: RIVALS[i].icon, p: clamp((r.s - START_S) / RACE_LEN, 0, 1) })),
          behindText: tr().horse.behind,
          place: tr().horse.place(place),
        },
      });
      if (race.me >= START_S + RACE_LEN) finish();
    } else if (race.phase === 'done' || (race.phase === 'idle' && race.finished)) {
      // everyone eases down to a trot after the finish
      stepRivals(dt);
    }

    // ------------------------------------------------ pose, seat, camera
    root.current.position.set(kilau.x, kilau.y, kilau.z);
    root.current.rotation.y = kilau.heading;
    root.current.visible = kilau.riding || care.lead || camera.position.distanceToSquared(root.current.position) < HORSE_LOD * HORSE_LOD;
    kilau.phase += dt * (1.6 + Math.abs(kilau.speed) * 0.78);
    // greeting Anet, rolling in the grass, being looked after
    const mood = kilauMood(dt, t);
    if (rig.current) poseHorse(rig.current, kilau.phase, Math.abs(kilau.speed), kilau.air, t, kilau.riding || care.open ? 0 : Math.max(0, Math.sin(t * 0.35)) * 0.8, kilau.riding ? 'hero' : 'none', mood ?? undefined);
    glow.current.intensity = 0.6 + (kilau.boost > 0 ? 2.2 : 0) + Math.sin(t * 3) * 0.15;
    const st = Math.floor(kilau.phase / Math.PI);
    if (st !== step.current) {
      step.current = st;
      if (kilau.speed > 1 && !kilau.air) {
        audio.sfx('hoof', { pitch: 1 + Math.random() * 0.2, volume: kilau.riding ? 0.7 : 0.4 });
        if (kilau.speed > 6) spawnDust(kilau.x, kilau.y, kilau.z, 3, 1);
        if (kilau.boost > 0) spawnBurst(kilau.x, kilau.y + 0.5, kilau.z, ['#ff8fc8', '#ffe27a', '#9df0b4', '#8fd6ff', '#c9a7ff'][st % 5], 6, { speed: 1, up: 0.8, life: 0.8 });
      }
    }
    if (!kilau.riding) return;
    root.current.updateMatrixWorld();
    seat.copy(SADDLE).applyMatrix4(rig.current ? rig.current.body.matrixWorld : root.current.matrixWorld);
    player.ride = { x: seat.x, y: seat.y - HIP, z: seat.z, facing: kilau.heading, pose: 'ride', phase: kilau.phase };
    if (!gs.paused && !gs.cinematic) {
      const since = performance.now() - input.lastLookTime;
      if (since > 1300 && Math.abs(kilau.speed) > 1 && !gs.dialogue) {
        cameraState.yaw += angleDelta(cameraState.yaw, kilau.heading + Math.PI) * damp(racing ? 2.4 : 1.5, dt);
        cameraState.pitch += (0.3 - cameraState.pitch) * damp(1.2, dt);
      }
      cameraState.distance += (Math.max(6.2, Math.min(8.6, 6.2 + Math.abs(kilau.speed) * 0.2)) - cameraState.distance) * damp(1.5, dt);
    }
  });
  return (
    <group ref={root} name="kilau">
      <HorseModel look={look} onRig={(rg) => (rig.current = kilauRig.current = rg)} />
      <pointLight ref={glow} color="#ffd6f5" intensity={0.8} distance={5} position={[0, 1.6, 0.6]} />
      <Sparkles count={26} scale={[1.6, 2, 2.4]} position={[0, 1.2, 0]} size={3.4} speed={0.5} color="#fff1a8" />
    </group>
  );
}

function stepRivals(dt: number) {
  const done = race.phase !== 'race';
  const lead = race.me;
  race.runners.forEach((r, i) => {
    const d = RIVALS[i];
    let target = d.top;
    // bends are a touch slower
    const p = ovalAt(r.s);
    const onBend = Math.abs(p.dz) > 0.2;
    if (onBend) target *= 0.95;
    // keep the race close
    const gap = r.s - lead;
    if (!race.finished) {
      if (gap > 28) target *= 0.8;
      else if (gap > 12) target *= 0.9;
      else if (gap < -28) target *= 1.16;
      else if (gap < -10) target *= 1.07;
    }
    if (r.boost > 0) {
      r.boost -= dt;
      target += 2.4;
    }
    if (r.finish >= 0 || done) target = Math.min(target, 3.2);
    r.v += (target - r.v) * damp(r.v < target ? 1.3 : 0.8, dt);
    r.s += r.v * dt;
    if (r.finish < 0 && r.s >= START_S + RACE_LEN && race.phase === 'race') r.finish = race.time;
    // hedges: jump them, sometimes perfectly
    for (const h of HEDGES) {
      const ahead = loopGap(h, loopS(r.s));
      const hs = r.s + ahead;
      if (ahead > 0 && ahead < 2.2 && !r.air && Math.abs(hs - r.hedge) > 5) {
        r.hedge = hs;
        r.vy = JUMP_V * 0.82;
        r.air = true;
        if (Math.random() < d.skill) r.boost = 1.2;
        else r.v *= 0.8;
      }
    }
    if (r.air) {
      r.vy -= G * dt;
      r.y += r.vy * dt;
      if (r.y <= 0) {
        r.y = 0;
        r.vy = 0;
        r.air = false;
      }
    }
    // lanes: drift to the inside on the bends, step round a horse just in front
    let want = onBend ? 2.4 - i * 0.35 : r.want;
    const others: { s: number; off: number }[] = [...race.runners.filter((o) => o !== r), { s: race.me, off: ovalQuery(kilau.x, kilau.z).off }];
    for (const o of others) {
      const ds = o.s - r.s;
      if (ds > 0 && ds < 2.6 && Math.abs(o.off - r.off) < 1.0) want = o.off + (o.off > 0 ? -1.3 : 1.3);
      // and never sit on top of each other
      if (Math.abs(ds) < 1.6 && Math.abs(o.off - r.off) < 0.75) r.off += (r.off >= o.off ? 1 : -1) * dt * 1.6;
    }
    r.off += clamp(want - r.off, -1, 1) * dt * 1.4;
    r.off = clamp(r.off, -RAIL, RAIL);
    // the start straight keeps their stall lanes for a moment
    if (r.s < START_S + 20) r.want = STALLS[RIVAL_STALL[i]];
    else if (Math.random() < dt * 0.15) r.want = clamp(r.want + (Math.random() - 0.5) * 1.6, -RAIL + 0.3, RAIL - 0.3);
  });
}

// ------------------------------------------------------------------ the whole racecourse

export function HorseRace() {
  const vis = useRef<THREE.Group>(null!);
  useEffect(() => {
    kilau.x = KILAU_HOME.x;
    kilau.z = KILAU_HOME.z;
    kilau.y = terrainHeight(KILAU_HOME.x, KILAU_HOME.z);
    kilau.heading = KILAU_HOME.heading;
    kilau.riding = false;
    race.phase = 'idle';
    race.finished = false;
    race.gate = 0;
    race.doors = 0;
    const kil = {
      id: 'kilau',
      x: kilau.x,
      z: kilau.z,
      radius: 2.6,
      approach: 1.2,
      label: () => tr().horse.mount,
      verb: 'drive' as const,
      enabled: () => !kilau.riding && !care.open && care.roll < 0 && !g().level.jeep?.driving,
      onInteract: mount,
    };
    const offK = registerInteractable(kil);
    const iv = window.setInterval(() => {
      kil.x = kilau.x;
      kil.z = kilau.z;
    }, 200);
    const offS = registerInteractable({
      id: 'sena',
      x: SENA.x,
      z: SENA.z,
      radius: 2.6,
      approach: 1.2,
      label: () => (g().save.kilauMet ? tr().horse.join : tr().horse.talkSena),
      verb: 'talk',
      enabled: () => race.phase === 'idle',
      onInteract: () => {
        if (!g().save.kilauMet) {
          save({ kilauMet: true });
          g().openDialogue(tr().horse.meet as DialogueLine[]);
        } else askRace();
      },
    });
    // Kilau is solid while she stands waiting
    const w = getWorldPhysics();
    const cols = kilauCols;
    placeCols();
    w.colliders.push(...cols);
    const iv2 = window.setInterval(placeCols, 100);
    (window as unknown as { __anettHorse: unknown }).__anettHorse = { race, kilau, begin, mount, dismount, stop, SHOES, ovalAt, ovalQuery, START_S, RACE_LEN };
    return () => {
      offK();
      offS();
      window.clearInterval(iv);
      window.clearInterval(iv2);
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      if (kilau.riding) {
        player.ride = null;
        rideAction.current = null;
        kilau.riding = false;
      }
      useRaceHud.setState({ hud: null });
      race.phase = 'idle';
    };
  }, []);
  // hide the far-away racecourse while Anet is elsewhere (Kilau stays visible wherever she is)
  useFrame(() => {
    const p = player.position;
    vis.current.visible = inHippo(p.x, p.z) || Math.hypot(p.x - OVAL.cx, p.z - OVAL.cz) < 110;
  });
  return (
    <>
      <group ref={vis}>
        <Racecourse />
        <Brook />
        <Meadow />
        <Agility />
        {RIVALS.map((_, i) => (
          <RivalHorse key={i} i={i} />
        ))}
      </group>
      <Kilau />
      <KilauCare />
    </>
  );
}
