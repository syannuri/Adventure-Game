import * as THREE from 'three';
import type { AnimState } from '../components/characters/Anett/AnettAnimations';

/**
 * Mutable per-frame player data shared between the controller, camera, minimap and gameplay
 * systems. Kept outside React state on purpose: it changes every frame.
 */
export const player = {
  position: new THREE.Vector3(0, 0, 0),
  velocity: new THREE.Vector3(),
  facing: 0,
  grounded: true,
  speed: 0,
  /** When set, the controller walks Anett toward this point (used for "approach" interactions). */
  autoTarget: null as null | { x: number; z: number; stopDist: number; onArrive: () => void },
  /** Point Anett should turn toward (talking to an NPC). */
  lookAt: null as null | { x: number; z: number },
  /** riding something (the leaf race): the controller just places Anet here, no walking physics */
  ride: null as null | { x: number; y: number; z: number; facing: number; pose?: AnimState; phase?: number; tilt?: number },
  /** the vehicle Anet is driving (shared with friends in online play) */
  vehicle: null as null | { kind: 'jeep'; x: number; y: number; z: number; heading: number },
  /** bumped by something (the party rope): the controller throws Anet this way once */
  knock: null as null | { vx: number; vy: number; vz: number },
  /** jump pressed while riding (the jeep honks its horn); the ride clears it */
  rideJump: false,
  /** holding something while standing (the fishing rod): an upper-body pose the controller plays */
  hold: null as null | AnimState,
  /** carrying something in both hands in front of her (a dish to the table): arms stay forward, even
   *  while she walks */
  carry: false,
  /** reset hook set by the controller */
  teleport: (_x: number, _y: number, _z: number, _facing: number) => {},
};

/** Camera yaw is shared so movement is camera-relative. */
export const cameraState = {
  yaw: 0,
  pitch: 0.3,
  distance: 5.4,
  /** when set, the camera swings round to look in at this point from behind Anet (the Candy Tower) */
  orbit: null as null | { x: number; z: number },
  /** when set, the camera stays inside this round room (the secret grotto) */
  room: null as null | { x: number; z: number; r: number; floor: number; ceil: number },
  /** indoors (Anet's house): look down from at least this pitch, from no further than dist */
  indoor: null as null | { pitch: number; dist: number },
};
