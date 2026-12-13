/**
 * Bug catching in the Butterfly Meadow (Taman Rimba). Butterflies, ladybirds, dragonflies and beetles
 * flutter from flower to flower. Tita the hedgehog hands Anet a net: in a round of 75 seconds, catch 8
 * bugs (walk up to one and press the button). Running right at them makes them flutter off, so
 * sneaking up works best. Every catch goes in the bug album (then flies free again); winning a round
 * the first time gives the Bug Catcher badge and acorns.
 */
import { useEffect, useMemo, useReducer, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { interactables, registerInteractable } from '../interaction/interactions';
import { BUG_MEADOW, TITA, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { hostPose } from '../../worlds/EnchantedForest/Wildwood';
import { BUGS, pickWeighted, type BugKind } from '../../../data/wildlife';
import { useRaceHud } from '../../../systems/raceHud';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { frozen, heroAxes, toast } from './wildCommon';

const GOAL = 8;
const TIME = 75;
const COUNT = 3;
const N = 9;

type Phase = 'idle' | 'count' | 'play' | 'done';
interface Bug {
  kind: BugKind;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rest: number;
  /** seconds until it comes back after being caught (0 = here) */
  away: number;
  face: number;
  ph: number;
}

function randomSpot(edge = false) {
  const a = Math.random() * Math.PI * 2;
  const r = edge ? BUG_MEADOW.r * (0.85 + Math.random() * 0.15) : Math.sqrt(Math.random()) * BUG_MEADOW.r;
  return { x: BUG_MEADOW.x + Math.cos(a) * r, z: BUG_MEADOW.z + Math.sin(a) * r };
}
function newBug(edge = false): Bug {
  const p = randomSpot(edge);
  const q = randomSpot();
  return { kind: pickWeighted(BUGS), x: p.x, z: p.z, y: 1, tx: q.x, tz: q.z, rest: 0, away: 0, face: 0, ph: Math.random() * 10 };
}

/** game state (outside React); tests read it */
export const bugs = {
  phase: 'idle' as Phase,
  t: 0,
  n: 0,
  swing: -10,
  list: Array.from({ length: N }, () => newBug()) as Bug[],
};
if (typeof window !== 'undefined') (window as unknown as { __anettBugs: unknown }).__anettBugs = { bugs, start: () => begin(), BUG_MEADOW, catchAt: (i: number) => tryCatch(i) };

export function bugStatus() {
  if (bugs.phase !== 'play') return null;
  return '🦋 ' + tr().wild.bugHud(bugs.n, GOAL, Math.max(0, Math.ceil(TIME - bugs.t)));
}

function begin() {
  bugs.phase = 'count';
  bugs.t = 0;
  bugs.n = 0;
  bugs.list = Array.from({ length: N }, () => newBug());
  audio.sfx('whoosh');
}

function end(kind: 'win' | 'over' | 'left') {
  bugs.phase = 'done';
  useRaceHud.setState({ hud: null });
  const g = useGame.getState();
  if (kind === 'left') toast('🦋', tr().wild.bugLeft, '🚶');
  else if (kind === 'win') {
    audio.sfx('cheer');
    audio.sfx('achievement');
    toast(tr().wild.bugWinTitle, tr().wild.bugWinText(bugs.n), '🏆', 3000);
    hostPose.tita.cheer = true;
    window.setTimeout(() => (hostPose.tita.cheer = false), 3500);
    g.playEmote('celebrate', 2);
    const colors = ['#4aa8ff', '#ff9f43', '#ffd23f', '#c9f0b0', '#ff8fb3'];
    for (let i = 0; i < 7; i++) window.setTimeout(() => spawnBurst(BUG_MEADOW.x + (Math.random() - 0.5) * 8, terrainHeight(BUG_MEADOW.x, BUG_MEADOW.z) + 2 + Math.random() * 2, BUG_MEADOW.z + (Math.random() - 0.5) * 8, colors[i % 5], 26, { speed: 3 }), i * 160);
    if (!g.save.bugWon) {
      g.unlockAchievement('bug_catcher', ACHIEVEMENTS.bug_catcher.title, ACHIEVEMENTS.bug_catcher.icon);
      rewardAcorns(6);
    }
  } else {
    audio.sfx('pop', { pitch: 0.8 });
    toast(tr().wild.bugOver, tr().wild.bugOverText(bugs.n), '🦋');
  }
  if (kind !== 'left') patchSave({ bugBest: Math.max(g.save.bugBest ?? 0, bugs.n), bugWon: g.save.bugWon || kind === 'win' });
  window.setTimeout(() => {
    if (bugs.phase === 'done') bugs.phase = 'idle';
  }, 1500);
}

function tryCatch(i: number) {
  const b = bugs.list[i];
  if (bugs.phase !== 'play' || b.away > 0) return;
  const t = performance.now() / 1000;
  if (t - bugs.swing < 0.3) return;
  bugs.swing = t;
  useGame.getState().playEmote('collect', 0.6);
  audio.sfx('whoosh', { pitch: 1.6, volume: 0.7 });
  const d = Math.hypot(b.x - player.position.x, b.z - player.position.z);
  if (d > 2.3 || b.y - player.position.y > 2.4) return;
  // caught!
  bugs.n++;
  b.away = 1.6;
  spawnBurst(b.x, b.y, b.z, b.kind.wing, 18, { speed: 1.8 });
  audio.sfx('coin', { pitch: 1 + Math.min(bugs.n, 10) * 0.04 });
  const album = { ...(useGame.getState().save.bugAlbum ?? {}) };
  const isNew = !(b.kind.id in album);
  album[b.kind.id] = (album[b.kind.id] ?? 0) + 1;
  patchSave({ bugAlbum: album });
  if (isNew) toast(b.kind.emoji, tr().wild.newBug(tr().wild.bugs[b.kind.id]), '📔', 2000);
  if (bugs.n >= GOAL) end('win');
}

// ------------------------------------------------------------------ the bugs

function BugModel({ kind, wingL, wingR }: { kind: BugKind; wingL: (g: THREE.Group | null) => void; wingR: (g: THREE.Group | null) => void }) {
  const wingMat = useMemo(() => new THREE.MeshStandardMaterial({ color: kind.wing, side: THREE.DoubleSide, transparent: kind.kind === 'dragonfly', opacity: kind.kind === 'dragonfly' ? 0.55 : 1, roughness: 0.5, emissive: kind.id === 'moonwing' ? kind.wing : '#000000', emissiveIntensity: kind.id === 'moonwing' ? 0.6 : 0 }), [kind]);
  const bodyMat = useMemo(() => new THREE.MeshStandardMaterial({ color: kind.body, roughness: 0.5 }), [kind]);
  if (kind.kind === 'beetle') {
    return (
      <group scale={kind.id === 'rhino' ? 1.3 : 1}>
        <mesh material={wingMat} scale={[0.09, 0.06, 0.11]} castShadow>
          <sphereGeometry args={[1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh material={bodyMat} position={[0, 0.01, 0.1]} scale={0.045}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
        {kind.id === 'ladybug' &&
          [
            [0.04, 0.03],
            [-0.04, 0.03],
            [0.035, -0.04],
            [-0.035, -0.04],
          ].map(([x, z], i) => (
            <mesh key={i} material={bodyMat} position={[x, 0.045, z]} scale={[0.018, 0.008, 0.018]}>
              <sphereGeometry args={[1, 8, 6]} />
            </mesh>
          ))}
        {kind.id === 'rhino' && (
          <mesh material={bodyMat} position={[0, 0.06, 0.14]} rotation-x={-0.6} scale={[0.012, 0.06, 0.012]}>
            <coneGeometry args={[1, 1, 6]} />
          </mesh>
        )}
        <group ref={wingL} position={[0.03, 0.05, 0]}>
          <mesh material={wingMat} position={[0.06, 0, 0]} rotation-x={-Math.PI / 2} scale={[0.07, 0.1, 1]}>
            <circleGeometry args={[1, 10]} />
          </mesh>
        </group>
        <group ref={wingR} position={[-0.03, 0.05, 0]}>
          <mesh material={wingMat} position={[-0.06, 0, 0]} rotation-x={-Math.PI / 2} scale={[0.07, 0.1, 1]}>
            <circleGeometry args={[1, 10]} />
          </mesh>
        </group>
      </group>
    );
  }
  const dragon = kind.kind === 'dragonfly';
  return (
    <group>
      <mesh material={bodyMat} rotation-x={Math.PI / 2} position={[0, 0, dragon ? -0.08 : 0]} scale={dragon ? [0.018, 0.3, 0.018] : [0.022, 0.13, 0.022]}>
        <capsuleGeometry args={[1, 1, 4, 8]} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s} ref={s > 0 ? wingL : wingR} position={[s * 0.015, 0.01, 0]}>
          {dragon ? (
            [0.03, -0.04].map((z) => (
              <mesh key={z} material={wingMat} position={[s * 0.15, 0, z]} rotation-x={-Math.PI / 2} scale={[0.15, 0.035, 1]}>
                <circleGeometry args={[1, 12]} />
              </mesh>
            ))
          ) : (
            <>
              <mesh material={wingMat} position={[s * 0.1, 0, 0.04]} rotation-x={-Math.PI / 2} scale={[0.11, 0.09, 1]}>
                <circleGeometry args={[1, 14]} />
              </mesh>
              <mesh material={wingMat} position={[s * 0.08, 0, -0.07]} rotation-x={-Math.PI / 2} scale={[0.075, 0.07, 1]}>
                <circleGeometry args={[1, 12]} />
              </mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

function BugView({ i }: { i: number }) {
  const root = useRef<THREE.Group>(null!);
  const wl = useRef<THREE.Group | null>(null);
  const wr = useRef<THREE.Group | null>(null);
  const kind = bugs.list[i].kind;
  useFrame(({ clock }) => {
    const b = bugs.list[i];
    const t = clock.elapsedTime;
    root.current.visible = b.away <= 0;
    root.current.position.set(b.x, b.y, b.z);
    root.current.rotation.set(0, b.face, 0);
    const resting = b.rest > 0;
    const beetle = b.kind.kind === 'beetle';
    const flap = resting ? (beetle ? 0 : 0.35 + Math.sin(t * 2 + b.ph) * 0.35) : b.kind.kind === 'dragonfly' ? Math.sin(t * 60) * 0.25 : 0.2 + Math.sin(t * 22 + b.ph) * 0.9;
    if (wl.current) wl.current.rotation.z = beetle && resting ? 0 : flap;
    if (wr.current) wr.current.rotation.z = beetle && resting ? 0 : -flap;
    if (wl.current) wl.current.visible = !(beetle && resting);
    if (wr.current) wr.current.visible = !(beetle && resting);
  });
  return (
    <group ref={root} scale={1.7}>
      <BugModel kind={kind} wingL={(g) => (wl.current = g)} wingR={(g) => (wr.current = g)} />
    </group>
  );
}

/** the net in Anet's hands while a round is on */
function Net() {
  const g = useRef<THREE.Group>(null!);
  useFrame(() => {
    g.current.visible = (bugs.phase === 'play' || bugs.phase === 'count') && !player.ride;
    if (!g.current.visible) return;
    const { fx, fz, rx, rz } = heroAxes();
    g.current.position.set(player.position.x + fx * 0.2 + rx * 0.3, player.position.y + 0.9, player.position.z + fz * 0.2 + rz * 0.3);
    const since = performance.now() / 1000 - bugs.swing;
    const swing = since < 0.35 ? Math.sin((since / 0.35) * Math.PI) * 1.4 : 0;
    g.current.rotation.set(0, player.facing, 0);
    (g.current.children[0] as THREE.Object3D).rotation.x = 0.5 + swing;
  });
  return (
    <group ref={g} visible={false}>
      <group>
        <mesh position={[0, 0.65, 0]}>
          <cylinderGeometry args={[0.018, 0.022, 1.3, 8]} />
          <meshStandardMaterial color="#c8a25a" />
        </mesh>
        <mesh position={[0, 1.45, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.22, 0.022, 8, 22]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
        <mesh position={[0, 1.45, -0.16]} rotation-x={-Math.PI / 2}>
          <coneGeometry args={[0.21, 0.34, 16, 1, true]} />
          <meshStandardMaterial color="#c9f0ff" transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ component

export function BugCatch() {
  const lastHud = useRef(0);
  useEffect(() => {
    const offs = [
      registerInteractable({
        id: 'tita',
        x: TITA.x,
        z: TITA.z,
        radius: 2.8,
        approach: 1.5,
        verb: 'talk',
        label: () => tr().wild.titaTalk,
        enabled: () => (bugs.phase === 'idle' || bugs.phase === 'done') && !useGame.getState().level.jeep.driving,
        onInteract: () => {
          const g = useGame.getState();
          const lines = (g.save.bugBest ? tr().wild.titaAgain : tr().wild.titaIntro) as DialogueLine[];
          g.openDialogue(lines, begin);
        },
      }),
      ...bugs.list.map((_, i) =>
        registerInteractable({
          id: `bug-${i}`,
          x: 0,
          z: 0,
          radius: 2.0,
          approach: 1.2,
          verb: 'take',
          label: () => tr().wild.catch,
          enabled: () => bugs.phase === 'play' && bugs.list[i].away <= 0,
          onInteract: () => tryCatch(i),
        }),
      ),
    ];
    return () => {
      offs.forEach((o) => o());
      if (bugs.phase !== 'idle') {
        bugs.phase = 'idle';
        useRaceHud.setState({ hud: null });
      }
    };
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const paused = frozen();
    // only bother moving the bugs when Anet is anywhere near the meadow
    const near = Math.hypot(player.position.x - BUG_MEADOW.x, player.position.z - BUG_MEADOW.z) < 45;
    if (!paused) {
      if (bugs.phase === 'count') {
        const before = Math.ceil(COUNT - bugs.t);
        bugs.t += dt;
        const after = Math.ceil(COUNT - bugs.t);
        if (after !== before) audio.sfx(after > 0 ? 'tap' : 'star', { pitch: after > 0 ? 1 : 1.3 });
        if (bugs.t >= COUNT) {
          bugs.phase = 'play';
          bugs.t = 0;
        }
      } else if (bugs.phase === 'play') {
        bugs.t += dt;
        if (Math.hypot(player.position.x - BUG_MEADOW.x, player.position.z - BUG_MEADOW.z) > BUG_MEADOW.r + 7) end('left');
        else if (bugs.t >= TIME) end('over');
      }
    }
    if (near && !paused) {
      bugs.list.forEach((b, i) => {
        if (b.away > 0) {
          b.away -= dt;
          if (b.away <= 0) bugs.list[i] = newBug(true);
          return;
        }
        const ground = terrainHeight(b.x, b.z);
        // startled by Anet running up close
        const dP = Math.hypot(player.position.x - b.x, player.position.z - b.z);
        if (dP < 1.6 && player.speed > 4.6 && (b.rest > 0 || b.kind.kind === 'dragonfly')) {
          b.rest = 0;
          const a = Math.atan2(b.z - player.position.z, b.x - player.position.x) + (Math.random() - 0.5);
          b.tx = BUG_MEADOW.x + (b.x - BUG_MEADOW.x) * 0.3 + Math.cos(a) * 3;
          b.tz = BUG_MEADOW.z + (b.z - BUG_MEADOW.z) * 0.3 + Math.sin(a) * 3;
        }
        if (b.rest > 0) {
          b.rest -= dt;
          b.y += (ground + (b.kind.kind === 'beetle' ? 0.32 : 0.42) - b.y) * Math.min(1, dt * 6);
          if (b.rest <= 0) {
            const q = randomSpot();
            b.tx = q.x;
            b.tz = q.z;
          }
          return;
        }
        const dx = b.tx - b.x;
        const dz = b.tz - b.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.25) {
          // land on a flower (dragonflies only pause in the air)
          if (b.kind.kind === 'dragonfly') {
            const q = randomSpot();
            b.tx = q.x;
            b.tz = q.z;
          } else b.rest = (b.kind.kind === 'beetle' ? 2.5 : 1.4) + Math.random() * 2.5;
          return;
        }
        const sp = b.kind.speed * (b.kind.kind === 'dragonfly' ? 0.6 + Math.abs(Math.sin(t * 1.3 + b.ph)) : 1);
        // butterflies wander in loops on the way
        const wob = b.kind.kind === 'butterfly' ? Math.sin(t * 3 + b.ph) * 0.9 : 0;
        const ux = dx / d;
        const uz = dz / d;
        b.x += (ux - uz * wob) * sp * dt;
        b.z += (uz + ux * wob) * sp * dt;
        b.face = Math.atan2(ux - uz * wob, uz + ux * wob);
        const fly = b.kind.kind === 'beetle' ? 0.7 : b.kind.kind === 'dragonfly' ? 1.4 : 1.0;
        const want = ground + fly + Math.sin(t * 4 + b.ph) * 0.25;
        b.y += (want - b.y) * Math.min(1, dt * 3);
      });
    }
    // keep each bug's catch prompt on the bug
    bugs.list.forEach((b, i) => {
      const it = interactables.get(`bug-${i}`);
      if (it) {
        it.x = b.x;
        it.z = b.z;
      }
    });

    const now = performance.now();
    if (now - lastHud.current > 100) {
      lastHud.current = now;
      if (bugs.phase === 'count') useRaceHud.setState({ hud: { phase: 'count', count: Math.ceil(COUNT - bugs.t), time: '0', n: 0, total: GOAL, me: 0, duck: 0 } });
      else if (bugs.phase === 'play') useRaceHud.setState({ hud: { phase: 'race', count: 0, time: '', n: bugs.n, total: GOAL, me: 0, duck: 0, simple: tr().wild.bugHud(bugs.n, GOAL, Math.max(0, Math.ceil(TIME - bugs.t))) } });
    }
  });

  return (
    <>
      {bugs.list.map((_, i) => (
        <BugSlot key={i} i={i} />
      ))}
      <Net />
    </>
  );
}

/** re-mount a bug's model when a new kind takes its place */
function BugSlot({ i }: { i: number }) {
  const kind = useRef(bugs.list[i].kind.id);
  const [, force] = useReducer((x: number) => x + 1, 0);
  useFrame(() => {
    if (bugs.list[i].kind.id !== kind.current) {
      kind.current = bugs.list[i].kind.id;
      force();
    }
  });
  return <BugView key={kind.current} i={i} />;
}
