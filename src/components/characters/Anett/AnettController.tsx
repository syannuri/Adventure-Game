/**
 * Player controller: camera-relative movement, acceleration, jumping with coyote time and
 * jump buffering, gravity, ground / platform detection, landing detection, collisions,
 * auto-approach for interactions, emotes and the animation state machine hookup.
 */
import { Crown } from '../Crown/Crown';
import { champion } from '../../../systems/raceHud';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AnettModel, type AnettRig } from './AnettModel';
import { AnettAnimator } from './AnettAnimator';
import type { AnimState } from './AnettAnimations';
import { input, joystickSpeed } from '../../../systems/input';
import { cameraState, player } from '../../../systems/playerState';
import { bounceAt, bounceEvent, groundHeightAt, resolveCollisions, surfaceAt } from '../../../systems/physics';
import { useGame } from '../../../systems/store';
import { angleDelta, damp } from '../../../utils/math';
import { audio } from '../../audio/audioEngine';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { Wand } from '../../gameplay/collectibles/Wand';
import { spawnDust } from '../../effects/Bursts';
import { contactShadowTexture } from '../../effects/textures';
import { type BodyMotion } from '../bodyMotion';
import { HERO_DIMS, HeroBody } from '../HeroBody';
import { localEmote, playerLook, useNet, type Look } from '../../../systems/net/session';

/** the player's own body as Greg, fed from the controller's state (act/phase/crouch/land are set each frame) */
const ownMotion: BodyMotion = { sp: 0, air: false, vy: 0, pose: null, emote: localEmote };
const readOwnMotion = () => {
  ownMotion.sp = player.speed;
  ownMotion.air = !player.grounded;
  ownMotion.vy = player.velocity.y;
  ownMotion.pose = player.ride ? (player.ride.pose ?? 'sit') : null;
  return ownMotion;
};

/** who the player is right now (for the footstep and jump sounds) */
export const heroLook = { current: 'anet' as Look };
/** each hero sounds like itself: Anet's light steps, Greg's squishy bounces */
const HERO_SFX = {
  kusut: { step: 'stepKusut', jump: 'jumpKusut', land: 'landKusut' },
} as const;

const WALK_SPEED = 3.3;
const RUN_SPEED = 6.4;
const JUMP_VELOCITY = 8.3;
const GRAVITY = 24;
const RADIUS = 0.3;

export interface AnettControllerProps {
  spawn: { x: number; z: number; facing: number };
  /** Called every frame after movement – worlds use it for proximity checks. */
  onAfterMove?: (dt: number) => void;
}

export function AnettController({ spawn, onAfterMove }: AnettControllerProps) {
  const group = useRef<THREE.Group>(null!);
  const blob = useRef<THREE.Mesh>(null!);
  const landing = useRef<THREE.Group>(null!);
  const blobTex = useMemo(() => contactShadowTexture(), []);
  const rig = useRef<AnettRig>(null);
  const animator = useMemo(() => new AnettAnimator(), []);
  const hasWand = useGame((s) => s.level.hasWand);
  // the player can play as Greg instead of Anet (chosen on the main menu; online rooms default to it)
  const online = useNet((s) => s.status === 'online');
  const look = useGame((s) => playerLook(s.save.mpChar, online));
  const asMonster = look !== 'anet';
  heroLook.current = look;
  const st = useRef({
    vy: 0,
    grounded: true,
    coyote: 0,
    jumpBuffer: 0,
    /** anticipation: a short crouch before the feet leave the ground */
    crouchT: 0,
    crouchLen: 0.1,
    airTime: 0,
    land: 0,
    idleTime: 0,
    action: null as null | { name: AnimState; time: number; duration: number },
    overlay: 0,
    overlayTime: 0,
    lastStep: 0,
    hv: new THREE.Vector2(),
  });

  // teleport / spawn
  useEffect(() => {
    player.teleport = (x, y, z, facing) => {
      player.position.set(x, y, z);
      player.velocity.set(0, 0, 0);
      player.facing = facing;
      st.current.vy = 0;
      st.current.hv.set(0, 0);
      if (group.current) {
        group.current.position.set(x, y, z);
        group.current.rotation.y = facing;
      }
    };
    const y = groundHeightAt(spawn.x, spawn.z, 100);
    player.teleport(spawn.x, y, spawn.z, spawn.facing);
    player.autoTarget = null;
    player.lookAt = null;
    // fresh camera behind Anett for every new run
    cameraState.yaw = spawn.facing + Math.PI;
    cameraState.pitch = 0.3;
    cameraState.distance = 5.4;
  }, [spawn.x, spawn.z, spawn.facing]);

  // emotes requested through the store
  useEffect(
    () =>
      useGame.subscribe((s, prev) => {
        if (s.emote && s.emote !== prev.emote) {
          if (s.emote.name === 'collect') {
            st.current.overlayTime = 0.9;
          } else {
            st.current.action = { name: s.emote.name, time: 0, duration: s.emote.duration };
          }
        }
      }),
    [],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const g = useGame.getState();
    if (g.paused) return;
    const s = st.current;
    const pos = player.position;
    const locked = !!g.dialogue || (!!g.cinematic && g.cinematic.kind !== 'finale') || g.screen !== 'playing';
    const finale = g.cinematic?.kind === 'finale' || g.screen === 'complete';

    // ------------------------------------------------ riding (leaf race): placed by the ride, no physics
    if (player.ride) {
      const r = player.ride;
      pos.set(r.x, r.y, r.z);
      player.facing = r.facing;
      s.vy = 0;
      s.hv.set(0, 0);
      s.grounded = true;
      s.airTime = 0;
      player.autoTarget = null;
      if (input.jumpPressed && !locked) player.rideJump = true;
      input.jumpPressed = false;
      input.emote = null;
      let ra: AnimState | null = s.action ? s.action.name : null;
      if (s.action) {
        s.action.time += dt;
        if (s.action.time > s.action.duration) s.action = null;
      }
      if (g.dialogue && g.dialogue.lines[g.dialogue.index]?.speaker === 'anett') ra = 'talk';
      // the ride can ask for its own pose (climbing a ladder), driven by its own step phase
      if (r.pose) ra = r.pose;
      if (r.phase !== undefined) animator.phase = r.phase;
      animator.update(rig.current, dt, { speed: 0, airborne: false, vy: 0, land: 0, action: ra, overlay: 0, idleTime: 0 });
      ownMotion.act = ra;
      ownMotion.phase = animator.phase;
      ownMotion.crouch = 0;
      ownMotion.land = 0;
      player.velocity.set(0, 0, 0);
      player.grounded = true;
      player.speed = 0;
      group.current.position.copy(pos);
      group.current.rotation.order = 'YXZ';
      group.current.rotation.y = player.facing;
      // lying down (asleep in bed): the whole body tips over onto its back
      group.current.rotation.x = r.tilt ?? 0;
      blob.current.position.y = 0.02;
      blob.current.scale.setScalar(r.tilt ? 0.001 : 0.8);
      landing.current.visible = false;
      onAfterMove?.(dt);
      return;
    }

    // ------------------------------------------------ desired horizontal velocity
    const yaw = cameraState.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    let dx = 0;
    let dz = 0;
    let speedWanted = 0;
    const mlen = Math.hypot(input.move.x, input.move.y);
    if (!locked && !finale && mlen > 0.05) {
      dx = rx * input.move.x + fx * input.move.y;
      dz = rz * input.move.x + fz * input.move.y;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      if (input.analog && !input.runToggle) {
        // touch joystick: push a little = slow walk, further = walk, far = run (smooth blend)
        const f = joystickSpeed(Math.min(1, mlen));
        speedWanted = f <= 1 ? WALK_SPEED * f : WALK_SPEED + (RUN_SPEED - WALK_SPEED) * (f - 1);
      } else {
        speedWanted = (input.run ? RUN_SPEED : WALK_SPEED) * Math.min(1, mlen);
      }
      player.autoTarget = null;
      s.idleTime = 0;
      if (s.action) s.action = null; // moving cancels emotes
    } else if (player.autoTarget && !finale) {
      const at = player.autoTarget;
      const ddx = at.x - pos.x;
      const ddz = at.z - pos.z;
      const d = Math.hypot(ddx, ddz);
      if (d <= at.stopDist) {
        player.autoTarget = null;
        at.onArrive();
      } else {
        dx = ddx / d;
        dz = ddz / d;
        speedWanted = WALK_SPEED * Math.min(1, d);
      }
    }
    const tvx = dx * speedWanted;
    const tvz = dz * speedWanted;
    const accel = speedWanted > 0 ? 14 : 18;
    const k = damp(s.grounded ? accel : accel * 0.35, dt);
    s.hv.x += (tvx - s.hv.x) * k;
    s.hv.y += (tvz - s.hv.y) * k;

    // ------------------------------------------------ jumping
    if (input.jumpPressed && !locked && !finale) s.jumpBuffer = 0.15;
    input.jumpPressed = false; // one press = one jump (the short buffer still forgives early presses)
    s.jumpBuffer -= dt;
    s.coyote -= dt;
    const launch = () => {
      s.vy = JUMP_VELOCITY;
      s.grounded = false;
      s.coyote = 0;
      s.jumpBuffer = 0;
      s.crouchT = 0;
      s.action = null;
      audio.sfx(heroLook.current === 'anet' ? 'jump' : HERO_SFX[heroLook.current].jump, { pitch: 0.95 + Math.random() * 0.1 });
    };
    if (s.crouchT > 0) {
      // the knees are bending: push off when the crouch is done (or right away if she steps off an edge)
      s.crouchT -= dt;
      if (s.crouchT <= 0 || !s.grounded) launch();
    } else if (s.jumpBuffer > 0 && s.grounded) {
      // a real jump starts with a quick crouch: shorter when running so she keeps her speed
      s.crouchLen = Math.hypot(s.hv.x, s.hv.y) > 3 ? 0.06 : 0.1;
      s.crouchT = s.crouchLen;
      s.jumpBuffer = 0;
      s.action = null;
    } else if (s.jumpBuffer > 0 && s.coyote > 0) launch();

    // knocked by something: a little hop backwards
    if (player.knock) {
      s.hv.x = player.knock.vx;
      s.hv.y = player.knock.vz;
      s.vy = player.knock.vy;
      s.grounded = false;
      s.crouchT = 0;
      player.knock = null;
    }

    // ------------------------------------------------ integrate
    s.vy -= GRAVITY * dt;
    pos.x += s.hv.x * dt;
    pos.z += s.hv.y * dt;
    pos.y += s.vy * dt;
    resolveCollisions(pos, RADIUS);

    const ground = groundHeightAt(pos.x, pos.z, pos.y);
    if (pos.y <= ground) {
      if (!s.grounded && s.airTime > 0.18) {
        s.land = Math.min(1, 0.35 + -s.vy * 0.06);
        audio.sfx(heroLook.current === 'anet' ? 'land' : HERO_SFX[heroLook.current].land, { volume: Math.min(1.2, 0.35 + -s.vy / 12), pitch: surfaceAt(pos.x, pos.z, pos.y + 0.01) === 'wood' ? 1.4 : 1 });
        if (surfaceAt(pos.x, pos.z, pos.y + 0.01) === 'wood') audio.sfx('stepWood', { volume: 0.9 });
        spawnDust(pos.x, pos.y, pos.z, 10, Math.min(1.6, -s.vy / 8));
      }
      pos.y = ground;
      s.vy = 0;
      s.grounded = true;
      // spring mushroom: boing!
      const spring = bounceAt(pos.x, pos.z, pos.y);
      if (spring && !locked) {
        s.vy = spring;
        s.grounded = false;
        s.airTime = 0.2;
        bounceEvent.t = performance.now();
        bounceEvent.x = pos.x;
        bounceEvent.z = pos.z;
        audio.sfx('jump', { pitch: 0.7, volume: 1.2 });
      }
    } else if (s.grounded && s.vy <= 0 && pos.y - ground < 0.32) {
      pos.y = ground; // stick to slopes / small steps down
      s.vy = 0;
    } else {
      if (s.grounded) s.coyote = 0.12;
      s.grounded = false;
    }
    if (s.grounded) s.airTime = 0;
    else s.airTime += dt;
    if (pos.y < -8) player.teleport(spawn.x, groundHeightAt(spawn.x, spawn.z, 100), spawn.z, spawn.facing);
    s.land = Math.max(0, s.land - dt * 3.2);

    // ------------------------------------------------ facing
    const hs = Math.hypot(s.hv.x, s.hv.y);
    if (hs > 0.25) {
      const want = Math.atan2(s.hv.x, s.hv.y);
      player.facing += angleDelta(player.facing, want) * damp(11, dt);
    } else if (player.lookAt) {
      const want = Math.atan2(player.lookAt.x - pos.x, player.lookAt.z - pos.z);
      player.facing += angleDelta(player.facing, want) * damp(7, dt);
    }

    // ------------------------------------------------ emotes from keyboard / touch
    if (input.emote && !locked && !finale && s.grounded) {
      g.playEmote(input.emote, input.emote === 'dance' ? 4.5 : 2.0);
      if (input.emote === 'dance') g.unlockAchievement('dancer', ACHIEVEMENTS.dancer.title, ACHIEVEMENTS.dancer.icon);
    }
    input.emote = null; // one press = one wave / dance

    // ------------------------------------------------ choose animation state
    let action: AnimState | null = null;
    if (s.action) {
      s.action.time += dt;
      if (s.action.time > s.action.duration) s.action = null;
      else action = s.action.name;
    }
    if (finale) action = 'celebrate';
    else if (g.dialogue && g.dialogue.lines[g.dialogue.index]?.speaker === 'anett') action = 'talk';
    if (!action && player.hold && s.grounded && hs < 0.6) action = player.hold;
    if (s.grounded && hs < 0.2 && !action && !player.autoTarget) s.idleTime += dt;
    s.overlayTime = Math.max(0, s.overlayTime - dt);
    const overlay = Math.min(1, s.overlayTime / 0.25) * Math.min(1, (0.9 - s.overlayTime) / 0.12 + 0.2);

    const prevPhase = animator.phase;
    animator.update(rig.current, dt, {
      speed: s.grounded ? hs : hs * 0.3,
      airborne: !s.grounded && s.airTime > 0.06,
      vy: s.vy,
      land: s.land,
      action,
      overlay: Math.max(0, overlay),
      idleTime: s.idleTime,
      crouch: s.crouchT > 0 ? Math.min(1, (s.crouchLen - s.crouchT) / (s.crouchLen * 0.45) + 0.35) : 0,
      airSpeed: s.grounded ? 0 : hs,
      carry: player.carry,
    });
    ownMotion.act = action ?? (s.overlayTime > 0 ? 'collect' : null);
    ownMotion.phase = animator.phase;
    ownMotion.crouch = s.crouchT > 0 ? Math.min(1, (s.crouchLen - s.crouchT) / (s.crouchLen * 0.45) + 0.35) : 0;
    ownMotion.land = s.land;

    // footsteps on each foot plant
    if (s.grounded && hs > 0.6) {
      const a = Math.floor(prevPhase / Math.PI);
      const b = Math.floor(animator.phase / Math.PI);
      if (a !== b) {
        const surf = surfaceAt(pos.x, pos.z, pos.y);
        const running = hs > 4.5;
        // alternate feet sound slightly different; running is quicker, louder and crunchier
        const hero = heroLook.current;
        const pitch = (b % 2 ? 1.04 : 0.96) * (running ? 1.08 : 1) * (0.97 + Math.random() * 0.06);
        // the ground still answers (grass / gravel / wood), softer under Greg's own step
        audio.sfx(surf === 'wood' ? 'stepWood' : surf === 'dirt' ? 'stepDirt' : 'stepGrass', { volume: (running ? 1.15 : 0.8) * (hero === 'anet' ? 1 : 0.45), pitch });
        if (hero !== 'anet') audio.sfx(HERO_SFX[hero].step, { volume: running ? 1.1 : 0.85, pitch });
        if (hs > 4.5) spawnDust(pos.x, pos.y, pos.z, 3, 0.7); // little puffs when running
      }
    }

    // ------------------------------------------------ write transforms
    player.velocity.set(s.hv.x, s.vy, s.hv.y);
    player.grounded = s.grounded;
    player.speed = hs;
    group.current.position.copy(pos);
    group.current.rotation.y = player.facing;
    group.current.rotation.x = 0;
    // contact shadow stays on the ground under her feet, shrinking and fading as she jumps up
    const gy = groundHeightAt(pos.x, pos.z, pos.y + 0.05);
    const air = Math.max(0, pos.y - gy);
    blob.current.position.y = gy - pos.y + 0.03;
    blob.current.scale.setScalar(Math.max(0.45, 1 - air * 0.35));
    (blob.current.material as THREE.MeshBasicMaterial).opacity = 0.32 * Math.max(0.15, 1 - air * 0.6);

    // landing marker: a soft ring where she will come down (follows her jump arc), so hopping from
    // pad to pad is easier to aim
    const lm = landing.current;
    lm.visible = false;
    if (!s.grounded && !player.ride && air > 0.45) {
      let lx = pos.x;
      let lz = pos.z;
      let ly = gy;
      for (let k = 0; k < 2; k++) {
        const drop = Math.max(0, pos.y - ly);
        const tl = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * GRAVITY * drop))) / GRAVITY;
        lx = pos.x + s.hv.x * tl;
        lz = pos.z + s.hv.y * tl;
        ly = groundHeightAt(lx, lz, pos.y + 0.05);
      }
      if (ly < pos.y - 0.2) {
        lm.visible = true;
        lm.position.set(lx, ly + 0.04, lz);
        const k = Math.min(1, (air - 0.45) * 2.5);
        lm.scale.setScalar(0.75 + 0.15 * Math.sin(performance.now() * 0.012));
        lm.children.forEach((c) => (((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.9 * k));
      }
    }

    onAfterMove?.(dt);
  });

  return (
    <>
      {/* landing marker, in world space (outside her rotating group) */}
      <group ref={landing} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <ringGeometry args={[0.4, 0.55, 32]} />
          <meshBasicMaterial color="#fff6c8" transparent opacity={0} depthWrite={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} renderOrder={2}>
          <circleGeometry args={[0.12, 16]} />
          <meshBasicMaterial color="#ffd23f" transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <group ref={group}>
        <group visible={!asMonster}>
          <AnettModel
            ref={rig}
            ownHands
            rightHandItem={
              hasWand ? (
                <group rotation={[Math.PI * 0.55, 0, 0]} position={[0, -0.02, 0.02]} scale={0.6}>
                  <Wand />
                </group>
              ) : null
            }
          />
        </group>
        {look !== 'anet' && <HeroBody look={look} motion={readOwnMotion} />}
        <Crown show={() => champion.crown} height={HERO_DIMS[look].crown} seated={() => !!player.ride} seatDrop={HERO_DIMS[look].seatDrop} />
        {/* small soft contact shadow under the feet (the sun casts the real shadow) */}
        <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} renderOrder={-1}>
          <planeGeometry args={[0.62, 0.5]} />
          <meshBasicMaterial map={blobTex} color="#2a1a30" transparent opacity={0.32} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}
