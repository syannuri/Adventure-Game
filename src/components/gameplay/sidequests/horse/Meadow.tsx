/**
 * Padang Bunga Apel (the Apple Meadow), east of Kilau's stable.
 *
 * A glade full of flowers with butterflies, and four apple trees. Anet brings Kilau here on her lead
 * rope (from the care panel) and they pick apples together: Kilau walks up beside the tree,
 * stretches her neck right up into the branches and tugs, the tree shakes, the apples tumble down
 * and fly into Anet's basket, and Kilau gets the last one to munch. The trees grow new apples after
 * a while. Picking every tree gives a badge and a few acorns (once).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../../systems/store';
import { player } from '../../../../systems/playerState';
import { registerInteractable } from '../../interaction/interactions';
import { handsActive, heroHands } from '../../../../systems/heroHands';
import { APPLE_MEADOW, APPLE_TREES, terrainHeight } from '../../../worlds/EnchantedForest/layout';
import { audio } from '../../../audio/audioEngine';
import { spawnBurst } from '../../../effects/Bursts';
import { tr } from '../../../../i18n';
import { ACHIEVEMENTS } from '../../../../data/achievements';
import { writeSave } from '../../../../systems/save';
import { rewardAcorns } from '../../shop/KikiShopQuest';
import { care } from './KilauCare';
import { kilau } from './horseState';

const APPLES = 5;
/** seconds until a picked tree has apples again */
const REGROW = 90;
const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2800) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

/** where the apples hang on each tree (tree space) */
const HANG = Array.from({ length: APPLES }, (_, i) => {
  const a = (i / APPLES) * Math.PI * 2 + 0.4;
  return new THREE.Vector3(Math.cos(a) * 0.95, 2.05 + (i % 2) * 0.35, Math.sin(a) * 0.95);
});

/** the picking: which tree, how far along, and where everyone stands */
export const orchard = {
  tree: -1,
  t: 0,
  /** clock time each tree was emptied (it grows apples again REGROW seconds later) */
  picked: APPLE_TREES.map(() => -1e9),
  /** apples of the tree being picked: 0 hanging, 1 falling, 2 flying to the basket, 3 gone */
  stage: Array(APPLES).fill(0) as number[],
  anet: { x: 0, z: 0, facing: 0 },
  basket: 0,
  /** set by the scene clock */
  now: 0,
};
const ready = (i: number) => orchard.now - orchard.picked[i] > REGROW;

function startPicking(i: number) {
  if (orchard.tree >= 0 || !care.lead || kilau.riding || !ready(i)) return;
  const tr0 = APPLE_TREES[i];
  orchard.tree = i;
  orchard.t = 0;
  orchard.stage.fill(0);
  orchard.basket = 0;
  // Anet stands on the side she came from; Kilau beside her, both facing the tree
  let dx = player.position.x - tr0.x;
  let dz = player.position.z - tr0.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const ax = tr0.x + dx * 1.7;
  const az = tr0.z + dz * 1.7;
  orchard.anet = { x: ax, z: az, facing: Math.atan2(-dx, -dz) };
  const c = Math.cos(1.25);
  const s = Math.sin(1.25);
  const kx = tr0.x + (dx * c - dz * s) * 1.75;
  const kz = tr0.z + (dx * s + dz * c) * 1.75;
  care.leadTarget = { x: kx, z: kz, heading: Math.atan2(tr0.x - kx, tr0.z - kz) };
  audio.sfx('giggle', { volume: 0.6 });
}

function finishPicking() {
  const i = orchard.tree;
  orchard.tree = -1;
  orchard.picked[i] = orchard.now;
  care.leadTarget = null;
  care.reach = 0;
  player.ride = null;
  player.teleport(orchard.anet.x, terrainHeight(orchard.anet.x, orchard.anet.z), orchard.anet.z, orchard.anet.facing);
  const n = orchard.basket;
  const total = (g().save.apples ?? 0) + n;
  const s = { ...g().save, apples: total };
  writeSave(s);
  useGame.setState({ save: s });
  toast('🍎', tr().meadow.picked(n, total), '🦄');
  if (orchard.picked.every((_, k) => !ready(k))) {
    window.setTimeout(() => toast(tr().meadow.allTitle, tr().meadow.allText, '🧺', 3800), 1200);
    if (!g().save.achievements.includes('apple_harvest')) {
      window.setTimeout(() => {
        g().unlockAchievement('apple_harvest', ACHIEVEMENTS.apple_harvest.title, ACHIEVEMENTS.apple_harvest.icon);
        rewardAcorns(3);
      }, 1800);
    }
  }
}

/** the timeline of one picking (s): Kilau walks over, reaches up and tugs (apples fall), then munches */
const WALK = 1.4;
const TUG = 4.2;
const END = 5.8;

const _hand = new THREE.Vector3();
function basketPos(out: THREE.Vector3) {
  if (handsActive()) {
    heroHands.L!.getWorldPosition(out);
    heroHands.R!.getWorldPosition(_hand);
    return out.lerp(_hand, 0.5);
  }
  const f = player.facing;
  return out.set(player.position.x + Math.sin(f) * 0.3, player.position.y + 0.8, player.position.z + Math.cos(f) * 0.3);
}

function AppleTree({ i }: { i: number }) {
  const t0 = APPLE_TREES[i];
  const y = terrainHeight(t0.x, t0.z);
  const crown = useRef<THREE.Group>(null!);
  const apples = useRef<THREE.Mesh[]>([]);
  const fall = useMemo(() => HANG.map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), k: 0, from: new THREE.Vector3() })), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const trunk = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: 0.9 }), []);
  const leaves = useMemo(() => ['#4fae4a', '#5fc25a', '#47a044'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })), []);
  const red = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e8333a', roughness: 0.35, emissive: '#5a0000', emissiveIntensity: 0.15 }), []);
  const stalk = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5a3a20' }), []);
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 1 / 20);
    const mine = orchard.tree === i;
    const t = clock.elapsedTime;
    // the tree shakes while Kilau tugs at it
    const shaking = mine && orchard.t > WALK + 0.5 && orchard.t < TUG;
    crown.current.rotation.z = shaking ? Math.sin(t * 22) * 0.04 : 0;
    crown.current.rotation.x = shaking ? Math.cos(t * 19) * 0.03 : 0;
    const has = ready(i);
    apples.current.forEach((m, k) => {
      if (!m) return;
      if (!mine) {
        m.visible = has;
        m.position.copy(HANG[k]);
        // a ripe apple sways a little
        m.position.y += Math.sin(t * 1.3 + k) * 0.01;
        return;
      }
      const f = fall[k];
      const st = orchard.stage[k];
      if (st === 0) {
        m.visible = true;
        m.position.copy(HANG[k]);
        // one by one they let go while the tree shakes
        if (orchard.t > WALK + 0.8 + k * 0.45) {
          orchard.stage[k] = 1;
          f.p.copy(HANG[k]);
          f.v.set((Math.random() - 0.5) * 0.8, 0.6, (Math.random() - 0.5) * 0.8);
          audio.sfx('pop', { pitch: 1.4 + k * 0.08, volume: 0.4 });
        }
      } else if (st === 1) {
        f.v.y -= 9 * dt;
        f.p.addScaledVector(f.v, dt);
        m.position.copy(f.p);
        if (f.p.y < 1.25) {
          // bounce into a hop towards Anet's basket (the last one goes to Kilau)
          orchard.stage[k] = 2;
          f.k = 0;
          f.from.copy(f.p);
        }
      } else if (st === 2) {
        f.k = Math.min(1, f.k + dt * 2.2);
        const toKilau = k === APPLES - 1;
        if (toKilau) {
          tmp.set(kilau.x + Math.sin(kilau.heading) * 1.1, kilau.y + 1.15, kilau.z + Math.cos(kilau.heading) * 1.1);
        } else basketPos(tmp);
        // world -> this tree's space
        tmp.x -= t0.x;
        tmp.y -= y;
        tmp.z -= t0.z;
        m.position.lerpVectors(f.from, tmp, f.k);
        m.position.y += Math.sin(f.k * Math.PI) * 0.6;
        if (f.k >= 1) {
          orchard.stage[k] = 3;
          if (toKilau) {
            care.munchT = 1.8;
            care.happy = 3;
            audio.sfx('pop', { pitch: 0.7, volume: 0.5 });
          } else {
            orchard.basket++;
            audio.sfx('coin', { pitch: 1.2 + orchard.basket * 0.1, volume: 0.5 });
            spawnBurst(tmp.x + t0.x, tmp.y + y, tmp.z + t0.z, '#ff5a5a', 8, { speed: 1, up: 1, life: 0.6 });
          }
        }
      } else m.visible = false;
    });
  });
  return (
    <group position={[t0.x, y, t0.z]} name={`apple-tree-${i}`}>
      <mesh material={trunk} position={[0, 0.75, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.2, 1.5, 9]} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} material={trunk} position={[sx * 0.28, 1.55, 0.05]} rotation-z={-sx * 0.7} castShadow>
          <cylinderGeometry args={[0.06, 0.09, 0.8, 7]} />
        </mesh>
      ))}
      <group ref={crown}>
        {[
          [0, 2.45, 0, 1.05],
          [0.65, 2.25, 0.3, 0.75],
          [-0.6, 2.3, -0.2, 0.8],
          [0.15, 2.3, -0.65, 0.72],
          [-0.2, 2.2, 0.65, 0.72],
          [0.1, 2.95, 0.05, 0.7],
        ].map(([x, yy, z, r], k) => (
          <mesh key={k} material={leaves[k % 3]} position={[x, yy, z]} scale={r} castShadow>
            <sphereGeometry args={[1, 14, 10]} />
          </mesh>
        ))}
        {HANG.map((p, k) => (
          <mesh key={k} ref={(m) => void (m && (apples.current[k] = m))} material={red} position={p} scale={0.1}>
            <sphereGeometry args={[1, 12, 10]} />
            <mesh material={stalk} position={[0, 1.05, 0]} scale={[0.12, 0.45, 0.12]}>
              <cylinderGeometry args={[1, 1, 1, 5]} />
            </mesh>
          </mesh>
        ))}
      </group>
    </group>
  );
}

const FLOWERS = 760;
/** the carpet of flowers (instanced heads and stems), and butterflies drifting over it */
function Flowers() {
  const heads = useRef<THREE.InstancedMesh>(null!);
  const stems = useRef<THREE.InstancedMesh>(null!);
  const flies = useRef<THREE.Group[]>([]);
  useEffect(() => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const pal = ['#ff8fc8', '#ffe27a', '#ffffff', '#c9a7ff', '#ff6f6f', '#8fd6ff', '#ffb38a'];
    let n = 0;
    while (n < FLOWERS) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 0.95;
      const x = APPLE_MEADOW.x + Math.cos(a) * r * APPLE_MEADOW.rx;
      const z = APPLE_MEADOW.z + Math.sin(a) * r * APPLE_MEADOW.rz;
      if (APPLE_TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6)) continue;
      const y = terrainHeight(x, z);
      const h = 0.18 + rnd() * 0.22;
      const s = 0.05 + rnd() * 0.05;
      m.compose(new THREE.Vector3(x, y + h, z), q, new THREE.Vector3(s, s * 0.7, s));
      heads.current.setMatrixAt(n, m);
      heads.current.setColorAt(n, c.set(pal[Math.floor(rnd() * pal.length)]));
      m.compose(new THREE.Vector3(x, y + h / 2, z), q, new THREE.Vector3(0.012, h, 0.012));
      stems.current.setMatrixAt(n, m);
      n++;
    }
    heads.current.instanceMatrix.needsUpdate = true;
    if (heads.current.instanceColor) heads.current.instanceColor.needsUpdate = true;
    stems.current.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flies.current.forEach((b, i) => {
      if (!b) return;
      const a = t * (0.25 + i * 0.04) + i * 1.7;
      const x = APPLE_MEADOW.x + Math.cos(a) * (4 + i * 1.2) * 0.8;
      const z = APPLE_MEADOW.z + Math.sin(a * 1.3) * (3 + i * 0.6) * 0.8;
      b.position.set(x, terrainHeight(x, z) + 0.8 + Math.sin(t * 2 + i) * 0.3, z);
      b.rotation.y = -a;
      const flap = Math.sin(t * 16 + i) * 0.9;
      (b.children[0] as THREE.Object3D).rotation.z = flap;
      (b.children[1] as THREE.Object3D).rotation.z = -flap;
    });
  });
  const wing = ['#ffb3e1', '#ffe27a', '#9fd8ff', '#c9a7ff', '#ffffff', '#ffb38a'];
  return (
    <>
      <instancedMesh ref={heads} args={[undefined, undefined, FLOWERS]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={stems} args={[undefined, undefined, FLOWERS]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 4]} />
        <meshStandardMaterial color="#4f9e45" roughness={0.8} />
      </instancedMesh>
      {wing.map((c, i) => (
        <group key={i} ref={(b) => void (b && (flies.current[i] = b))}>
          {[1, -1].map((sx) => (
            <group key={sx}>
              <mesh position={[sx * 0.07, 0, 0]} rotation-x={-Math.PI / 2}>
                <circleGeometry args={[0.07, 10]} />
                <meshStandardMaterial color={c} side={THREE.DoubleSide} emissive={c} emissiveIntensity={0.25} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </>
  );
}

/** a basket in Anet's hands while they pick */
function Basket() {
  const ref = useRef<THREE.Group>(null!);
  const fruit = useRef<THREE.Mesh[]>([]);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const on = orchard.tree >= 0 && orchard.t > WALK * 0.6;
    ref.current.visible = on;
    if (!on) return;
    basketPos(v);
    ref.current.position.copy(v);
    ref.current.position.y -= 0.06;
    ref.current.rotation.y = player.facing;
    fruit.current.forEach((m, k) => m && (m.visible = k < orchard.basket));
  });
  return (
    <group ref={ref} visible={false}>
      <mesh position={[0, 0, 0.12]}>
        <cylinderGeometry args={[0.15, 0.11, 0.13, 14, 1, true]} />
        <meshStandardMaterial color="#c98a4a" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.1, 0.12]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.13, 0.012, 6, 16, Math.PI]} />
        <meshStandardMaterial color="#a8703f" />
      </mesh>
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} ref={(m) => void (m && (fruit.current[k] = m))} position={[Math.cos(k * 1.6) * 0.06, 0.06, 0.12 + Math.sin(k * 1.6) * 0.06]} scale={0.055}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshStandardMaterial color="#e8333a" roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

export function Meadow() {
  useEffect(() => {
    const offs = APPLE_TREES.map((t0, i) =>
      registerInteractable({
        id: `apple-tree-${i}`,
        x: t0.x,
        z: t0.z,
        radius: 3.0,
        approach: 2.0,
        label: () => tr().meadow.pick,
        verb: 'take',
        enabled: () => care.lead && !kilau.riding && orchard.tree < 0 && ready(i),
        onInteract: () => startPicking(i),
      }),
    );
    (window as unknown as { __anettOrchard: unknown }).__anettOrchard = { orchard, startPicking, APPLE_TREES };
    return () => {
      offs.forEach((o) => o());
      if (orchard.tree >= 0) {
        orchard.tree = -1;
        player.ride = null;
      }
    };
  }, []);
  useFrame(({ clock }, raw) => {
    orchard.now = clock.elapsedTime;
    if (orchard.tree < 0) return;
    const gs = g();
    if (gs.paused || gs.dialogue || gs.screen !== 'playing') return;
    const dt = Math.min(raw, 1 / 20);
    orchard.t += dt;
    const k = orchard.t;
    // Kilau stretches up into the branches and tugs
    care.reach = k < WALK ? 0 : k < TUG ? Math.min(1, (k - WALK) * 2) : Math.max(0, 1 - (k - TUG) * 2.5);
    if (k > WALK && k - dt <= WALK) {
      care.neigh = 0.6;
      audio.sfx('neigh', { pitch: 1.2, volume: 0.7 });
    }
    // Anet waits under the tree with her basket, arms up to catch
    const a = orchard.anet;
    player.ride = { x: a.x, y: terrainHeight(a.x, a.z), z: a.z, facing: a.facing, pose: k > WALK && k < TUG + 0.6 ? 'collect' : 'idle' };
    if (k >= END) finishPicking();
  });
  return (
    <group name="apple-meadow">
      <Flowers />
      {APPLE_TREES.map((_, i) => (
        <AppleTree key={i} i={i} />
      ))}
      <Basket />
    </group>
  );
}
