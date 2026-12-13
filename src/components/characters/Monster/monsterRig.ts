/**
 * The leafy monster's GLB has no skeleton, so it is rigged here: the mesh is copied into a SkinnedMesh and every
 * vertex is weighted to a small skeleton (hips, two legs, spine, head, two arms and the waving forearm) from where
 * it sits on the model. The monster can then walk with real steps, swing its arms and nod like Anet.
 *
 * Model space (after the GLB node transform): feet at y = 0, top of the leaves at y = 1.3, facing +z.
 */
import * as THREE from 'three';

export type MonsterBone = 'root' | 'hips' | 'legL' | 'legR' | 'spine' | 'head' | 'armL' | 'armR' | 'foreR';

/** where each joint pivots, in model space */
const CX = -0.03;
const CZ = -0.04;
export const JOINTS: Record<MonsterBone, [number, number, number]> = {
  root: [CX, 0, CZ],
  hips: [CX, 0.42, CZ],
  legL: [CX - 0.13, 0.36, CZ],
  legR: [CX + 0.13, 0.36, CZ],
  spine: [CX, 0.58, CZ],
  head: [CX, 0.86, CZ],
  armL: [-0.2, 0.72, -0.05],
  armR: [0.15, 0.74, -0.05],
  foreR: [0.27, 0.64, -0.05],
};
const PARENT: Record<MonsterBone, MonsterBone | null> = {
  root: null,
  hips: 'root',
  legL: 'hips',
  legR: 'hips',
  spine: 'hips',
  head: 'spine',
  armL: 'spine',
  armR: 'spine',
  foreR: 'armR',
};
export const BONES = Object.keys(JOINTS) as MonsterBone[];

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** distance from p to the segment a-b */
function segDist(px: number, py: number, pz: number, a: number[], b: number[]) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const t = Math.min(1, Math.max(0, ((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / (abx * abx + aby * aby + abz * abz)));
  const dx = px - a[0] - abx * t, dy = py - a[1] - aby * t, dz = pz - a[2] - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** the waving arm, as two bones' worth of capsule */
const SHOULDER_R = [0.13, 0.75, -0.05];
const ELBOW_R = [0.28, 0.63, -0.05];
const HAND_R = [0.32, 0.89, -0.04];
/** the arm resting on the hip */
const SHOULDER_L = [-0.2, 0.74, -0.05];
const ELBOW_L = [-0.34, 0.53, -0.05];
const HAND_L = [-0.24, 0.43, -0.03];

/** weights for one vertex: [bone index, weight] pairs */
export function weightsAt(x: number, y: number, z: number): [MonsterBone, number][] {
  const w: Partial<Record<MonsterBone, number>> = {};
  // the waving arm (right): upper arm and forearm/hand
  const dUpR = segDist(x, y, z, SHOULDER_R, ELBOW_R);
  const dFoR = segDist(x, y, z, ELBOW_R, HAND_R);
  const outR = ss(0.13, 0.19, x); // away from the body side
  // (the head's leaves sit just behind the raised hand: keep them on the head)
  const armR = (dUpR < 0.1 || (dFoR < 0.08 && z > -0.1)) ? outR : 0;
  // the hip arm (left)
  const dL = Math.min(segDist(x, y, z, SHOULDER_L, ELBOW_L), segDist(x, y, z, ELBOW_L, HAND_L));
  const armL = dL < 0.09 ? ss(-0.17, -0.23, x) : 0;
  // legs and head by height
  const leg = 1 - ss(0.28, 0.42, y);
  const head = ss(0.68, 0.8, y);
  const spine = ss(0.46, 0.62, y);
  let rest = 1;
  if (armR > 0) {
    const fore = ss(-0.02, 0.03, dUpR - dFoR) * ss(0.64, 0.7, y);
    w.foreR = armR * fore;
    w.armR = armR * (1 - fore);
    rest -= armR;
  }
  if (armL > 0) {
    w.armL = armL;
    rest -= armL;
  }
  if (rest > 0) {
    const lg = leg * rest;
    if (lg > 0) w[x < CX ? 'legL' : 'legR'] = lg;
    const up = rest - lg;
    w.head = up * head;
    w.spine = up * (1 - head) * spine;
    w.hips = up * (1 - head) * (1 - spine);
  }
  return (Object.entries(w) as [MonsterBone, number][]).filter(([, v]) => v > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
}

export interface MonsterRig {
  object: THREE.Group;
  bones: Record<MonsterBone, THREE.Bone>;
}

/** copy every mesh of the loaded model into one skinned, rigged group */
export function rigMonster(scene: THREE.Object3D): MonsterRig {
  scene.updateMatrixWorld(true);
  const bones = {} as Record<MonsterBone, THREE.Bone>;
  for (const b of BONES) {
    const bone = new THREE.Bone();
    bone.name = b;
    bones[b] = bone;
  }
  for (const b of BONES) {
    const p = PARENT[b];
    const at = JOINTS[b];
    if (p) {
      const pa = JOINTS[p];
      bones[b].position.set(at[0] - pa[0], at[1] - pa[1], at[2] - pa[2]);
      bones[p].add(bones[b]);
    } else bones[b].position.set(...at);
  }
  const index = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<MonsterBone, number>;
  const object = new THREE.Group();
  object.add(bones.root);
  const skeleton = new THREE.Skeleton(BONES.map((b) => bones[b]));
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    const src = o as THREE.Mesh;
    if (!src.isMesh) return;
    // bake the node transform into plain float attributes (the GLB is quantized)
    const g0 = src.geometry;
    const geo = new THREE.BufferGeometry();
    const pos = g0.getAttribute('position');
    const nrm = g0.getAttribute('normal');
    const uv = g0.getAttribute('uv');
    const n = pos.count;
    const P = new Float32Array(n * 3);
    const N = new Float32Array(n * 3);
    const nm = new THREE.Matrix3().getNormalMatrix(src.matrixWorld);
    const skinI = new Uint16Array(n * 4);
    const skinW = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(src.matrixWorld);
      P[i * 3] = v.x;
      P[i * 3 + 1] = v.y;
      P[i * 3 + 2] = v.z;
      if (nrm) {
        v.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
        N[i * 3] = v.x;
        N[i * 3 + 1] = v.y;
        N[i * 3 + 2] = v.z;
      }
      const ws = weightsAt(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      let sum = 0;
      for (const [, wt] of ws) sum += wt;
      ws.forEach(([b, wt], k) => {
        skinI[i * 4 + k] = index[b];
        skinW[i * 4 + k] = wt / (sum || 1);
      });
      if (!ws.length) {
        skinI[i * 4] = index.hips;
        skinW[i * 4] = 1;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    if (nrm) geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    if (uv) {
      const U = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        U[i * 2] = uv.getX(i);
        U[i * 2 + 1] = uv.getY(i);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    }
    if (g0.index) geo.setIndex(g0.index);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    geo.computeBoundingSphere();
    const mesh = new THREE.SkinnedMesh(geo, src.material);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    object.add(mesh);
    object.updateMatrixWorld(true);
    mesh.bind(skeleton);
  });
  return { object, bones };
}
