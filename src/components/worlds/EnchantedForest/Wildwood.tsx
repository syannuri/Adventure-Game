/**
 * Taman Rimba (Wildwood Park): the scenery of the new clearing west of the forest. The welcome arch
 * over the trail, the wooden fishing pier on Fern Lake, the Root Run course over the mud pit, and the
 * three hosts (Grandpa Koro the frog, Tita the hedgehog and Rio the fox) who run the games there.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COURSE_DEFS, COURSE_PLATFORMS, KORO, PIER, RIO, TITA, TRAIL, WATER_LEVEL, WILD_SIGN, inWild, terrainHeight } from './layout';
import { VillagerModel, type Parts, type Species } from './Festival';
import { BigMushroom } from './Props';
import { lumpy, prep } from './Trees';
import { player } from '../../../systems/playerState';
import { useGame } from '../../../systems/store';
import { angleDelta, damp } from '../../../utils/math';
import { tr } from '../../../i18n';
import { toast } from '../../gameplay/sidequests/wildCommon';

// ------------------------------------------------------------------ hosts

/** what each host is doing (the games set these) */
export const hostPose: Record<'koro' | 'tita' | 'rio', { cheer: boolean; face?: number }> = {
  koro: { cheer: false },
  tita: { cheer: false },
  rio: { cheer: false },
};

function Host({ id, species, cloth, x, z, face, extra }: { id: keyof typeof hostPose; species: Species; cloth: string; x: number; z: number; face: number; extra?: React.ReactNode }) {
  const parts = useRef<Parts | null>(null);
  const root = useRef<THREE.Group>(null!);
  const v = useMemo(() => ({ species, x: 0, z: 0, face: 0, act: 'watch' as const, scale: 1.45, cloth, phase: 0.2 }), [species, cloth]);
  const st = useRef({ face });
  const y = terrainHeight(x, z);
  useFrame(({ clock }, dt) => {
    const p = parts.current;
    if (!p) return;
    const t = clock.elapsedTime;
    const near = Math.hypot(player.position.x - x, player.position.z - z) < 7;
    const want = hostPose[id].face ?? (near ? Math.atan2(player.position.x - x, player.position.z - z) : face);
    st.current.face += angleDelta(st.current.face, want) * damp(4, dt);
    root.current.rotation.y = st.current.face;
    const cheer = hostPose[id].cheer;
    const hop = cheer ? Math.abs(Math.sin(t * 9)) * 0.22 : Math.abs(Math.sin(t * 2 + x)) * 0.04;
    p.root.position.set(0, hop, 0);
    p.armL.rotation.set(0, 0, cheer ? 2.6 + Math.sin(t * 12) * 0.3 : 0.35 + Math.sin(t * 1.7) * 0.08);
    p.armR.rotation.set(0, 0, cheer ? -2.6 - Math.sin(t * 12) * 0.3 : near ? -2.3 + Math.sin(t * 8) * 0.35 : -0.35);
    p.head.rotation.set(Math.sin(t * 0.9 + x) * 0.06, 0, Math.sin(t * 0.7) * 0.05);
  });
  return (
    <group position={[x, y, z]}>
      <group ref={root} rotation-y={face}>
        <VillagerModel v={v} onParts={(p) => (parts.current = p)} />
        {extra}
      </group>
    </group>
  );
}

/** Grandpa Koro's straw hat and bamboo rod */
const KoroExtra = (
  <>
    <mesh position={[0, 1.26, 0]} castShadow>
      <cylinderGeometry args={[0.42, 0.42, 0.03, 20]} />
      <meshStandardMaterial color="#e8c46a" roughness={0.9} />
    </mesh>
    <mesh position={[0, 1.35, 0]} castShadow>
      <cylinderGeometry args={[0.17, 0.22, 0.18, 16]} />
      <meshStandardMaterial color="#e8c46a" roughness={0.9} />
    </mesh>
    <mesh position={[0, 1.29, 0]}>
      <cylinderGeometry args={[0.225, 0.225, 0.05, 16]} />
      <meshStandardMaterial color="#d9442e" />
    </mesh>
    <mesh position={[-0.42, 0.95, 0.35]} rotation={[0.9, 0, 0.25]} castShadow>
      <cylinderGeometry args={[0.018, 0.028, 1.7, 8]} />
      <meshStandardMaterial color="#c8a25a" roughness={0.8} />
    </mesh>
  </>
);
/** Tita's butterfly net and sun hat */
const TitaExtra = (
  <>
    <mesh position={[-0.36, 0.95, 0.15]} rotation={[0.3, 0, 0.35]} castShadow>
      <cylinderGeometry args={[0.02, 0.02, 1.3, 8]} />
      <meshStandardMaterial color="#c8a25a" />
    </mesh>
    <mesh position={[-0.6, 1.58, 0.35]} rotation={[0.3, 0, 0.35]}>
      <torusGeometry args={[0.2, 0.025, 8, 20]} />
      <meshStandardMaterial color="#ffffff" />
    </mesh>
    <mesh position={[-0.6, 1.5, 0.37]} rotation={[0.3, 0, 0.35]}>
      <coneGeometry args={[0.19, 0.32, 16, 1, true]} />
      <meshStandardMaterial color="#c9f0ff" transparent opacity={0.6} side={THREE.DoubleSide} />
    </mesh>
    <mesh position={[0, 1.2, 0]} castShadow>
      <cylinderGeometry args={[0.36, 0.36, 0.03, 20]} />
      <meshStandardMaterial color="#ff8fb3" />
    </mesh>
    <mesh position={[0, 1.27, 0]}>
      <sphereGeometry args={[0.18, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial color="#ff8fb3" />
    </mesh>
  </>
);
/** Rio's whistle and sweatband */
const RioExtra = (
  <>
    <mesh position={[0, 1.06, 0]}>
      <torusGeometry args={[0.25, 0.04, 8, 20]} />
      <meshStandardMaterial color="#ff5a6e" />
    </mesh>
    <mesh position={[0, 0.62, 0.21]}>
      <boxGeometry args={[0.07, 0.05, 0.12]} />
      <meshStandardMaterial color="#ffd23f" metalness={0.5} roughness={0.3} />
    </mesh>
  </>
);

// ------------------------------------------------------------------ signs

function signTexture(lines: string[], bg = '#7a4a2a', fg = '#fff4d6') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 6;
  for (let y = 40; y < 256; y += 64) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    // shrink the text until it fits the board
    let size = i === 0 ? 76 : 44;
    do g.font = `bold ${size}px sans-serif`;
    while (g.measureText(l).width > 470 && --size > 12);
    g.fillText(l, 256, lines.length === 1 ? 128 : 88 + i * 92);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function Sign({ x, z, rot, lines, w = 2.2, h = 1.1, post = 1.4 }: { x: number; z: number; rot: number; lines: string[]; w?: number; h?: number; post?: number }) {
  const lang = useGame((s) => s.save.settings.language);
  const tex = useMemo(() => signTexture(lines), [lines.join('|'), lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={[x, terrainHeight(x, z), z]} rotation-y={rot}>
      {[-w * 0.38, w * 0.38].map((px) => (
        <mesh key={px} position={[px, post / 2, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.09, post, 8]} />
          <meshStandardMaterial color="#6b4428" />
        </mesh>
      ))}
      <mesh position={[0, post + h / 2 - 0.15, 0.06]} castShadow>
        <boxGeometry args={[w, h, 0.1]} />
        <meshStandardMaterial map={tex} roughness={0.8} />
      </mesh>
      <mesh position={[0, post + h / 2 - 0.15, -0.0]}>
        <boxGeometry args={[w + 0.1, h + 0.1, 0.06]} />
        <meshStandardMaterial color="#5a3820" />
      </mesh>
    </group>
  );
}

/** the welcome arch of bent branches over the trail, with leaves and flowers */
function Arch({ x, z, rot, span = 4.2, h = 3.4 }: { x: number; z: number; rot: number; span?: number; h?: number }) {
  const leaves = useMemo(() => {
    const out: { p: [number, number, number]; s: number; c: string }[] = [];
    for (let k = 0; k <= 18; k++) {
      const a = (k / 18) * Math.PI;
      out.push({ p: [Math.cos(a) * span * 0.5, h - span * 0.5 + Math.sin(a) * span * 0.5, 0], s: 0.32 + ((k * 7) % 5) * 0.04, c: k % 4 === 0 ? ['#ff8fb3', '#ffd23f', '#c9a7ff'][k % 3] : k % 2 ? '#4f9e45' : '#6fbf55' });
    }
    return out;
  }, [span, h]);
  return (
    <group position={[x, terrainHeight(x, z), z]} rotation-y={rot}>
      {[-span / 2, span / 2].map((px) => (
        <mesh key={px} position={[px, (h - span * 0.5) / 2, 0]} castShadow>
          <cylinderGeometry args={[0.13, 0.17, h - span * 0.5, 8]} />
          <meshStandardMaterial color="#7a5232" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, h - span * 0.5, 0]} castShadow>
        <torusGeometry args={[span / 2, 0.12, 8, 28, Math.PI]} />
        <meshStandardMaterial color="#7a5232" roughness={0.9} />
      </mesh>
      {leaves.map((l, i) => (
        <mesh key={i} position={l.p} scale={l.s} castShadow>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={l.c} roughness={0.8} flatShading />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ the pier

function Pier() {
  const len = PIER.x0 - PIER.x1 + 1.0;
  const cx = (PIER.x0 + PIER.x1) / 2 - 0.2;
  const planks = Math.round(len / 0.32);
  return (
    <group name="pier">
      {Array.from({ length: planks }, (_, k) => (
        <mesh key={k} position={[PIER.x1 - 0.7 + (k + 0.5) * (len / planks), PIER.top - 0.06, PIER.z]} castShadow receiveShadow>
          <boxGeometry args={[len / planks - 0.04, 0.1, PIER.half * 2]} />
          <meshStandardMaterial color={k % 3 ? '#b07a48' : '#9b6a3c'} roughness={0.9} />
        </mesh>
      ))}
      {[-1, 1].flatMap((side) =>
        [0, 0.33, 0.66, 1].map((t) => {
          const x = PIER.x1 - 0.4 + (len - 0.8) * t;
          const g = Math.min(terrainHeight(x, PIER.z), WATER_LEVEL) - 0.4;
          return (
            <mesh key={side + ':' + t} position={[x, (PIER.top + 0.35 + g) / 2, PIER.z + side * (PIER.half - 0.05)]} castShadow>
              <cylinderGeometry args={[0.08, 0.09, PIER.top + 0.35 - g, 8]} />
              <meshStandardMaterial color="#6b4428" roughness={0.95} />
            </mesh>
          );
        }),
      )}
      {/* a bucket of water for the catch and a little stool */}
      <group position={[cx + 1.5, PIER.top, PIER.z - 0.45]}>
        <mesh position={[0, 0.18, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.16, 0.36, 14]} />
          <meshStandardMaterial color="#4aa8ff" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.34, 0]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.18, 14]} />
          <meshStandardMaterial color="#7fd0e0" />
        </mesh>
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ the Root Run

function Course() {
  const rockGeo = useMemo(() => {
    const g = prep(new THREE.DodecahedronGeometry(1, 2));
    lumpy(g, 21, 0.08);
    return g;
  }, []);
  const logs = COURSE_DEFS.map((d, i) => ({ d, p: COURSE_PLATFORMS[i] })).filter((o) => o.d.kind === 'log');
  const a = logs[0].p;
  const b = logs[logs.length - 1].p;
  const logLen = Math.hypot(b.x - a.x, b.z - a.z) + 1.0;
  const logRot = Math.atan2(b.x - a.x, b.z - a.z);
  return (
    <group name="root-run">
      {COURSE_DEFS.map((d, i) => {
        const p = COURSE_PLATFORMS[i];
        const ground = terrainHeight(p.x, p.z);
        const h = p.top - ground;
        if (d.kind === 'mushroom') return <BigMushroom key={i} x={p.x} z={p.z} r={p.r} ground={ground} top={p.top} seed={4} />;
        if (d.kind === 'log') return null;
        if (d.kind === 'stone')
          return (
            <mesh key={i} geometry={rockGeo} position={[p.x, p.top - 0.42, p.z]} scale={[p.r * 1.05, 0.42 + h * 0.4, p.r * 1.05]} castShadow receiveShadow>
              <meshStandardMaterial color="#a3ab9c" roughness={0.9} />
            </mesh>
          );
        const deck = d.kind === 'deck';
        return (
          <group key={i} position={[p.x, ground, p.z]}>
            <mesh position={[0, h / 2 - 0.05, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[p.r * 0.95, p.r * 1.06, h + 0.1, 20]} />
              <meshStandardMaterial color={deck ? '#9b6a3c' : '#8b5d3d'} roughness={0.95} />
            </mesh>
            <mesh position={[0, h, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <circleGeometry args={[p.r * 0.95, 24]} />
              <meshStandardMaterial color={deck ? (i === 0 ? '#9df07a' : '#ffd23f') : '#e2b884'} roughness={0.9} />
            </mesh>
            {!deck &&
              [0.35, 0.62].map((rr) => (
                <mesh key={rr} position={[0, h + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[p.r * rr - 0.02, p.r * rr, 28]} />
                  <meshBasicMaterial color="#b98b5c" />
                </mesh>
              ))}
          </group>
        );
      })}
      {/* the log beam, resting on two forked posts */}
      <group position={[(a.x + b.x) / 2, (a.top + b.top) / 2 - 0.32, (a.z + b.z) / 2]} rotation-y={logRot}>
        <mesh rotation-x={Math.PI / 2 + Math.atan2(a.top - b.top, logLen)} castShadow receiveShadow>
          <cylinderGeometry args={[0.32, 0.36, logLen, 14]} />
          <meshStandardMaterial color="#8a5a36" roughness={0.95} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0, -1, s * logLen * 0.38]} castShadow>
            <cylinderGeometry args={[0.12, 0.15, 2.0, 8]} />
            <meshStandardMaterial color="#6b4428" />
          </mesh>
        ))}
      </group>
      {/* start and finish arches */}
      {[COURSE_DEFS[0], COURSE_DEFS[COURSE_DEFS.length - 1]].map((d, k) => (
        <group key={k} position={[d.x, terrainHeight(d.x, d.z) + d.h, d.z]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, 1.3, s * 1.45]} castShadow>
              <cylinderGeometry args={[0.07, 0.08, 2.6, 8]} />
              <meshStandardMaterial color="#fff4e0" />
            </mesh>
          ))}
          <mesh position={[0, 2.55, 0]}>
            <boxGeometry args={[0.12, 0.42, 3.0]} />
            <meshStandardMaterial color={k ? '#ff5a6e' : '#2fbf8f'} />
          </mesh>
          {Array.from({ length: 6 }, (_, j) => (
            <mesh key={j} position={[0, 2.22, -1.25 + j * 0.5]} rotation={[0, Math.PI / 2, Math.PI]}>
              <coneGeometry args={[0.12, 0.3, 3]} />
              <meshStandardMaterial color={['#ff5a6e', '#ffd23f', '#4aa8ff'][j % 3]} side={THREE.DoubleSide} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** the mud pit gently bubbles */
function MudBubbles() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const spots = useMemo(() => Array.from({ length: 14 }, (_, i) => ({ x: -86 - i * 1.6 + Math.sin(i * 3.1) * 0.5, z: 8.5 + Math.sin(i * 2.3) * 1.8, ph: i * 0.73 })), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    spots.forEach((s, i) => {
      const k = (t * 0.5 + s.ph) % 1;
      const sc = Math.sin(k * Math.PI) * 0.16;
      m.makeScale(sc, sc * 0.7, sc).setPosition(s.x, terrainHeight(s.x, s.z) + 0.02, s.z);
      ref.current.setMatrixAt(i, m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, spots.length]}>
      <sphereGeometry args={[1, 10, 8]} />
      <meshStandardMaterial color="#7a5433" roughness={0.3} />
    </instancedMesh>
  );
}

// ------------------------------------------------------------------ component

/** a little welcome toast the first time Anet walks into the park (each visit) */
function Welcome() {
  const shown = useRef(false);
  useFrame(() => {
    if (shown.current || !inWild(player.position.x, player.position.z, -2)) return;
    shown.current = true;
    toast(tr().wild.arrive, tr().wild.arriveText, '🌳', 3000);
  });
  return null;
}

export function Wildwood() {
  const lang = useGame((s) => s.save.settings.language);
  const t = useMemo(() => tr().wild, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const enter = TRAIL[TRAIL.length - 2];
  return (
    <group name="wildwood">
      <Arch x={enter[0] - 2.5} z={enter[1]} rot={Math.PI / 2} />
      <Sign x={WILD_SIGN.x} z={WILD_SIGN.z} rot={Math.PI / 2 - 0.3} lines={[t.sign, t.signSub]} w={2.6} h={1.25} />
      <Welcome />
      <Pier />
      <Course />
      <MudBubbles />
      <Sign x={PIER.x0 + 1.4} z={PIER.z - 2.6} rot={Math.PI / 2} lines={[t.fishSign]} w={1.8} h={0.7} post={1.1} />
      <Sign x={TITA.x + 1.4} z={TITA.z - 1.6} rot={Math.PI / 2} lines={[t.bugSign]} w={1.8} h={0.7} post={1.1} />
      <Sign x={RIO.x + 1.6} z={RIO.z - 1.4} rot={Math.PI / 2} lines={[t.runSign]} w={1.8} h={0.7} post={1.1} />
      <Host id="koro" species="frog" cloth="#4aa8ff" x={KORO.x} z={KORO.z} face={Math.PI / 2} extra={KoroExtra} />
      <Host id="tita" species="hedgehog" cloth="#ffd23f" x={TITA.x} z={TITA.z} face={Math.PI / 2 + 0.4} extra={TitaExtra} />
      <Host id="rio" species="fox" cloth="#2fbf8f" x={RIO.x} z={RIO.z} face={Math.PI / 2 + 0.5} extra={RioExtra} />
    </group>
  );
}
