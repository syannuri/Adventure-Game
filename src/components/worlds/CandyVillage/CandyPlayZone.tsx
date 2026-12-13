/**
 * The Candy Play Zone (Zona Main Permen): a lilac party lawn west of the village, reached along a
 * sprinkle path. A rainbow candy arch welcomes visitors; MC Mochi the marshmallow bunny hosts three
 * party challenges with the bunny, kitty and mouse rivals: Jelly Drop over the syrup pool, the
 * True-or-False Candy Quiz on the stage and Gumball Dodge in the candy-cane arena.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DODGE, DODGE_BTN, JELLY, JELLY_BTN, MOCHI, QUIZ, SYRUP_LEVEL, ZONE, ZONE_PATH, ZONE_SPRINKLES, inZone, terrainHeight } from './layout';
import { GroundSprinkles } from './CandyProps';
import { Host, Sign } from '../EnchantedForest/Wildwood';
import { JellyDrop } from '../../gameplay/candyzone/JellyDrop';
import { CandyQuiz } from '../../gameplay/candyzone/CandyQuiz';
import { CandyTower } from '../../gameplay/candyzone/CandyTower';
import { GumballDodge } from '../../gameplay/candyzone/GumballDodge';
import { mochiPose, toast } from '../../gameplay/candyzone/zoneCommon';
import { player } from '../../../systems/playerState';
import { useGame } from '../../../systems/store';
import { tr } from '../../../i18n';

const RAINBOW = ['#ff5a6e', '#ff9f43', '#ffd23f', '#5fd35f', '#4aa8ff', '#9b6bff'];
const SIGN = { bg: '#ff6fae', fg: '#ffffff', wood: '#ffffff', frame: '#e0458f', ground: terrainHeight };

/** MC Mochi's striped top hat and lollipop microphone */
const MochiExtra = (
  <>
    <mesh position={[0, 1.27, 0.02]} castShadow>
      <cylinderGeometry args={[0.3, 0.3, 0.03, 20]} />
      <meshStandardMaterial color="#e0458f" />
    </mesh>
    <mesh position={[0, 1.42, 0.02]} castShadow>
      <cylinderGeometry args={[0.17, 0.18, 0.28, 16]} />
      <meshStandardMaterial color="#ffffff" />
    </mesh>
    {[1.34, 1.46].map((y) => (
      <mesh key={y} position={[0, y, 0.02]}>
        <cylinderGeometry args={[0.185, 0.185, 0.045, 16]} />
        <meshStandardMaterial color="#ff6fae" />
      </mesh>
    ))}
    <group position={[-0.34, 0.72, 0.22]} rotation={[0.4, 0, 0.3]}>
      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.36, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0, 0.4, 0]} castShadow>
        <sphereGeometry args={[0.09, 14, 10]} />
        <meshStandardMaterial color="#ffcf3a" emissive="#ffcf3a" emissiveIntensity={0.2} />
      </mesh>
    </group>
    <mesh position={[0, 0.98, 0.16]}>
      <torusGeometry args={[0.06, 0.025, 8, 14]} />
      <meshStandardMaterial color="#e0458f" />
    </mesh>
  </>
);

/** the rainbow arch over the sprinkle path, on two candy-cane pillars */
function CandyArch({ x, z, rot }: { x: number; z: number; rot: number }) {
  const span = 4.6;
  const h = 3.2;
  return (
    <group position={[x, terrainHeight(x, z), z]} rotation-y={rot}>
      {[-span / 2, span / 2].map((px) => (
        <group key={px} position={[px, 0, 0]}>
          <mesh position={[0, h / 2, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.18, h, 12]} />
            <meshStandardMaterial color="#ffffff" roughness={0.35} />
          </mesh>
          {Array.from({ length: 7 }, (_, k) => (
            <mesh key={k} position={[0, 0.25 + k * 0.45, 0]} rotation-z={0.45}>
              <cylinderGeometry args={[0.17, 0.19, 0.14, 12]} />
              <meshStandardMaterial color="#ff5a6e" roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0, h + 0.15, 0]} castShadow>
            <sphereGeometry args={[0.3, 16, 12]} />
            <meshStandardMaterial color="#ffd23f" roughness={0.3} />
          </mesh>
        </group>
      ))}
      {RAINBOW.map((c, k) => (
        <mesh key={c} position={[0, h, 0]} castShadow>
          <torusGeometry args={[span / 2 - 0.05 - k * 0.11 + 0.3, 0.06, 8, 32, Math.PI]} />
          <meshStandardMaterial color={c} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/** the pink strawberry syrup in the jelly pool, gently shimmering */
function Syrup() {
  const mat = useRef<THREE.MeshStandardMaterial>(null!);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.emissiveIntensity = 0.18 + Math.sin(clock.elapsedTime * 1.7) * 0.06;
  });
  return (
    <mesh position={[JELLY.x, SYRUP_LEVEL, JELLY.z]} rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[JELLY.r + 0.4, 48]} />
      <meshStandardMaterial ref={mat} color="#ff7fb8" emissive="#ff4f9a" emissiveIntensity={0.2} roughness={0.08} metalness={0.1} transparent opacity={0.92} />
    </mesh>
  );
}

/** floating balloon bunches around the zone */
function Balloons() {
  const spots = useMemo(
    () =>
      [
        [JELLY.x + JELLY.r + 1.6, JELLY.z - 2.5],
        [QUIZ.x - QUIZ.w / 2 - 1.2, QUIZ.z + QUIZ.d / 2 + 0.6],
        [QUIZ.x + QUIZ.w / 2 + 1.2, QUIZ.z + QUIZ.d / 2 + 0.6],
        [DODGE.x - 1.5, DODGE.z - DODGE.r - 1.6],
        [ZONE.x + 6, ZONE.z + 1],
      ].map(([x, z], i) => ({ x, z, i })),
    [],
  );
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((g, i) => {
      if (g) g.position.y = Math.sin(clock.elapsedTime * 1.2 + i) * 0.12;
    });
  });
  return (
    <>
      {spots.map(({ x, z, i }) => (
        <group key={i} position={[x, terrainHeight(x, z), z]}>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.12, 0.14, 0.12, 10]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
          <group ref={(g) => (refs.current[i] = g)}>
            {[0, 1, 2].map((k) => {
              const bx = Math.cos(k * 2.1 + i) * 0.35;
              const bz = Math.sin(k * 2.1 + i) * 0.35;
              const by = 2.4 + k * 0.25;
              return (
                <group key={k}>
                  <mesh position={[bx / 2, by / 2, bz / 2]} rotation={[bz * 0.4, 0, -bx * 0.4]}>
                    <cylinderGeometry args={[0.006, 0.006, by, 4]} />
                    <meshBasicMaterial color="#ffffff" />
                  </mesh>
                  <mesh position={[bx, by + 0.3, bz]} scale={[1, 1.18, 1]} castShadow>
                    <sphereGeometry args={[0.32, 16, 12]} />
                    <meshStandardMaterial color={RAINBOW[(i * 2 + k) % RAINBOW.length]} roughness={0.25} />
                  </mesh>
                </group>
              );
            })}
          </group>
        </group>
      ))}
    </>
  );
}

/** turn a sign at (x, z) to face the middle of the lawn */
const faceZone = (x: number, z: number) => Math.atan2(ZONE.x + 4 - x, ZONE.z - z);

function Welcome() {
  const shown = useRef(false);
  useFrame(() => {
    if (shown.current || !inZone(player.position.x, player.position.z, -3)) return;
    shown.current = true;
    toast(tr().candyZone.arrive, tr().candyZone.arriveText, '🎪', 3000);
  });
  return null;
}

export function CandyPlayZone({ sprinkles }: { sprinkles: number }) {
  const lang = useGame((s) => s.save.settings.language);
  const t = useMemo(() => tr().candyZone, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  // the arch stands where the sprinkle path meets the edge of the lawn
  const [ax, az] = ZONE_PATH[ZONE_PATH.length - 2];
  const [bx, bz] = ZONE_PATH[ZONE_PATH.length - 1];
  const along = Math.atan2(bx - ax, bz - az);
  const arch = { x: ZONE.x + 20.2, z: 29.6 };
  return (
    <group name="candy-play-zone">
      <CandyArch x={arch.x} z={arch.z} rot={along} />
      <Sign x={arch.x - 2.4} z={arch.z + 3.4} rot={Math.PI / 2 - 0.2} lines={[t.sign, t.signSub]} w={2.8} h={1.3} {...SIGN} />
      <Welcome />
      <Syrup />
      <Balloons />
      <GroundSprinkles count={sprinkles} from={ZONE_SPRINKLES} />
      <Sign x={JELLY_BTN.x + 1.3} z={JELLY_BTN.z - 1.1} rot={faceZone(JELLY_BTN.x + 1.3, JELLY_BTN.z - 1.1)} lines={[t.jellySign]} w={1.9} h={0.72} post={1.1} {...SIGN} />
      <Sign x={DODGE_BTN.x + 0.3} z={DODGE_BTN.z + 1.5} rot={faceZone(DODGE_BTN.x + 0.3, DODGE_BTN.z + 1.5)} lines={[t.dodgeSign]} w={2.1} h={0.72} post={1.1} {...SIGN} bg="#4aa8ff" frame="#2a78c8" />
      <Sign x={MOCHI.x + 2.2} z={MOCHI.z - 0.6} rot={faceZone(MOCHI.x + 2.2, MOCHI.z - 0.6)} lines={[t.quizSign]} w={2.0} h={0.72} post={1.1} {...SIGN} bg="#9b6bff" frame="#6a3fc8" />
      <Host pose={mochiPose} species="bunny" cloth="#ff6fae" x={MOCHI.x} z={MOCHI.z} face={-Math.PI / 2 - 0.4} extra={MochiExtra} ground={terrainHeight} />
      <JellyDrop />
      <CandyTower />
      <CandyQuiz />
      <GumballDodge />
    </group>
  );
}
