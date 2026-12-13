/**
 * The Glimmer Grotto (Gua Kilau): a secret cave behind the forest waterfall.
 *
 * At the foot of the waterfall a dark arch glints behind the falling water. Walking into it fades
 * the screen and brings Anet into a hidden crystal cave (built out of sight, far from the forest,
 * with its own walls, ceiling and camera bounds). Kak Opal, a glowing axolotl, lives in the pool
 * there. Five sleeping crystals stand round the walls: touching each one wakes it with a note.
 * When all five sing, the big geode in the middle cracks open, the ceiling's glow-worms light up
 * like a starry sky and a treasure chest appears: golden acorns and the Secret Cave Explorer badge.
 * Afterwards the crystals play their notes whenever they are touched. Walking back into the
 * shimmering tunnel takes Anet out in front of the waterfall.
 */
import { useEffect, useMemo, useRef, type MutableRefObject, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { cameraState, player } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider, type Platform } from '../../../systems/physics';
import { useGame, type DialogueLine } from '../../../systems/store';
import { registerInteractable } from '../interaction/interactions';
import { WATERFALL, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { ACHIEVEMENTS } from '../../../data/achievements';
import { tr } from '../../../i18n';
import { patchSave } from '../../../systems/festivalStamps';
import { rewardAcorns } from '../shop/KikiShopQuest';
import { angleDelta, damp, mulberry32 } from '../../../utils/math';

/** the cave mouth at the foot of the waterfall */
const MOUTH = { x: WATERFALL.x, z: WATERFALL.z + 1.9 };
/** the grotto is built far away from the forest (and high above the ground there) */
const G = { x: 0, z: -640 };
const ROOM_R = 9.6;
const DOME_H = 6.6;
const POOL = { x: 0, z: -5.6, r: 2.4 };
const GEODE = { x: 0, z: -0.6 };
const ENTRY = { x: 0, z: 7.4 };
const EXIT = { x: 0, z: 8.7 };
const CRYSTAL_ANGLES = [15, 55, 160, 205, 330].map((d) => (d * Math.PI) / 180);
const CRYSTAL_COLORS = ['#ff6fae', '#5ae0ff', '#ffd23f', '#b07bff', '#5affa8'];
const NOTES = [1, 1.12, 1.26, 1.5, 1.68];
const CRYSTALS = CRYSTAL_ANGLES.map((a, i) => ({ x: Math.cos(a) * 7.2, z: Math.sin(a) * 7.2, a, color: CRYSTAL_COLORS[i], note: NOTES[i] }));

/** whether a point (x, z) is in the grotto's part of the map */
const inGrottoArea = (x: number, z: number) => Math.hypot(x - G.x, z - G.z) < 40;

type Phase = 'out' | 'fadeIn' | 'inside' | 'fadeOut';

export function SecretGrotto() {
  const { scene } = useThree();
  // a floor safely above whatever the terrain does out there
  const FY = useMemo(() => {
    let h = -Infinity;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) h = Math.max(h, terrainHeight(G.x + i * 6, G.z + j * 6));
    return Math.ceil(h + 12);
  }, []);
  const mouthY = useMemo(() => terrainHeight(MOUTH.x, MOUTH.z), []);
  const caveDone = useGame((s) => !!s.save.caveDone);

  const st = useRef({
    phase: 'out' as Phase,
    t: 0,
    armed: true,
    toInside: true,
    awake: CRYSTAL_ANGLES.map(() => false),
    geode: 0, // 0 closed .. 1 open
    geodeOpen: false,
    chestOpen: false,
    lid: 0,
    stars: 0,
    melody: -1,
    melodyT: 0,
    introDone: false,
    drip: 2,
    mood: null as null | { lights: { l: THREE.Light; i: number }[]; fog: { c: THREE.Color; near: number; far: number } | null; bg: THREE.Color | null; env: number },
  });
  // when the save already says done, everything is awake and open
  useEffect(() => {
    if (caveDone) {
      const s = st.current;
      s.awake = s.awake.map(() => true);
      s.geodeOpen = true;
      s.geode = 1;
      s.chestOpen = true;
      s.lid = 1;
      s.stars = 1;
    }
  }, [caveDone]);

  // full-screen fade (a plain DOM layer over the canvas)
  const fade = useMemo(() => {
    const d = document.createElement('div');
    Object.assign(d.style, { position: 'fixed', inset: '0', background: 'radial-gradient(circle at 50% 45%, #2c3d7a, #070818)', opacity: '0', pointerEvents: 'none', zIndex: '40', transition: 'none' });
    return d;
  }, []);
  useEffect(() => {
    document.body.appendChild(fade);
    return () => fade.remove();
  }, [fade]);

  // ---------------------------------------------------------------- mood: dim the forest's lights inside
  const setMood = (inside: boolean) => {
    const s = st.current;
    if (inside && !s.mood) {
      const lights: { l: THREE.Light; i: number }[] = [];
      scene.traverse((o) => {
        const l = o as THREE.Light;
        if ((l as THREE.DirectionalLight).isDirectionalLight || (l as THREE.HemisphereLight).isHemisphereLight || (l as THREE.AmbientLight).isAmbientLight) {
          if (o.userData.grotto) return;
          lights.push({ l, i: l.intensity });
          l.intensity *= 0.1;
        }
      });
      const f = scene.fog as THREE.Fog | null;
      const fogBk = f ? { c: f.color.clone(), near: f.near, far: f.far } : null;
      if (f) {
        f.color.set('#140f30');
        f.near = 10;
        f.far = 45;
      }
      const bg = scene.background instanceof THREE.Color ? scene.background.clone() : null;
      if (scene.background instanceof THREE.Color) scene.background.set('#140f30');
      const env = typeof scene.environmentIntensity === 'number' ? scene.environmentIntensity : 1;
      scene.environmentIntensity = env * 0.25;
      s.mood = { lights, fog: fogBk, bg, env };
    } else if (!inside && s.mood) {
      for (const { l, i } of s.mood.lights) l.intensity = i;
      const f = scene.fog as THREE.Fog | null;
      if (f && s.mood.fog) {
        f.color.copy(s.mood.fog.c);
        f.near = s.mood.fog.near;
        f.far = s.mood.fog.far;
      }
      if (s.mood.bg && scene.background instanceof THREE.Color) scene.background.copy(s.mood.bg);
      scene.environmentIntensity = s.mood.env;
      s.mood = null;
    }
  };

  // ---------------------------------------------------------------- physics, bounds and interactions
  useEffect(() => {
    const w = getWorldPhysics();
    const floor: Platform = { x: G.x, z: G.z, r: ROOM_R + 0.4, top: FY, bottom: FY - 2 };
    const cols: CircleCollider[] = [
      { x: G.x + POOL.x, z: G.z + POOL.z, r: POOL.r },
      { x: G.x + GEODE.x, z: G.z + GEODE.z, r: 1.35 },
      ...CRYSTALS.map((c) => ({ x: G.x + c.x, z: G.z + c.z, r: 0.75 })),
    ];
    w.platforms.push(floor);
    w.colliders.push(...cols);
    const orig = w.clampBounds;
    w.clampBounds = (pos) => {
      if (inGrottoArea(pos.x, pos.z)) {
        const dx = pos.x - G.x;
        const dz = pos.z - G.z;
        const d = Math.hypot(dx, dz);
        const R = ROOM_R - 0.5;
        if (d > R) {
          pos.x = G.x + (dx / d) * R;
          pos.z = G.z + (dz / d) * R;
        }
        return;
      }
      orig?.(pos);
    };

    const g = () => useGame.getState();
    const toast = (title: string, text: string) => {
      useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon: '💎' }] }));
      const id = useGame.getState().toasts.at(-1)!.id;
      window.setTimeout(() => useGame.getState().dismissToast(id), 2400);
    };
    const offs = [
      ...CRYSTALS.map((c, i) =>
        registerInteractable({
          id: `grotto-crystal-${i}`,
          x: G.x + c.x,
          z: G.z + c.z,
          radius: 2.6,
          approach: 1.45,
          verb: 'touch',
          label: () => tr().grotto.crystal,
          enabled: () => st.current.phase === 'inside' && st.current.melody < 0,
          onInteract: () => {
            const s = st.current;
            audio.sfx('note', { pitch: c.note, volume: 1 });
            spawnBurst(G.x + c.x, FY + 1.6, G.z + c.z, c.color, 26, { speed: 2.4 });
            if (s.awake[i]) return;
            s.awake[i] = true;
            const n = s.awake.filter(Boolean).length;
            toast(tr().grotto.crystalCountTitle, tr().grotto.crystalCount.replace('{n}', String(n)));
            if (n === CRYSTALS.length && !s.geodeOpen) {
              // all five sing together, then the geode opens
              s.melody = 0;
              s.melodyT = 0.6;
            }
          },
        }),
      ),
      registerInteractable({
        id: 'grotto-chest',
        x: G.x + GEODE.x,
        z: G.z + GEODE.z,
        radius: 2.8,
        approach: 1.9,
        verb: 'open',
        label: () => tr().grotto.chest,
        enabled: () => st.current.phase === 'inside' && st.current.geodeOpen && !st.current.chestOpen && st.current.geode > 0.95,
        onInteract: () => {
          const s = st.current;
          s.chestOpen = true;
          audio.sfx('chest');
          spawnBurst(G.x + GEODE.x, FY + 1.4, G.z + GEODE.z, '#ffd23f', 60, { speed: 3.2, up: 3 });
          rewardAcorns(12);
          g().unlockAchievement('secret_cave', ACHIEVEMENTS.secret_cave.title, ACHIEVEMENTS.secret_cave.icon);
          patchSave({ caveDone: true });
          window.setTimeout(() => g().openDialogue(tr().grotto.reward as unknown as DialogueLine[]), 900);
        },
      }),
      registerInteractable({
        id: 'grotto-opal',
        x: G.x + POOL.x,
        z: G.z + POOL.z,
        radius: 3.9,
        approach: 3.0,
        verb: 'talk',
        label: () => tr().grotto.talk,
        enabled: () => st.current.phase === 'inside',
        onInteract: () => {
          const s = st.current;
          const T = tr().grotto;
          let text: string;
          if (!s.geodeOpen) text = s.awake.some(Boolean) ? T.sleepy : T.intro[2].text;
          else if (!s.chestOpen) text = T.chestWaits;
          else text = T.again[Math.floor(Math.random() * T.again.length)];
          g().openDialogue([{ speaker: 'opal', text }]);
        },
      }),
    ];
    return () => {
      offs.forEach((o) => o());
      w.platforms = w.platforms.filter((p) => p !== floor);
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      w.clampBounds = orig;
      cameraState.room = null;
      setMood(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [FY]);

  // ---------------------------------------------------------------- refs for animation
  const geodeL = useRef<THREE.Group>(null!);
  const geodeR = useRef<THREE.Group>(null!);
  const lid = useRef<THREE.Group>(null!);
  const chest = useRef<THREE.Group>(null!);
  const crystalMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const crystalLights = useRef<(THREE.PointLight | null)[]>([]);
  const opal = useRef<THREE.Group>(null!);
  const gills = useRef<(THREE.Group | null)[]>([]);
  const beam = useRef<THREE.Mesh>(null!);
  const starsGroup = useRef<THREE.Group>(null!);
  const curtain = useRef<THREE.MeshBasicMaterial>(null!);
  const mouthGlow = useRef<THREE.PointLight>(null!);
  const room = useRef<THREE.Group>(null!);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = clock.elapsedTime;
    const s = st.current;
    const p = player.position;
    const g = useGame.getState();

    // ---------------------------------------------------------------- going in and out
    const atMouth = Math.hypot(p.x - MOUTH.x, p.z - MOUTH.z) < 1.15 && p.y < mouthY + 1.2;
    const atExit = Math.hypot(p.x - (G.x + EXIT.x), p.z - (G.z + EXIT.z)) < 0.95 && Math.abs(p.y - FY) < 1;
    if (s.phase === 'out' || s.phase === 'inside') {
      const trigger = s.phase === 'out' ? atMouth : atExit;
      if (!trigger) s.armed = true;
      if (trigger && s.armed && !g.dialogue && !g.cinematic && !player.ride) {
        s.toInside = s.phase === 'out';
        s.phase = 'fadeIn';
        s.t = 0;
        audio.sfx('splash', { volume: 0.9 });
        audio.sfx('whoosh', { volume: 0.6 });
      }
    }
    if (s.phase === 'fadeIn') {
      s.t += dt;
      fade.style.opacity = String(Math.min(1, s.t / 0.45));
      if (s.t >= 0.6) {
        if (s.toInside) {
          player.teleport(G.x + ENTRY.x, FY + 0.05, G.z + ENTRY.z, Math.PI);
          cameraState.yaw = 0;
          cameraState.pitch = 0.32;
          cameraState.room = { x: G.x, z: G.z, r: ROOM_R - 1.3, floor: FY, ceil: FY + DOME_H - 1.2 };
          setMood(true);
        } else {
          player.teleport(MOUTH.x, mouthY + 0.05, MOUTH.z + 1.6, 0);
          cameraState.yaw = 0;
          cameraState.room = null;
          setMood(false);
        }
        s.phase = 'fadeOut';
        s.t = 0;
        s.armed = false;
      }
    } else if (s.phase === 'fadeOut') {
      s.t += dt;
      fade.style.opacity = String(Math.max(0, 1 - Math.max(0, s.t - 0.25) / 0.6));
      if (s.t >= 0.85) {
        fade.style.opacity = '0';
        s.phase = s.toInside ? 'inside' : 'out';
        if (s.toInside && !s.introDone && !useGame.getState().save.caveDone) {
          s.introDone = true;
          g.openDialogue(tr().grotto.intro as unknown as DialogueLine[]);
        }
      }
    }
    // never let the grotto mood leak out (e.g. a teleport home from the menu)
    if (s.phase === 'inside' && !inGrottoArea(p.x, p.z)) {
      s.phase = 'out';
      cameraState.room = null;
      setMood(false);
    }

    // ---------------------------------------------------------------- the mouth outside glints
    mouthGlow.current.intensity = 3 + Math.sin(t * 2.3) * 0.8;

    // everything below is only shown (its lights included) and animated while Anet is inside
    const inside = inGrottoArea(p.x, p.z);
    room.current.visible = inside;
    if (!inside) return;

    // the melody when the last crystal wakes: all five, then the geode opens
    if (s.melody >= 0) {
      s.melodyT -= dt;
      if (s.melodyT <= 0) {
        if (s.melody < CRYSTALS.length * 2) {
          const k = s.melody < CRYSTALS.length ? s.melody : CRYSTALS.length * 2 - 1 - s.melody;
          const c = CRYSTALS[k];
          audio.sfx('note', { pitch: c.note, volume: 1 });
          spawnBurst(G.x + c.x, FY + 2, G.z + c.z, c.color, 14, { speed: 1.6 });
          s.melody++;
          s.melodyT = 0.28;
        } else {
          s.melody = -1;
          s.geodeOpen = true;
          audio.sfx('magic');
          audio.sfx('achievement', { volume: 0.7 });
          spawnBurst(G.x + GEODE.x, FY + 2.2, G.z + GEODE.z, '#9ff3ff', 70, { speed: 3.5, up: 3 });
          window.setTimeout(() => useGame.getState().openDialogue(tr().grotto.surprise as unknown as DialogueLine[]), 1600);
        }
      }
    }
    // the geode opens, the glow-worm sky lights up, the chest lid swings
    if (s.geodeOpen) s.geode = Math.min(1, s.geode + dt * 0.6);
    if (s.geodeOpen) s.stars = Math.min(1, s.stars + dt * 0.4);
    if (s.chestOpen) s.lid = Math.min(1, s.lid + dt * 1.6);
    const e = s.geode * s.geode * (3 - 2 * s.geode);
    geodeL.current.rotation.z = e * 1.15;
    geodeR.current.rotation.z = -e * 1.15;
    geodeL.current.position.x = -e * 0.35;
    geodeR.current.position.x = e * 0.35;
    chest.current.visible = s.geode > 0.05;
    chest.current.position.y = FY + 0.05 + e * 0.15;
    chest.current.rotation.y = Math.sin(t * 0.6) * 0.08;
    lid.current.rotation.x = -s.lid * 1.9;
    (beam.current.material as THREE.MeshBasicMaterial).opacity = e * (0.22 + Math.sin(t * 1.7) * 0.05);
    starsGroup.current.visible = s.stars > 0.02;
    starsGroup.current.scale.setScalar(0.6 + s.stars * 0.4);

    // crystals: dim and slowly breathing when asleep, bright and twinkling when awake
    CRYSTALS.forEach((_, i) => {
      const m = crystalMats.current[i];
      const l = crystalLights.current[i];
      const on = s.awake[i];
      const target = on ? 1.6 + Math.sin(t * 3 + i) * 0.4 : 0.12 + Math.sin(t * 1.2 + i) * 0.06;
      if (m) m.emissiveIntensity += (target - m.emissiveIntensity) * damp(4, dt);
      if (l) l.intensity += ((on ? 7 : 0.6) - l.intensity) * damp(4, dt);
    });

    // Opal bobs in her pool and turns to look at Anet, gills waving
    const o = opal.current;
    o.position.y = FY - 0.15 + Math.sin(t * 1.6) * 0.06;
    const want = Math.atan2(p.x - o.position.x, p.z - o.position.z);
    o.rotation.y += angleDelta(o.rotation.y, want) * damp(3, dt);
    gills.current.forEach((gl, k) => {
      if (gl) gl.rotation.z = (k % 2 ? -1 : 1) * (0.25 + Math.sin(t * 4 + k) * 0.18);
    });

    // the tunnel out shimmers like light through falling water
    curtain.current.opacity = 0.55 + Math.sin(t * 5) * 0.08;

    // the odd drip echoing in the cave
    s.drip -= dt;
    if (s.drip <= 0) {
      s.drip = 2.5 + Math.random() * 4;
      audio.sfx('tap', { pitch: 1.6 + Math.random() * 0.6, volume: 0.25 });
    }
  });

  // ---------------------------------------------------------------- geometry
  const geo = useMemo(() => {
    const rnd = mulberry32(77);
    const dome = new THREE.SphereGeometry(ROOM_R + 0.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = dome.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = 1 + Math.sin(x * 1.3 + z * 0.7) * 0.05 + Math.sin(z * 1.9 - y * 1.1) * 0.04 + (rnd() - 0.5) * 0.05;
      pos.setXYZ(i, x * n, y * n * (DOME_H / (ROOM_R + 0.6)), z * n);
    }
    dome.computeVertexNormals();
    const stalactites = Array.from({ length: 26 }, () => {
      const a = rnd() * Math.PI * 2;
      const r = 1.5 + rnd() * (ROOM_R - 3);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const k = Math.sqrt(Math.max(0, 1 - (r / (ROOM_R + 0.6)) ** 2));
      return { x, z, y: DOME_H * k - 0.1, len: 0.6 + rnd() * 1.4, w: 0.12 + rnd() * 0.18 };
    }).filter((s) => Math.hypot(s.x - EXIT.x, s.z - EXIT.z) > 2.5);
    const mushrooms = Array.from({ length: 18 }, () => {
      const a = rnd() * Math.PI * 2;
      const r = ROOM_R - 0.9 - rnd() * 0.6;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, s: 0.5 + rnd() * 0.7, c: ['#7ff0ff', '#ff9fd8', '#b8a0ff'][Math.floor(rnd() * 3)] };
    }).filter((m) => Math.hypot(m.x - EXIT.x, m.z - EXIT.z) > 2.2 && CRYSTALS.every((c) => Math.hypot(m.x - c.x, m.z - c.z) > 1.6));
    const rocks = Array.from({ length: 14 }, () => {
      const a = rnd() * Math.PI * 2;
      const r = ROOM_R - 0.4;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, s: 0.7 + rnd() * 0.9 };
    }).filter((m) => Math.hypot(m.x - EXIT.x, m.z - EXIT.z) > 2.4);
    const rock = new THREE.DodecahedronGeometry(1, 0);
    return { dome, stalactites, mushrooms, rocks, rock };
  }, []);

  const stoneMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3c3566', roughness: 0.95, flatShading: true, side: THREE.BackSide }), []);
  const floorMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#4a4378', roughness: 0.9 }), []);
  const rockMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#544c86', roughness: 0.9, flatShading: true }), []);

  return (
    <group>
      {/* ------------------------------------------------ outside: the mouth behind the waterfall */}
      <group position={[MOUTH.x, mouthY, MOUTH.z - 0.65]}>
        <mesh position={[0, 0.95, 0]} renderOrder={1}>
          <circleGeometry args={[1.05, 24, 0, Math.PI]} />
          <meshBasicMaterial color="#0b0d24" />
        </mesh>
        <mesh position={[0, 0.48, 0]} renderOrder={1}>
          <planeGeometry args={[2.1, 0.96]} />
          <meshBasicMaterial color="#0b0d24" />
        </mesh>
        {[-1.2, -0.6, 0, 0.6, 1.2].map((x, i) => (
          <mesh key={i} position={[x, 0.3 + Math.cos((x / 1.3) * 1.2) * 1.55, 0.1]} geometry={geo.rock} scale={0.34 + (i % 2) * 0.08} castShadow>
            <meshStandardMaterial color="#7f8a7c" roughness={0.95} flatShading />
          </mesh>
        ))}
        <pointLight ref={mouthGlow} position={[0, 1, 0.6]} color="#7ff0ff" intensity={3} distance={5} decay={2} />
        <Sparkles count={18} scale={[1.6, 1.6, 0.6]} position={[0, 1.1, 0.3]} size={5} speed={0.5} color="#9ff3ff" />
      </group>

      {/* ------------------------------------------------ the grotto */}
      <group ref={room} position={[G.x, FY, G.z]} visible={false}>
        <mesh geometry={geo.dome} material={stoneMat} castShadow />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]} material={floorMat} receiveShadow>
          <circleGeometry args={[ROOM_R + 0.8, 48]} />
        </mesh>
        {geo.rocks.map((r, i) => (
          <mesh key={i} geometry={geo.rock} material={rockMat} position={[r.x, 0.2, r.z]} scale={[r.s, r.s * 1.3, r.s]} rotation-y={i} castShadow />
        ))}
        {geo.stalactites.map((s, i) => (
          <mesh key={i} position={[s.x, s.y - s.len / 2, s.z]} rotation-x={Math.PI}>
            <coneGeometry args={[s.w, s.len, 6]} />
            <meshStandardMaterial color="#5a5090" roughness={0.8} flatShading emissive="#3a2f80" emissiveIntensity={0.25} />
          </mesh>
        ))}
        {geo.mushrooms.map((m, i) => (
          <group key={i} position={[m.x, 0, m.z]} scale={m.s}>
            <mesh position={[0, 0.2, 0]}>
              <cylinderGeometry args={[0.05, 0.07, 0.4, 6]} />
              <meshStandardMaterial color="#e8e2ff" />
            </mesh>
            <mesh position={[0, 0.42, 0]}>
              <sphereGeometry args={[0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color={m.c} emissive={m.c} emissiveIntensity={1.4} toneMapped={false} />
            </mesh>
          </group>
        ))}

        {/* soft cave light */}
        <pointLight position={[0, 4.6, 0]} color="#8fb4ff" intensity={14} distance={22} decay={1.6} />
        <hemisphereLight args={['#6a5cc8', '#1a1440', 0.5]} userData={{ grotto: true }} />

        {/* glow-worms on the ceiling: a faint few always, a starry sky once the crystals sing */}
        <Sparkles count={50} scale={[14, 1.2, 14]} position={[0, DOME_H - 1.6, 0]} size={3} speed={0.15} color="#9ff3ff" opacity={0.6} />
        <group ref={starsGroup} visible={false}>
          <Sparkles count={160} scale={[15, 2, 15]} position={[0, DOME_H - 1.8, 0]} size={5} speed={0.25} color="#ffffff" />
          <Sparkles count={70} scale={[12, 3, 12]} position={[0, DOME_H - 2.4, 0]} size={6} speed={0.3} color="#ffb8f0" />
          <Sparkles count={70} scale={[12, 3, 12]} position={[0, DOME_H - 2.4, 0]} size={6} speed={0.3} color="#fff3a0" />
        </group>

        {/* the five singing crystals */}
        {CRYSTALS.map((c, i) => (
          <group key={i} position={[c.x, 0, c.z]} rotation-y={-c.a + Math.PI / 2}>
            {[
              [0, 1.5, 0, 0, 0.32],
              [0.45, 1.0, 0.15, -0.35, 0.22],
              [-0.42, 0.9, 0.1, 0.4, 0.2],
              [0.15, 0.7, -0.4, 0.15, 0.18],
            ].map(([x, h, z, tilt, r], k) => (
              <mesh key={k} position={[x, h / 2, z]} rotation-z={tilt} castShadow>
                <cylinderGeometry args={[r * 0.15, r, h, 6]} />
                <meshStandardMaterial ref={k === 0 ? (m) => (crystalMats.current[i] = m) : undefined} color={c.color} emissive={c.color} emissiveIntensity={0.12} roughness={0.15} metalness={0.1} transparent opacity={0.92} />
              </mesh>
            ))}
            <pointLight ref={(l) => (crystalLights.current[i] = l)} position={[0, 1.4, 0.4]} color={c.color} intensity={0.6} distance={6} decay={2} />
          </group>
        ))}

        {/* the pool and Opal */}
        <group position={[POOL.x, 0, POOL.z]}>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}>
            <circleGeometry args={[POOL.r, 36]} />
            <meshStandardMaterial color="#2fd8e8" emissive="#19a8c8" emissiveIntensity={0.9} roughness={0.1} transparent opacity={0.9} />
          </mesh>
          {Array.from({ length: 16 }, (_, k) => {
            const a = (k / 16) * Math.PI * 2;
            return <mesh key={k} geometry={geo.rock} material={rockMat} position={[Math.cos(a) * (POOL.r + 0.15), 0.08, Math.sin(a) * (POOL.r + 0.15)]} scale={[0.3, 0.2, 0.3]} rotation-y={k} />;
          })}
          <pointLight position={[0, 0.8, 0]} color="#5ae0ff" intensity={6} distance={7} decay={2} />
        </group>
        <group ref={opal} position={[POOL.x, 0, POOL.z]}>
          <Opal gills={gills} />
        </group>

        {/* the geode, and the chest inside it */}
        <group position={[GEODE.x, 0, GEODE.z]}>
          {[-1, 1].map((side) => (
            <group key={side} ref={side < 0 ? geodeL : geodeR} position={[0, 0, 0]}>
              <group position={[side * 0.02, 0, 0]}>
                <mesh position={[0, 0.85, 0]} scale={[1.15, 0.95, 1.1]} castShadow>
                  <sphereGeometry args={[1, 20, 14, side < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI]} />
                  <meshStandardMaterial color="#6a6290" roughness={0.9} flatShading side={THREE.DoubleSide} />
                </mesh>
                {/* crystals lining the inside */}
                {Array.from({ length: 7 }, (_, k) => {
                  const a = (k / 7) * Math.PI - Math.PI / 2;
                  return (
                    <mesh key={k} position={[side * 0.25, 0.85 + Math.sin(a) * 0.65, Math.cos(a) * 0.6]} rotation-z={side * 1.4}>
                      <coneGeometry args={[0.1, 0.36, 6]} />
                      <meshStandardMaterial color="#c9a8ff" emissive="#b07bff" emissiveIntensity={1.1} />
                    </mesh>
                  );
                })}
              </group>
            </group>
          ))}
        </group>
        <group ref={chest} position={[GEODE.x, 0, GEODE.z]} visible={false}>
          <Chest lid={lid} />
        </group>
        <mesh ref={beam} position={[GEODE.x, DOME_H / 2, GEODE.z]}>
          <cylinderGeometry args={[0.5, 1.6, DOME_H, 24, 1, true]} />
          <meshBasicMaterial color="#fff6c8" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
        </mesh>

        {/* the tunnel back out: light shimmering through the waterfall */}
        <group position={[EXIT.x, 0, EXIT.z + 1.0]}>
          <mesh position={[0, 1.2, 0]}>
            <planeGeometry args={[2.2, 2.4]} />
            <meshBasicMaterial ref={curtain} color="#bff4ff" transparent opacity={0.6} side={THREE.DoubleSide} />
          </mesh>
          {[-1.3, -0.9, 0.9, 1.3].map((x, i) => (
            <mesh key={i} geometry={geo.rock} material={rockMat} position={[x, 0.6 + (i % 2) * 0.9, -0.1]} scale={[0.5, 0.9, 0.5]} />
          ))}
          <mesh geometry={geo.rock} material={rockMat} position={[0, 2.6, -0.1]} scale={[1.5, 0.45, 0.6]} />
          <pointLight position={[0, 1.4, -0.8]} color="#bff4ff" intensity={5} distance={6} decay={2} />
        </group>
      </group>
    </group>
  );
}

/** Kak Opal: a pink axolotl sitting up in her pool */
function Opal({ gills }: { gills: MutableRefObject<(THREE.Group | null)[]> }) {
  const pink = '#ffb8d6';
  return (
    <group scale={1.3}>
      <mesh position={[0, 0.35, 0]} scale={[0.42, 0.5, 0.38]} castShadow>
        <sphereGeometry args={[1, 18, 14]} />
        <meshStandardMaterial color={pink} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.28, 0.2]} scale={[0.3, 0.36, 0.2]}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#ffe0ec" roughness={0.5} />
      </mesh>
      <group position={[0, 0.95, 0.05]}>
        <mesh scale={[0.5, 0.36, 0.42]} castShadow>
          <sphereGeometry args={[1, 18, 14]} />
          <meshStandardMaterial color={pink} roughness={0.5} />
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * 0.2, 0.05, 0.36]} scale={[0.06, 0.07, 0.04]}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshStandardMaterial color="#2a1c28" />
            </mesh>
            <mesh position={[s * 0.32, -0.08, 0.3]} scale={[0.07, 0.035, 0.02]}>
              <sphereGeometry args={[1, 8, 6]} />
              <meshStandardMaterial color="#ff7ab0" />
            </mesh>
            {[0, 1, 2].map((k) => (
              <group key={k} ref={(gl) => (gills.current[(s < 0 ? 0 : 3) + k] = gl)} position={[s * 0.45, 0.12 - k * 0.12, -0.02]} rotation-y={s * 0.3}>
                <mesh position={[s * 0.16, 0, 0]} scale={[0.18, 0.05, 0.04]}>
                  <sphereGeometry args={[1, 10, 6]} />
                  <meshStandardMaterial color="#ff6fae" roughness={0.5} />
                </mesh>
              </group>
            ))}
          </group>
        ))}
        <mesh position={[0, -0.12, 0.4]} rotation-z={Math.PI}>
          <torusGeometry args={[0.08, 0.018, 6, 12, Math.PI]} />
          <meshStandardMaterial color="#a23a6a" />
        </mesh>
        <mesh position={[0, 0.45, 0]} scale={[0.1, 0.16, 0.1]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#7ff0ff" emissive="#5ae0ff" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      </group>
      {/* little arms on the pool rim */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.36, 0.4, 0.22]} rotation-z={s * 0.8} scale={[0.07, 0.2, 0.07]}>
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial color={pink} />
        </mesh>
      ))}
    </group>
  );
}

/** a treasure chest with a lid that swings open */
function Chest({ lid }: { lid: RefObject<THREE.Group | null> }) {
  return (
    <group scale={0.9}>
      <mesh position={[0, 0.3, 0]} castShadow>
        <boxGeometry args={[0.9, 0.55, 0.6]} />
        <meshStandardMaterial color="#9a5a2b" roughness={0.7} />
      </mesh>
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x, 0.3, 0]}>
          <boxGeometry args={[0.08, 0.58, 0.64]} />
          <meshStandardMaterial color="#ffd23f" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
      <group ref={lid} position={[0, 0.58, -0.3]}>
        <mesh position={[0, 0.09, 0.3]} castShadow>
          <boxGeometry args={[0.92, 0.18, 0.62]} />
          <meshStandardMaterial color="#a8622f" roughness={0.7} />
        </mesh>
      </group>
      <mesh position={[0, 0.62, 0]}>
        <sphereGeometry args={[0.28, 14, 10]} />
        <meshStandardMaterial color="#ffe27a" emissive="#ffd23f" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
    </group>
  );
}
