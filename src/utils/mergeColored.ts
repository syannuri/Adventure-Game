/** Many small static pieces (flowers, pebbles ...) merged into one coloured mesh: one draw call. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Piece {
  geo: THREE.BufferGeometry;
  color: string;
  pos: [number, number, number];
  scale: number | [number, number, number];
  rot?: [number, number, number];
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export function mergeColored(pieces: Piece[]): THREE.BufferGeometry {
  const parts = pieces.map((pc) => {
    const g = (pc.geo.index ? pc.geo.toNonIndexed() : pc.geo.clone()) as THREE.BufferGeometry;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    _p.set(...pc.pos);
    if (typeof pc.scale === 'number') _s.setScalar(pc.scale);
    else _s.set(...pc.scale);
    _q.setFromEuler(_e.set(...(pc.rot ?? [0, 0, 0])));
    g.applyMatrix4(_m.compose(_p, _q, _s));
    _c.set(pc.color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([_c.r, _c.g, _c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
  const out = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  out.computeBoundingSphere();
  return out;
}
