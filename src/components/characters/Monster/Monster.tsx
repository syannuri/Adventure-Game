/**
 * The cute leafy monster (a Krea model) that the player can play as, and that friends can show up as online.
 * The GLB has no skeleton, so monsterRig.ts rigs it (hips, legs, spine, head, arms, the waving forearm) and this
 * file animates those bones like Anet: real steps that follow her stride phase, swinging arms, a bobbing, twisting
 * body, a crouch before jumps, tucked legs in the air, a squash on landing, idle breathing, looking round and
 * waving, the story actions (wave, celebrate, dance, surprise, talk, collect, cast), climbing and sitting or
 * driving on rides. Everything eases toward its target pose, so changes of state blend smoothly.
 */
import { Suspense, useMemo, useRef } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../../../utils/math';
import { rigMonster, type MonsterRig } from './monsterRig';
import { BagCharm, HeadAccessories, type HeadItem, type Place } from '../Anett/Accessories';
import { EquippedContext } from '../Anett/equipped';

/** where Kiki's shop items sit on the monster: head items in the head bone, the star charm on the waving wrist */
const PLACES: Record<HeadItem, Place> = {
  'clip-star': { p: [0.17, 0.13, 0.06], r: [0, 0.5, -0.5], s: 0.75 },
  'bow-pink': { p: [-0.18, 0.13, 0.05], r: [0.1, -0.4, 0.5], s: 1.5 },
  'crown-flower': { p: [0, 0.19, 0.0], r: [-0.12, 0, 0], s: 1.55 },
  'hat-acorn': { p: [0.0, 0.2, -0.01], r: [-0.12, 0, 0.15], s: 1.25 },
  'glasses-heart': { p: [-0.016, 0.04, 0.205], s: 1.4 },
  charm: { p: [0.035, 0.085, 0.0], s: 1.2 },
};

export const MONSTER_URL = `${import.meta.env.BASE_URL}models/friend-monster.glb`;

/** what the body is doing this frame */
export interface BodyMotion {
  /** horizontal speed (m/s) */
  sp: number;
  air: boolean;
  vy: number;
  /** riding pose (the jeep's 'drive', ...) or null */
  pose: string | null;
  /** the last emote and when it was sent (performance.now ms) */
  emote: { e: string | null; at: number } | null;
  /** the player's own body only: the current story action ('wave', 'celebrate', 'talk', ...) */
  act?: string | null;
  /** the player's own body only: the stride phase (so steps match the footstep sounds) */
  phase?: number;
  /** 0..1 crouch before a jump */
  crouch?: number;
  /** 0..1 landing squash */
  land?: number;
}

/** every animated value: bone rotations (x, y, z) and the body's lift / squash */
const KEYS = [
  'lift', 'squash', 'yaw',
  'hipsX', 'hipsY', 'hipsZ',
  'spineX', 'spineY', 'spineZ',
  'headX', 'headY', 'headZ',
  'legLX', 'legLZ', 'legRX', 'legRZ',
  'armLX', 'armLZ', 'armRX', 'armRZ',
  'foreRX', 'foreRZ',
] as const;
type Key = (typeof KEYS)[number];
type Pose = Record<Key, number>;
const zero = (): Pose => Object.fromEntries(KEYS.map((k) => [k, 0])) as Pose;

const S = Math.sin;

function MonsterMesh({ rigRef }: { rigRef: React.MutableRefObject<MonsterRig | null> }) {
  const gltf = useGLTF(MONSTER_URL);
  const rig = useMemo(() => {
    const src = gltf.scene.clone(true);
    src.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      // the generated material is marked fully metallic; a furry monster is not
      mat.metalness = 0;
      mat.envMapIntensity = 0.9;
      mesh.material = mat;
    });
    return rigMonster(src);
  }, [gltf]);
  rigRef.current = rig;
  return (
    <>
      <primitive object={rig.object} />
      {createPortal(<HeadAccessories places={PLACES} />, rig.bones.head)}
      {createPortal(<BagCharm at={PLACES.charm} />, rig.bones.foreR)}
    </>
  );
}

/** eq: a friend's outfit (online play); the player's own body reads the save */
export function MonsterBody({ motion, eq }: { motion: () => BodyMotion; eq?: Record<string, string> }) {
  const body = useRef<THREE.Group>(null!);
  const rig = useRef<MonsterRig | null>(null);
  const st = useRef({ t: 0, ph: 0, air: false, land: 0, airT: 0, cur: zero(), tgt: zero(), idle: 0 });
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const m = motion();
    const s = st.current;
    const r = rig.current;
    s.t += dt;
    const t = s.t;
    // stride phase: the player's own (shared with the footstep sounds) or our own for friends
    if (m.phase !== undefined) s.ph = m.phase;
    else s.ph += dt * m.sp * (m.sp > 4.5 ? 2.15 : 2.35);
    const ph = s.ph;
    if (s.air && !m.air && s.airT > 0.1) s.land = Math.min(1, 0.4 + -m.vy * 0.05);
    s.airT = m.air ? s.airT + dt : 0;
    s.air = m.air;
    s.land = Math.max(m.land ?? 0, s.land - dt * 3.2);
    s.idle = m.sp < 0.2 && !m.air && !m.pose && !m.act ? s.idle + dt : 0;

    const p = s.tgt;
    for (const k of KEYS) p[k] = 0;
    p.squash = 1;

    // ---------------------------------------------------------------- the action this frame
    const emo = m.emote;
    const age = emo?.e ? (performance.now() - emo.at) / 1000 : 99;
    let act: string | null = m.pose ?? m.act ?? null;
    let at = t;
    if (!act && emo?.e && age < (emo.e === 'dance' ? 2.4 : 1.6)) {
      act = emo.e === 'party' ? 'celebrate' : emo.e === 'heart' ? 'heart' : emo.e;
      at = age;
    }

    const walkW = act ? 0 : smoothstep(0.08, 1.4, m.sp);
    const runW = act ? 0 : smoothstep(3.6, 5.8, m.sp);
    const idleW = 1 - walkW;

    // ---------------------------------------------------------------- idle: breathing, glancing round, a little wave now and then
    if (idleW > 0) {
      const br = S(t * 2.1);
      p.spineX += br * 0.025 * idleW;
      p.lift += br * 0.006 * idleW;
      p.armLZ += br * 0.03 * idleW;
      const look = smoothstep(4, 6, s.idle);
      p.headY += (S(t * 0.7) * 0.55 * look + S(t * 0.37) * 0.12) * idleW;
      p.headX += S(t * 0.9) * 0.05 * idleW;
      p.headZ += S(t * 0.53) * 0.06 * idleW;
      p.spineY += S(t * 0.7) * 0.12 * look * idleW;
      // the raised hand waves for a moment every few seconds
      const cyc = t % 5.5;
      const wave = cyc < 1.4 ? S((cyc / 1.4) * Math.PI) : 0;
      p.foreRZ += (S(t * 13) * 0.4 * wave + S(t * 1.6) * 0.06) * idleW;
      p.armRZ += wave * 0.15 * idleW;
    }

    // ---------------------------------------------------------------- walking and running
    if (walkW > 0) {
      const amp = 0.42 + runW * 0.33;
      const sw = S(ph);
      const w = walkW;
      p.legLX += sw * amp * w;
      p.legRX += -sw * amp * w;
      p.lift += (1 - Math.abs(sw)) * (0.035 + runW * 0.04) * w - 0.012 * w;
      p.hipsZ += sw * 0.06 * w;
      p.hipsY += sw * 0.1 * w;
      p.spineY += -sw * (0.16 + runW * 0.08) * w;
      p.hipsX += (0.06 + runW * 0.14) * w;
      p.spineX += (0.03 + runW * 0.06) * w;
      p.headX += -(0.06 + runW * 0.12) * w + Math.abs(S(ph)) * 0.04 * w;
      p.headZ += -sw * 0.05 * w;
      p.headY += sw * 0.08 * w;
      // the waving arm comes down into a pumping, bent-elbow swing; the hip hand sways a little
      p.armRX += sw * (0.55 + runW * 0.35) * w;
      p.armRZ += -0.25 * w;
      p.foreRX += (1.25 + runW * 0.2) * w;
      p.armLX += -sw * 0.22 * w;
      p.armLZ += -runW * 0.25 * w;
    }

    // ---------------------------------------------------------------- crouch before a jump, squash on landing
    const crouch = m.crouch ?? 0;
    const sq = Math.max(crouch, s.land * 0.8);
    p.lift -= sq * 0.07;
    p.squash -= sq * 0.1;
    p.hipsX += crouch * 0.12;
    p.armRZ += crouch * -0.2;

    // ---------------------------------------------------------------- in the air
    if (m.air && !m.pose) {
      const up = smoothstep(-1, 3, m.vy);
      const a = smoothstep(0.04, 0.16, s.airT);
      // up: one leg tucked forward, the other trailing, arms flung up; falling: legs reach down, arms out
      p.legLX += (-0.7 * up + -0.25 * (1 - up)) * a - p.legLX * a * 0.8;
      p.legRX += (0.35 * up + -0.1 * (1 - up)) * a - p.legRX * a * 0.8;
      p.legLZ += -0.12 * (1 - up) * a;
      p.legRZ += 0.12 * (1 - up) * a;
      p.armRZ += (0.45 * up + 0.2) * a;
      p.armRX += -0.3 * up * a;
      p.foreRX += -p.foreRX * a * 0.7;
      p.armLZ += -(0.35 + 0.5 * (1 - up)) * a;
      p.headX += -0.12 * up * a + 0.1 * (1 - up) * a;
      p.squash += (up * 0.07 - (1 - up) * 0.02) * a;
      p.hipsX += -0.05 * up * a;
    }

    // ---------------------------------------------------------------- actions, emotes and ride poses
    if (act) {
      switch (act) {
        case 'wave':
          p.armRZ += 0.35;
          p.foreRZ += S(at * 13) * 0.55;
          p.headZ += 0.14;
          p.spineZ += -0.05;
          break;
        case 'celebrate': {
          const hop = Math.abs(S(at * 7));
          p.lift += hop * 0.28;
          p.squash += (hop - 0.4) * 0.1;
          p.armRZ += 0.55;
          p.foreRZ += S(at * 14) * 0.3;
          p.armLZ += -1.5;
          p.armLX += -0.3;
          p.legLX += -0.4 * hop;
          p.legRX += 0.3 * hop;
          p.headX += -0.2;
          break;
        }
        case 'dance': {
          const b = S(at * 8);
          p.yaw += at * Math.PI * 1.8;
          p.lift += Math.abs(b) * 0.1;
          p.hipsZ += b * 0.14;
          p.spineZ += -b * 0.16;
          p.legLX += b * 0.4;
          p.legRX += -b * 0.4;
          p.legLZ += -Math.max(0, b) * 0.25;
          p.legRZ += Math.max(0, -b) * 0.25;
          p.armRZ += 0.3 + b * 0.3;
          p.foreRZ += -b * 0.4;
          p.armLZ += -0.8 - b * 0.4;
          p.headZ += b * 0.18;
          break;
        }
        case 'heart':
          p.squash += S(at * 12) * 0.05 * Math.max(0, 1 - at / 1.6);
          p.armLZ += -0.9;
          p.armRZ += 0.3;
          p.headZ += 0.2;
          break;
        case 'surprise':
          p.hipsX += -0.12;
          p.headX += -0.22;
          p.armLZ += -1.0;
          p.armRZ += 0.4;
          p.lift += Math.max(0, S(Math.min(at, 0.5) * Math.PI * 2)) * 0.12;
          break;
        case 'talk':
          p.headX += S(at * 6.5) * 0.06;
          p.headY += S(at * 1.7) * 0.12;
          p.foreRZ += S(at * 4) * 0.25;
          p.armRZ += -0.1;
          p.spineY += S(at * 1.7) * 0.06;
          break;
        case 'collect':
        case 'cast':
          p.armRX += -1.1;
          p.armRZ += -0.3;
          p.foreRX += 0.6;
          p.foreRZ += S(at * 10) * 0.15;
          p.hipsX += 0.1;
          p.headX += 0.2;
          break;
        case 'climb': {
          const c = S(ph);
          p.legLX += c * 0.45 - 0.35;
          p.legRX += -c * 0.45 - 0.35;
          p.armRX += -1.9 + c * 0.3;
          p.armRZ += -0.5;
          p.armLX += -2.0 - c * 0.3;
          p.armLZ += 0.2;
          p.headX += -0.15;
          break;
        }
        case 'walk': {
          // a ride that walks (the step phase comes from the ride)
          const sw = S(ph);
          p.legLX += sw * 0.42;
          p.legRX += -sw * 0.42;
          p.armRX += sw * 0.5;
          p.foreRX += 1.25;
          p.armRZ += -0.25;
          break;
        }
        case 'drive':
        case 'sit':
        default:
          // sitting on a seat: legs out in front, a gentle bounce; drivers reach for the wheel
          p.lift += 0.34 + Math.abs(S(t * 7)) * 0.012;
          p.legLX += -1.35;
          p.legRX += -1.35;
          p.legLZ += -0.08;
          p.legRZ += 0.08;
          p.hipsX += -0.08;
          if (act === 'drive') {
            p.armRX += -0.75;
            p.armRZ += -0.35;
            p.foreRX += 1.0;
            p.armLX += -0.55;
            p.headZ += S(t * 1.3) * 0.05;
          } else {
            p.foreRZ += S(t * 2) * 0.1;
            p.headY += S(t * 0.6) * 0.25;
          }
      }
    }

    // ---------------------------------------------------------------- ease toward the pose and write the bones
    const c = s.cur;
    const k = damp(16, dt);
    for (const key of KEYS) c[key] += (p[key] - c[key]) * k;
    // the dance spin is not eased (it winds up past 2π)
    c.yaw = p.yaw;
    const sy = clamp(c.squash, 0.75, 1.2);
    const sxz = 1 / Math.sqrt(sy);
    body.current.position.y = c.lift;
    body.current.rotation.y = c.yaw;
    body.current.scale.set(sxz, sy, sxz);
    if (r) {
      const b = r.bones;
      b.hips.rotation.set(c.hipsX, c.hipsY, c.hipsZ);
      b.spine.rotation.set(c.spineX, c.spineY, c.spineZ);
      b.head.rotation.set(c.headX, c.headY, c.headZ);
      b.legL.rotation.set(c.legLX, 0, c.legLZ);
      b.legR.rotation.set(c.legRX, 0, c.legRZ);
      b.armL.rotation.set(c.armLX, 0, c.armLZ);
      b.armR.rotation.set(c.armRX, 0, c.armRZ);
      b.foreR.rotation.set(c.foreRX, 0, c.foreRZ);
    }
  });
  return (
    <group ref={body}>
      <Suspense fallback={null}>
        <EquippedContext.Provider value={eq ?? null}>
          <MonsterMesh rigRef={rig} />
        </EquippedContext.Provider>
      </Suspense>
    </group>
  );
}
