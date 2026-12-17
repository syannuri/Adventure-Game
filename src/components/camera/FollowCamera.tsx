/**
 * Third-person follow camera.
 *  - smooth follow with separate horizontal / vertical damping
 *  - orbit with mouse drag or touch drag, zoom with the mouse wheel / pinch
 *  - gentle auto-align behind Anett while running (only when the player isn't steering the camera)
 *  - camera collision against trees/rocks and terrain
 *  - cinematic shots: world intro fly-in, story "reveal" shots and the finale orbit
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { cameraState, player } from '../../systems/playerState';
import { cameraKeys, input } from '../../systems/input';
import { getWorldPhysics, segmentHitFraction } from '../../systems/physics';
import { useGame } from '../../systems/store';
import { angleDelta, clamp, damp, easeInOut, smoothstep } from '../../utils/math';

const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
/** how far the camera can tilt: a little below Anet (looking up at the sky) to straight overhead */
export const PITCH_MIN = -0.6;
export const PITCH_MAX = 1.48;
export const DIST_MIN = 2.2;
export const DIST_MAX = 24;
const tmpTarget = new THREE.Vector3();
const desired = new THREE.Vector3();
const lookPoint = new THREE.Vector3();
const cineLook = new THREE.Vector3();
const cinePos = new THREE.Vector3();

export function FollowCamera({ introCenter = new THREE.Vector3(0, 1, -2) }: { introCenter?: THREE.Vector3 }) {
  const { camera, gl } = useThree();
  const st = useRef({ init: false, snapped: false, frames: 0, idle: 0, groundY: 0, groundInit: false, recenter: 0, indoorK: 0, dist: 6, indUser: false, indKey: '', pitchNow: 0.3, distNow: 6, target: new THREE.Vector3(), look: new THREE.Vector3() });

  // ---- pointer orbit & zoom (attached to the canvas only, so UI buttons never rotate the camera)
  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const down = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (pointers.size === 2) {
        const pts = [...pointers.values()];
        p.x = e.clientX;
        p.y = e.clientY;
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinch) input.zoomDelta += (pinch - d) * 0.02;
        pinch = d;
        return;
      }
      input.lookDelta.x += e.clientX - p.x;
      input.lookDelta.y += e.clientY - p.y;
      input.lastLookTime = performance.now();
      p.x = e.clientX;
      p.y = e.clientY;
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      input.zoomDelta += Math.sign(e.deltaY) * 0.6;
      e.preventDefault();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.style.touchAction = 'none';
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, [gl]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const g = useGame.getState();
    const s = st.current;
    const world = getWorldPhysics();
    s.frames++;

    // ---- orbit input (Settings: camera turn speed slow / medium / fast, and auto-follow or fixed)
    const camSet = g.save.settings;
    const turn = camSet.camSpeed === 'slow' ? 0.55 : camSet.camSpeed === 'fast' ? 1.5 : 1;
    const autoCam = camSet.camMode !== 'fixed';
    if (!g.paused) {
      // held camera keys feel like a slow drag
      const ck = cameraKeys();
      if (ck.yaw || ck.pitch || ck.zoom) {
        input.lookDelta.x += ck.yaw * 420 * dt;
        input.lookDelta.y += ck.pitch * 300 * dt;
        input.zoomDelta += ck.zoom * 9 * dt;
        input.lastLookTime = performance.now();
      }
      if (input.zoomDelta) input.lastLookTime = performance.now();
      // the player steering the camera indoors takes over from the doll's-house view (no jump: start
      // from what is on screen)
      if (cameraState.indoor && !s.indUser && (input.lookDelta.x || input.lookDelta.y || input.zoomDelta)) {
        s.indUser = true;
        cameraState.pitch = s.pitchNow;
        cameraState.distance = s.distNow;
      }
      cameraState.yaw -= input.lookDelta.x * 0.0055 * turn;
      cameraState.pitch = clamp(cameraState.pitch + input.lookDelta.y * 0.0035 * turn, PITCH_MIN, PITCH_MAX);
      cameraState.distance = clamp(cameraState.distance + input.zoomDelta, DIST_MIN, DIST_MAX);
    }
    input.lookDelta.x = 0;
    input.lookDelta.y = 0;
    input.zoomDelta = 0;

    // gentle auto-follow at a 3/4 angle (slightly to the side) so Anet's face shows more often
    const sinceLook = performance.now() - input.lastLookTime;
    s.idle = player.speed < 0.15 && player.grounded ? s.idle + dt : 0;
    if (!autoCam) {
      // fixed camera: it never turns by itself
    } else if (cameraState.orbit && !g.dialogue) {
      // climbing round a tower: stay outside it, looking in past Anet
      // Only while she stands still on a pad, and only gently: moving is camera-relative, so a camera
      // that keeps swinging round mid-jump changes where "forward" is and makes her miss the pad
      // (and the view feels like it runs away). Small differences are left alone.
      const ox = player.position.x - cameraState.orbit.x;
      const oz = player.position.z - cameraState.orbit.z;
      if (Math.hypot(ox, oz) > 0.5 && sinceLook > 1200 && player.grounded) {
        const d = angleDelta(cameraState.yaw, Math.atan2(ox, oz));
        const over = Math.sign(d) * Math.max(0, Math.abs(d) - 0.45);
        if (over !== 0) cameraState.yaw += over * damp((player.speed < 0.5 ? 1.6 : 0.7) * turn, dt);
      }
    } else if (sinceLook > 1800 && player.speed > 1 && !g.dialogue && player.grounded) {
      // Ease in behind her only while she runs mostly *forward*. Moving is camera-relative, so
      // turning the camera while she walks sideways or backwards would change what "left" means
      // and send her (and the camera) running in circles.
      const fwd = input.move.y > 0.55 && Math.abs(input.move.x) < 0.45 * input.move.y;
      if (fwd) {
        const side = angleDelta(player.facing + Math.PI, cameraState.yaw) >= 0 ? 1 : -1;
        const threeQuarter = player.facing + Math.PI + 0.3 * side;
        const d = angleDelta(cameraState.yaw, threeQuarter);
        if (Math.abs(d) < 0.9) cameraState.yaw += d * damp(0.45 * turn * Math.min(1, player.speed / 4), dt);
      }
    }

    // C key / camera button: glide back behind her (and to a comfy height)
    if (input.recenter) {
      input.recenter = false;
      s.recenter = 0.6;
    }
    if (s.recenter > 0) {
      s.recenter -= dt;
      cameraState.yaw += angleDelta(cameraState.yaw, player.facing + Math.PI) * damp(8, dt);
      cameraState.pitch += (0.32 - cameraState.pitch) * damp(6, dt);
    }

    // ---- follow target
    tmpTarget.set(player.position.x, player.position.y + 1.05, player.position.z);
    if (!s.init) {
      s.target.copy(tmpTarget);
      s.dist = cameraState.distance;
      s.init = true;
    }
    s.target.x += (tmpTarget.x - s.target.x) * damp(12, dt);
    s.target.z += (tmpTarget.z - s.target.z) * damp(12, dt);
    // vertical dead-zone: a hop does not bob the camera; it only follows once she climbs well above
    // where she took off from, or drops below it
    if (player.grounded || !s.groundInit) {
      s.groundY = tmpTarget.y;
      s.groundInit = true;
    }
    const wantY = player.grounded ? tmpTarget.y : clamp(s.groundY, tmpTarget.y - 1.3, tmpTarget.y);
    s.target.y += (wantY - s.target.y) * damp(player.grounded ? 6 : 4, dt);

    // indoors the camera looks down from higher up and stays closer (the house opens like a doll's house)
    // (once the player turns or zooms the camera in there, their own view is kept until a new indoor
    // view is asked for, e.g. at the bathroom mirror)
    const ind = cameraState.indoor;
    const key = ind ? `${ind.pitch}|${ind.dist}` : '';
    if (key !== s.indKey) {
      s.indKey = key;
      s.indUser = false;
    }
    const auto = ind && !s.indUser;
    s.indoorK += ((auto ? 1 : 0) - s.indoorK) * damp(4, dt);
    const pitch = auto ? Math.max(cameraState.pitch, lerpN(cameraState.pitch, ind.pitch, s.indoorK)) : s.indUser ? cameraState.pitch : lerpN(cameraState.pitch, Math.max(cameraState.pitch, 0.62), s.indoorK);
    const cp = Math.cos(pitch);
    let dist = auto ? Math.min(cameraState.distance, lerpN(cameraState.distance, ind.dist, s.indoorK)) : cameraState.distance;
    s.pitchNow = pitch;
    s.distNow = dist;
    const ox = Math.sin(cameraState.yaw) * cp;
    const oz = Math.cos(cameraState.yaw) * cp;
    const oy = Math.sin(pitch);
    // collision with trees / rocks (the colliders are flat circles on the ground, so up high, on
    // the ferris wheel for one, there is nothing to bump into)
    const high = s.target.y - world.height(s.target.x, s.target.z) > 3;
    const frac = high || ind ? 1 : segmentHitFraction(s.target.x, s.target.z, s.target.x + ox * dist, s.target.z + oz * dist);
    // pull in fast when something is in the way, ease back out slowly (no popping past trees)
    const want = dist * frac;
    s.dist = want < s.dist ? s.dist + (want - s.dist) * damp(18, dt) : s.dist + (want - s.dist) * damp(2.5, dt);
    dist = s.dist;
    desired.set(s.target.x + ox * dist, s.target.y + oy * dist + 0.35, s.target.z + oz * dist);
    // inside a room (the secret grotto): stay within its walls and under its ceiling
    const room = cameraState.room;
    if (room) {
      const rx = desired.x - room.x;
      const rz = desired.z - room.z;
      const rd = Math.hypot(rx, rz);
      if (rd > room.r) {
        desired.x = room.x + (rx / rd) * room.r;
        desired.z = room.z + (rz / rd) * room.r;
      }
      desired.y = clamp(desired.y, room.floor + 0.6, room.ceil);
    }
    const gh = world.height(desired.x, desired.z) + 0.45;
    if (desired.y < gh) desired.y = gh;
    lookPoint.copy(s.target);
    if (pitch < 0.05) lookPoint.y += (0.05 - pitch) * 4.5;

    // ---- cinematics
    const c = g.cinematic;
    if (c && c.start < 0 && s.frames >= 2) c.start = performance.now(); // begin once the world is actually on screen
    if (c) {
      const t = c.start < 0 ? 0 : clamp((performance.now() - c.start) / c.duration, 0, 1);
      if (c.kind === 'intro') {
        const a = 0.9 - t * 1.1;
        cinePos.set(introCenter.x + Math.sin(a) * (26 - t * 8), 14 - t * 6, introCenter.z + Math.cos(a) * (26 - t * 8));
        cineLook.copy(introCenter);
        const w = 1 - easeInOut(smoothstep(0.55, 1, t));
        desired.lerp(cinePos, w);
        lookPoint.lerp(cineLook, w);
      } else if (c.kind === 'reveal' && c.focus) {
        cineLook.set(c.focus[0], c.focus[1], c.focus[2]);
        const dx = player.position.x - cineLook.x;
        const dz = player.position.z - cineLook.z;
        const dl = Math.hypot(dx, dz) || 1;
        cinePos.set(cineLook.x + (dx / dl) * 7.5 + (dz / dl) * 2.5, cineLook.y + 3.2, cineLook.z + (dz / dl) * 7.5 - (dx / dl) * 2.5);
        const w = smoothstep(0, 0.18, t) * (1 - smoothstep(0.82, 1, t));
        desired.lerp(cinePos, w);
        lookPoint.lerp(cineLook, w);
      } else if (c.kind === 'finale') {
        const a = player.facing + 0.35 + ((performance.now() - c.start) / 1000) * 0.32;
        cinePos.set(player.position.x + Math.sin(a) * 4.4, player.position.y + 1.7, player.position.z + Math.cos(a) * 4.4);
        cineLook.set(player.position.x, player.position.y + 0.85, player.position.z);
        const w = smoothstep(0, 0.25, t);
        desired.lerp(cinePos, w);
        lookPoint.lerp(cineLook, w);
      }
      if (t >= 1 && c.kind !== 'finale') g.endCinematic();
    }

    // the first frame (shader compilation) has been presented once we get here a second time
    if (s.frames === 2) g.setWorldReady();
    if (!s.snapped) {
      s.snapped = true;
      camera.position.copy(desired);
      s.look.copy(lookPoint);
    }
    camera.position.lerp(desired, c ? damp(5, dt) : damp(9, dt));
    s.look.lerp(lookPoint, damp(c ? 5 : 14, dt));
    camera.lookAt(s.look);
  });

  return null;
}
