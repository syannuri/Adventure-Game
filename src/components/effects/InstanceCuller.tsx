/**
 * Draws only the instances (trees, bushes, grass ...) that are near enough and in front of the
 * camera. Static instanced meshes opt in with `userData={{ cull: true }}`: their full list of
 * instances is remembered, and a few times a second the ones inside a slightly widened view are
 * copied to the front of the buffers and `count` is set to how many there are.
 */
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface Src {
  matrices: Float32Array;
  colors: Float32Array | null;
  /** each instance's centre and radius */
  spheres: Float32Array;
  n: number;
}

const _m = new THREE.Matrix4();
const _s = new THREE.Sphere();

function snapshot(mesh: THREE.InstancedMesh): Src {
  mesh.updateWorldMatrix(true, false);
  const n = mesh.count;
  const matrices = new Float32Array(mesh.instanceMatrix.array.subarray(0, n * 16));
  const colors = mesh.instanceColor ? new Float32Array((mesh.instanceColor.array as Float32Array).subarray(0, n * 3)) : null;
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const gs = mesh.geometry.boundingSphere!;
  const spheres = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    _m.fromArray(matrices, i * 16).premultiply(mesh.matrixWorld);
    _s.copy(gs).applyMatrix4(_m);
    spheres.set([_s.center.x, _s.center.y, _s.center.z, _s.radius], i * 4);
  }
  return { matrices, colors, spheres, n };
}

export function InstanceCuller({ every = 0.12, widen = 22 }: { every?: number; widen?: number }) {
  const { camera, scene } = useThree();
  const meshes = useRef<THREE.InstancedMesh[]>([]);
  const src = useMemo(() => new WeakMap<THREE.InstancedMesh, Src>(), []);
  const wait = useRef(0);
  const find = useRef(0);
  const cullCam = useMemo(() => new THREE.PerspectiveCamera(), []);
  const frustum = useMemo(() => new THREE.Frustum(), []);
  const pv = useMemo(() => new THREE.Matrix4(), []);
  const last = useMemo(() => new THREE.Vector3(1e9, 0, 0), []);
  const lastQ = useMemo(() => new THREE.Quaternion(), []);
  useFrame((_, dt) => {
    // look for (new) opted-in meshes now and then
    find.current -= dt;
    if (find.current <= 0) {
      find.current = 2;
      const list: THREE.InstancedMesh[] = [];
      scene.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh && o.userData.cull) list.push(o as THREE.InstancedMesh);
      });
      meshes.current = list;
    }
    wait.current -= dt;
    const cam = camera as THREE.PerspectiveCamera;
    const moved = last.distanceToSquared(cam.position) > 4 || lastQ.angleTo(cam.quaternion) > 0.25;
    if (wait.current > 0 && !moved) return;
    wait.current = every;
    last.copy(cam.position);
    lastQ.copy(cam.quaternion);
    // a wider view than the camera's, so turning does not show things popping in
    cullCam.fov = Math.min(170, cam.fov + widen);
    cullCam.aspect = cam.aspect;
    cullCam.near = 0.1;
    cullCam.far = cam.far + 6;
    cullCam.updateProjectionMatrix();
    cullCam.position.copy(cam.position);
    cullCam.quaternion.copy(cam.quaternion);
    cullCam.position.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion), 4);
    cullCam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(cullCam.projectionMatrix, cullCam.matrixWorldInverse));
    const planes = frustum.planes;
    for (const mesh of meshes.current) {
      let s = src.get(mesh);
      if (!s) {
        // the owner filled the buffers in a layout effect, before the first frame
        s = snapshot(mesh);
        src.set(mesh, s);
        mesh.frustumCulled = false;
      }
      const dst = mesh.instanceMatrix.array as Float32Array;
      const dstC = mesh.instanceColor ? (mesh.instanceColor.array as Float32Array) : null;
      let k = 0;
      const sp = s.spheres;
      for (let i = 0; i < s.n; i++) {
        const x = sp[i * 4];
        const y = sp[i * 4 + 1];
        const z = sp[i * 4 + 2];
        const r = sp[i * 4 + 3];
        let inside = true;
        for (let p = 0; p < 6; p++) {
          const pl = planes[p];
          if (pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant < -r) {
            inside = false;
            break;
          }
        }
        if (!inside) continue;
        dst.set(s.matrices.subarray(i * 16, i * 16 + 16), k * 16);
        if (dstC && s.colors) dstC.set(s.colors.subarray(i * 3, i * 3 + 3), k * 3);
        k++;
      }
      mesh.count = k;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, k * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor && dstC) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, k * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  });
  return null;
}
