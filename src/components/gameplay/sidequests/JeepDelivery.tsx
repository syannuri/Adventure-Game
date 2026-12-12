/**
 * Jeep deliveries (World 1). A delivery board stands beside the jeep. Each job (done in order) asks
 * Anet to drive to a pick-up spot, load the cargo into the back of the jeep, and drive it to someone
 * who needs it. A tall beam of light shows where to go next (and a dot on the minimap).
 *  1. a crate of apples: Anet's garden -> the green snack stall at the festival
 *  2. paper lanterns: the festival stage -> the tree house
 *  3. flower pots: the picnic clearing -> the festival stage
 * Each delivery gives 2 acorns; the friends at the other end say thank you. Nothing can go wrong.
 */
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { getWorldPhysics } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { K, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { STAGE, STALLS } from '../../worlds/EnchantedForest/Festival';
import { jeepEvents, jeepState } from '../vehicles/Jeep';
import { CargoModel, JOB_CARGO } from '../vehicles/Cargo';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';

const GREEN = STALLS[3];
export const DELIVERY_BOARD = { x: 9.6 * K, z: 17.0 * K };
export const JOBS = [
  { pick: { x: 5.2 * K, z: 1.9 * K }, drop: { x: GREEN.x + Math.sin(GREEN.rot) * 3.3, z: GREEN.z + Math.cos(GREEN.rot) * 3.3 } },
  { pick: { x: STAGE.x + 5, z: STAGE.z + 1.5 }, drop: { x: 1.0 * K, z: 23.2 * K } },
  { pick: { x: 19.2 * K, z: 18.9 * K }, drop: { x: STAGE.x + 5, z: STAGE.z + 1.5 } },
];
const REACH = 2.7;

const jeep = () => useGame.getState().level.jeep;
const setJeep = (p: Partial<ReturnType<typeof jeep>>) => useGame.setState((s) => ({ level: { ...s.level, jeep: { ...s.level.jeep, ...p }, lastProgressAt: performance.now() } }));
const done = () => useGame.getState().save.deliveries ?? 0;

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2600);
}

/** where the light beam stands now (pick-up or drop-off of the running job) */
export function deliveryTarget(): { x: number; z: number } | null {
  const j = jeep();
  if (j.job < 0) return null;
  return j.cargo ? JOBS[j.job].drop : JOBS[j.job].pick;
}

export function deliveryStatus() {
  const j = jeep();
  if (j.job < 0) return null;
  const t = tr().deliver;
  const job = t.jobs[j.job];
  return '📦 ' + (j.cargo ? t.bring(job.cargo, job.to) : t.fetch(job.cargo, job.from)) + ` · ${j.job + 1}/${JOBS.length}`;
}

function readBoard() {
  const g = useGame.getState();
  const j = jeep();
  const t = tr().deliver;
  if (j.job >= 0) {
    g.openDialogue(t.jobs[j.job].intro as DialogueLine[]);
    return;
  }
  const n = done();
  if (n >= JOBS.length) {
    g.openDialogue(t.none as DialogueLine[]);
    return;
  }
  setJeep({ job: n, cargo: false });
  audio.sfx('magic');
  g.openDialogue(t.jobs[n].intro as DialogueLine[]);
}

function load() {
  const j = jeep();
  setJeep({ cargo: true });
  const p = JOBS[j.job].pick;
  audio.sfx('chest');
  spawnBurst(p.x, terrainHeight(p.x, p.z) + 1, p.z, '#ffe27a', 30, { speed: 2.4 });
  toast(tr().deliver.loadedTitle, tr().deliver.loaded(tr().deliver.jobs[j.job].cargo), '📦');
}

function deliver() {
  const g = useGame.getState();
  const j = jeep();
  const k = j.job;
  const p = JOBS[k].drop;
  setJeep({ cargo: false, job: -1 });
  const n = Math.max(done(), k + 1);
  const save = { ...useGame.getState().save, deliveries: n };
  writeSave(save);
  useGame.setState({ save });
  rewardAcorns(2);
  jeepEvents.cheer = performance.now();
  audio.sfx('achievement');
  audio.sfx('cheer', { volume: 0.7 });
  const colors = ['#ff8fb3', '#ffd23f', '#9df07a', '#7fd6ff'];
  for (let i = 0; i < 4; i++) window.setTimeout(() => spawnBurst(p.x + (Math.random() - 0.5) * 2, terrainHeight(p.x, p.z) + 1.5 + Math.random(), p.z + (Math.random() - 0.5) * 2, colors[i], 28, { speed: 2.6 }), i * 220);
  if (n >= JOBS.length) toast(tr().deliver.allTitle, tr().deliver.allText, '🏆');
  else toast(tr().deliver.deliveredTitle, tr().deliver.jobs[k].to, '📦');
  g.openDialogue(tr().deliver.jobs[k].done as DialogueLine[]);
}

/** a beam of light over the next spot, and the cargo waiting on the ground */
function Beacon() {
  const job = useGame((s) => s.level.jeep.job);
  const cargo = useGame((s) => s.level.jeep.cargo);
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const target = job >= 0 ? (cargo ? JOBS[job].drop : JOBS[job].pick) : null;
  useFrame(({ clock }) => {
    if (!g.current || !target) return;
    const t = clock.elapsedTime;
    ring.current.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
    ring.current.rotation.z = t * 0.6;
  });
  if (!target) return null;
  const y = terrainHeight(target.x, target.z);
  return (
    <group ref={g} position={[target.x, y, target.z]}>
      <mesh position={[0, 6, 0]}>
        <cylinderGeometry args={[0.55, 0.9, 12, 16, 1, true]} />
        <meshBasicMaterial color="#ffe27a" transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.06, 0]}>
        <ringGeometry args={[REACH - 0.6, REACH - 0.3, 40]} />
        <meshBasicMaterial color="#ffd23f" transparent opacity={0.75} depthWrite={false} />
      </mesh>
      {!cargo && (
        <group position={[0, 0.02, 0]} rotation-y={0.4}>
          <CargoModel kind={JOB_CARGO[job]} />
        </group>
      )}
    </group>
  );
}

function Board() {
  const y = terrainHeight(DELIVERY_BOARD.x, DELIVERY_BOARD.z);
  const papers = ['#fff4e0', '#ffd6e2', '#d8f1ff'];
  return (
    <group position={[DELIVERY_BOARD.x, y, DELIVERY_BOARD.z]} rotation-y={-0.4}>
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, 0.8, 0]} castShadow>
          <boxGeometry args={[0.1, 1.6, 0.1]} />
          <meshStandardMaterial color="#8a5a32" />
        </mesh>
      ))}
      <mesh position={[0, 1.25, 0]} castShadow>
        <boxGeometry args={[1.3, 0.8, 0.07]} />
        <meshStandardMaterial color="#c98a52" />
      </mesh>
      <mesh position={[0, 1.75, 0]} rotation-z={0}>
        <boxGeometry args={[1.5, 0.12, 0.2]} />
        <meshStandardMaterial color="#2f8f5b" />
      </mesh>
      {papers.map((c, i) => (
        <mesh key={i} position={[-0.38 + i * 0.38, 1.22 + (i % 2) * 0.06, 0.045]} rotation-z={(i - 1) * 0.08}>
          <boxGeometry args={[0.3, 0.4, 0.01]} />
          <meshStandardMaterial color={c} />
        </mesh>
      ))}
      {/* a little jeep drawn on the middle paper */}
      <mesh position={[0, 1.24, 0.055]}>
        <boxGeometry args={[0.16, 0.07, 0.005]} />
        <meshStandardMaterial color="#ffc23d" />
      </mesh>
    </group>
  );
}

export function JeepDelivery() {
  const lastHint = useRef(0);
  useEffect(() => {
    const off = registerInteractable({
      id: 'delivery-board',
      x: DELIVERY_BOARD.x,
      z: DELIVERY_BOARD.z,
      radius: 2.2,
      approach: 1.0,
      label: () => tr().deliver.board,
      verb: 'open',
      enabled: () => !jeep().driving,
      onInteract: readBoard,
    });
    const w = getWorldPhysics();
    const cols = [{ x: DELIVERY_BOARD.x, z: DELIVERY_BOARD.z, r: 0.5 }];
    w.colliders.push(...cols);
    (window as unknown as { __anettDelivery: unknown }).__anettDelivery = { JOBS, DELIVERY_BOARD };
    return () => {
      off();
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
    };
  }, []);

  useFrame(() => {
    const g = useGame.getState();
    if (g.paused || g.dialogue || g.cinematic || g.screen !== 'playing') return;
    const j = g.level.jeep;
    if (j.job < 0) return;
    const target = j.cargo ? JOBS[j.job].drop : JOBS[j.job].pick;
    if (j.driving) {
      if (Math.hypot(jeepState.x - target.x, jeepState.z - target.z) < REACH && Math.abs(jeepState.speed) < 6) {
        if (j.cargo) deliver();
        else load();
      }
    } else if (!j.cargo && Math.hypot(player.position.x - target.x, player.position.z - target.z) < REACH) {
      // on foot at the pick-up: the cargo is too heavy to carry
      const now = performance.now();
      if (now - lastHint.current > 6000) {
        lastHint.current = now;
        audio.sfx('pop', { pitch: 0.8 });
        toast('🚙', tr().deliver.getJeep, '📦');
      }
    }
  });

  return (
    <>
      <Board />
      <Beacon />
    </>
  );
}
