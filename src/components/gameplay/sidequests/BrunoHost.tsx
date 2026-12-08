/**
 * Pak Bruno hosts the Happy Valley festival from the stage.
 *  - he greets Anet the first time she comes near and gives her the Festival Passport
 *  - talking to him opens the passport (a stamp for each festival game)
 *  - with six day stamps the passport's "go on stage" button starts the champion's ceremony: Anet
 *    stands on the stage, Bruno announces her, the crowd cheers, confetti flies and a golden trophy
 *    spins over her head (+8 acorns, once)
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { registerInteractable } from '../interaction/interactions';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { terrainHeight } from '../../worlds/EnchantedForest/layout';
import { STAGE } from '../../worlds/EnchantedForest/Festival';
import { Bruno, brunoPose } from '../../characters/npc/Bruno';
import { jeepEvents } from '../vehicles/Jeep';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { ceremonyReady, ceremonyRequest, patchSave } from '../../../systems/festivalStamps';
import { angleDelta, damp } from '../../../utils/math';

const SY = terrainHeight(STAGE.x, STAGE.z);
const TOP = SY + 0.6;
/** Bruno's spot on the stage (between the drummers, at the front) */
const BRUNO = { x: STAGE.x, z: STAGE.z + 0.85 };
/** where Anet talks to him from: on the grass in front of the stage */
const TALK = { x: STAGE.x, z: STAGE.z + 2.9 };
/** Anet's spot on the stage during the ceremony */
const PODIUM = { x: STAGE.x + 0.5, z: STAGE.z + 1.1 };

export const host = { phase: 'idle' as 'idle' | 'ceremony', t: 0, greeted: false, step: 0, camDist: 0 };

const CONFETTI = ['#ff5a6e', '#ffd23f', '#4aa8ff', '#7be07a', '#c58bff', '#ff9f43'];

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 3000);
}

const busy = () => {
  const g = useGame.getState();
  return host.phase !== 'idle' || g.level.jeep.driving || !!player.ride || !!g.dialogue;
};

function openPassport() {
  useGame.getState().setOverlay('passport');
}

function talk() {
  const g = useGame.getState();
  const b = tr().bruno;
  const lines = !g.save.brunoMet ? b.greet : g.save.festChamp ? b.champ : ceremonyReady(g.save) ? b.ready : b.again;
  if (!g.save.brunoMet) patchSave({ brunoMet: true });
  host.greeted = true;
  g.openDialogue(lines as DialogueLine[], openPassport);
}

let stageCols: CircleCollider[] = [];
const savedR = new Map<CircleCollider, number>();

function startCeremony() {
  if (host.phase !== 'idle') return;
  host.phase = 'ceremony';
  host.t = 0;
  host.step = 0;
  host.camDist = cameraState.distance;
  brunoPose.dx = -0.45;
  brunoPose.dz = 0.25;
  // Anet stands inside the stage's own colliders, with the audience in front: switch those off while
  // she is up there so the camera can pull back and show the whole stage
  stageCols = getWorldPhysics().colliders.filter((c) => c.r < 2.5 && Math.abs(c.x - STAGE.x) < 6 && c.z > STAGE.z - 2.2 && c.z < STAGE.z + 11);
  stageCols.forEach((c) => {
    savedR.set(c, c.r);
    c.r = 0;
  });
  player.ride = { x: PODIUM.x, y: TOP, z: PODIUM.z, facing: 0 };
  jeepEvents.cheer = performance.now();
  audio.sfx('cheer');
  useGame.getState().openDialogue(tr().bruno.ceremony as DialogueLine[], () => {
    // the big moment
    host.step = 1;
    host.t = 0;
    brunoPose.cheer = true;
    audio.sfx('achievement');
    audio.sfx('cheer');
    jeepEvents.cheer = performance.now();
    useGame.getState().playEmote('celebrate', 3);
    toast(tr().bruno.champTitle, tr().bruno.champText, '🏆');
    if (!useGame.getState().save.festChamp) {
      patchSave({ festChamp: true });
      rewardAcorns(8);
    }
  });
}

function endCeremony() {
  host.phase = 'idle';
  host.step = 0;
  brunoPose.cheer = false;
  brunoPose.dx = 0;
  brunoPose.dz = 0;
  stageCols.forEach((c) => (c.r = savedR.get(c) ?? c.r));
  stageCols = [];
  player.ride = null;
  player.teleport(TALK.x + 0.6, terrainHeight(TALK.x + 0.6, TALK.z), TALK.z, Math.PI);
  if (host.camDist) cameraState.distance = host.camDist;
}

/** a golden cup that spins over Anet's head */
function Trophy({ visible }: { visible: React.RefObject<THREE.Group | null> }) {
  const gold = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#c88a00', emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.7 }), []);
  return (
    <group ref={visible} visible={false}>
      <mesh material={gold} position={[0, 0.0, 0]}>
        <cylinderGeometry args={[0.16, 0.2, 0.08, 16]} />
      </mesh>
      <mesh material={gold} position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.035, 0.05, 0.18, 10]} />
      </mesh>
      <mesh material={gold} position={[0, 0.36, 0]}>
        <cylinderGeometry args={[0.2, 0.09, 0.3, 18, 1, true]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={gold} position={[s * 0.21, 0.38, 0]} rotation-z={(s * Math.PI) / 2}>
          <torusGeometry args={[0.08, 0.022, 8, 14, Math.PI]} />
        </mesh>
      ))}
      <mesh material={gold} position={[0, 0.57, 0]}>
        <octahedronGeometry args={[0.07]} />
      </mesh>
    </group>
  );
}

export function BrunoHost() {
  const trophy = useRef<THREE.Group | null>(null);
  const confettiAt = useRef(0);

  useEffect(() => {
    host.phase = 'idle';
    host.greeted = false;
    brunoPose.cheer = false;
    brunoPose.dx = 0;
    brunoPose.dz = 0;
    const off = registerInteractable({
      id: 'bruno',
      x: TALK.x,
      z: TALK.z,
      radius: 2.8,
      approach: 1.0,
      label: () => tr().bruno.talk,
      verb: 'talk',
      enabled: () => !busy() && !useGame.getState().kusut,
      onInteract: talk,
    });
    (window as unknown as { __anettBruno: unknown }).__anettBruno = { host, talk, startCeremony, TALK, BRUNO, ceremonyRequest };
    return () => {
      off();
      if (host.phase !== 'idle') endCeremony();
    };
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const g = useGame.getState();

    // the passport's button asks for the ceremony
    if (ceremonyRequest.at && host.phase === 'idle' && !g.overlay) {
      ceremonyRequest.at = 0;
      if (ceremonyReady(g.save)) startCeremony();
    }

    // say hello the first time Anet walks up to the stage
    if (!host.greeted && !g.save.brunoMet && !busy() && !g.kusut && g.screen === 'playing' && Math.hypot(player.position.x - BRUNO.x, player.position.z - BRUNO.z) < 9) {
      talk();
    }

    if (host.phase === 'ceremony') {
      host.t += dt;
      player.ride = { x: PODIUM.x, y: TOP, z: PODIUM.z, facing: 0, pose: host.step === 1 ? 'dance' : undefined };
      cameraState.distance += (7 - cameraState.distance) * damp(1.5, dt);
      cameraState.pitch += (0.2 - cameraState.pitch) * damp(1.5, dt);
      cameraState.yaw += angleDelta(cameraState.yaw, 0.15) * damp(1.5, dt);
      if (host.step === 1) {
        // confetti and cheering for a few seconds, then Anet says thank you
        if (t - confettiAt.current > 0.45) {
          confettiAt.current = t;
          const c = CONFETTI[Math.floor(Math.random() * CONFETTI.length)];
          spawnBurst(PODIUM.x + (Math.random() - 0.5) * 4, TOP + 2.6 + Math.random(), PODIUM.z + (Math.random() - 0.5) * 2, c, 30, { speed: 3 });
          if (Math.random() < 0.3) jeepEvents.cheer = performance.now();
        }
        if (host.t > 6 && !g.dialogue) {
          host.step = 2;
          g.openDialogue(tr().bruno.ceremonyEnd as DialogueLine[], endCeremony);
        }
      }
    }
    if (trophy.current) {
      const show = host.phase === 'ceremony' && host.step >= 1;
      trophy.current.visible = show;
      if (show) {
        trophy.current.position.set(player.position.x, player.position.y + 1.75 + Math.sin(t * 3) * 0.05, player.position.z);
        trophy.current.rotation.y = t * 2.2;
      }
    }
  });

  return (
    <>
      <Bruno x={BRUNO.x} y={TOP} z={BRUNO.z} rot={0} />
      <Trophy visible={trophy} />
    </>
  );
}
