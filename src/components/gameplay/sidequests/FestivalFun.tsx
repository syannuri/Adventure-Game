/**
 * Things to do at the Happy Valley festival (World 1):
 *  - ride the ferris wheel: Anet sits in a gondola for one full turn and sees the whole forest
 *  - ring toss at the yellow stall: an arrow swings over three bottles, press the action button when
 *    it is above one. Five rings; three ringers win a prize (acorns, once). Never a failure.
 *  - join the dance round the maypole with the forest friends
 * Each one places Anet with `player.ride` (no walking physics) and gives her back afterwards.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, type DialogueLine } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { registerInteractable, rideAction } from '../interaction/interactions';
import { PLAZA, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { ferris, gondolaPivot, STALLS, WHEEL } from '../../worlds/EnchantedForest/Festival';
import { jeepEvents } from '../vehicles/Jeep';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { tr } from '../../../i18n';
import { writeSave } from '../../../systems/save';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, clamp, damp } from '../../../utils/math';
import { patchSave } from '../../../systems/festivalStamps';

type Mode = 'none' | 'ferris' | 'ring' | 'dance';
interface Ring {
  state: 'hand' | 'fly' | 'on' | 'lying';
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  t: number;
}
export const fun = {
  mode: 'none' as Mode,
  // ferris wheel
  car: 0,
  startRot: 0,
  top: false,
  /** the camera's round trip at the top of the ferris wheel has started */
  panorama: false,
  // ring toss
  rings: [] as Ring[],
  thrown: 0,
  ringed: [] as number[],
  introShown: false,
  arrow: 0,
  // dance
  t0: 0,
  beat: 0,
  camDist: 0,
};

const RINGS = 5;
const BOTTLES = [-0.55, 0, 0.55];
const STALL = STALLS.find((s) => 'game' in s && s.game)!;
const SY = terrainHeight(STALL.x, STALL.z);
/** stall-local (x along the counter, z toward the front) -> world */
function stallPt(lx: number, lz: number) {
  const c = Math.cos(STALL.rot);
  const s = Math.sin(STALL.rot);
  return { x: STALL.x + lx * c + lz * s, z: STALL.z - lx * s + lz * c };
}
const STAND = stallPt(0, 2.0);
const COUNTER_Y = SY + 0.95;
const bottleAt = (i: number) => ({ ...stallPt(BOTTLES[i], 0.4), y: COUNTER_Y });
/** where you board the ferris wheel: in front of its platform */
const BOARD = { x: WHEEL.x + Math.sin(WHEEL.rotY) * 2.7, z: WHEEL.z + Math.cos(WHEEL.rotY) * 2.7 };

const driving = () => useGame.getState().level.jeep.driving;
const busy = () => fun.mode !== 'none' || driving();

function toast(title: string, text: string, icon: string) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), 2400);
}

/** HUD chip during the ring toss */
export function festivalFunStatus() {
  if (fun.mode !== 'ring') return null;
  return '🎯 ' + tr().fun.ringStatus(fun.ringed.length, RINGS - fun.thrown);
}

function release(x: number, z: number, facing: number) {
  fun.mode = 'none';
  rideAction.current = null;
  player.ride = null;
  player.teleport(x, terrainHeight(x, z), z, facing);
  if (fun.camDist) cameraState.distance = fun.camDist;
}

// ------------------------------------------------------------------ the three activities

function startFerris() {
  // board the gondola that is lowest right now
  let best = 0;
  let by = Infinity;
  for (let k = 0; k < WHEEL.cars; k++) {
    const p = gondolaPivot(k);
    if (p.y < by) {
      by = p.y;
      best = k;
    }
  }
  fun.mode = 'ferris';
  fun.car = best;
  fun.startRot = ferris.rot;
  fun.top = false;
  fun.panorama = false;
  fun.camDist = cameraState.distance;
  ferris.speed = 0.5;
  audio.sfx('magic');
}

function startRing() {
  fun.mode = 'ring';
  fun.rings = Array.from({ length: RINGS }, () => ({ state: 'hand', fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, t: 0 }));
  fun.thrown = 0;
  fun.ringed = [];
  fun.camDist = cameraState.distance;
  player.ride = { x: STAND.x, y: terrainHeight(STAND.x, STAND.z), z: STAND.z, facing: STALL.rot + Math.PI };
  rideAction.current = { label: () => tr().fun.throw, verb: 'take', onPress: throwRing };
  if (!fun.introShown) {
    fun.introShown = true;
    useGame.getState().openDialogue(tr().fun.ringIntro as DialogueLine[]);
  }
}

function throwRing() {
  if (fun.mode !== 'ring' || fun.thrown >= RINGS) return;
  if (fun.rings.some((r) => r.state === 'fly')) return;
  const r = fun.rings[fun.thrown++];
  // the hand: a little in front of Anet, shoulder height
  const f = STALL.rot + Math.PI;
  r.fx = STAND.x + Math.sin(f) * 0.3;
  r.fz = STAND.z + Math.cos(f) * 0.3;
  r.fy = terrainHeight(STAND.x, STAND.z) + 1.15;
  // where the arrow points: onto the nearest free bottle if close enough
  const ax = fun.arrow;
  let hit = -1;
  BOTTLES.forEach((bx, i) => {
    if (!fun.ringed.includes(i) && Math.abs(bx - ax) < 0.17 && hit < 0) hit = i;
  });
  if (hit >= 0) {
    const b = bottleAt(hit);
    r.tx = b.x;
    r.tz = b.z;
    r.ty = b.y + 0.07;
  } else {
    const p = stallPt(ax, 0.45 + (Math.random() - 0.5) * 0.2);
    r.tx = p.x;
    r.tz = p.z;
    r.ty = COUNTER_Y + 0.02;
  }
  r.state = 'fly';
  r.t = 0;
  (r as Ring & { hit?: number }).hit = hit;
  useGame.getState().playEmote('wave', 0.7);
  audio.sfx('whoosh', { volume: 0.6 });
}

function landed(r: Ring & { hit?: number }) {
  if (r.hit !== undefined && r.hit >= 0) {
    r.state = 'on';
    fun.ringed = [...fun.ringed, r.hit];
    audio.sfx('star', { pitch: 1 + fun.ringed.length * 0.08 });
    spawnBurst(r.tx, r.ty + 0.2, r.tz, '#ffd23f', 26, { speed: 2 });
    useGame.getState().playEmote('celebrate', 1.2);
  } else {
    r.state = 'lying';
    audio.sfx('pop', { pitch: 0.7 });
  }
  if (fun.thrown >= RINGS) window.setTimeout(endRing, 900);
}

function endRing() {
  if (fun.mode !== 'ring') return;
  const n = fun.ringed.length;
  const g = useGame.getState();
  const f = STALL.rot + Math.PI;
  release(STAND.x - Math.sin(f) * 0.4, STAND.z - Math.cos(f) * 0.4, f);
  if (n >= 3) {
    jeepEvents.cheer = performance.now();
    audio.sfx('cheer');
    audio.sfx('achievement');
    if (!g.save.ringChamp) {
      const save = { ...useGame.getState().save, ringChamp: true };
      writeSave(save);
      useGame.setState({ save });
      rewardAcorns(3);
      g.openDialogue([{ speaker: 'kiki', text: tr().fun.prize(n) }]);
    } else toast(tr().fun.champTitle, tr().fun.ringStatus(n, 0), '🎯');
  } else g.openDialogue([{ speaker: 'kiki', text: n > 0 ? tr().fun.good(n) : tr().fun.none }]);
}

function startDance(now: number) {
  fun.mode = 'dance';
  fun.t0 = now;
  fun.beat = 0;
  fun.camDist = cameraState.distance;
  audio.sfx('note');
}

// ------------------------------------------------------------------ component

export function FestivalFun() {
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const bottleRefs = useRef<(THREE.Group | null)[]>([]);
  const arrow = useRef<THREE.Group>(null!);
  const clockRef = useRef(0);
  const ringMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff5fa8', roughness: 0.4, emissive: '#ff5fa8', emissiveIntensity: 0.15 }), []);

  useEffect(() => {
    const offs = [
      registerInteractable({ id: 'fun-ferris', x: BOARD.x, z: BOARD.z, radius: 2.4, approach: 0.8, label: () => tr().fun.ferris, verb: 'touch', enabled: () => !busy(), onInteract: startFerris }),
      registerInteractable({ id: 'fun-ring', x: STAND.x, z: STAND.z, radius: 1.8, approach: 0.5, label: () => tr().fun.ring, verb: 'take', enabled: () => !busy(), onInteract: startRing }),
      registerInteractable({
        id: 'fun-dance',
        x: PLAZA.x,
        z: PLAZA.z,
        radius: 2.2,
        approach: 1.2,
        label: () => tr().fun.dance,
        verb: 'touch',
        enabled: () => !busy(),
        onInteract: () => startDance(clockRef.current),
      }),
    ];
    // test hook
    (window as unknown as { __anettFun: unknown }).__anettFun = { fun, ferris, startFerris, startRing, throwRing, startDance: () => startDance(clockRef.current), BOTTLES, BOARD, STAND };
    return () => {
      offs.forEach((f) => f());
      if (fun.mode !== 'none') {
        fun.mode = 'none';
        player.ride = null;
        rideAction.current = null;
      }
      ferris.speed = 0.22;
    };
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    clockRef.current = t;
    const g = useGame.getState();

    // ---------------------------------------------------------------- ferris wheel ride
    if (fun.mode === 'ferris') {
      const p = gondolaPivot(fun.car);
      player.ride = { x: p.x, y: p.y - 1.92, z: p.z, facing: WHEEL.rotY, pose: 'sit' };
      const turned = ferris.rot - fun.startRot;
      if (!fun.top && turned > Math.PI) {
        fun.top = true;
        audio.sfx('achievement');
        toast(tr().fun.ferrisTitle, tr().fun.ferrisText, '🎡');
      }
      // near the top the wheel slows down and the camera swings out over the open side of the
      // wheel and rises, so Anet sees the whole festival below; then it settles back for the
      // way down (it stays clear of the wheel's own plane, where the rims would block the view)
      const TOP_FROM = Math.PI * 0.55;
      const TOP_TO = Math.PI * 1.45;
      const atTop = turned > TOP_FROM && turned < TOP_TO;
      const k = clamp((turned - TOP_FROM) / (TOP_TO - TOP_FROM), 0, 1);
      if (!g.paused) {
        ferris.speed += ((atTop ? 0.2 : 0.5) - ferris.speed) * damp(1.5, dt);
        if (atTop) {
          const lift = Math.sin(k * Math.PI);
          const yaw = WHEEL.rotY + 0.7 + 1.7 * lift;
          cameraState.distance += (11 - 1.2 * lift - cameraState.distance) * damp(1.5, dt);
          cameraState.pitch += (0.18 + 0.4 * lift - cameraState.pitch) * damp(1.5, dt);
          cameraState.yaw += angleDelta(cameraState.yaw, yaw) * damp(2.5, dt);
          if (!fun.panorama) {
            fun.panorama = true;
            audio.sfx('magic', { pitch: 1.2 });
          }
        } else {
          cameraState.distance += (12 - cameraState.distance) * damp(1, dt);
          cameraState.pitch += (0.18 - cameraState.pitch) * damp(1, dt);
          cameraState.yaw += angleDelta(cameraState.yaw, WHEEL.rotY + 0.7) * damp(0.8, dt);
        }
      }
      if (turned >= Math.PI * 2) {
        ferris.speed = 0.22;
        if (!g.save.ferrisDone) patchSave({ ferrisDone: true });
        release(BOARD.x, BOARD.z, WHEEL.rotY);
        jeepEvents.cheer = performance.now() - 1500;
      }
    }

    // ---------------------------------------------------------------- dance round the maypole
    if (fun.mode === 'dance') {
      const a = Math.PI / 8 + t * 0.45;
      const x = PLAZA.x + Math.cos(a) * 3;
      const z = PLAZA.z + Math.sin(a) * 3;
      player.ride = { x, y: terrainHeight(x, z), z, facing: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI, pose: 'dance' };
      cameraState.distance += (9 - cameraState.distance) * damp(1, dt);
      cameraState.pitch += (0.55 - cameraState.pitch) * damp(1, dt);
      const el = t - fun.t0;
      if (el > fun.beat * 0.6) {
        fun.beat++;
        audio.sfx('note', { pitch: [1, 1.12, 1.26, 1.5][fun.beat % 4] });
      }
      if (el > 10) {
        if (!g.save.danceDone) patchSave({ danceDone: true });
        jeepEvents.cheer = performance.now();
        audio.sfx('cheer');
        toast(tr().fun.danceTitle, tr().fun.danceText, '💃');
        release(PLAZA.x + Math.cos(a) * 4.6, PLAZA.z + Math.sin(a) * 4.6, Math.atan2(PLAZA.x - x, PLAZA.z - z));
      }
    }

    // ---------------------------------------------------------------- ring toss
    const ringOn = fun.mode === 'ring';
    fun.arrow = Math.sin(t * 1.3) * 0.85;
    const flying = fun.rings.some((r) => r.state === 'fly');
    arrow.current.visible = ringOn && !flying && fun.thrown < RINGS && !g.dialogue;
    const ap = stallPt(fun.arrow, 0.4);
    arrow.current.position.set(ap.x, COUNTER_Y + 0.62 + Math.sin(t * 6) * 0.04, ap.z);
    arrow.current.rotation.y = t * 3;
    if (ringOn) {
      cameraState.distance += (4.6 - cameraState.distance) * damp(1.5, dt);
      cameraState.pitch += (0.32 - cameraState.pitch) * damp(1.5, dt);
      cameraState.yaw += angleDelta(cameraState.yaw, STALL.rot + 0.25) * damp(1.5, dt);
    }
    fun.rings.forEach((r, i) => {
      const m = ringRefs.current[i];
      if (!m) return;
      const inHand = r.state === 'hand' && ringOn && i === fun.thrown;
      m.visible = ringOn ? r.state !== 'hand' || inHand : r.state === 'on' || r.state === 'lying';
      if (inHand) {
        const f = STALL.rot + Math.PI;
        m.position.set(STAND.x + Math.sin(f) * 0.25 + Math.cos(f) * -0.2, terrainHeight(STAND.x, STAND.z) + 0.75, STAND.z + Math.cos(f) * 0.25 - Math.sin(f) * -0.2);
        m.rotation.set(Math.PI / 2, 0, 0);
      } else if (r.state === 'fly') {
        r.t += dt / 0.7;
        const k = Math.min(1, r.t);
        m.position.set(r.fx + (r.tx - r.fx) * k, r.fy + (r.ty - r.fy) * k + Math.sin(k * Math.PI) * 0.9, r.fz + (r.tz - r.fz) * k);
        m.rotation.set(Math.PI / 2 + Math.sin(k * Math.PI) * 0.4, 0, k * 8);
        if (k >= 1) landed(r);
      } else if (r.state === 'on' || r.state === 'lying') {
        m.position.set(r.tx, r.ty, r.tz);
        m.rotation.set(Math.PI / 2, 0, 0);
      }
    });
    bottleRefs.current.forEach((b, i) => {
      if (!b) return;
      const on = fun.ringed.includes(i);
      b.scale.setScalar(on ? 1 + Math.max(0, Math.sin(t * 6)) * 0.06 : 1);
    });
  });

  const bottleColors = ['#2fbf8f', '#4aa8ff', '#9b6bff'];
  return (
    <>
      {/* bottles on the ring-toss counter */}
      {BOTTLES.map((_, i) => {
        const b = bottleAt(i);
        return (
          <group key={i} position={[b.x, b.y, b.z]} ref={(g) => void (bottleRefs.current[i] = g)}>
            <mesh position={[0, 0.14, 0]} castShadow>
              <cylinderGeometry args={[0.075, 0.085, 0.28, 12]} />
              <meshStandardMaterial color={bottleColors[i]} roughness={0.15} transparent opacity={0.9} />
            </mesh>
            <mesh position={[0, 0.33, 0]}>
              <cylinderGeometry args={[0.03, 0.06, 0.12, 10]} />
              <meshStandardMaterial color={bottleColors[i]} roughness={0.15} />
            </mesh>
            <mesh position={[0, 0.4, 0]}>
              <sphereGeometry args={[0.035, 8, 6]} />
              <meshStandardMaterial color="#ffd23f" />
            </mesh>
          </group>
        );
      })}
      {/* the swinging arrow */}
      <group ref={arrow} visible={false}>
        <mesh rotation-x={Math.PI}>
          <coneGeometry args={[0.09, 0.2, 4]} />
          <meshStandardMaterial color="#ff5fa8" emissive="#ff5fa8" emissiveIntensity={0.8} />
        </mesh>
      </group>
      {/* rings */}
      {Array.from({ length: RINGS }, (_, i) => (
        <mesh key={i} ref={(m) => void (ringRefs.current[i] = m)} material={ringMat} visible={false} castShadow>
          <torusGeometry args={[0.12, 0.022, 8, 20]} />
        </mesh>
      ))}
    </>
  );
}
