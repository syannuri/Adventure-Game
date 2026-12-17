/**
 * Procedural animation library for Anett.
 *
 * Every animation is a pose function of time. The controller evaluates the poses for the active
 * states, mixes them with weights (blend tree) and then damps each joint toward the result, which
 * gives smooth transitions between any two states (animation blending).
 *
 * Rotation conventions (character faces +Z):
 *   leg/shoulder rotation.x < 0  -> limb swings forward
 *   knee rotation.x > 0          -> lower leg bends back
 *   elbow rotation.x < 0         -> forearm bends forward
 *   shoulderL rotation.z > 0 / shoulderR rotation.z < 0 -> arm raised out to the side
 */
import { heroHold } from '../../../systems/heroHands';

export type JointName =
  | 'hips'
  | 'spine'
  | 'neck'
  | 'shoulderL'
  | 'elbowL'
  | 'shoulderR'
  | 'elbowR'
  | 'legL'
  | 'kneeL'
  | 'legR'
  | 'kneeR';

export const JOINTS: JointName[] = ['hips', 'spine', 'neck', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'legL', 'kneeL', 'legR', 'kneeR'];

export type Vec3 = [number, number, number];

export interface Pose {
  joints: Record<JointName, Vec3>;
  /** vertical body offset (bounce / squash) */
  bodyY: number;
  /** 0 = smile, 1 = open mouth */
  mouth: number;
  /** 0 = relaxed brows, 1 = brows raised high (surprise / excitement) */
  brow: number;
  /** 0 = open eyes, 1 = happy squint (laughing) */
  squint: number;
}

export type AnimState =
  | 'idle'
  | 'lookAround'
  | 'walk'
  | 'run'
  | 'crouch'
  | 'jump'
  | 'leap'
  | 'climb'
  | 'drive'
  | 'ride'
  | 'slide'
  | 'sit'
  | 'apex'
  | 'fall'
  | 'land'
  | 'wave'
  | 'dance'
  | 'celebrate'
  | 'surprise'
  | 'collect'
  | 'talk'
  | 'fish'
  | 'groom'
  | 'feed'
  | 'braid'
  | 'pour'
  | 'sitChair'
  | 'watch'
  | 'sleep'
  | 'shower'
  | 'brush'
  | 'comb'
  | 'piano'
  | 'snack'
  | 'warm'
  | 'roast'
  | 'cook'
  | 'carry'
  | 'bathe';

const S = Math.sin;
/** smooth 0..1 ramp of x between a and b */
const sm = (x: number, a: number, b: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** the teeth routine at the mirror (12 s): scrub 0-6, rinse 6-10.5, grin 10.5-12; u = 0..1 in the stage */
export const BRUSH_CYCLE = 12;
export function brushStage(t: number): { stage: 'scrub' | 'rinse' | 'grin'; u: number } {
  const c = t % BRUSH_CYCLE;
  if (c < 6) return { stage: 'scrub', u: c / 6 };
  if (c < 10.5) return { stage: 'rinse', u: (c - 6) / 4.5 };
  return { stage: 'grin', u: (c - 10.5) / 1.5 };
}
const C = Math.cos;

export function emptyPose(): Pose {
  const joints = {} as Record<JointName, Vec3>;
  for (const j of JOINTS) joints[j] = [0, 0, 0];
  return { joints, bodyY: 0, mouth: 0, brow: 0, squint: 0 };
}

function base(t: number): Pose {
  const p = emptyPose();
  const breathe = S(t * 2.1);
  p.joints.spine = [breathe * 0.025, 0, 0];
  p.joints.neck = [-breathe * 0.015, S(t * 0.45) * 0.08, S(t * 0.7) * 0.03];
  p.joints.hips = [0, 0, S(t * 0.9) * 0.02];
  p.joints.shoulderL = [0.05, 0, 0.13 + breathe * 0.02];
  p.joints.shoulderR = [0.05, 0, -0.13 - breathe * 0.02];
  p.joints.elbowL = [-0.18, 0, 0];
  p.joints.elbowR = [-0.18, 0, 0];
  p.joints.legL = [0, 0, 0.02];
  p.joints.legR = [0, 0, -0.02];
  p.bodyY = breathe * 0.004;
  return p;
}

export const POSES: Record<AnimState, (t: number, phase: number) => Pose> = {
  idle: (t) => base(t),

  lookAround: (t) => {
    const p = base(t);
    const k = S(t * 0.9);
    p.joints.neck = [-0.08 + S(t * 1.8) * 0.04, k * 0.75, k * 0.08];
    p.joints.spine[1] = k * 0.15;
    p.joints.shoulderR = [-0.1, 0, -0.18];
    return p;
  },

  walk: (_t, ph) => {
    const p = emptyPose();
    const s = S(ph);
    const c = C(ph);
    p.joints.legL = [-s * 0.55, 0, 0.02];
    p.joints.legR = [s * 0.55, 0, -0.02];
    p.joints.kneeL = [Math.max(0, c) * 0.85 + 0.08, 0, 0];
    p.joints.kneeR = [Math.max(0, -c) * 0.85 + 0.08, 0, 0];
    p.joints.shoulderL = [s * 0.5, 0, 0.12];
    p.joints.shoulderR = [-s * 0.5, 0, -0.12];
    p.joints.elbowL = [-0.35 - Math.max(0, -s) * 0.3, 0, 0];
    p.joints.elbowR = [-0.35 - Math.max(0, s) * 0.3, 0, 0];
    p.joints.hips = [0, -s * 0.12, c * 0.03];
    p.joints.spine = [0.06, s * 0.1, 0];
    p.joints.neck = [-0.03, -s * 0.05, 0];
    p.bodyY = Math.abs(c) * 0.035 - 0.012;
    return p;
  },

  run: (_t, ph) => {
    const p = emptyPose();
    const s = S(ph);
    const c = C(ph);
    p.joints.legL = [-s * 0.95 - 0.1, 0, 0.03];
    p.joints.legR = [s * 0.95 - 0.1, 0, -0.03];
    p.joints.kneeL = [Math.max(0, c) * 1.5 + 0.25, 0, 0];
    p.joints.kneeR = [Math.max(0, -c) * 1.5 + 0.25, 0, 0];
    p.joints.shoulderL = [s * 0.95, 0, 0.18];
    p.joints.shoulderR = [-s * 0.95, 0, -0.18];
    p.joints.elbowL = [-1.25, 0, 0];
    p.joints.elbowR = [-1.25, 0, 0];
    p.joints.hips = [0, -s * 0.18, 0];
    p.joints.spine = [0.24, s * 0.16, 0];
    p.joints.neck = [-0.16, -s * 0.08, 0];
    p.bodyY = Math.abs(c) * 0.075 - 0.03;
    return p;
  },

  /**
   * Anticipation before take-off (a split second): knees bend, hips drop, the body leans forward and
   * both arms swing back, ready to throw the body up.
   */
  crouch: () => {
    const p = emptyPose();
    p.joints.legL = [-0.72, 0, 0.06];
    p.joints.kneeL = [1.3, 0, 0];
    p.joints.legR = [-0.72, 0, -0.06];
    p.joints.kneeR = [1.3, 0, 0];
    p.joints.hips = [0.05, 0, 0];
    p.joints.spine = [0.4, 0, 0];
    p.joints.neck = [-0.28, 0, 0];
    p.joints.shoulderL = [0.75, 0, 0.18];
    p.joints.shoulderR = [0.75, 0, -0.18];
    p.joints.elbowL = [-0.25, 0, 0];
    p.joints.elbowR = [-0.25, 0, 0];
    p.bodyY = -0.15;
    p.brow = 0.15;
    return p;
  },

  /**
   * Take-off / rising: the legs have just pushed off (stretched, toes trailing), the arms have swung
   * forward and up past the shoulders, the chest opens and she looks up where she is going.
   */
  jump: () => {
    const p = emptyPose();
    p.joints.legL = [-0.22, 0, 0.05];
    p.joints.kneeL = [0.3, 0, 0];
    p.joints.legR = [0.08, 0, -0.05];
    p.joints.kneeR = [0.18, 0, 0];
    p.joints.shoulderL = [-2.35, 0, 0.22];
    p.joints.shoulderR = [-2.35, 0, -0.22];
    p.joints.elbowL = [-0.3, 0, 0];
    p.joints.elbowR = [-0.3, 0, 0];
    p.joints.spine = [-0.1, 0, 0];
    p.joints.neck = [-0.14, 0, 0];
    p.bodyY = 0.02;
    p.mouth = 0.3;
    p.brow = 0.35;
    return p;
  },

  /** Top of the jump: knees drawn up a little, arms coming down to the front, weightless for a moment. */
  apex: () => {
    const p = emptyPose();
    p.joints.legL = [-0.78, 0, 0.08];
    p.joints.kneeL = [1.3, 0, 0];
    p.joints.legR = [-0.55, 0, -0.08];
    p.joints.kneeR = [1.15, 0, 0];
    p.joints.shoulderL = [-1.45, 0, 0.55];
    p.joints.shoulderR = [-1.45, 0, -0.55];
    p.joints.elbowL = [-0.45, 0, 0];
    p.joints.elbowR = [-0.45, 0, 0];
    p.joints.spine = [0.06, 0, 0];
    p.joints.neck = [-0.04, 0, 0];
    p.mouth = 0.45;
    p.brow = 0.3;
    p.squint = 0.2;
    return p;
  },

  /** Coming down: legs reach for the ground with soft knees, arms open out for balance, eyes on the landing spot. */
  fall: (t) => {
    const p = emptyPose();
    const w = S(t * 7) * 0.06;
    p.joints.legL = [-0.28, 0, 0.07];
    p.joints.kneeL = [0.42, 0, 0];
    p.joints.legR = [-0.12, 0, -0.07];
    p.joints.kneeR = [0.32, 0, 0];
    p.joints.shoulderL = [-0.55, 0, 1.0 + w];
    p.joints.shoulderR = [-0.55, 0, -1.0 - w];
    p.joints.elbowL = [-0.35, 0, 0];
    p.joints.elbowR = [-0.35, 0, 0];
    p.joints.spine = [0.12, 0, 0];
    p.joints.neck = [0.14, 0, 0];
    p.mouth = 0.3;
    p.brow = 0.3;
    return p;
  },

  /**
   * Running jump: a long stride in the air – the front leg reaches forward, the back leg trails, and
   * the arms swing opposite to the legs like in a real leap.
   */
  leap: (t) => {
    const p = emptyPose();
    p.joints.legL = [-1.05, 0, 0.04];
    p.joints.kneeL = [0.75, 0, 0];
    p.joints.legR = [0.5, 0, -0.04];
    p.joints.kneeR = [0.85, 0, 0];
    p.joints.shoulderL = [0.65, 0, 0.3];
    p.joints.shoulderR = [-1.35, 0, -0.3];
    p.joints.elbowL = [-0.5, 0, 0];
    p.joints.elbowR = [-0.7, 0, 0];
    p.joints.spine = [0.18, 0.08, 0];
    p.joints.hips = [0, -0.12, 0];
    p.joints.neck = [-0.1, -0.06, S(t * 3) * 0.02];
    p.mouth = 0.35;
    p.brow = 0.3;
    return p;
  },

  /**
   * Climbing a ladder (facing it): hands reach up for the rungs and the feet step up, the left hand
   * moving with the right foot and the other way round. `ph` advances by PI per rung.
   */
  climb: (_t, ph) => {
    const p = emptyPose();
    const s = S(ph);
    const up = (v: number) => Math.max(0, v);
    // legs: the stepping leg lifts its knee high, the standing leg pushes straight
    p.joints.legL = [-0.35 - up(s) * 0.85, 0, 0.08];
    p.joints.kneeL = [0.35 + up(s) * 1.25, 0, 0];
    p.joints.legR = [-0.35 - up(-s) * 0.85, 0, -0.08];
    p.joints.kneeR = [0.35 + up(-s) * 1.25, 0, 0];
    // arms: reaching up for the next rung, the other hand holding lower with a bent elbow
    p.joints.shoulderL = [-2.45 - up(-s) * 0.35 + up(s) * 0.5, 0, 0.18];
    p.joints.shoulderR = [-2.45 - up(s) * 0.35 + up(-s) * 0.5, 0, -0.18];
    p.joints.elbowL = [-0.35 - up(s) * 0.75, 0, 0];
    p.joints.elbowR = [-0.35 - up(-s) * 0.75, 0, 0];
    p.joints.spine = [0.16, s * 0.05, 0];
    p.joints.hips = [0, s * 0.08, s * 0.04];
    p.joints.neck = [-0.3, 0, 0];
    p.bodyY = -0.02;
    return p;
  },

  /**
   * Sitting behind the jeep's steering wheel: thighs forward, shins down, both hands on the wheel.
   * `ph` is the steering (-1 = right .. 1 = left): the hands turn the wheel and she looks into the bend.
   */
  drive: (t, ph) => {
    const p = emptyPose();
    const st = Math.max(-1, Math.min(1, ph));
    const bump = S(t * 9) * 0.02;
    p.joints.legL = [-1.5, 0, 0.12];
    p.joints.kneeL = [1.5, 0, 0];
    p.joints.legR = [-1.5, 0, -0.12];
    p.joints.kneeR = [1.5, 0, 0];
    p.joints.shoulderL = [-1.0 + st * 0.3, 0, 0.12 - st * 0.08];
    p.joints.shoulderR = [-1.0 - st * 0.3, 0, -0.12 - st * 0.08];
    p.joints.elbowL = [-0.75, 0, 0];
    p.joints.elbowR = [-0.75, 0, 0];
    p.joints.spine = [0.06 + bump, st * 0.1, st * 0.06];
    p.joints.neck = [-0.04, st * 0.35 + S(t * 0.7) * 0.05, 0];
    p.mouth = 0.25 + S(t * 1.3) * 0.15;
    p.brow = 0.2;
    return p;
  },

  /**
   * On horseback (Kilau the unicorn): legs astride the saddle, hands low and forward on the reins,
   * leaning into the gallop. `ph` is the horse's stride phase: she rises and sinks with it.
   */
  ride: (t, ph) => {
    const p = emptyPose();
    const g = S(ph);
    const lean = 0.18 + Math.abs(g) * 0.06;
    p.joints.legL = [-0.95, 0, 0.62];
    p.joints.kneeL = [1.15, 0, 0];
    p.joints.legR = [-0.95, 0, -0.62];
    p.joints.kneeR = [1.15, 0, 0];
    // both fists low over the pommel, a hand's width apart, holding the reins (they give with the stride)
    // (solved on the rig so the fists land just above the pommel, 16 cm apart)
    p.joints.shoulderL = [-0.57 + g * 0.05, -0.055, -0.415];
    p.joints.shoulderR = [-0.57 + g * 0.05, 0.055, 0.415];
    p.joints.elbowL = [-0.87 - g * 0.05, 0, 0];
    p.joints.elbowR = [-0.87 - g * 0.05, 0, 0];
    p.joints.spine = [lean, 0, S(t * 0.9) * 0.03];
    p.joints.neck = [-lean * 0.8, S(t * 0.6) * 0.12, 0];
    p.bodyY = Math.abs(g) * 0.03;
    p.mouth = 0.35 + Math.abs(g) * 0.2;
    p.brow = 0.25;
    p.squint = 0.15;
    return p;
  },

  /** Whooshing down a slide: sitting with straight legs out in front, arms up in the air, "wheee!" */
  slide: (t) => {
    const p = emptyPose();
    const w = S(t * 3.1);
    p.joints.legL = [-1.5, 0, 0.12];
    p.joints.kneeL = [0.12, 0, 0];
    p.joints.legR = [-1.5, 0, -0.12];
    p.joints.kneeR = [0.12, 0, 0];
    p.joints.shoulderL = [-2.7 + w * 0.15, 0, 0.45];
    p.joints.shoulderR = [-2.7 - w * 0.15, 0, -0.45];
    p.joints.elbowL = [-0.2, 0, 0];
    p.joints.elbowR = [-0.2, 0, 0];
    p.joints.spine = [-0.12, 0, w * 0.05];
    p.joints.neck = [-0.05, S(t * 1.3) * 0.15, 0];
    p.mouth = 0.9;
    p.brow = 0.8;
    p.squint = 0.5;
    return p;
  },

  /** Sitting in a ferris-wheel gondola: legs dangling, hands on the rim, looking around at the view (waves now and then). */
  sit: (t) => {
    const p = emptyPose();
    const look = S(t * 0.5);
    const wave = Math.max(0, S(t * 0.7 - 1)) ** 6;
    p.joints.legL = [-1.45, 0, 0.1];
    p.joints.kneeL = [1.25 + S(t * 2.2) * 0.2, 0, 0];
    p.joints.legR = [-1.45, 0, -0.1];
    p.joints.kneeR = [1.25 - S(t * 2.2) * 0.2, 0, 0];
    p.joints.shoulderL = [-0.7, 0, 0.35];
    p.joints.elbowL = [-0.9, 0, 0];
    p.joints.shoulderR = [-0.7 - wave * 1.8, 0, -0.35 - wave * 0.6];
    p.joints.elbowR = [-0.9 + wave * 0.5, S(t * 9) * wave * 0.5, 0];
    p.joints.spine = [0.05, look * 0.15, 0];
    p.joints.neck = [-0.12 + S(t * 0.9) * 0.05, look * 0.5, 0];
    p.mouth = 0.3 + wave * 0.5;
    p.brow = 0.3;
    p.squint = wave * 0.5;
    return p;
  },

  /** Landing: knees bend to soak up the fall, hips drop, the body leans forward and the arms reach out in front. */
  land: () => {
    const p = emptyPose();
    p.joints.legL = [-0.8, 0, 0.07];
    p.joints.kneeL = [1.4, 0, 0];
    p.joints.legR = [-0.8, 0, -0.07];
    p.joints.kneeR = [1.4, 0, 0];
    p.joints.hips = [0.04, 0, 0];
    p.joints.spine = [0.42, 0, 0];
    p.joints.neck = [-0.25, 0, 0];
    p.joints.shoulderL = [-0.95, 0, 0.35];
    p.joints.shoulderR = [-0.95, 0, -0.35];
    p.joints.elbowL = [-0.4, 0, 0];
    p.joints.elbowR = [-0.4, 0, 0];
    p.bodyY = -0.15;
    return p;
  },

  wave: (t) => {
    const p = base(t);
    p.joints.shoulderR = [-0.2, 0, -2.55];
    p.squint = 0.35;
    p.brow = 0.3;
    p.joints.elbowR = [0, 0, S(t * 11) * 0.45 - 0.2];
    p.joints.neck = [0.02, -0.12, -0.12];
    p.joints.spine[2] = 0.05;
    p.joints.hips[2] = 0.04;
    return p;
  },

  dance: (t) => {
    const p = emptyPose();
    const b = S(t * 6.3);
    const sw = S(t * 3.15);
    p.bodyY = Math.abs(b) * 0.06 - 0.02;
    p.joints.hips = [0, sw * 0.35, sw * 0.12];
    p.joints.spine = [0, -sw * 0.2, -sw * 0.12];
    p.joints.neck = [0, sw * 0.15, sw * 0.18];
    p.joints.shoulderL = [-0.3, 0, 2.3 + sw * 0.35];
    p.joints.shoulderR = [-0.3, 0, -2.3 + sw * 0.35];
    p.joints.elbowL = [0, 0, 0.6 + b * 0.25];
    p.joints.elbowR = [0, 0, -0.6 + b * 0.25];
    p.joints.legL = [-Math.max(0, sw) * 0.4, 0, 0.08];
    p.joints.kneeL = [Math.max(0, sw) * 0.7 + 0.1, 0, 0];
    p.joints.legR = [-Math.max(0, -sw) * 0.4, 0, -0.08];
    p.joints.kneeR = [Math.max(0, -sw) * 0.7 + 0.1, 0, 0];
    p.mouth = 0.4;
    p.squint = 0.45;
    p.brow = 0.2;
    return p;
  },

  celebrate: (t) => {
    const p = emptyPose();
    const hop = Math.abs(S(t * 6.5));
    p.bodyY = hop * 0.2;
    p.joints.shoulderL = [-0.25, 0, 2.7 + S(t * 13) * 0.12];
    p.joints.shoulderR = [-0.25, 0, -2.7 - S(t * 13) * 0.12];
    p.joints.elbowL = [0, 0, 0.25];
    p.joints.elbowR = [0, 0, -0.25];
    p.joints.legL = [-hop * 0.5, 0, 0.1];
    p.joints.kneeL = [hop * 1.0 + 0.1, 0, 0];
    p.joints.legR = [-hop * 0.5, 0, -0.1];
    p.joints.kneeR = [hop * 1.0 + 0.1, 0, 0];
    p.joints.spine = [-0.1, 0, 0];
    p.joints.neck = [-0.22, 0, S(t * 4) * 0.1];
    p.mouth = 1;
    p.squint = 0.75;
    p.brow = 0.4;
    return p;
  },

  surprise: (t) => {
    const p = base(t);
    p.joints.spine = [-0.18, 0, 0];
    p.joints.neck = [-0.12, 0, 0];
    p.joints.shoulderL = [-1.9, 0, 0.35];
    p.joints.shoulderR = [-1.9, 0, -0.35];
    p.joints.elbowL = [-1.9, 0, 0];
    p.joints.elbowR = [-1.9, 0, 0];
    p.joints.legL = [0.12, 0, 0.08];
    p.joints.legR = [-0.15, 0, -0.08];
    p.joints.kneeR = [0.25, 0, 0];
    p.bodyY = 0.02;
    p.mouth = 1;
    p.brow = 1;
    return p;
  },

  collect: (t) => {
    const p = base(t);
    p.joints.shoulderL = [-0.5, 0, 2.2];
    p.joints.shoulderR = [-0.5, 0, -2.2];
    p.joints.elbowL = [-0.2, 0, 0.3];
    p.joints.elbowR = [-0.2, 0, -0.3];
    p.joints.neck = [-0.25, 0, 0];
    p.joints.spine = [-0.08, 0, 0];
    p.bodyY = 0.03;
    p.mouth = 0.8;
    p.brow = 0.6;
    p.squint = 0.25;
    return p;
  },

  /**
   * Fishing: standing square to the water, right fist on the rod's grip at the hip, left hand
   * forward on the rod, eyes on the float. Reads `heroHold`: the cast swings both arms up and over,
   * a bite pulls her back, reeling cranks the left hand round, and a catch goes up over her head.
   */
  fish: (t) => {
    const p = emptyPose();
    const { cast, reel, pull, show } = heroHold;
    const crank = reel * S(t * 14);
    const crank2 = reel * C(t * 14);
    p.joints.legL = [-0.08, 0, 0.06];
    p.joints.legR = [0.1, 0, -0.06];
    p.joints.kneeL = [0.12, 0, 0];
    p.joints.kneeR = [0.06, 0, 0];
    // shoulders turned a little to the right, over the rod; the arm angles are solved on the rig so
    // the right fist sits on the grip at the hip and the left one just above it on the rod
    const hold = 1 - show;
    p.joints.spine = [0.06 - pull * 0.2 - cast * 0.12 - show * 0.08, -0.3 * hold + crank * 0.03, 0];
    p.joints.neck = [0.14 - show * 0.35, 0.22 * hold, 0];
    p.joints.shoulderR = [-0.48 - cast * 1.7 - pull * 0.45 - show * 2.2, 0.095 * hold, 0.69 - show * 0.94 - cast * 0.3];
    p.joints.elbowR = [-0.86 - cast * 0.5 + show * 0.6, 0, 0];
    p.joints.shoulderL = [-0.92 - cast * 1.5 - pull * 0.4 - show * 1.8 + crank * 0.14, -0.04 * hold, -0.43 + show * 0.68 + cast * 0.2];
    p.joints.elbowL = [-0.67 - cast * 0.4 + crank2 * 0.3 + show * 0.4, 0, 0];
    p.mouth = 0.1 + pull * 0.6 + show * 0.8 + S(t * 0.8) * 0.05;
    p.brow = 0.15 + pull * 0.5 + show * 0.6;
    p.squint = 0.1 + reel * 0.3;
    return p;
  },

  /** brushing Kilau's coat: long strokes with the right hand, the left hand resting on her */
  groom: (t) => {
    const p = base(t);
    const k = S(t * 6.5);
    p.joints.legL = [-0.12, 0, 0.08];
    p.joints.legR = [0.1, 0, -0.06];
    p.joints.spine = [0.08, k * 0.12, 0];
    p.joints.neck = [0.05, -k * 0.06, 0.05];
    p.joints.shoulderR = [-1.2 + k * 0.32, 0, -0.32 - k * 0.12];
    p.joints.elbowR = [-0.55 - k * 0.2, 0, 0];
    p.joints.shoulderL = [-1.05, 0, 0.28];
    p.joints.elbowL = [-0.35, 0, 0];
    p.mouth = 0.45;
    p.squint = 0.4;
    p.brow = 0.3;
    return p;
  },

  /** holding a carrot out flat on both hands for Kilau, giggling */
  feed: (t) => {
    const p = base(t);
    p.joints.spine = [0.1, 0, 0];
    p.joints.neck = [-0.1, 0, S(t * 3) * 0.06];
    p.joints.shoulderR = [-1.3, 0, -0.08];
    p.joints.elbowR = [-0.35, 0, 0];
    p.joints.shoulderL = [-1.25, 0, 0.14];
    p.joints.elbowL = [-0.45, 0, 0];
    p.mouth = 0.55 + S(t * 9) * 0.25;
    p.squint = 0.55;
    p.brow = 0.5;
    return p;
  },

  /** both hands up at Kilau's crest, plaiting her mane */
  braid: (t) => {
    const p = base(t);
    const a = S(t * 7);
    const b = C(t * 7);
    p.joints.spine = [-0.05, 0, 0];
    p.joints.neck = [-0.28, 0, 0];
    p.joints.shoulderL = [-1.95 + a * 0.12, 0, 0.32 + b * 0.08];
    p.joints.shoulderR = [-1.95 - a * 0.12, 0, -0.32 - b * 0.08];
    p.joints.elbowL = [-0.75 + b * 0.25, 0, 0];
    p.joints.elbowR = [-0.75 - b * 0.25, 0, 0];
    p.bodyY = 0.01 + Math.max(0, a) * 0.01;
    p.mouth = 0.3;
    p.brow = 0.35;
    return p;
  },

  /** tipping a bucket of water over Kilau's back: both arms up and forward */
  pour: (t) => {
    const p = base(t);
    const tip = S(t * 2.2) * 0.12;
    p.joints.spine = [-0.06, 0, 0];
    p.joints.neck = [-0.22, 0, 0];
    p.joints.shoulderL = [-2.05 + tip, 0, 0.22];
    p.joints.shoulderR = [-2.05 + tip, 0, -0.22];
    p.joints.elbowL = [-0.45, 0, 0];
    p.joints.elbowR = [-0.45, 0, 0];
    p.mouth = 0.7;
    p.squint = 0.5;
    p.brow = 0.5;
    return p;
  },

  /** sitting nicely on a chair or sofa: knees bent over the edge, hands in the lap, looking about */
  sitChair: (t) => {
    const p = emptyPose();
    const look = S(t * 0.45);
    const swing = S(t * 1.6) * 0.12;
    p.joints.legL = [-1.5, 0, 0.06];
    p.joints.kneeL = [1.45 + swing, 0, 0];
    p.joints.legR = [-1.5, 0, -0.06];
    p.joints.kneeR = [1.45 - swing, 0, 0];
    p.joints.shoulderL = [-0.45, 0, 0.12];
    p.joints.elbowL = [-1.0, 0, 0];
    p.joints.shoulderR = [-0.45, 0, -0.12];
    p.joints.elbowR = [-1.0, 0, 0];
    p.joints.spine = [0.03 + S(t * 2.1) * 0.02, look * 0.12, 0];
    p.joints.neck = [-0.05, look * 0.4, 0];
    p.mouth = 0.15;
    p.brow = 0.2;
    return p;
  },

  /**
   * playing the piano on its bench: both hands out on the keys, a hand dipping on every note
   * (`ph` counts notes; even notes the left hand, odd the right), swaying to the music, humming
   */
  piano: (_t, ph) => {
    const p = emptyPose();
    const n = Math.floor(ph);
    const f = ph - n;
    const hit = Math.max(0, 1 - f * 3.5);
    const left = n % 2 === 0;
    const sway = S(ph * Math.PI * 0.5) * 0.08;
    p.joints.legL = [-1.5, 0, 0.08];
    p.joints.kneeL = [1.4, 0, 0];
    p.joints.legR = [-1.5, 0, -0.08];
    p.joints.kneeR = [1.4, 0, 0];
    p.joints.spine = [0.12, sway, sway * 0.4];
    p.joints.neck = [0.12 + hit * 0.05, -sway * 1.5, sway * 1.2];
    p.joints.shoulderL = [-1.05 + (left ? hit * 0.18 : -0.05), 0, 0.32];
    p.joints.elbowL = [-0.85 - (left ? hit * 0.12 : 0), 0, 0];
    p.joints.shoulderR = [-1.05 + (!left ? hit * 0.18 : -0.05), 0, -0.32];
    p.joints.elbowR = [-0.85 - (!left ? hit * 0.12 : 0), 0, 0];
    p.mouth = 0.25 + hit * 0.25;
    p.squint = 0.35;
    p.brow = 0.35;
    return p;
  },

  /** on a kitchen stool with a snack: legs swinging, a cookie to the mouth now and then, munching */
  snack: (t) => {
    const p = emptyPose();
    const c = t % 4;
    const bite = c > 2.6 ? Math.sin(((c - 2.6) / 1.4) * Math.PI) : 0;
    const swing = S(t * 2.4) * 0.25;
    p.joints.legL = [-1.4, 0, 0.06];
    p.joints.kneeL = [1.2 + swing, 0, 0];
    p.joints.legR = [-1.4, 0, -0.06];
    p.joints.kneeR = [1.2 - swing, 0, 0];
    p.joints.spine = [0.08, 0, 0];
    p.joints.neck = [-0.05 + bite * 0.08, S(t * 0.5) * 0.25, 0];
    p.joints.shoulderL = [-0.75, 0, 0.18];
    p.joints.elbowL = [-1.2, 0, 0];
    p.joints.shoulderR = [-0.75 - bite * 1.1, 0, -0.18 + bite * 0.9];
    p.joints.elbowR = [-1.2 - bite * 0.75, 0, 0];
    p.mouth = bite > 0.6 ? 0.6 : 0.15 + Math.abs(S(t * 9)) * 0.25 * (c < 1.2 ? 1 : 0);
    p.squint = 0.3 + bite * 0.4;
    p.brow = 0.25;
    return p;
  },

  /** in the armchair by the fire: leaning in, hands held out to the warmth, rocking a little, cosy */
  warm: (t) => {
    const p = emptyPose();
    const rub = Math.max(0, S(t * 0.7)) ** 3;
    const rock = S(t * 1.1) * 0.05;
    p.joints.legL = [-1.5, 0, 0.06];
    p.joints.kneeL = [1.45, 0, 0];
    p.joints.legR = [-1.5, 0, -0.06];
    p.joints.kneeR = [1.45, 0, 0];
    p.joints.spine = [0.18 + rock, 0, 0];
    p.joints.neck = [-0.1, S(t * 0.4) * 0.12, 0];
    p.joints.shoulderL = [-1.25, 0, 0.12 - rub * 0.25 + S(t * 9) * rub * 0.06];
    p.joints.elbowL = [-0.55, 0, 0];
    p.joints.shoulderR = [-1.25, 0, -0.12 + rub * 0.25 - S(t * 9) * rub * 0.06];
    p.joints.elbowR = [-0.55, 0, 0];
    p.mouth = 0.3;
    p.squint = 0.6;
    p.brow = 0.35;
    return p;
  },

  /**
   * toasting a marshmallow at the hearth: kneeling, the stick held out to the fire in her right hand
   * and turned slowly; `ph` 0..1 is how toasted it is, 1..2 she pulls it back and nibbles it
   */
  roast: (t, ph) => {
    const p = emptyPose();
    const eat = ph > 1 ? Math.sin(Math.min(1, ph - 1) * Math.PI) : 0;
    const turn = S(t * 2.2) * 0.05;
    p.joints.legL = [-0.25, 0, 0.1];
    p.joints.kneeL = [1.9, 0, 0];
    p.joints.legR = [-0.25, 0, -0.1];
    p.joints.kneeR = [1.9, 0, 0];
    p.bodyY = -0.34;
    p.joints.spine = [0.22 - eat * 0.15, 0, 0];
    p.joints.neck = [-0.05 + eat * 0.1, S(t * 0.5) * 0.08, 0];
    p.joints.shoulderR = [-1.25 - eat * 0.6, turn, -0.1 + eat * 0.7];
    p.joints.elbowR = [-0.3 - eat * 1.4, 0, 0];
    p.joints.shoulderL = [-0.5, 0, 0.35];
    p.joints.elbowL = [-1.4, 0, 0];
    p.mouth = eat > 0.5 ? 0.6 + S(t * 12) * 0.2 : 0.3;
    p.squint = 0.4 + eat * 0.4;
    p.brow = 0.45;
    return p;
  },

  /**
   * at the hob with a spatula: the right hand forward over the pan, the left on the handle; `ph` > 0
   * is a flip (0..1), a quick scoop and toss
   */
  cook: (t, ph) => {
    const p = base(t);
    const f = ph > 0 && ph < 1 ? Math.sin(ph * Math.PI) : 0;
    p.joints.spine = [0.12, 0, 0];
    p.joints.neck = [0.22, S(t * 0.6) * 0.05, 0];
    p.joints.shoulderR = [-1.05 - f * 0.55, 0, -0.05 + S(t * 3) * 0.03 * (1 - f)];
    p.joints.elbowR = [-0.55 + f * 0.25, 0, 0];
    p.joints.shoulderL = [-0.85, 0, 0.12];
    p.joints.elbowL = [-0.75, 0, 0];
    p.mouth = 0.25 + f * 0.45;
    p.squint = 0.3;
    p.brow = 0.35 + f * 0.3;
    return p;
  },

  /** (upper body only) carrying a dish in front of her with both hands, proud and careful */
  carry: (t) => {
    const p = emptyPose();
    p.joints.spine = [-0.04, 0, 0];
    p.joints.neck = [0.12, 0, S(t * 2) * 0.03];
    p.joints.shoulderL = [-0.62, 0, 0.3];
    p.joints.elbowL = [-1.15, 0, 0];
    p.joints.shoulderR = [-0.62, 0, -0.3];
    p.joints.elbowR = [-1.15, 0, 0];
    p.mouth = 0.3;
    return p;
  },

  /** watching TV from the sofa: leaning back, giggling now and then, clapping at the funny bits */
  watch: (t) => {
    const p = emptyPose();
    const laugh = Math.max(0, S(t * 0.8 - 1.5)) ** 4;
    const clap = laugh > 0.3 ? Math.abs(S(t * 12)) : 0;
    p.joints.legL = [-1.5, 0, 0.08];
    p.joints.kneeL = [1.4, 0, 0];
    p.joints.legR = [-1.5, 0, -0.08];
    p.joints.kneeR = [1.4, 0, 0];
    p.joints.spine = [0.12 - laugh * 0.1, 0, 0];
    p.joints.neck = [-0.12 + S(t * 9) * laugh * 0.05, 0, 0];
    p.joints.shoulderL = [-0.5 - laugh * 0.5, 0, 0.15 + clap * 0.25];
    p.joints.elbowL = [-1.1 - laugh * 0.4, 0, 0];
    p.joints.shoulderR = [-0.5 - laugh * 0.5, 0, -0.15 - clap * 0.25];
    p.joints.elbowR = [-1.1 - laugh * 0.4, 0, 0];
    p.bodyY = laugh * Math.abs(S(t * 10)) * 0.01;
    p.mouth = 0.2 + laugh * 0.8;
    p.squint = laugh * 0.9;
    p.brow = 0.3 + laugh * 0.4;
    return p;
  },

  /** asleep on her back (the body is tipped over by the ride): arms by her sides, slow breathing */
  sleep: (t) => {
    const p = emptyPose();
    const br = S(t * 1.3);
    p.joints.spine = [br * 0.03, 0, 0];
    p.joints.neck = [0.12, 0.15, 0];
    p.joints.shoulderL = [0.05, 0, 0.28];
    p.joints.elbowL = [-0.5, 0, 0];
    p.joints.shoulderR = [0.05, 0, -0.28];
    p.joints.elbowR = [-0.5, 0, 0];
    p.joints.legL = [0, 0, 0.06];
    p.joints.kneeL = [0.08, 0, 0];
    p.joints.legR = [0, 0, -0.06];
    p.joints.kneeR = [0.12, 0, 0];
    p.bodyY = br * 0.006;
    p.squint = 1;
    p.mouth = 0;
    return p;
  },

  /** under the shower: scrubbing her hair with both hands, swaying and singing */
  shower: (t) => {
    const p = base(t);
    const a = S(t * 9);
    const sway = S(t * 2.2);
    p.joints.hips = [0, sway * 0.12, sway * 0.05];
    p.joints.spine = [-0.08, -sway * 0.1, 0];
    p.joints.neck = [-0.25, sway * 0.2, 0];
    p.joints.shoulderL = [-2.5 + a * 0.12, 0, 0.55];
    p.joints.shoulderR = [-2.5 - a * 0.12, 0, -0.55];
    p.joints.elbowL = [-1.5 + a * 0.2, 0, 0];
    p.joints.elbowR = [-1.5 - a * 0.2, 0, 0];
    p.mouth = 0.45 + S(t * 6) * 0.35;
    p.squint = 0.8;
    p.brow = 0.5;
    return p;
  },

  /**
   * at the mirror, a little routine driven by the ride's clock (`ph`, see brushStage): scrub the teeth
   * side to side, then rinse (cup up to the mouth, head back to gargle, lean over the basin to spit),
   * then a big toothy grin at the mirror with a head tilt
   */
  brush: (t, ph) => {
    const p = base(t);
    const st = brushStage(ph);
    const scrub = st.stage === 'scrub' ? S(t * 16) : 0;
    const grin = st.stage === 'grin' ? Math.sin(st.u * Math.PI) : 0;
    const r = st.stage === 'rinse' ? st.u : -1;
    // rinsing: cup up (0-0.25), gargle with the head back (0.25-0.6), spit over the basin (0.6-0.85)
    const cup = r < 0 ? 0 : sm(r, 0, 0.12) * (1 - sm(r, 0.22, 0.32));
    const garg = r < 0 ? 0 : sm(r, 0.22, 0.3) * (1 - sm(r, 0.55, 0.62));
    const spit = r < 0 ? 0 : sm(r, 0.58, 0.66) * (1 - sm(r, 0.82, 0.95));
    const brushUp = st.stage === 'scrub' ? 1 : st.stage === 'grin' ? 0.6 : 0;
    p.joints.spine = [0.06 + spit * 0.35 - garg * 0.08, 0, 0];
    p.joints.neck = [-0.08 + grin * 0.05 - garg * 0.4 + spit * 0.3 + garg * S(t * 22) * 0.04, S(t * 0.8) * 0.06 * (1 - garg), grin * 0.18];
    // right hand: the toothbrush at her mouth (resting low on the counter while she rinses)
    p.joints.shoulderR = [-0.55 + (-1.35 + grin * 0.25) * brushUp, 0, -0.05 + (0.8 + scrub * 0.1) * brushUp];
    p.joints.elbowR = [-1.0 + (-0.95 + grin * 0.4 + scrub * 0.08) * brushUp, 0, 0];
    // left hand: on the counter, or the cup at her lips
    p.joints.shoulderL = [-0.55 - cup * 1.35, 0, 0.18 - cup * 0.95];
    p.joints.elbowL = [-1.05 - cup * 0.9, 0, 0];
    p.joints.hips = [0, S(t * 2) * 0.05, 0];
    p.mouth = st.stage === 'grin' ? 0.4 + grin * 0.6 : st.stage === 'scrub' ? 0.35 + Math.abs(scrub) * 0.15 : garg > 0.3 ? 0.05 : 0.2 + spit * 0.5;
    p.squint = grin * 0.8 + garg * 0.6;
    p.brow = 0.25 + grin * 0.5 + garg * 0.3;
    return p;
  },

  /**
   * combing her hair at the mirror: long strokes from the crown down past her shoulder, the head tipped
   * into each stroke, the other hand smoothing the hair; a little twirl of pride now and then
   */
  comb: (t, ph) => {
    const p = base(t);
    const c = ph % 9;
    const proud = c > 7.4 ? Math.sin(((c - 7.4) / 1.6) * Math.PI) : 0;
    // a stroke: quick up to the crown, slow pull down the hair
    const k = (c % 1.6) / 1.6;
    const down = k < 0.25 ? 1 - k / 0.25 : (k - 0.25) / 0.75;
    const work = 1 - proud;
    p.joints.neck = [0.05, S(t * 0.7) * 0.05, (0.22 + down * 0.08) * work + proud * 0.12];
    p.joints.spine = [0.04, -0.06 * work, 0.04 * work];
    p.joints.shoulderR = [(-3.0 + down * 0.9) * work - 0.4 * proud, 0, (0.1 + down * 0.25) * work - 0.2 * proud];
    p.joints.elbowR = [(-2.3 + down * 0.4) * work - 0.6 * proud, 0, 0];
    p.joints.shoulderL = [-0.55 * work - 0.4 * proud, 0, 0.18 * work + 0.2 * proud];
    p.joints.elbowL = [-1.05 * work - 0.6 * proud, 0, 0];
    p.joints.hips = [0, proud * 0.35 + S(t * 2) * 0.04, 0];
    p.mouth = 0.25 + proud * 0.6;
    p.squint = 0.2 + proud * 0.7;
    p.brow = 0.3 + proud * 0.4;
    return p;
  },

  /** sitting in the bath, legs stretched out under the bubbles, arms resting on the rim, splashing */
  bathe: (t) => {
    const p = emptyPose();
    const splash = Math.max(0, S(t * 1.1)) ** 6;
    p.joints.legL = [-1.45, 0, 0.08];
    p.joints.kneeL = [0.15, 0, 0];
    p.joints.legR = [-1.45, 0, -0.08];
    p.joints.kneeR = [0.15, 0, 0];
    p.joints.spine = [0.25, 0, 0];
    p.joints.neck = [-0.2, S(t * 0.6) * 0.3, 0];
    p.joints.shoulderL = [-0.35 - splash * 1.2, 0, 0.9];
    p.joints.elbowL = [-0.4, 0, 0];
    p.joints.shoulderR = [-0.35, 0, -0.9];
    p.joints.elbowR = [-0.4 - S(t * 13) * splash * 0.4, 0, 0];
    p.mouth = 0.35 + splash * 0.6;
    p.squint = 0.4 + splash * 0.5;
    p.brow = 0.3;
    return p;
  },

  talk: (t) => {
    const p = base(t);
    p.joints.shoulderR = [-0.65 + S(t * 2.6) * 0.2, 0, -0.25];
    p.joints.elbowR = [-1.3 + S(t * 3.1) * 0.2, 0, 0];
    p.joints.shoulderL = [-0.15, 0, 0.18 + S(t * 2) * 0.05];
    p.joints.neck = [S(t * 4.5) * 0.06, S(t * 1.3) * 0.08, 0.08];
    p.mouth = S(t * 15) > 0.1 ? 0.45 : 0;
    p.brow = 0.25 + S(t * 2.2) * 0.25;
    return p;
  },
};

/** out = a*(1-w) + b*w, written into `out` (may alias a). */
export function mixPose(out: Pose, a: Pose, b: Pose, w: number): Pose {
  if (w <= 0) {
    if (out !== a) copyPose(out, a);
    return out;
  }
  for (const j of JOINTS) {
    const ja = a.joints[j];
    const jb = b.joints[j];
    const o = out.joints[j];
    o[0] = ja[0] + (jb[0] - ja[0]) * w;
    o[1] = ja[1] + (jb[1] - ja[1]) * w;
    o[2] = ja[2] + (jb[2] - ja[2]) * w;
  }
  out.bodyY = a.bodyY + (b.bodyY - a.bodyY) * w;
  out.mouth = a.mouth + (b.mouth - a.mouth) * w;
  out.brow = a.brow + (b.brow - a.brow) * w;
  out.squint = a.squint + (b.squint - a.squint) * w;
  return out;
}

export function copyPose(out: Pose, a: Pose) {
  for (const j of JOINTS) {
    out.joints[j][0] = a.joints[j][0];
    out.joints[j][1] = a.joints[j][1];
    out.joints[j][2] = a.joints[j][2];
  }
  out.bodyY = a.bodyY;
  out.mouth = a.mouth;
  out.brow = a.brow;
  out.squint = a.squint;
}

/** Upper-body joints used for layered (overlay) animations such as "collect" while running. */
export const UPPER_BODY: JointName[] = ['shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'neck'];
