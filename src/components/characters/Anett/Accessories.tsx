/**
 * Things Anet wears from Kiki's shop, attached to the HD model's neck bone (head items) and to
 * the backpack (bag charm). Positions are in the neck bone's space, measured on the sculpt.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useEquipped } from './equipped';
import { cosmetic } from '../../../data/cosmetics';
import { starShapeGeometry } from '../../gameplay/collectibles/Wand';
import { hairBow, hairClip, type HairBow, type HairClip } from '../../../data/hairPieces';

/** where an item sits (position, rotation, scale) in the bone it is mounted on */
export interface Place {
  p: [number, number, number];
  r?: [number, number, number];
  s?: number;
}
const G = ({ at, children }: { at: Place; children: React.ReactNode }) => (
  <group position={at.p} rotation={at.r ?? [0, 0, 0]} scale={at.s ?? 1}>
    {children}
  </group>
);
export type HeadItem = 'clip-star' | 'bow-pink' | 'crown-flower' | 'hat-acorn' | 'glasses-heart' | 'charm';
/** Anet's places (neck bone space; the charm in the backpack) */
const ANET: Record<HeadItem, Place> = {
  'clip-star': { p: [0.122, 0.27, 0.03], r: [0, 0.7, -0.35], s: 0.42 },
  'bow-pink': { p: [0.075, 0.345, -0.075], r: [-0.5, 0.5, -0.3] },
  'crown-flower': { p: [0, 0.28, -0.035], r: [-0.42, 0, 0] },
  'hat-acorn': { p: [0, 0.28, -0.04], r: [-0.38, 0, 0.12] },
  'glasses-heart': { p: [0.001, 0.19, 0.128] },
  charm: { p: [0.15, 0.12, -0.02] },
};

function heartShapeGeometry(size: number, depth: number) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-0.15, -0.65, -1, -0.2, -1, 0.3);
  s.bezierCurveTo(-1, 0.8, -0.45, 1.0, 0, 0.6);
  s.bezierCurveTo(0.45, 1.0, 1, 0.8, 1, 0.3);
  s.bezierCurveTo(1, -0.2, 0.15, -0.65, 0, -0.9);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
  g.center();
  g.scale(size, size, 1);
  return g;
}

function StarClip({ color, at }: { color: string; at: Place }) {
  const star = useMemo(() => starShapeGeometry(0.05, 0.022, 0.018), []);
  return (
    <G at={at}>
      <mesh position={[-0.02, -0.035, -0.01]} rotation={[0, 0, 0.9]}>
        <boxGeometry args={[0.07, 0.012, 0.008]} />
        <meshStandardMaterial color="#c9a7ff" metalness={0.3} roughness={0.3} />
      </mesh>
      <mesh geometry={star}>
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} metalness={0.3} roughness={0.25} />
      </mesh>
    </G>
  );
}

function PinkBow({ color, at }: { color: string; at: Place }) {
  return (
    <G at={at}>
      {[1, -1].map((s) => (
        <mesh key={s} position={[0.045 * s, 0, 0]} rotation={[0, 0, (s * Math.PI) / 2]} scale={[0.75, 1.15, 0.45]}>
          <sphereGeometry args={[0.045, 14, 10]} />
          <meshStandardMaterial color={color} roughness={0.45} />
        </mesh>
      ))}
      <mesh>
        <sphereGeometry args={[0.022, 12, 10]} />
        <meshStandardMaterial color="#e2508f" roughness={0.45} />
      </mesh>
    </G>
  );
}

function FlowerCrown({ at }: { at: Place }) {
  const flowers = useMemo(() => Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2, c: ['#ff8fbf', '#ffffff', '#ffd23f', '#c9a7ff'][i % 4] })), []);
  return (
    <G at={at}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.135, 0.009, 6, 40]} />
        <meshStandardMaterial color="#5fae5c" />
      </mesh>
      {flowers.map((f, i) => (
        <group key={i} position={[Math.cos(f.a) * 0.135, 0.012, Math.sin(f.a) * 0.135]} rotation={[0, -f.a, 0]}>
          {[0, 1, 2, 3, 4].map((k) => (
            <mesh key={k} position={[0, Math.sin((k / 5) * Math.PI * 2) * 0.018, Math.cos((k / 5) * Math.PI * 2) * 0.018]}>
              <sphereGeometry args={[0.014, 8, 6]} />
              <meshStandardMaterial color={f.c} roughness={0.5} />
            </mesh>
          ))}
          <mesh position={[0.006, 0, 0]}>
            <sphereGeometry args={[0.01, 8, 6]} />
            <meshStandardMaterial color="#ffd34d" />
          </mesh>
        </group>
      ))}
    </G>
  );
}

function AcornCap({ color, at }: { color: string; at: Place }) {
  return (
    <G at={at}>
      <mesh scale={[1, 0.5, 1]} castShadow>
        <sphereGeometry args={[0.165, 28, 18]} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <torusGeometry args={[0.158, 0.016, 8, 40]} />
        <meshStandardMaterial color="#6e4220" roughness={0.85} />
      </mesh>
      <mesh position={[0.01, 0.095, 0]} rotation={[0, 0, -0.4]}>
        <cylinderGeometry args={[0.008, 0.012, 0.06, 8]} />
        <meshStandardMaterial color="#5a3018" />
      </mesh>
    </G>
  );
}

function HeartGlasses({ color, at }: { color: string; at: Place }) {
  const heart = useMemo(() => heartShapeGeometry(0.032, 0.006), []);
  const rim = useMemo(() => heartShapeGeometry(0.038, 0.004), []);
  return (
    <G at={at}>
      {[0.05, -0.048].map((x) => (
        <group key={x} position={[x, 0, 0]} rotation={[0, x > 0 ? 0.28 : -0.28, 0]}>
          <mesh geometry={rim} position={[0, 0, -0.002]}>
            <meshStandardMaterial color={color} roughness={0.35} />
          </mesh>
          <mesh geometry={heart} position={[0, 0, 0.001]}>
            <meshStandardMaterial color="#ffc2d4" transparent opacity={0.55} roughness={0.1} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.012, 0.002]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.004, 0.004, 0.03, 6]} />
        <meshStandardMaterial color={color} />
      </mesh>
    </G>
  );
}

/** Items worn on the head; mount under the HD model's neck bone (or another hero's head, with its own places). */
export function HeadAccessories({ places = ANET }: { places?: Record<HeadItem, Place> }) {
  const equipped = useEquipped();
  const head = cosmetic(equipped.head);
  const face = cosmetic(equipped.face);
  return (
    <>
      {head?.id === 'clip-star' && <StarClip color={head.color} at={places['clip-star']} />}
      {head?.id === 'bow-pink' && !hairBow(equipped.hairBow) && <PinkBow color={head.color} at={places['bow-pink']} />}
      {head?.id === 'crown-flower' && <FlowerCrown at={places['crown-flower']} />}
      {head?.id === 'hat-acorn' && <AcornCap color={head.color} at={places['hat-acorn']} />}
      {face?.id === 'glasses-heart' && <HeartGlasses color={face.color} at={places['glasses-heart']} />}
    </>
  );
}

/** A little gold star dangling from the backpack (mount inside the backpack group; other heroes pass a place). */
export function BagCharm({ at = ANET.charm }: { at?: Place }) {
  const equipped = useEquipped();
  const swing = useRef<THREE.Group>(null!);
  const star = useMemo(() => starShapeGeometry(0.05, 0.022, 0.016), []);
  useFrame(({ clock }) => {
    if (swing.current) swing.current.rotation.z = Math.sin(clock.elapsedTime * 3.2) * 0.35;
  });
  const c = cosmetic(equipped.charm);
  if (!c) return null;
  return (
    <G at={at}>
      <group ref={swing}>
        <mesh position={[0, -0.05, 0]}>
          <cylinderGeometry args={[0.003, 0.003, 0.1, 4]} />
          <meshStandardMaterial color="#8a86a8" />
        </mesh>
        <mesh geometry={star} position={[0, -0.11, 0]} rotation={[0, Math.PI / 2, 0]} scale={0.38}>
          <meshStandardMaterial color={c.color} emissive={c.color} emissiveIntensity={0.35} metalness={0.4} roughness={0.25} />
        </mesh>
      </group>
    </G>
  );
}

// ------------------------------------------------------------------ ribbons and clips from the mirror

/** where the mirror's ribbon and clip sit on Anet (neck bone space): the ribbon high on one side, the clip on the other */
const HAIR_AT: Record<'bow' | 'clip', Place> = {
  bow: { p: [0.085, 0.34, -0.07], r: [-0.45, 0.55, -0.35], s: 1.05 },
  clip: { p: [-0.124, 0.265, 0.035], r: [0, -0.75, 0.35], s: 1.3 },
};

function dotsTexture(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#ffffff';
  for (const [x, y] of [
    [16, 16],
    [48, 16],
    [32, 40],
    [0, 40],
    [64, 40],
    [16, 62],
    [48, 62],
  ]) {
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** a big satin ribbon: two puffy loops, a knot and two notched tails */
function Ribbon({ bow, at }: { bow: HairBow; at: Place }) {
  const dots = useMemo(() => (bow.dots ? dotsTexture(bow.color) : null), [bow.dots, bow.color]);
  const loop = useMemo(() => new THREE.MeshStandardMaterial({ color: dots ? '#ffffff' : bow.color, roughness: 0.35, metalness: 0.05, map: dots }), [bow.color, dots]);
  const tail = useMemo(() => new THREE.MeshStandardMaterial({ color: bow.tail, roughness: 0.4 }), [bow.tail]);
  return (
    <G at={at}>
      {[1, -1].map((s) => (
        <group key={s}>
          <mesh position={[0.05 * s, 0.004, 0]} rotation={[0, 0, s * 0.25]} scale={[1.25, 0.95, 0.42]} material={loop}>
            <sphereGeometry args={[0.042, 16, 12]} />
          </mesh>
          <mesh position={[0.035 * s, -0.05, -0.004]} rotation={[0, 0, s * 0.35]} scale={[0.5, 1.3, 0.22]} material={tail}>
            <sphereGeometry args={[0.035, 10, 8]} />
          </mesh>
        </group>
      ))}
      <mesh scale={[1, 1.1, 0.8]} material={tail}>
        <sphereGeometry args={[0.022, 12, 10]} />
      </mesh>
    </G>
  );
}

function ClipBar() {
  return (
    <mesh position={[0, -0.012, -0.012]} rotation={[0, 0, 1.2]}>
      <boxGeometry args={[0.07, 0.01, 0.007]} />
      <meshStandardMaterial color="#d9d9e6" metalness={0.5} roughness={0.3} />
    </mesh>
  );
}

/** a hair clip with something sweet on it */
function Clip({ clip, at }: { clip: HairClip; at: Place }) {
  const star = useMemo(() => starShapeGeometry(0.03, 0.014, 0.012), []);
  const heart = useMemo(() => heartShapeGeometry(0.026, 0.012), []);
  const m = (c: string, glow = 0) => <meshStandardMaterial color={c} emissive={c} emissiveIntensity={glow} roughness={0.35} metalness={0.1} />;
  return (
    <G at={at}>
      <ClipBar />
      {clip.kind === 'star' && <mesh geometry={star}>{m(clip.color, 0.25)}</mesh>}
      {clip.kind === 'heart' && <mesh geometry={heart}>{m(clip.color, 0.15)}</mesh>}
      {clip.kind === 'flower' && (
        <group>
          {[0, 1, 2, 3, 4].map((k) => (
            <mesh key={k} position={[Math.cos((k / 5) * Math.PI * 2) * 0.017, Math.sin((k / 5) * Math.PI * 2) * 0.017, 0]} scale={[1, 1, 0.45]}>
              <sphereGeometry args={[0.013, 10, 8]} />
              {m(clip.color)}
            </mesh>
          ))}
          <mesh position={[0, 0, 0.004]} scale={[1, 1, 0.6]}>
            <sphereGeometry args={[0.01, 10, 8]} />
            {m('#ffd23f', 0.2)}
          </mesh>
        </group>
      )}
      {clip.kind === 'butterfly' && (
        <group>
          {[1, -1].map((s) => (
            <group key={s}>
              <mesh position={[0.018 * s, 0.01, 0]} rotation={[0, 0, s * 0.5]} scale={[1, 1.25, 0.25]}>
                <sphereGeometry args={[0.016, 10, 8]} />
                {m(clip.color, 0.1)}
              </mesh>
              <mesh position={[0.014 * s, -0.012, 0]} rotation={[0, 0, -s * 0.4]} scale={[0.8, 1, 0.25]}>
                <sphereGeometry args={[0.012, 10, 8]} />
                {m('#c9a7ff', 0.1)}
              </mesh>
            </group>
          ))}
          <mesh scale={[0.35, 1.3, 0.35]}>
            <sphereGeometry args={[0.012, 8, 6]} />
            {m('#5a4a7a')}
          </mesh>
        </group>
      )}
      {clip.kind === 'strawberry' && (
        <group>
          <mesh position={[0, -0.004, 0]} scale={[1, 1.15, 0.6]}>
            <sphereGeometry args={[0.02, 12, 10]} />
            {m(clip.color)}
          </mesh>
          {[-0.008, 0.008, 0].map((x, k) => (
            <mesh key={k} position={[x, k === 2 ? -0.014 : -0.002, 0.012]}>
              <sphereGeometry args={[0.0025, 4, 3]} />
              {m('#ffe27a')}
            </mesh>
          ))}
          <mesh position={[0, 0.019, 0]} scale={[1.3, 0.4, 0.6]}>
            <sphereGeometry args={[0.012, 8, 6]} />
            {m('#4caf50')}
          </mesh>
        </group>
      )}
    </G>
  );
}

/** the ribbon and clip Anet picked at the mirror (mount under the HD model's neck bone) */
export function HairPieces() {
  const equipped = useEquipped();
  const bow = hairBow(equipped.hairBow);
  const clip = hairClip(equipped.hairClip);
  return (
    <>
      {bow && <Ribbon bow={bow} at={HAIR_AT.bow} />}
      {clip && <Clip clip={clip} at={HAIR_AT.clip} />}
    </>
  );
}
