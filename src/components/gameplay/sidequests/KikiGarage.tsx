/**
 * Kiki's garage (World 1), next to the jeep's parking spot: an open carport with a tool wall, paint
 * pots and a stack of tyres that Kiki sits on. Talking to Kiki brings the jeep under the roof and
 * opens the garage panel (paint, bonnet decoration, horn, flag: bought with golden acorns). While the
 * panel is open Anet stands beside the jeep and the camera looks at it, so every change shows at once.
 */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { getWorldPhysics, type CircleCollider } from '../../../systems/physics';
import { registerInteractable } from '../interaction/interactions';
import { GARAGE, terrainHeight } from '../../worlds/EnchantedForest/layout';
import { jeepControl } from '../vehicles/Jeep';
import { Kiki } from '../../characters/npc/Squirrel';
import { audio } from '../../audio/audioEngine';
import { tr } from '../../../i18n';
import { angleDelta, damp } from '../../../utils/math';

/** garage-local (x across the opening, z toward the front) -> world */
function gp(lx: number, lz: number) {
  const c = Math.cos(GARAGE.rot);
  const s = Math.sin(GARAGE.rot);
  return { x: GARAGE.x + lx * c + lz * s, z: GARAGE.z - lx * s + lz * c };
}
const GY = terrainHeight(GARAGE.x, GARAGE.z);
/** where Kiki sits (on the tyres, front left) and where Anet stands to talk to her */
const KIKI = gp(1.95, 0.9);
const TALK = gp(1.4, 3.4);
/** Anet's spot beside the jeep while the panel is open */
const STAND = gp(1.55, 2.3);

export const garage = { open: false, camDist: 0 };

const driving = () => useGame.getState().level.jeep.driving;

export function openGarage() {
  const g = useGame.getState();
  if (garage.open || driving()) return;
  garage.open = true;
  garage.camDist = cameraState.distance;
  // Kiki's helpers roll the jeep in under the roof
  jeepControl.place?.(GARAGE.x, GARAGE.z, GARAGE.rot);
  player.ride = { x: STAND.x, y: terrainHeight(STAND.x, STAND.z), z: STAND.z, facing: Math.atan2(GARAGE.x - STAND.x, GARAGE.z - STAND.z) };
  audio.sfx('magic', { volume: 0.5 });
  g.setOverlay('garage');
}

export function closeGarage() {
  if (!garage.open) return;
  garage.open = false;
  useGame.getState().setOverlay(null);
  player.ride = null;
  player.teleport(TALK.x, terrainHeight(TALK.x, TALK.z), TALK.z, GARAGE.rot + Math.PI);
  if (garage.camDist) cameraState.distance = garage.camDist;
}

function Carport() {
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ color: '#a8703f', roughness: 0.8 }), []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.85 }), []);
  const roof = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff8a5c', roughness: 0.7 }), []);
  const white = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fff4e0', roughness: 0.7 }), []);
  const tyre = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b2b33', roughness: 0.95 }), []);
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c9ccd6', roughness: 0.3, metalness: 0.6 }), []);
  const paints = ['#ff5a5a', '#4aa8ff', '#ff8fc8', '#4fd1a5', '#a77bff', '#ffd23f'];
  return (
    // local frame: x across the opening (-2..2), z from the back wall (-2) to the open front (+2)
    <group position={[GARAGE.x, GY, GARAGE.z]} rotation-y={GARAGE.rot}>
      {/* plank floor */}
      <mesh material={dark} position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[4.2, 0.08, 4.2]} />
      </mesh>
      {/* posts */}
      {[-2, 2].map((x) =>
        [-1.95, 1.95].map((z) => (
          <mesh key={`${x}${z}`} material={wood} position={[x, 1.5, z]} castShadow>
            <boxGeometry args={[0.18, 3.0, 0.18]} />
          </mesh>
        )),
      )}
      {/* back wall with a pegboard of tools */}
      <mesh material={wood} position={[0, 1.2, -2.0]} castShadow receiveShadow>
        <boxGeometry args={[4.1, 2.4, 0.12]} />
      </mesh>
      <mesh material={white} position={[0, 1.45, -1.92]}>
        <boxGeometry args={[2.4, 1.1, 0.04]} />
      </mesh>
      {/* wrench, spanner, hammer silhouettes */}
      <group position={[-0.7, 1.45, -1.88]} rotation-z={0.5}>
        <mesh material={metal}>
          <boxGeometry args={[0.08, 0.7, 0.03]} />
        </mesh>
        <mesh material={metal} position={[0, 0.38, 0]}>
          <torusGeometry args={[0.1, 0.035, 6, 12, Math.PI * 1.5]} />
        </mesh>
      </group>
      <group position={[0, 1.45, -1.88]}>
        <mesh material={dark}>
          <boxGeometry args={[0.07, 0.7, 0.03]} />
        </mesh>
        <mesh material={metal} position={[0, 0.36, 0]}>
          <boxGeometry args={[0.36, 0.12, 0.05]} />
        </mesh>
      </group>
      <group position={[0.7, 1.45, -1.88]} rotation-z={-0.4}>
        <mesh material={metal}>
          <boxGeometry args={[0.08, 0.7, 0.03]} />
        </mesh>
        <mesh material={metal} position={[0, -0.38, 0]}>
          <torusGeometry args={[0.1, 0.035, 6, 12, Math.PI * 1.5]} />
        </mesh>
      </group>
      {/* roof: two sloped halves with a scalloped orange edge */}
      {[-1, 1].map((sx) => (
        <mesh key={sx} material={roof} position={[sx * 1.1, 3.25, 0]} rotation-z={-sx * 0.32} castShadow>
          <boxGeometry args={[2.5, 0.1, 4.6]} />
        </mesh>
      ))}
      {Array.from({ length: 8 }, (_, k) => (
        <mesh key={k} material={k % 2 ? white : roof} position={[-2.0 + k * 0.57, 2.82, 2.25]} scale={[0.28, 0.16, 0.06]}>
          <sphereGeometry args={[1, 10, 6]} />
        </mesh>
      ))}
      {/* the sign over the opening: a big spanner */}
      <group position={[0, 3.55, 2.25]}>
        <mesh material={white}>
          <boxGeometry args={[1.8, 0.5, 0.08]} />
        </mesh>
        <mesh material={roof} position={[0, 0, 0.05]} rotation-z={Math.PI / 2}>
          <boxGeometry args={[0.12, 1.1, 0.04]} />
        </mesh>
        {[-0.6, 0.6].map((x) => (
          <mesh key={x} material={roof} position={[x, 0, 0.05]}>
            <torusGeometry args={[0.13, 0.05, 6, 12]} />
          </mesh>
        ))}
      </group>
      {/* paint pots along the left wall */}
      {paints.map((c, i) => (
        <group key={c} position={[-1.7, 0.08, -1.4 + i * 0.42]}>
          <mesh position={[0, 0.17, 0]} castShadow>
            <cylinderGeometry args={[0.15, 0.15, 0.34, 12]} />
            <meshStandardMaterial color="#e8e8ee" roughness={0.4} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.345, 0]}>
            <cylinderGeometry args={[0.14, 0.14, 0.02, 12]} />
            <meshStandardMaterial color={c} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.17, 0.151]}>
            <boxGeometry args={[0.16, 0.12, 0.005]} />
            <meshStandardMaterial color={c} />
          </mesh>
        </group>
      ))}
      {/* a stack of tyres at the front right: Kiki's seat */}
      {[0, 1, 2].map((k) => (
        <mesh key={k} material={tyre} position={[1.95, 0.2 + k * 0.26, 0.9]} rotation-x={Math.PI / 2} castShadow>
          <torusGeometry args={[0.26, 0.12, 8, 16]} />
        </mesh>
      ))}
    </group>
  );
}

export function KikiGarage() {
  useEffect(() => {
    const w = getWorldPhysics();
    // posts, back wall and the tyre stack (the front stays open for the jeep)
    const cols: CircleCollider[] = [
      ...[-2, 2].flatMap((x) => [-1.95, 1.95].map((z) => ({ ...gp(x, z), r: 0.25 }))),
      ...[-1.5, -0.5, 0.5, 1.5].map((x) => ({ ...gp(x, -2.05), r: 0.55 })),
      { ...gp(1.95, 0.9), r: 0.45 },
      { ...gp(-1.7, -0.4), r: 0.35 },
      { ...gp(-1.7, 0.4), r: 0.35 },
    ];
    w.colliders.push(...cols);
    const off = registerInteractable({
      id: 'kiki-garage',
      x: TALK.x,
      z: TALK.z,
      radius: 2.6,
      approach: 0.8,
      label: () => tr().garage.open,
      verb: 'talk',
      enabled: () => !driving() && !garage.open && !jeepControl.busy,
      onInteract: openGarage,
    });
    (window as unknown as { __anettGarage: unknown }).__anettGarage = { garage, openGarage, closeGarage, TALK, KIKI };
    return () => {
      off();
      w.colliders = w.colliders.filter((c) => !cols.includes(c));
      if (garage.open) {
        garage.open = false;
        player.ride = null;
      }
    };
  }, []);

  useFrame((_, rawDt) => {
    if (!garage.open) return;
    const dt = Math.min(rawDt, 0.05);
    // the panel was closed some other way (e.g. leaving the world)
    if (useGame.getState().overlay !== 'garage') {
      closeGarage();
      return;
    }
    // look at the jeep from the front-left so the bonnet, the paint and the flag all show
    cameraState.distance += (6.6 - cameraState.distance) * damp(2, dt);
    cameraState.pitch += (0.32 - cameraState.pitch) * damp(2, dt);
    cameraState.yaw += angleDelta(cameraState.yaw, GARAGE.rot - 0.6) * damp(2, dt);
  });

  return (
    <>
      <Carport />
      <group position={[KIKI.x, GY + 0.72, KIKI.z]} rotation-y={GARAGE.rot - 0.6}>
        <Kiki wx={KIKI.x} wz={KIKI.z} rot={GARAGE.rot - 0.6} />
      </group>
    </>
  );
}
