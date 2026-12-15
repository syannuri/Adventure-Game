/**
 * Friends in online play: each friend shows up as Anet (in her own outfit) or as the cute leafy
 * Greg, whichever they picked, with an animal name badge over the head. Her movement is smoothed from the samples the network delivers, a little
 * in the past so there are always two samples to blend between.
 */
import { Crown } from '../../characters/Crown/Crown';
import { Component, useEffect, useMemo, useRef } from 'react';
import { useGame } from '../../../systems/store';
import { isIOS } from '../../../systems/fullscreen';
import { AnettModel, type AnettRig } from '../../characters/Anett/AnettModel';
import { AnettAnimator } from '../../characters/Anett/AnettAnimator';
import type { AnimState } from '../../characters/Anett/AnettAnimations';
import { EquippedContext } from '../../characters/Anett/equipped';
import type { BodyMotion } from '../../characters/bodyMotion';
import { HERO_DIMS, HeroBody } from '../../characters/HeroBody';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { animalInfo, emoteInfo, friendName, localEmote, remotes, useNet, worldKey, type Friend, type Look, type Sample } from '../../../systems/net/session';
import { player } from '../../../systems/playerState';
import { useT } from '../../../i18n/useT';
import { angleDelta, clamp, damp, lerp } from '../../../utils/math';
import { contactShadowTexture } from '../../effects/textures';
import { audio } from '../../audio/audioEngine';
import { JeepShape, useJeepMaterials } from '../vehicles/Jeep';
import { DEFAULT_JEEP } from '../../../data/jeepParts';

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
/** a friend's jeep: the same model as Anet's, in the friend's paint, decoration and flag */
function FriendJeep({ paint, jd, jeepRef, spins }: { paint: string; jd?: { deco: string; flag: string }; jeepRef: React.RefObject<THREE.Group>; spins: React.RefObject<(THREE.Group | null)[]> }) {
  const m = useJeepMaterials();
  useEffect(() => {
    m.body.color.set(paint);
  }, [m, paint]);
  const style = useMemo(() => ({ deco: jd?.deco ?? DEFAULT_JEEP.deco, flag: jd?.flag ?? DEFAULT_JEEP.flag }), [jd?.deco, jd?.flag]);
  return (
    <group ref={jeepRef} visible={false} name="friend-jeep">
      <JeepShape m={m} style={style} lights={false} refs={{ spins }} />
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

/** a friend shown as Anet, in her own outfit, driven by the regular animator */
/**
 * Phones and tablets (and the low quality setting) draw friends with the light procedural model:
 * a second sculpted HD Anet can use up the memory of an older iPad / iPhone, and then Safari stops
 * the whole 3D view (a blank screen).
 */
function useLightFriends() {
  const low = useGame((s) => s.save.settings.quality === 'low');
  return low || isIOS();
}

/** a friend that cannot be drawn is left out, instead of taking the whole world down with it */
class SafeFriend extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn('friend could not be drawn', e);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function AnetBody({ motion, eq }: { motion: () => BodyMotion; eq: Record<string, string> }) {
  const rig = useRef<AnettRig>(null);
  const light = useLightFriends();
  const animator = useMemo(() => new AnettAnimator(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const m = motion();
    let action: AnimState | null = (m.pose as AnimState | null) ?? null;
    const emo = m.emote;
    if (!action && emo?.e) {
      const ei = emoteInfo(emo.e);
      const age = (performance.now() - emo.at) / 1000;
      if (ei.anim && age < (emo.e === 'dance' ? 2.4 : 1.6)) action = ei.anim;
    }
    animator.update(rig.current, dt, { speed: m.pose ? 0 : m.sp, airborne: !m.pose && m.air, vy: m.vy, land: 0, action, overlay: 0, idleTime: 0 });
  });
  return (
    <EquippedContext.Provider value={eq}>
      <AnettModel ref={rig} hd={!light} />
    </EquippedContext.Provider>
  );
}

function FriendAnet({ friend }: { friend: Friend }) {
  useT(); // re-render the name badge when the language changes
  const group = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const jeep = useRef<THREE.Group>(null!);
  const wheelSpins = useRef<(THREE.Group | null)[]>([]);
  const blob = useRef<THREE.Mesh>(null!);
  const tagRef = useRef<THREE.Sprite>(null!);
  const blobTex = useMemo(() => contactShadowTexture(), []);
  const info = animalInfo(friend.animal);
  const name = friendName(friend);
  const tag = useMemo(() => nameTagTexture(info.emoji, name, info.color), [info, name]);
  const look: Look = friend.char === 'anet' ? 'anet' : 'kusut';
  const dims = HERO_DIMS[look];
  const st = useRef({ x: 0, y: 0, z: 0, f: 0, sp: 0, wheel: 0, init: false, emoteAt: 0, pick: { a: null as unknown as Sample, b: null as unknown as Sample, k: 1 } });
  /** handed to the body every frame */
  const mo = useRef<BodyMotion>({ sp: 0, air: false, vy: 0, pose: null, emote: null });
  const motion = useMemo(() => () => mo.current, []);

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

    // the jeep under a friend who drives
    const jp = b.jeep;
    jeep.current.visible = !!jp;
    if (jp) {
      const ja = a.jeep ?? jp;
      const nx = lerp(ja[0], jp[0], k);
      const nz = lerp(ja[2], jp[2], k);
      // roll the wheels by the distance driven (forwards or backwards)
      const moved = Math.hypot(nx - jeep.current.position.x, nz - jeep.current.position.z);
      if (moved < 3) {
        const fwd = (nx - jeep.current.position.x) * Math.sin(jp[3]) + (nz - jeep.current.position.z) * Math.cos(jp[3]);
        s.wheel += (Math.sign(fwd) * moved) / 0.38;
        wheelSpins.current.forEach((w) => w && (w.rotation.x = s.wheel));
      }
      jeep.current.position.set(nx, lerp(ja[1], jp[1], k), nz);
      jeep.current.rotation.y = ja[3] + angleDelta(ja[3], jp[3]) * k;
    }

    const emo = r.emote;
    if (emo && emo.at !== s.emoteAt) {
      s.emoteAt = emo.at;
      // hear friends who are close by
      const dist = Math.hypot(player.position.x - s.x, player.position.z - s.z);
      if (dist < 18) audio.sfx('pop', { pitch: 1.3, volume: 0.6 * (1 - dist / 18) });
    }
    const m = mo.current;
    m.sp = s.sp;
    m.air = b.air;
    m.vy = b.vy;
    m.pose = b.pose;
    m.emote = emo;
    blob.current.visible = !b.air && !b.pose;
    // make room for the champion's crown under the name tag
    const tagY = dims.tag + (b.cr && b.pose && look !== 'anet' ? 0.32 : 0);
    tagRef.current.position.y += (tagY - tagRef.current.position.y) * damp(8, dt);
  });

  return (
    <group ref={group} visible={false}>
      <FriendJeep paint={friend.paint} jd={friend.jd} jeepRef={jeep} spins={wheelSpins} />
      <group ref={body} name={'friend-' + friend.id}>
        {look !== 'anet' ? <HeroBody look={look} motion={motion} eq={friend.eq} /> : <AnetBody motion={motion} eq={friend.eq} />}
        <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} renderOrder={-1}>
          <planeGeometry args={dims.blob} />
          <meshBasicMaterial map={blobTex} color="#2a1a30" transparent opacity={0.3} depthWrite={false} />
        </mesh>
        <sprite ref={tagRef} position={[0, dims.tag, 0]} scale={[1.3, 0.39, 1]} renderOrder={19}>
          <spriteMaterial map={tag} transparent depthTest={false} depthWrite={false} />
        </sprite>
        <EmoteBubble source={() => remotes.get(friend.id)?.emote ?? null} height={dims.bubble} />
        <Crown show={() => !!lastOf(friend.id)?.cr} height={dims.crown} seated={() => !!lastOf(friend.id)?.pose} seatDrop={dims.seatDrop} />
      </group>
    </group>
  );
}

const lastOf = (id: string) => {
  const r = remotes.get(id);
  return r?.samples[r.samples.length - 1];
};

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
  if (!online) return null;
  return (
    <>
      {Object.values(friends).map((f) => (
        <SafeFriend key={f.id}>
          <FriendAnet friend={f} />
        </SafeFriend>
      ))}
      <SafeFriend>
        <OwnBubble />
      </SafeFriend>
    </>
  );
}
