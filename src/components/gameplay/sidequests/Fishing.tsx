/**
 * Fishing at Fern Lake (Taman Rimba). Walk to the end of Grandpa Koro's pier and cast: the float lands
 * out on the water and bobs. After a little while there are some tiny nibbles, then a big SPLASH and
 * the float goes under with a "!" over it: press the button quickly to pull the fish in. Pull too soon
 * and the fish swims off; wait too long and it gets away. Eight kinds of forest fish fill the fish album
 * (the biggest of each is remembered); the rarest bite more at night. A new kind gives acorns, the full
 * album the Master Angler badge.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { player } from '../../../systems/playerState';
import { registerInteractable } from '../interaction/interactions';
import { CAST_SPOT, KORO, PIER, WATER_LEVEL } from '../../worlds/EnchantedForest/layout';
import { hostPose } from '../../worlds/EnchantedForest/Wildwood';
import { FISH, pickWeighted, type FishKind } from '../../../data/wildlife';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { emojiTexture, frozen, heroAxes, toast } from './wildCommon';
import { handsActive, heroHands, heroHold } from '../../../systems/heroHands';
import { damp } from '../../../utils/math';

type Phase = 'idle' | 'cast' | 'wait' | 'bite' | 'reel' | 'show';
const BITE_WINDOW = 1.35;
const ROD_LEN = 1.7;
/** where her fist closes on the rod, measured from the butt */
const GRIP = 0.2;
const fist = new THREE.Vector3();

/** game state (outside React: it changes every frame); tests read it */
export const fishing = {
  phase: 'idle' as Phase,
  t: 0,
  /** when the fish bites (seconds after the float lands) and the nibbles before it */
  biteAt: 0,
  nibbles: [] as number[],
  fish: null as FishKind | null,
  cm: 0,
  /** where the float is going / is */
  spot: { x: CAST_SPOT.x, z: CAST_SPOT.z },
  from: { x: 0, z: 0 },
};
if (typeof window !== 'undefined') (window as unknown as { __anettFish: unknown }).__anettFish = { fishing, CAST_SPOT, PIER, press: () => onPress() };

const onPier = () => player.position.y > PIER.top - 0.2 && Math.abs(player.position.z - PIER.z) < PIER.half + 0.3 && player.position.x < PIER.x0 + 0.3;
const fishCount = () => Object.keys(useGame.getState().save.fishAlbum ?? {}).length;

export function fishStatus() {
  const n = fishCount();
  if (fishing.phase === 'idle' && !(n > 0 && n < FISH.length && onPier())) return null;
  return '🎣 ' + tr().wild.fishStatus(n, FISH.length);
}

function reset() {
  fishing.phase = 'idle';
  fishing.t = 0;
  fishing.fish = null;
}

function onPress() {
  const p = fishing.phase;
  if (p === 'idle') {
    fishing.phase = 'cast';
    fishing.t = 0;
    fishing.from = { x: player.position.x, z: player.position.z };
    fishing.spot = { x: CAST_SPOT.x + (Math.random() - 0.5) * 1.6, z: CAST_SPOT.z + (Math.random() - 0.5) * 2.4 };
    fishing.biteAt = 2.2 + Math.random() * 3.6;
    fishing.nibbles = [0.25, 0.5, 0.75].filter(() => Math.random() < 0.6).map((k) => fishing.biteAt * k);
    useGame.getState().playEmote('wave', 0.6);
    audio.sfx('whoosh', { pitch: 1.3 });
  } else if (p === 'wait') {
    toast('🎣', tr().wild.tooSoon, '💨');
    audio.sfx('pop', { pitch: 0.7 });
    reset();
  } else if (p === 'bite') {
    const night = useGame.getState().night;
    const fish = pickWeighted(FISH, (f) => (night ? (f.id === 'firefly' ? 6 : f.id === 'moon' ? 2.5 : 1) : 1));
    fishing.fish = fish;
    fishing.cm = Math.round(fish.cm[0] + Math.random() * (fish.cm[1] - fish.cm[0]));
    fishing.phase = 'reel';
    fishing.t = 0;
    audio.sfx('whoosh', { pitch: 0.8 });
    audio.sfx('splash', { volume: 0.8 });
  }
}

function landed() {
  const fish = fishing.fish!;
  const g = useGame.getState();
  const album = { ...(g.save.fishAlbum ?? {}) };
  const isNew = !(fish.id in album);
  const bigger = !isNew && fishing.cm > album[fish.id];
  album[fish.id] = Math.max(album[fish.id] ?? 0, fishing.cm);
  patchSave({ fishAlbum: album });
  g.playEmote('celebrate', 1.6);
  audio.sfx(isNew ? 'achievement' : 'coin', { pitch: isNew ? 1 : 1.2 });
  const name = tr().wild.fish[fish.id];
  toast(isNew ? tr().wild.newFish : bigger ? tr().wild.bigger : name, tr().wild.caught(name, fishing.cm), fish.emoji, 2600);
  spawnBurst(player.position.x, player.position.y + 2.2, player.position.z, fish.body, 24, { speed: 2.2 });
  if (isNew) {
    window.setTimeout(() => rewardAcorns(2), 900);
    hostPose.koro.cheer = true;
    window.setTimeout(() => (hostPose.koro.cheer = false), 2500);
    if (Object.keys(album).length >= FISH.length) {
      window.setTimeout(() => {
        g.unlockAchievement('angler', ACHIEVEMENTS.angler.title, ACHIEVEMENTS.angler.icon);
        toast(tr().wild.allFish, ACHIEVEMENTS.angler.title, '🏆', 3000);
        rewardAcorns(10);
      }, 2000);
    }
  }
}

// ------------------------------------------------------------------ the little fish shown after a catch

export function FishModel({ kind, scale = 1 }: { kind: FishKind; scale?: number }) {
  if (kind.id === 'acorn') {
    // a round little crab with an acorn-cap shell
    return (
      <group scale={scale}>
        <mesh scale={[0.2, 0.12, 0.16]} castShadow>
          <sphereGeometry args={[1, 16, 10]} />
          <meshStandardMaterial color={kind.body} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.08, 0]} scale={[0.17, 0.07, 0.14]}>
          <sphereGeometry args={[1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={kind.fin} roughness={0.9} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0.24 * s, 0.02, 0.08]} scale={[0.07, 0.05, 0.05]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color={kind.body} />
          </mesh>
        ))}
        {[-0.05, 0.05].map((x) => (
          <mesh key={x} position={[x, 0.1, 0.14]} scale={0.025}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color="#1d1d24" />
          </mesh>
        ))}
      </group>
    );
  }
  const puffer = kind.id === 'blossom';
  return (
    <group scale={scale}>
      <mesh scale={puffer ? [0.2, 0.18, 0.2] : [0.1, 0.13, 0.26]} castShadow>
        <sphereGeometry args={[1, 18, 12]} />
        <meshStandardMaterial color={kind.body} roughness={0.35} emissive={kind.glow ? kind.body : '#000000'} emissiveIntensity={kind.glow ? 0.9 : 0} />
      </mesh>
      <mesh position={[0, 0, puffer ? -0.22 : -0.3]} rotation-x={-Math.PI / 2} scale={[0.02, 0.12, 0.13]}>
        <coneGeometry args={[1, 1, 3]} />
        <meshStandardMaterial color={kind.fin} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, puffer ? 0.17 : 0.12, -0.02]} scale={[0.015, 0.07, 0.1]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color={kind.fin} />
      </mesh>
      {kind.spots &&
        [
          [0.06, 0.04, 0.05],
          [-0.06, -0.02, 0.0],
          [0.05, -0.04, -0.1],
          [-0.05, 0.05, -0.08],
        ].map((p, i) => (
          <mesh key={i} position={[p[0] * (puffer ? 2.6 : 1.4), p[1], p[2] + 0.02]} scale={0.03}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color={kind.spots} emissive={kind.glow ? kind.spots : '#000000'} emissiveIntensity={kind.glow ? 1 : 0} />
          </mesh>
        ))}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * (puffer ? 0.17 : 0.09), 0.04, puffer ? 0.1 : 0.15]} scale={0.03}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
          <mesh position={[s * (puffer ? 0.19 : 0.11), 0.04, puffer ? 0.11 : 0.16]} scale={0.017}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color="#1d1d24" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ component

export function Fishing() {
  const rod = useRef<THREE.Group>(null!);
  const bobber = useRef<THREE.Group>(null!);
  const alert = useRef<THREE.Sprite>(null!);
  const shown = useRef<THREE.Group>(null!);
  const shownKind = useRef<string>('');
  const fishRefs = useRef<Record<string, THREE.Group | null>>({});
  const alertTex = useMemo(() => emojiTexture('!', '#ffffff', '#ff5a6e'), []);
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#f4f4f4', transparent: true, opacity: 0.85 }));
    l.frustumCulled = false;
    return l;
  }, []);
  const bob = useRef({ x: 0, y: 0, z: 0 });

  useEffect(() => {
    const offs = [
      registerInteractable({
        id: 'fish-cast',
        x: CAST_SPOT.x,
        z: CAST_SPOT.z,
        radius: 4.4,
        approach: 4,
        verb: 'take',
        label: () => (fishing.phase === 'bite' ? tr().wild.reel : fishing.phase === 'wait' ? tr().wild.wait : tr().wild.cast),
        enabled: () => onPier() && ['idle', 'wait', 'bite'].includes(fishing.phase) && !useGame.getState().level.jeep.driving,
        onInteract: onPress,
      }),
      registerInteractable({
        id: 'koro',
        x: KORO.x,
        z: KORO.z,
        radius: 2.8,
        approach: 1.5,
        verb: 'talk',
        label: () => tr().wild.koroTalk,
        enabled: () => fishing.phase === 'idle',
        onInteract: () => {
          const n = fishCount();
          const w = tr().wild;
          const lines = (n === 0 ? w.koroIntro : n >= FISH.length ? w.koroDone : w.koroAgain(n, FISH.length)) as DialogueLine[];
          useGame.getState().openDialogue(lines);
        },
      }),
    ];
    return () => {
      offs.forEach((o) => o());
      reset();
      if (player.hold === 'fish') player.hold = null;
    };
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const f = fishing;
    const paused = frozen();
    if (!paused) f.t += dt;

    // walked off while fishing: reel the line in
    if (f.phase !== 'idle' && f.phase !== 'show' && (Math.hypot(player.position.x - f.from.x, player.position.z - f.from.z) > 1.2 || !!player.ride)) reset();

    const { fx, fz, rx, rz } = heroAxes();
    const holding = f.phase !== 'idle' || (onPier() && Math.hypot(player.position.x - CAST_SPOT.x, player.position.z - CAST_SPOT.z) < 4.6);
    const held = holding && !player.ride;
    rod.current.visible = held && f.phase !== 'show';
    // Anet's arms: holding the rod, swinging it over in the cast, pulled by a bite, cranking the reel
    player.hold = held ? 'fish' : player.hold === 'fish' ? null : player.hold;
    const h = heroHold;
    const k = damp(10, dt);
    h.cast += ((f.phase === 'cast' ? Math.max(0, 1 - f.t / 0.32) : 0) - h.cast) * damp(f.phase === 'cast' ? 30 : 10, dt);
    h.pull += ((f.phase === 'bite' ? 1 : 0) - h.pull) * k;
    h.reel += ((f.phase === 'reel' ? 1 : 0) - h.reel) * k;
    h.show += ((f.phase === 'show' ? 1 : 0) - h.show) * k;
    // the rod sits in her right fist (its grip ~0.2 m up from the butt), tipped up over the water;
    // it dips when a fish pulls
    const pull = f.phase === 'bite' ? 0.35 + Math.sin(t * 30) * 0.08 : f.phase === 'reel' ? 0.15 + Math.sin(t * 22) * 0.12 : 0;
    const lift = (f.phase === 'cast' ? 1.25 - Math.min(1, f.t / 0.3) * 0.63 : 0.62) - pull;
    let bx = player.position.x + fx * 0.22 + rx * 0.3;
    let by = player.position.y + 0.92;
    let bz = player.position.z + fz * 0.22 + rz * 0.3;
    if (handsActive()) {
      heroHands.R!.getWorldPosition(fist);
      bx = fist.x - fx * Math.cos(lift) * GRIP;
      by = fist.y - Math.sin(lift) * GRIP;
      bz = fist.z - fz * Math.cos(lift) * GRIP;
    }
    rod.current.position.set(bx, by, bz);
    rod.current.rotation.set(0, player.facing, 0);
    (rod.current.children[0] as THREE.Object3D).rotation.x = Math.PI / 2 - lift;
    const tip = new THREE.Vector3(bx + fx * Math.cos(lift) * ROD_LEN, by + Math.sin(lift) * ROD_LEN, bz + fz * Math.cos(lift) * ROD_LEN);

    // ---- the float
    const water = WATER_LEVEL + 0.04;
    if (f.phase === 'cast') {
      const k = Math.min(1, f.t / 0.6);
      bob.current = { x: tip.x + (f.spot.x - tip.x) * k, y: tip.y + (water - tip.y) * k + Math.sin(k * Math.PI) * 1.4, z: tip.z + (f.spot.z - tip.z) * k };
      if (k >= 1) {
        f.phase = 'wait';
        f.t = 0;
        audio.sfx('splash', { volume: 0.35, pitch: 1.5 });
        spawnBurst(f.spot.x, water + 0.1, f.spot.z, '#bfeaff', 8, { speed: 1 });
      }
    } else if (f.phase === 'wait') {
      let dip = Math.sin(t * 2.2) * 0.02;
      for (const n of f.nibbles) {
        const d = f.t - n;
        if (d > 0 && d < 0.35) dip -= Math.sin((d / 0.35) * Math.PI) * 0.06;
        if (d > 0 && d < dt * 1.01 && !paused) audio.sfx('tap', { pitch: 1.6, volume: 0.4 });
      }
      bob.current = { x: f.spot.x, y: water + dip, z: f.spot.z };
      if (f.t >= f.biteAt && !paused) {
        f.phase = 'bite';
        f.t = 0;
        audio.sfx('splash', { volume: 1, pitch: 0.9 });
        audio.sfx('pop', { pitch: 1.5 });
        spawnBurst(f.spot.x, water + 0.1, f.spot.z, '#ffffff', 22, { speed: 2.4 });
      }
    } else if (f.phase === 'bite') {
      bob.current = { x: f.spot.x + Math.sin(t * 17) * 0.06, y: water - 0.16 - Math.abs(Math.sin(t * 13)) * 0.08, z: f.spot.z + Math.cos(t * 15) * 0.06 };
      if (f.t > BITE_WINDOW && !paused) {
        toast('🎣', tr().wild.missed, '💦');
        audio.sfx('pop', { pitch: 0.6 });
        reset();
      }
    } else if (f.phase === 'reel') {
      const k = Math.min(1, f.t / 1.0);
      const e = k * k;
      bob.current = { x: f.spot.x + (tip.x - f.spot.x) * e, y: water + (k > 0.85 ? (k - 0.85) * 8 : 0) + Math.sin(k * 40) * 0.04, z: f.spot.z + (tip.z - f.spot.z) * e };
      if (Math.floor(f.t * 10) !== Math.floor((f.t - dt) * 10) && k < 0.8) spawnBurst(bob.current.x, water + 0.05, bob.current.z, '#d8f4ff', 3, { speed: 0.8 });
      if (k >= 1) {
        f.phase = 'show';
        f.t = 0;
        spawnBurst(tip.x, water + 0.3, tip.z, '#bfeaff', 18, { speed: 2 });
        landed();
      }
    } else if (f.phase === 'show') {
      if (f.t > 2.2) reset();
    }
    const out = f.phase === 'wait' || f.phase === 'bite' || f.phase === 'cast' || f.phase === 'reel';
    bobber.current.visible = out;
    bobber.current.position.set(bob.current.x, bob.current.y, bob.current.z);
    line.visible = out && rod.current.visible;
    if (line.visible) {
      const arr = line.geometry.attributes.position as THREE.BufferAttribute;
      const n = arr.count;
      const slack = f.phase === 'wait' ? 0.35 : 0.05;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        arr.setXYZ(i, tip.x + (bob.current.x - tip.x) * k, tip.y + (bob.current.y + 0.08 - tip.y) * k - Math.sin(k * Math.PI) * slack, tip.z + (bob.current.z - tip.z) * k);
      }
      arr.needsUpdate = true;
    }
    alert.current.visible = f.phase === 'bite';
    if (alert.current.visible) {
      alert.current.position.set(f.spot.x, water + 0.9 + Math.abs(Math.sin(t * 10)) * 0.15, f.spot.z);
    }

    // ---- the catch, held up over Anet's head
    const show = f.phase === 'show' && !!f.fish;
    shown.current.visible = show || (f.phase === 'reel' && f.t > 0.85);
    if (f.fish && shownKind.current !== f.fish.id) {
      shownKind.current = f.fish.id;
      for (const [id, g] of Object.entries(fishRefs.current)) if (g) g.visible = id === f.fish.id;
    }
    if (shown.current.visible) {
      const s = show ? Math.min(1, f.t * 4) : 0.6;
      shown.current.position.set(show ? player.position.x : tip.x, show ? player.position.y + 2.25 + Math.sin(t * 3) * 0.05 : tip.y - 0.3, show ? player.position.z : tip.z);
      shown.current.rotation.set(Math.sin(t * 6) * 0.2, t * 2, Math.sin(t * 9) * 0.25);
      shown.current.scale.setScalar(s * (0.85 + Math.min(1, f.cm / 40) * 0.8));
    }
  });

  return (
    <>
      <group ref={rod} visible={false}>
        <group>
          <mesh position={[0, ROD_LEN / 2, 0]} castShadow>
            <cylinderGeometry args={[0.012, 0.025, ROD_LEN, 8]} />
            <meshStandardMaterial color="#c8a25a" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.035, 0.035, 0.26, 10]} />
            <meshStandardMaterial color="#d9442e" />
          </mesh>
          <mesh position={[0.04, 0.36, 0]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.045, 0.045, 0.03, 12]} />
            <meshStandardMaterial color="#c9c9d6" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
      </group>
      <primitive object={line} />
      <group ref={bobber} visible={false}>
        <mesh position={[0, 0.06, 0]}>
          <sphereGeometry args={[0.08, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#ff3b4e" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.06, 0]} rotation-x={Math.PI}>
          <sphereGeometry args={[0.08, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.17, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.12, 6]} />
          <meshStandardMaterial color="#ffd23f" />
        </mesh>
      </group>
      <sprite ref={alert} scale={0.55} visible={false}>
        <spriteMaterial map={alertTex} depthTest={false} />
      </sprite>
      <group ref={shown} visible={false}>
        {FISH.map((k) => (
          <group key={k.id} ref={(g) => void (fishRefs.current[k.id] = g)} visible={false}>
            <FishModel kind={k} scale={2} />
          </group>
        ))}
      </group>
    </>
  );
}
