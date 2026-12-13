/**
 * Si Kusut as a playable hero (and as a friend's look online): the round purple fuzzball with real little
 * steps. His feet walk in time with the stride, the body bounces and squashes on every step, leans into a run,
 * the stubby arms pump, he blinks and glances round when idle, flaps in the air, squashes on landing, and has
 * the story actions, climbing and sitting/driving like Anet. He wears Kiki's shop items on his head and the
 * star charm on a horn. Always the happy, friendly Kusut.
 */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../../../utils/math';
import { blush, dark, fur, furDark, horn, pupil, useKusutTufts, white } from './Kusut';
import { BagCharm, HeadAccessories, type HeadItem, type Place } from '../Anett/Accessories';
import { EquippedContext } from '../Anett/equipped';
import type { BodyMotion } from '../Monster/Monster';

/** the hero's size: about the leafy monster's height */
export const KUSUT_HERO_SCALE = 0.85;
const BODY_Y = 0.62;

/** Kiki's shop items on Kusut's round head (body space; the ball has radius 0.55) */
const PLACES: Record<HeadItem, Place> = {
  'clip-star': { p: [0.3, 0.4, 0.24], r: [0, 0.6, -0.5], s: 1.0 },
  'bow-pink': { p: [-0.32, 0.4, 0.2], r: [0.2, -0.5, 0.5], s: 2.2 },
  'crown-flower': { p: [0, 0.42, 0.02], r: [-0.18, 0, 0], s: 2.6 },
  'hat-acorn': { p: [0, 0.5, -0.03], r: [-0.12, 0, 0.1], s: 1.9 },
  'glasses-heart': { p: [0, 0.1, 0.565], s: 3.4 },
  charm: { p: [0.34, 0.56, 0.08], s: 1.6 },
};

const KEYS = ['lift', 'squash', 'yaw', 'lean', 'roll', 'twist', 'aLX', 'aLZ', 'aRX', 'aRZ', 'fLY', 'fLZ', 'fRY', 'fRZ'] as const;
type Key = (typeof KEYS)[number];
type Pose = Record<Key, number>;
const zero = (): Pose => Object.fromEntries(KEYS.map((k) => [k, 0])) as Pose;
const S = Math.sin;

export function KusutBody({ motion, eq }: { motion: () => BodyMotion; eq?: Record<string, string> }) {
  const tufts = useKusutTufts();
  const body = useRef<THREE.Group>(null!);
  const spin = useRef<THREE.Group>(null!);
  const lids = useRef<THREE.Group>(null!);
  const pupils = useRef<THREE.Group>(null!);
  const armL = useRef<THREE.Group>(null!);
  const armR = useRef<THREE.Group>(null!);
  const footL = useRef<THREE.Group>(null!);
  const footR = useRef<THREE.Group>(null!);
  const st = useRef({ t: 0, ph: 0, air: false, airT: 0, land: 0, idle: 0, cur: zero(), tgt: zero() });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const m = motion();
    const s = st.current;
    s.t += dt;
    const t = s.t;
    if (m.phase !== undefined) s.ph = m.phase;
    else s.ph += dt * m.sp * (m.sp > 4.5 ? 2.15 : 2.35);
    const ph = s.ph;
    if (s.air && !m.air && s.airT > 0.1) s.land = Math.min(1, 0.45 + -m.vy * 0.05);
    s.airT = m.air ? s.airT + dt : 0;
    s.air = m.air;
    s.land = Math.max(m.land ?? 0, s.land - dt * 3.2);
    s.idle = m.sp < 0.2 && !m.air && !m.pose && !m.act ? s.idle + dt : 0;

    const p = s.tgt;
    for (const k of KEYS) p[k] = 0;
    p.squash = 1;
    // arms rest a little out from the body, feet under it
    p.aLZ = -0.35;
    p.aRZ = 0.35;

    const emo = m.emote;
    const age = emo?.e ? (performance.now() - emo.at) / 1000 : 99;
    let act: string | null = m.pose ?? m.act ?? null;
    let at = t;
    if (!act && emo?.e && age < (emo.e === 'dance' ? 2.4 : 1.6)) {
      act = emo.e === 'party' ? 'celebrate' : emo.e;
      at = age;
    }
    const walkW = act ? 0 : smoothstep(0.08, 1.4, m.sp);
    const runW = act ? 0 : smoothstep(3.6, 5.8, m.sp);
    const idleW = 1 - walkW;

    // ---- idle: breathing, wiggling arms, glancing round
    if (idleW > 0) {
      p.squash += S(t * 2.1) * 0.025 * idleW;
      p.aLZ += -S(t * 2.1) * 0.08 * idleW;
      p.aRZ += S(t * 2.1 + 0.6) * 0.08 * idleW;
      const look = smoothstep(4, 6, s.idle);
      p.twist += (S(t * 0.7) * 0.45 * look + S(t * 0.4) * 0.1) * idleW;
      p.roll += S(t * 1.3) * 0.05 * idleW;
    }

    // ---- walking / running: little steps with a bounce and a squash on every footfall
    if (walkW > 0) {
      const w = walkW;
      const sw = S(ph);
      const stride = 0.2 + runW * 0.1;
      p.fLZ += sw * stride * w;
      p.fRZ += -sw * stride * w;
      p.fLY += Math.max(0, Math.cos(ph)) * (0.1 + runW * 0.06) * w;
      p.fRY += Math.max(0, -Math.cos(ph)) * (0.1 + runW * 0.06) * w;
      const bounce = Math.abs(Math.cos(ph));
      p.lift += bounce * (0.07 + runW * 0.07) * w;
      p.squash += ((bounce - 0.5) * 0.09 + -0.01) * w;
      p.lean += (0.1 + runW * 0.18) * w;
      p.roll += sw * 0.08 * w;
      p.twist += sw * 0.1 * w;
      p.aLX += -sw * (0.8 + runW * 0.4) * w;
      p.aRX += sw * (0.8 + runW * 0.4) * w;
      p.aLZ += -runW * 0.25 * w;
      p.aRZ += runW * 0.25 * w;
    }

    // ---- crouch before a jump / squash on landing
    const sq = Math.max(m.crouch ?? 0, s.land * 0.8);
    p.lift -= sq * 0.1;
    p.squash -= sq * 0.2;

    // ---- in the air: stretch and fling the arms up going up, flap them coming down
    if (m.air && !m.pose) {
      const up = smoothstep(-1, 3, m.vy);
      const a = smoothstep(0.03, 0.14, s.airT);
      p.squash += (up * 0.14 - (1 - up) * 0.03) * a;
      p.aLZ += (-2.2 * up - (1 - up) * (1.2 + S(t * 22) * 0.35)) * a;
      p.aRZ += (2.2 * up + (1 - up) * (1.2 + S(t * 22 + 1) * 0.35)) * a;
      p.fLY += 0.12 * up * a;
      p.fRY += 0.12 * up * a;
      p.fLZ += -p.fLZ * a;
      p.fRZ += -p.fRZ * a;
      p.lean += -0.08 * up * a;
    }

    // ---- actions, emotes and rides
    if (act) {
      switch (act) {
        case 'wave':
          p.aRZ += 2.3 + S(at * 12) * 0.35;
          p.roll += -0.08;
          break;
        case 'celebrate': {
          const hop = Math.abs(S(at * 7));
          p.lift += hop * 0.3;
          p.squash += (hop - 0.4) * 0.14;
          p.aLZ += -2.4 + S(at * 14) * 0.2;
          p.aRZ += 2.4 - S(at * 14) * 0.2;
          p.fLY += hop * 0.1;
          p.fRY += hop * 0.1;
          break;
        }
        case 'dance': {
          const b = S(at * 8);
          p.yaw += at * Math.PI * 1.8;
          p.lift += Math.abs(b) * 0.1;
          p.roll += b * 0.18;
          p.aLZ += -1.4 - b * 0.6;
          p.aRZ += 1.4 - b * 0.6;
          p.fLY += Math.max(0, b) * 0.1;
          p.fRY += Math.max(0, -b) * 0.1;
          break;
        }
        case 'heart':
          p.squash += S(at * 12) * 0.07 * Math.max(0, 1 - at / 1.6);
          p.aLX += -1.2;
          p.aRX += -1.2;
          p.aLZ += 0.4;
          p.aRZ += -0.4;
          break;
        case 'surprise':
          p.squash += 0.12;
          p.lean += -0.12;
          p.aLZ += -1.6;
          p.aRZ += 1.6;
          p.lift += Math.max(0, S(Math.min(at, 0.5) * Math.PI * 2)) * 0.15;
          break;
        case 'talk':
          p.lean += S(at * 6.5) * 0.05;
          p.twist += S(at * 1.7) * 0.12;
          p.aRZ += 0.6 + S(at * 4) * 0.3;
          p.squash += S(at * 9) * 0.02;
          break;
        case 'collect':
        case 'cast':
          p.aRX += -1.5;
          p.aRZ += -0.2;
          p.lean += 0.12;
          break;
        case 'climb': {
          const c = S(ph);
          p.aLZ += -2.4 + c * 0.3;
          p.aRZ += 2.4 + c * 0.3;
          p.fLY += 0.1 + Math.max(0, c) * 0.1;
          p.fRY += 0.1 + Math.max(0, -c) * 0.1;
          p.lean += -0.1;
          break;
        }
        case 'walk': {
          const sw = S(ph);
          p.fLZ += sw * 0.2;
          p.fRZ += -sw * 0.2;
          p.lift += Math.abs(Math.cos(ph)) * 0.07;
          p.aLX += -sw * 0.8;
          p.aRX += sw * 0.8;
          break;
        }
        case 'drive':
        case 'sit':
        default:
          // perched on the seat, feet dangling out in front, a little bounce
          p.lift += 0.5 + Math.abs(S(t * 7)) * 0.015;
          p.fLY += 0.5 - 0.3;
          p.fRY += 0.5 - 0.3;
          p.fLZ += 0.3;
          p.fRZ += 0.3;
          if (act === 'drive') {
            p.aLX += -1.2;
            p.aRX += -1.2;
            p.aLZ += 0.25;
            p.aRZ += -0.25;
            p.roll += S(t * 1.3) * 0.05;
          } else {
            p.twist += S(t * 0.6) * 0.25;
          }
      }
    }

    // ---- ease toward the pose and write it
    const c = s.cur;
    const k = damp(16, dt);
    for (const key of KEYS) c[key] += (p[key] - c[key]) * k;
    c.yaw = p.yaw;
    const sy = clamp(c.squash, 0.72, 1.25);
    const sxz = 1 / Math.sqrt(sy);
    body.current.position.y = BODY_Y + c.lift;
    body.current.scale.set(sxz, sy, sxz);
    body.current.rotation.set(c.lean, c.twist, c.roll, 'YXZ');
    spin.current.rotation.y = c.yaw;
    armL.current.rotation.set(c.aLX, 0, c.aLZ);
    armR.current.rotation.set(c.aRX, 0, c.aRZ);
    footL.current.position.set(-0.22, 0.09 + c.fLY, 0.08 + c.fLZ);
    footR.current.position.set(0.22, 0.09 + c.fRY, 0.08 + c.fRZ);
    footL.current.rotation.x = -c.fLZ * 1.2;
    footR.current.rotation.x = -c.fRZ * 1.2;
    // blink now and then; the eyes follow the way he turns
    lids.current.scale.y = t % 3.7 < 0.12 ? 1 : 0.001;
    pupils.current.position.x = clamp(-c.twist * 0.06, -0.03, 0.03);
  });

  return (
    <EquippedContext.Provider value={eq ?? null}>
      <group ref={spin} scale={KUSUT_HERO_SCALE}>
        {[footL, footR].map((ref, i) => (
          <group key={i} ref={ref}>
            <mesh scale={[0.17, 0.1, 0.24]} material={furDark} castShadow>
              <sphereGeometry args={[1, 12, 8]} />
            </mesh>
          </group>
        ))}
        <group ref={body} position={[0, BODY_Y, 0]}>
          <mesh material={fur} castShadow>
            <icosahedronGeometry args={[0.55, 3]} />
          </mesh>
          {tufts.map((tf, i) => (
            <mesh key={i} position={tf.p} quaternion={tf.q} scale={tf.s} material={i % 3 ? fur : furDark}>
              <coneGeometry args={[0.09, 0.2, 6]} />
            </mesh>
          ))}
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[sd * 0.26, 0.48, 0.05]} rotation={[0.1, 0, -sd * 0.35]} material={horn}>
              <coneGeometry args={[0.08, 0.26, 10]} />
            </mesh>
          ))}
          {/* stubby arms, pivoting at the shoulder */}
          {[
            [armL, -1],
            [armR, 1],
          ].map(([ref, sd]) => (
            <group key={sd as number} ref={ref as React.RefObject<THREE.Group>} position={[(sd as number) * 0.5, 0.04, 0.08]}>
              <mesh position={[(sd as number) * 0.03, -0.14, 0]} scale={[0.1, 0.2, 0.1]} material={fur} castShadow>
                <sphereGeometry args={[1, 10, 8]} />
              </mesh>
            </group>
          ))}
          {/* happy face: big eyes, raised brows, a wide smile and pink cheeks */}
          {[-1, 1].map((sd) => (
            <group key={sd} position={[sd * 0.17, 0.1, 0.46]}>
              <mesh scale={[0.13, 0.155, 0.08]} material={white}>
                <sphereGeometry args={[1, 16, 12]} />
              </mesh>
              <mesh position={[0, 0.2, 0.04]} rotation={[0, 0, sd * 0.2]} scale={[0.13, 0.025, 0.03]} material={dark}>
                <boxGeometry args={[1, 1, 1]} />
              </mesh>
            </group>
          ))}
          <group ref={pupils}>
            {[-1, 1].map((sd) => (
              <group key={sd} position={[sd * 0.17, 0.1, 0.46]}>
                <mesh position={[sd * -0.015, -0.015, 0.06]} scale={[0.07, 0.08, 0.04]} material={pupil}>
                  <sphereGeometry args={[1, 12, 10]} />
                </mesh>
                <mesh position={[sd * -0.035, 0.02, 0.095]} material={white}>
                  <sphereGeometry args={[0.018, 8, 6]} />
                </mesh>
              </group>
            ))}
          </group>
          <group ref={lids}>
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 0.17, 0.1, 0.5]} scale={[0.135, 0.16, 0.06]} material={fur}>
                <sphereGeometry args={[1, 12, 8]} />
              </mesh>
            ))}
          </group>
          <mesh position={[0, -0.12, 0.5]} rotation={[0, 0, Math.PI]} material={dark}>
            <torusGeometry args={[0.1, 0.022, 8, 16, Math.PI]} />
          </mesh>
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[sd * 0.3, -0.08, 0.42]} scale={[0.07, 0.045, 0.02]} material={blush}>
              <sphereGeometry args={[1, 10, 8]} />
            </mesh>
          ))}
          <HeadAccessories places={PLACES} />
          <BagCharm at={PLACES.charm} />
        </group>
      </group>
    </EquippedContext.Provider>
  );
}
