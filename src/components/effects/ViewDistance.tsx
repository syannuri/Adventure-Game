/**
 * The camera's view distance follows the fog: anything past the end of the fog is fog coloured
 * anyway, so it is not drawn at all (the sky layers are drawn on the far plane, see farSky.ts).
 * Stars, which are points, ride along with the camera instead.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export function ViewDistance({ margin = 12 }: { margin?: number }) {
  const { camera, scene } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const before = cam.far;
    return () => {
      cam.far = before;
      cam.updateProjectionMatrix();
    };
  }, [camera]);
  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const fog = scene.fog as THREE.Fog | null;
    if (!fog || !('far' in fog)) return;
    const far = Math.max(40, fog.far + margin);
    if (Math.abs(cam.far - far) > 0.5) {
      cam.far = far;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/** a group that stays centred on the camera (for the stars) */
export function FollowCameraGroup({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null!);
  const { camera } = useThree();
  useFrame(() => ref.current.position.copy(camera.position));
  return <group ref={ref}>{children}</group>;
}
