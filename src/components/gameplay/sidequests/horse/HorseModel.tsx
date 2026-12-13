/**
 * A storybook pony built from soft primitives: rounded body, arched neck, big friendly eyes, a mane
 * of tufts down the neck, a long flowing tail and four jointed legs with hooves. The rig is handed
 * back so the race can animate the gallop (legs, body bob, neck nod, tail streaming behind).
 *
 * Kilau, Anet's own horse, is a unicorn: pearly white coat with a soft shimmer, a spiral golden
 * horn, a pastel rainbow mane and tail, golden hooves, fluffy white socks, a star on her flank and a
 * pink saddle with golden trim.
 *
 * Sizes are pony-sized for Anet: the saddle sits at about 1.25 m. +z is forward.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export interface HorseLook {
  coat: string;
  /** muzzle / socks */
  light: string;
  /** mane and tail: one colour or a list (a rainbow) */
  mane: string | string[];
  hoof: string;
  /** saddle cloth (the jockey's silks colour) */
  cloth: string;
  saddle: string;
  /** number on the saddle cloth */
  num: number;
  unicorn?: boolean;
  /** white blaze down the face */
  blaze?: boolean;
  /** dapples on the coat */
  dapple?: string;
}

export interface HorseRig {
  root: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group[];
  /** upper leg group, lower leg group: front left, front right, hind left, hind right */
  legs: { up: THREE.Group; low: THREE.Group }[];
  ears: THREE.Group[];
  eyes: THREE.Mesh[];
  horn: THREE.Mesh | null;
}

/** where the rider sits (on top of the saddle), in the horse's own space */
export const SADDLE = new THREE.Vector3(0, 1.34, -0.06);
/** the height of the withers (for the crowd / camera) */
export const HORSE_H = 1.2;

const GEO = {
  ball: new THREE.SphereGeometry(1, 18, 14),
  low: new THREE.SphereGeometry(1, 10, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  taper: new THREE.CylinderGeometry(0.75, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 14),
  torus: new THREE.TorusGeometry(1, 0.18, 8, 20),
  box: new THREE.BoxGeometry(1, 1, 1),
  horn: (() => {
    // a spiral horn: a cone whose surface twists in ridges
    const g = new THREE.ConeGeometry(1, 1, 24, 18, false);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + Math.sin(a * 2 + y * 22) * 0.12 * (0.5 - y);
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    g.computeVertexNormals();
    return g;
  })(),
};

const cache = new Map<string, THREE.Material>();
function mat(color: string, o: { rough?: number; metal?: number; emissive?: number; pearl?: boolean } = {}) {
  const key = `${color}|${o.rough ?? 0.6}|${o.metal ?? 0}|${o.emissive ?? 0}|${o.pearl ? 1 : 0}`;
  let m = cache.get(key);
  if (!m) {
    m = o.pearl
      ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, sheen: 1, sheenColor: new THREE.Color('#ffd6f5'), sheenRoughness: 0.4, iridescence: 0.55, iridescenceIOR: 1.4, clearcoat: 0.35, clearcoatRoughness: 0.4 })
      : new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, emissive: o.emissive ? color : '#000000', emissiveIntensity: o.emissive ?? 0 });
    cache.set(key, m);
  }
  return m;
}

function numberTexture(n: number, bg: string) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 116, 84);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 48, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2a2238';
  g.font = 'bold 44px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** one leg: upper part from the shoulder / hip, a knee joint, the cannon, a fluffy sock and the hoof */
function Leg({ x, z, front, coat, light, hoof, socks, onRig }: { x: number; z: number; front: boolean; coat: THREE.Material; light: THREE.Material; hoof: THREE.Material; socks: boolean; onRig: (up: THREE.Group, low: THREE.Group) => void }) {
  const up = useRef<THREE.Group>(null!);
  const low = useRef<THREE.Group>(null!);
  useEffect(() => onRig(up.current, low.current), [onRig]);
  return (
    <group ref={up} position={[x, 0.96, z]}>
      {/* the muscled upper leg */}
      <mesh geometry={GEO.ball} material={coat} position={[0, -0.16, front ? 0.01 : -0.03]} scale={[0.12, front ? 0.26 : 0.29, front ? 0.14 : 0.17]} castShadow />
      <group ref={low} position={[0, -0.42, 0]}>
        <mesh geometry={GEO.low} material={coat} scale={[0.07, 0.07, 0.075]} />
        <mesh geometry={GEO.taper} material={coat} position={[0, -0.2, 0]} scale={[0.068, 0.4, 0.074]} castShadow />
        {socks && <mesh geometry={GEO.low} material={light} position={[0, -0.38, 0.005]} scale={[0.085, 0.09, 0.09]} />}
        <mesh geometry={GEO.taper} material={hoof} position={[0, -0.47, 0.01]} scale={[0.075, 0.08, 0.085]} castShadow />
      </group>
    </group>
  );
}

export function HorseModel({ look, onRig }: { look: HorseLook; onRig: (r: HorseRig) => void }) {
  const m = useMemo(() => {
    const manes = (Array.isArray(look.mane) ? look.mane : [look.mane]).map((c) => mat(c, { rough: 0.75 }));
    return {
      coat: look.unicorn ? mat(look.coat, { pearl: true }) : mat(look.coat, { rough: 0.55 }),
      light: mat(look.light, { rough: 0.7 }),
      hoof: mat(look.hoof, { rough: 0.35, metal: look.unicorn ? 0.6 : 0 }),
      manes,
      saddle: mat(look.saddle, { rough: 0.5 }),
      trim: mat(look.unicorn ? '#ffd23f' : '#3a2a20', { rough: 0.4, metal: look.unicorn ? 0.5 : 0 }),
      cloth: new THREE.MeshStandardMaterial({ map: numberTexture(look.num, look.cloth), roughness: 0.8 }),
      clothPlain: mat(look.cloth, { rough: 0.8 }),
      strap: mat('#5a3a28', { rough: 0.6 }),
      metal: mat('#e8e8f0', { rough: 0.25, metal: 0.8 }),
      eyeW: mat('#ffffff', { rough: 0.3 }),
      eye: mat('#2a1c18', { rough: 0.2 }),
      shine: mat('#ffffff', { emissive: 0.6 }),
      lash: mat('#2a1c18', { rough: 0.6 }),
      nose: mat('#3a2a2a', { rough: 0.6 }),
      cheek: mat('#ffaac4', { rough: 0.8 }),
      horn: mat('#ffd76a', { rough: 0.25, metal: 0.55, emissive: 0.25 }),
      star: mat('#ffd23f', { emissive: 0.5 }),
      dapple: look.dapple ? mat(look.dapple, { rough: 0.6 }) : null,
    };
  }, [look]);
  const r = useRef<Partial<HorseRig> & { legs: HorseRig['legs']; tail: THREE.Group[]; ears: THREE.Group[]; eyes: THREE.Mesh[] }>({ legs: [], tail: [], ears: [], eyes: [] });
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const neck = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const horn = useRef<THREE.Mesh>(null);
  const legCb = useMemo(() => [0, 1, 2, 3].map((i) => (up: THREE.Group, low: THREE.Group) => (r.current.legs[i] = { up, low })), []);
  useEffect(() => {
    onRig({ root: root.current, body: body.current, neck: neck.current, head: head.current, tail: r.current.tail, legs: r.current.legs, ears: r.current.ears, eyes: r.current.eyes, horn: horn.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mane = (i: number) => m.manes[i % m.manes.length];
  const TAIL = 6;
  return (
    <group ref={root}>
      <group ref={body}>
        {/* barrel, chest and rump */}
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.0, -0.02]} scale={[0.36, 0.36, 0.66]} castShadow />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.03, 0.42]} scale={[0.34, 0.37, 0.34]} castShadow />
        <mesh geometry={GEO.ball} material={m.coat} position={[0, 1.06, -0.47]} scale={[0.36, 0.35, 0.36]} castShadow />
        {m.dapple &&
          [
            [0.28, 1.05, -0.4, 0.07],
            [-0.29, 1.0, -0.3, 0.06],
            [0.3, 0.95, 0.05, 0.05],
            [-0.31, 1.1, 0.12, 0.06],
            [0.24, 1.2, -0.55, 0.05],
          ].map(([x, y, z, s], i) => <mesh key={i} geometry={GEO.low} material={m.dapple!} position={[x, y, z]} scale={[0.02, s, s]} />)}
        {look.unicorn && (
          // a golden star on each flank
          <>
            {[1, -1].map((sx) => (
              <mesh key={sx} geometry={GEO.cone} material={m.star} position={[sx * 0.325, 1.08, -0.48]} rotation={[0, 0, (sx * Math.PI) / 2]} scale={[0.07, 0.02, 0.07]} />
            ))}
          </>
        )}
        {/* saddle cloth with the number, the saddle, girth, stirrups */}
        {[1, -1].map((sx) => (
          <mesh key={sx} material={m.cloth} position={[sx * 0.335, 1.12, -0.05]} rotation-y={(sx * Math.PI) / 2} scale={[0.42, 0.3, 1]}>
            <planeGeometry args={[1, 1]} />
          </mesh>
        ))}
        <mesh geometry={GEO.box} material={m.clothPlain} position={[0, 1.33, -0.05]} scale={[0.5, 0.03, 0.46]} />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.34, -0.06]} scale={[0.22, 0.07, 0.25]} castShadow />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.4, 0.13]} scale={[0.12, 0.07, 0.06]} />
        <mesh geometry={GEO.ball} material={m.saddle} position={[0, 1.39, -0.25]} scale={[0.17, 0.07, 0.05]} />
        <mesh geometry={GEO.torus} material={m.trim} position={[0, 1.36, -0.06]} rotation-x={Math.PI / 2} scale={[0.22, 0.25, 0.2]} />
        <mesh geometry={GEO.cyl} material={m.strap} position={[0, 1.0, 0.08]} scale={[0.345, 0.08, 0.06]} rotation-z={Math.PI / 2} />
        {[1, -1].map((sx) => (
          <group key={sx} position={[sx * 0.3, 1.18, -0.02]}>
            <mesh geometry={GEO.cyl} material={m.strap} position={[sx * 0.03, -0.12, 0]} scale={[0.012, 0.24, 0.012]} />
            <mesh geometry={GEO.torus} material={m.metal} position={[sx * 0.05, -0.27, 0]} rotation-y={Math.PI / 2} scale={[0.045, 0.04, 0.04]} />
          </group>
        ))}
        {look.unicorn && (
          // a little pink heart on the back of the saddle
          <group position={[0, 1.42, -0.3]} rotation-x={-0.35}>
            {[-1, 1].map((sx) => (
              <mesh key={sx} geometry={GEO.low} material={m.star} position={[sx * 0.025, 0.02, 0]} scale={[0.035, 0.035, 0.02]} />
            ))}
            <mesh geometry={GEO.cone} material={m.star} position={[0, -0.02, 0]} rotation-z={Math.PI} scale={[0.05, 0.06, 0.02]} />
          </group>
        )}

        {/* neck -> head */}
        <group ref={neck} position={[0, 1.16, 0.55]} rotation-x={0.62}>
          <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.22, 0.0]} scale={[0.17, 0.33, 0.23]} castShadow />
          {/* the mane: a row of soft tufts down the back of the neck, flopping to one side */}
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={i} geometry={GEO.ball} material={mane(i)} position={[0.06, 0.52 - i * 0.075, -0.18 + i * 0.006]} rotation-z={0.3} scale={[0.075, 0.08, 0.075]} castShadow />
          ))}
          <group ref={head} position={[0, 0.52, 0.04]} rotation-x={-0.05}>
            {/* skull and long face, a soft muzzle */}
            <mesh geometry={GEO.ball} material={m.coat} position={[0, 0.05, 0.02]} scale={[0.15, 0.15, 0.17]} castShadow />
            <mesh geometry={GEO.ball} material={m.coat} position={[0, -0.02, 0.17]} scale={[0.12, 0.12, 0.2]} castShadow />
            <mesh geometry={GEO.ball} material={m.light} position={[0, -0.05, 0.33]} scale={[0.11, 0.1, 0.1]} />
            {look.blaze && <mesh geometry={GEO.ball} material={m.light} position={[0, 0.07, 0.17]} scale={[0.04, 0.03, 0.17]} rotation-x={0.2} />}
            {[1, -1].map((sx) => (
              <mesh key={sx} geometry={GEO.low} material={m.nose} position={[sx * 0.045, -0.02, 0.42]} scale={[0.018, 0.012, 0.01]} />
            ))}
            <mesh geometry={GEO.torus} material={m.nose} position={[0, -0.1, 0.37]} rotation-x={-0.2} scale={[0.04, 0.025, 0.03]} />
            {/* big friendly eyes with lashes and a shine */}
            {[1, -1].map((sx) => (
              <group key={sx} position={[sx * 0.125, 0.06, 0.1]} rotation-y={sx * 0.5}>
                <mesh geometry={GEO.low} material={m.eyeW} scale={[0.02, 0.055, 0.05]} />
                <mesh ref={(e) => { if (e && !r.current.eyes.includes(e)) r.current.eyes.push(e); }} geometry={GEO.low} material={m.eye} position={[sx * 0.012, -0.004, 0.004]} scale={[0.015, 0.045, 0.04]} />
                <mesh geometry={GEO.low} material={m.shine} position={[sx * 0.022, 0.018, 0.014]} scale={0.011} />
                <mesh geometry={GEO.box} material={m.lash} position={[sx * 0.008, 0.052, -0.02]} rotation-x={-0.5} scale={[0.01, 0.008, 0.05]} />
                {look.unicorn && <mesh geometry={GEO.low} material={m.cheek} position={[sx * 0.02, -0.07, 0.05]} scale={[0.01, 0.022, 0.035]} />}
              </group>
            ))}
            {/* ears */}
            {[1, -1].map((sx) => (
              <group key={sx} ref={(e) => { if (e && !r.current.ears.includes(e)) r.current.ears.push(e); }} position={[sx * 0.075, 0.17, -0.06]} rotation={[-0.25, 0, -sx * 0.25]}>
                <mesh geometry={GEO.cone} material={m.coat} position={[0, 0.06, 0]} scale={[0.045, 0.13, 0.03]} />
                <mesh geometry={GEO.cone} material={m.light} position={[0, 0.055, 0.012]} scale={[0.025, 0.09, 0.012]} />
              </group>
            ))}
            {/* forelock */}
            {[0, 1, 2].map((i) => (
              <mesh key={i} geometry={GEO.ball} material={mane(i + 2)} position={[(i - 1) * 0.04, 0.17 - i * 0.012, 0.04 + i * 0.03]} scale={[0.05, 0.05, 0.06]} />
            ))}
            {look.unicorn && (
              <mesh ref={horn} geometry={GEO.horn} material={m.horn} position={[0, 0.27, 0.12]} rotation-x={0.42} scale={[0.04, 0.3, 0.04]} castShadow />
            )}
            {/* bridle: noseband and browband */}
            <mesh geometry={GEO.torus} material={look.unicorn ? m.trim : m.strap} position={[0, -0.03, 0.25]} rotation-x={Math.PI / 2 - 0.15} scale={[0.118, 0.13, 0.25]} />
            <mesh geometry={GEO.torus} material={look.unicorn ? m.trim : m.strap} position={[0, 0.12, 0.06]} rotation-x={Math.PI / 2 + 0.5} scale={[0.148, 0.13, 0.25]} />
          </group>
        </group>

        {/* tail: a chain of soft segments from the dock, streaming behind at speed */}
        <group position={[0, 1.2, -0.76]}>
          {(() => {
            let node: React.ReactNode = null;
            for (let i = TAIL - 1; i >= 0; i--) {
              const inner = node;
              const s = 0.085 - i * 0.004;
              node = (
                <group ref={(e) => { if (e) r.current.tail[i] = e; }} position={[0, i === 0 ? 0 : -0.1, i === 0 ? 0 : -0.02]} rotation-x={i === 0 ? 0.55 : 0.12}>
                  <mesh geometry={GEO.ball} material={mane(i)} position={[0, -0.06, 0]} scale={[s, 0.1, s * 0.9]} castShadow />
                  {inner}
                </group>
              );
            }
            return node;
          })()}
        </group>
      </group>
      {/* legs: front left, front right, hind left, hind right */}
      <Leg x={0.16} z={0.42} front coat={m.coat} light={m.light} hoof={m.hoof} socks={!!look.unicorn} onRig={legCb[0]} />
      <Leg x={-0.16} z={0.42} front coat={m.coat} light={m.light} hoof={m.hoof} socks={!!look.unicorn} onRig={legCb[1]} />
      <Leg x={0.17} z={-0.46} front={false} coat={m.coat} light={m.light} hoof={m.hoof} socks={!!look.unicorn} onRig={legCb[2]} />
      <Leg x={-0.17} z={-0.46} front={false} coat={m.coat} light={m.light} hoof={m.hoof} socks={!!look.unicorn} onRig={legCb[3]} />
    </group>
  );
}

/**
 * Animate a horse's rig. `phase` is the stride phase (radians), `speed` m/s, `air` true while
 * jumping (legs tucked), `t` clock time. Walk / trot below ~6 m/s, a rocking gallop above.
 */
export function poseHorse(rig: HorseRig, phase: number, speed: number, air: boolean, t: number, idle = 0) {
  const g = Math.min(1, Math.max(0, (speed - 4) / 4)); // 0 = trot, 1 = gallop
  const amp = Math.min(1, speed / 3.5);
  // gallop: hind pair first, then the front pair; trot: diagonal pairs
  const offT = [0, Math.PI, Math.PI, 0];
  const offG = [2.1, 2.5, 0, 0.4];
  rig.legs.forEach((l, i) => {
    if (!l) return;
    const front = i < 2;
    if (air) {
      l.up.rotation.x = front ? -0.9 : 0.75;
      l.low.rotation.x = front ? 1.6 : -1.1;
      return;
    }
    const off = offT[i] * (1 - g) + offG[i] * g;
    const s = Math.sin(phase + off);
    const lift = Math.max(0, Math.sin(phase + off + 1.3));
    const swing = (0.45 + g * 0.35) * amp;
    l.up.rotation.x = -s * swing;
    l.low.rotation.x = (front ? 1 : -1) * lift * (0.6 + g * 0.6) * amp;
  });
  // the body rocks with the gallop, bobs with the trot
  const bob = amp * (g * Math.sin(phase) * 0.06 + (1 - g) * Math.abs(Math.sin(phase)) * 0.045);
  rig.body.position.y = bob;
  rig.body.rotation.x = air ? -0.12 : amp * g * Math.sin(phase + 1.4) * 0.07;
  rig.neck.rotation.x = 0.62 + amp * (0.2 * g) + Math.sin(phase + 0.6) * 0.1 * amp + (1 - amp) * Math.sin(t * 0.8) * 0.05 + idle * 0.55;
  rig.head.rotation.x = -0.05 - amp * 0.1 * g + (1 - amp) * Math.sin(t * 0.8 + 1) * 0.05 + idle * 0.5;
  // the tail streams out behind at speed, swishes when standing
  rig.tail.forEach((s, i) => {
    if (!s) return;
    const stream = Math.min(1, speed / 9);
    s.rotation.x = (i === 0 ? 0.55 + stream * 0.9 : 0.12 - stream * 0.05) + Math.sin(phase * 0.5 + i * 0.6) * 0.06 * amp;
    s.rotation.z = Math.sin(t * 2.2 + i * 0.5) * (0.12 * (1 - stream) + 0.03);
  });
  // ears twitch, eyes blink
  rig.ears.forEach((e, i) => (e.rotation.y = Math.sin(t * 1.7 + i * 2) > 0.95 ? 0.4 * (i ? 1 : -1) : 0));
  const blink = Math.sin(t * 0.9) > 0.985 ? 0.15 : 1;
  rig.eyes.forEach((e) => (e.scale.y = 0.045 * blink));
}
