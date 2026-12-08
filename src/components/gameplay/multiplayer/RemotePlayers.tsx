/**
 * Friends in online play: each friend is the cute leafy monster (a Krea model) with an animal name
 * badge over its head. The model has no skeleton, so it is brought to life by squash, bob, sway and
 * hops (walking, jumping, emotes, sitting in the jeep). Her movement is smoothed from the samples the network delivers, a little
 * in the past so there are always two samples to blend between.
 */
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { animalInfo, emoteInfo, friendName, localEmote, remotes, useNet, worldKey, type Friend, type Sample } from '../../../systems/net/session';
import { player } from '../../../systems/playerState';
import { useT } from '../../../i18n/useT';
import { angleDelta, clamp, damp, lerp, smoothstep } from '../../../utils/math';
import { contactShadowTexture } from '../../effects/textures';
import { audio } from '../../audio/audioEngine';

/** how far in the past friends are shown (ms): smooth even when packets arrive unevenly */
const DELAY = 160;
const EMOTE_SECS = 2.6;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** white pill with a coloured rim: "🐰 Kelinci" */
function nameTagTexture(emoji: string, name: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.font = '800 40px Baloo 2, Nunito, system-ui, sans-serif';
  const w = Math.min(300, 96 + ctx.measureText(name).width);
  const x = (320 - w) / 2;
  ctx.shadowColor = 'rgba(40,20,60,0.35)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, x, 12, w, 70, 35);
  ctx.fillStyle = '#fffdf7';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 6;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.font = '42px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, x + 16, 50);
  ctx.font = '800 40px Baloo 2, Nunito, system-ui, sans-serif';
  ctx.fillStyle = '#4a3560';
  ctx.fillText(name, x + 76, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const bubbleCache = new Map<string, THREE.CanvasTexture>();
/** round speech bubble with a big emoji */
function bubbleTexture(icon: string) {
  const hit = bubbleCache.get(icon);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 176;
  const ctx = c.getContext('2d')!;
  ctx.shadowColor = 'rgba(40,20,60,0.3)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.arc(80, 78, 66, 0, Math.PI * 2);
  ctx.moveTo(62, 136);
  ctx.lineTo(80, 168);
  ctx.lineTo(98, 136);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.font = '76px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, 80, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  bubbleCache.set(icon, tex);
  return tex;
}

/** the emoji bubble popping over an Anet's head */
function EmoteBubble({ source, height }: { source: () => { e: string | null; at: number } | null; height: number }) {
  const sprite = useRef<THREE.Sprite>(null!);
  const mat = useMemo(() => new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }), []);
  const shown = useRef<string | null>(null);
  useFrame(() => {
    const s = source();
    const age = s && s.e ? (performance.now() - s.at) / 1000 : 99;
    const on = age < EMOTE_SECS;
    sprite.current.visible = on;
    if (!on || !s?.e) return;
    const key = s.e + s.at;
    if (shown.current !== key) {
      shown.current = key;
      mat.map = bubbleTexture(emoteInfo(s.e).icon);
      mat.needsUpdate = true;
    }
    // pop in with a little overshoot, bob, then shrink away
    const pop = age < 0.25 ? Math.sin((age / 0.25) * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) : 1;
    const out = age > EMOTE_SECS - 0.3 ? (EMOTE_SECS - age) / 0.3 : 1;
    const k = Math.max(0.01, pop * out) * 0.7;
    sprite.current.scale.set(k, k * 1.1, 1);
    sprite.current.position.y = height + Math.sin(age * 5) * 0.03;
  });
  return <sprite ref={sprite} material={mat} renderOrder={20} visible={false} />;
}

/** a toy version of the festival jeep under a friend who is driving */
function FriendJeep({ paint, jeepRef }: { paint: string; jeepRef: React.RefObject<THREE.Group> }) {
  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: paint, roughness: 0.5 }),
      dark: new THREE.MeshStandardMaterial({ color: '#3b3346', roughness: 0.8 }),
      trim: new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.6 }),
      seat: new THREE.MeshStandardMaterial({ color: '#8a5a3c', roughness: 0.8 }),
    }),
    [paint],
  );
  const wheels: [number, number][] = [
    [0.78, 1.0],
    [-0.78, 1.0],
    [0.78, -1.0],
    [-0.78, -1.0],
  ];
  return (
    <group ref={jeepRef} visible={false} name="friend-jeep">
      <mesh material={mats.body} position={[0, 0.62, -0.15]} castShadow>
        <boxGeometry args={[1.5, 0.42, 1.9]} />
      </mesh>
      <mesh material={mats.body} position={[0, 0.55, 0.95]} castShadow>
        <boxGeometry args={[1.42, 0.32, 0.7]} />
      </mesh>
      <mesh material={mats.trim} position={[0, 0.5, 1.31]}>
        <boxGeometry args={[1.2, 0.16, 0.04]} />
      </mesh>
      <mesh material={mats.seat} position={[-0.36, 0.86, -0.25]}>
        <boxGeometry args={[0.5, 0.1, 0.5]} />
      </mesh>
      <mesh material={mats.seat} position={[0.36, 0.86, -0.25]}>
        <boxGeometry args={[0.5, 0.1, 0.5]} />
      </mesh>
      <mesh material={mats.dark} position={[0, 1.15, 0.5]} rotation={[0.35, 0, 0]}>
        <boxGeometry args={[1.35, 0.5, 0.05]} />
      </mesh>
      <mesh material={mats.dark} position={[0, 1.4, -0.9]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.7, 0.05, 6, 16, Math.PI]} />
      </mesh>
      {wheels.map(([x, z], i) => (
        <mesh key={i} material={mats.dark} position={[x, 0.38, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.26, 18]} />
        </mesh>
      ))}
    </group>
  );
}

function sampleAt(samples: Sample[], rt: number, out: { a: Sample; b: Sample; k: number }) {
  const n = samples.length;
  out.a = samples[n - 1];
  out.b = samples[n - 1];
  out.k = 1;
  for (let i = n - 2; i >= 0; i--) {
    if (samples[i].t <= rt) {
      out.a = samples[i];
      out.b = samples[i + 1];
      out.k = clamp((rt - out.a.t) / Math.max(1, out.b.t - out.a.t), 0, 1);
      return;
    }
  }
  out.a = out.b = samples[0];
  out.k = 1;
}

export const MONSTER_URL = `${import.meta.env.BASE_URL}models/friend-monster.glb`;

/** one friend's copy of the monster model */
function MonsterMesh() {
  const gltf = useGLTF(MONSTER_URL);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      // the generated material is marked fully metallic; a furry monster is not
      mat.metalness = 0;
      mat.envMapIntensity = 0.9;
    });
    return o;
  }, [gltf]);
  return <primitive object={obj} />;
}

function FriendAnet({ friend }: { friend: Friend }) {
  useT(); // re-render the name badge when the language changes
  const group = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const jeep = useRef<THREE.Group>(null!);
  const blob = useRef<THREE.Mesh>(null!);
  const pose = useRef<THREE.Group>(null!);
  const blobTex = useMemo(() => contactShadowTexture(), []);
  const info = animalInfo(friend.animal);
  const name = friendName(friend);
  const tag = useMemo(() => nameTagTexture(info.emoji, name, info.color), [info, name]);
  const st = useRef({ x: 0, y: 0, z: 0, f: 0, sp: 0, t: 0, walk: 0, air: false, land: 0, init: false, emoteAt: 0, pick: { a: null as unknown as Sample, b: null as unknown as Sample, k: 1 } });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const r = remotes.get(friend.id);
    const last = r?.samples[r.samples.length - 1];
    const vis = !!last && !!last.w && last.w === worldKey();
    group.current.visible = vis;
    if (!vis || !r || !last) {
      st.current.init = false;
      return;
    }
    const s = st.current;
    sampleAt(r.samples, performance.now() - DELAY, s.pick);
    const { a, b } = s.pick;
    // a big jump between samples is a teleport: no sliding across the map
    const k = Math.hypot(b.x - a.x, b.z - a.z) > 8 ? 1 : s.pick.k;
    const x = lerp(a.x, b.x, k);
    const y = lerp(a.y, b.y, k);
    const z = lerp(a.z, b.z, k);
    const f = a.f + angleDelta(a.f, b.f) * k;
    if (!s.init || Math.hypot(x - s.x, z - s.z) > 8) {
      s.init = true;
      s.x = x;
      s.y = y;
      s.z = z;
      s.f = f;
    }
    // a touch of extra smoothing on top of the interpolation
    const d = damp(18, dt);
    s.x += (x - s.x) * d;
    s.y += (y - s.y) * d;
    s.z += (z - s.z) * d;
    s.f += angleDelta(s.f, f) * d;
    s.sp += (lerp(a.sp, b.sp, k) - s.sp) * damp(10, dt);
    body.current.position.set(s.x, s.y, s.z);
    body.current.rotation.y = s.f;

    // jeep under her while she drives
    const jp = b.jeep;
    jeep.current.visible = !!jp;
    if (jp) {
      const ja = a.jeep ?? jp;
      jeep.current.position.set(lerp(ja[0], jp[0], k), lerp(ja[1], jp[1], k), lerp(ja[2], jp[2], k));
      jeep.current.rotation.y = ja[3] + angleDelta(ja[3], jp[3]) * k;
    }

    // what it is doing: riding > emote > walking about
    const emo = r.emote;
    if (emo && emo.at !== s.emoteAt) {
      s.emoteAt = emo.at;
      // hear friends who are close by
      const dist = Math.hypot(player.position.x - s.x, player.position.z - s.z);
      if (dist < 18) audio.sfx('pop', { pitch: 1.3, volume: 0.6 * (1 - dist / 18) });
    }
    s.t += dt;
    s.walk += dt * s.sp * 2.3;
    if (s.air && !b.air) s.land = 1;
    s.air = b.air;
    s.land = Math.max(0, s.land - dt * 5);
    const moving = b.pose ? 0 : smoothstep(0.1, 1.5, s.sp);
    let lift = Math.abs(Math.sin(s.walk)) * 0.07 * moving;
    let roll = Math.sin(s.walk) * 0.1 * moving;
    let lean = clamp(s.sp / 6, 0, 1) * 0.12 * moving;
    let yaw = 0;
    let sy = 1 + Math.sin(s.t * 2.2) * 0.018 * (1 - moving); // breathing
    if (b.air && !b.pose) sy = b.vy > 0 ? 1.08 : 0.98;
    sy -= s.land * 0.12;
    const age = emo ? (performance.now() - emo.at) / 1000 : 99;
    if (!b.pose && emo && age < (emo.e === 'dance' ? 2.4 : 1.6)) {
      if (emo.e === 'wave') roll = Math.sin(age * 12) * 0.2;
      else if (emo.e === 'dance') {
        yaw = age * Math.PI * 2 * 0.9;
        lift += Math.abs(Math.sin(age * 8)) * 0.12;
        roll = Math.sin(age * 8) * 0.12;
      } else if (emo.e === 'party') {
        const h = Math.abs(Math.sin(age * 6.5));
        lift += h * 0.38;
        sy *= 1 + (h - 0.5) * 0.08;
      } else if (emo.e === 'heart') sy *= 1 + Math.sin(age * 12) * 0.05 * (1 - age / 1.6);
      lean = 0;
    }
    if (b.pose) {
      // sitting in a ride: up on the jeep seat (legs tucked into the body), squashed a bit, gentle bounce
      lift = 0.42 + Math.abs(Math.sin(s.t * 7)) * 0.015;
      sy = 0.9;
      roll = 0;
      lean = -0.05;
    }
    const sxz = 1 / Math.sqrt(sy);
    pose.current.position.y = lift;
    pose.current.rotation.set(lean, yaw, roll, 'YXZ');
    pose.current.scale.set(sxz, sy, sxz);

    blob.current.visible = !b.air && !b.pose;
  });

  return (
    <group ref={group} visible={false}>
      <FriendJeep paint={friend.paint} jeepRef={jeep} />
      <group ref={body} name={'friend-' + friend.id}>
        <group ref={pose}>
          <Suspense fallback={null}>
            <MonsterMesh />
          </Suspense>
        </group>
        <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} renderOrder={-1}>
          <planeGeometry args={[0.85, 0.6]} />
          <meshBasicMaterial map={blobTex} color="#2a1a30" transparent opacity={0.3} depthWrite={false} />
        </mesh>
        <sprite position={[0, 1.66, 0]} scale={[1.3, 0.39, 1]} renderOrder={19}>
          <spriteMaterial map={tag} transparent depthTest={false} depthWrite={false} />
        </sprite>
        <EmoteBubble source={() => remotes.get(friend.id)?.emote ?? null} height={2.1} />
      </group>
    </group>
  );
}

/** the bubble over the player's own Anet when she sends an emote */
function OwnBubble() {
  const g = useRef<THREE.Group>(null!);
  useFrame(() => g.current.position.copy(player.position));
  return (
    <group ref={g}>
      <EmoteBubble source={() => localEmote} height={2.25} />
    </group>
  );
}

export function RemotePlayers() {
  const online = useNet((s) => s.status === 'online');
  const friends = useNet((s) => s.friends);
  useEffect(() => {
    if (online) useGLTF.preload(MONSTER_URL);
  }, [online]);
  if (!online) return null;
  return (
    <>
      {Object.values(friends).map((f) => (
        <FriendAnet key={f.id} friend={f} />
      ))}
      <OwnBubble />
    </>
  );
}
