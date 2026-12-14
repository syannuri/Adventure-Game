/**
 * Showing the way to the place picked on the big map:
 *  - a big bouncing arrow on the ground just in front of Anet, pointing at it
 *  - a trail of glowing dots on the ground leading off towards it
 *  - a tall beam of light over the place itself, seen from far away (with a pulsing ring at its foot)
 * It all goes away when she gets there (the minimap then cheers) or the way is cancelled.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../systems/store';
import { player } from '../../systems/playerState';
import { getWorldPhysics } from '../../systems/physics';
import { waypoint } from '../../systems/mapWaypoint';

const DOTS = 12;
const PINK = '#ff5fa8';

function arrowShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.75);
  s.lineTo(0.55, 0.1);
  s.lineTo(0.22, 0.1);
  s.lineTo(0.22, -0.6);
  s.lineTo(-0.22, -0.6);
  s.lineTo(-0.22, 0.1);
  s.lineTo(-0.55, 0.1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
  // lie it flat, tip pointing along +z
  g.rotateX(Math.PI / 2);
  g.translate(0, 0.06, 0);
  return g;
}

export function MapGuide() {
  const arrow = useRef<THREE.Group>(null!);
  const dots = useRef<THREE.InstancedMesh>(null!);
  const beam = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const geo = useMemo(() => arrowShape(), []);
  const mats = useMemo(
    () => ({
      arrow: new THREE.MeshStandardMaterial({ color: PINK, emissive: PINK, emissiveIntensity: 0.55, roughness: 0.4 }),
      rim: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      dot: new THREE.MeshBasicMaterial({ color: '#fff3a8', transparent: true, opacity: 0.95, depthWrite: false }),
      beam: new THREE.MeshBasicMaterial({ color: '#ff8fc8', transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
      core: new THREE.MeshBasicMaterial({ color: '#fff0f8', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      ring: new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
    }),
    [],
  );
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const g = useGame.getState();
    const w = waypoint.cur;
    const on = !!w && w.world === g.worldId && g.screen === 'playing' && !g.cinematic;
    arrow.current.visible = on;
    dots.current.visible = on;
    beam.current.visible = on;
    if (!on || !w) return;
    const world = getWorldPhysics();
    const h = (x: number, z: number) => world.height(x, z);
    const p = player.position;
    const dx = w.x - p.x;
    const dz = w.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d;
    const uz = dz / d;
    const yaw = Math.atan2(ux, uz);
    // the arrow: on the ground a step and a half ahead, bouncing towards the place
    const lead = Math.min(1.8, d * 0.5) + Math.sin(t * 5) * 0.15;
    const ax = p.x + ux * lead;
    const az = p.z + uz * lead;
    const groundY = player.ride ? p.y : Math.max(h(ax, az), p.y - 0.6);
    arrow.current.position.set(ax, groundY + 0.25 + Math.abs(Math.sin(t * 5)) * 0.12, az);
    arrow.current.rotation.set(0, yaw, 0);
    // the dots: a trail on the ground running off ahead, flowing towards the place
    const flow = (t * 1.6) % 1;
    for (let i = 0; i < DOTS; i++) {
      const s = 2.6 + (i + flow) * 1.5;
      if (s > d - 0.5) {
        m4.makeScale(0, 0, 0);
        dots.current.setMatrixAt(i, m4);
        continue;
      }
      const x = p.x + ux * s;
      const z = p.z + uz * s;
      const fade = 1 - (i + flow) / DOTS;
      const r = 0.13 + fade * 0.07;
      v.set(x, h(x, z) + 0.12, z);
      sc.set(r, r, r);
      m4.compose(v, q, sc);
      dots.current.setMatrixAt(i, m4);
    }
    dots.current.instanceMatrix.needsUpdate = true;
    // the beam of light over the place
    beam.current.position.set(w.x, h(w.x, w.z), w.z);
    const k = (t * 0.8) % 1;
    ring.current.scale.setScalar(1 + k * 2.2);
    mats.ring.opacity = 0.85 * (1 - k);
    mats.beam.opacity = 0.26 + Math.sin(t * 3) * 0.06;
  });

  return (
    <>
      <group ref={arrow} visible={false} name="map-guide-arrow">
        <mesh geometry={geo} material={mats.arrow} castShadow />
        <mesh geometry={geo} material={mats.rim} scale={[1.18, 0.6, 1.18]} position-y={-0.03} />
      </group>
      <instancedMesh ref={dots} args={[undefined, undefined, DOTS]} material={mats.dot} visible={false} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>
      <group ref={beam} visible={false} name="map-guide-beam">
        <mesh material={mats.beam} position-y={20}>
          <cylinderGeometry args={[1.3, 1.3, 40, 20, 1, true]} />
        </mesh>
        <mesh material={mats.core} position-y={20}>
          <cylinderGeometry args={[0.45, 0.45, 40, 12, 1, true]} />
        </mesh>
        <mesh ref={ring} material={mats.ring} rotation-x={-Math.PI / 2} position-y={0.15}>
          <ringGeometry args={[1.2, 1.55, 32]} />
        </mesh>
      </group>
    </>
  );
}
