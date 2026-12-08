// cute monster for online friends: feet on y=0, centred, scaled, simplified, webp textures, meshopt
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, textureCompress, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [, , inp, out, ratioArg, rotArg, heightArg] = process.argv;
const HEIGHT = Number(heightArg || 1.3);
const ROT = Number(rotArg || 0); // quarter turns around Y
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp);
for (const t of doc.getRoot().listTextures()) { const s = t.getSize(); console.log('tex', t.getMimeType(), s, [...doc.getRoot().listMaterials()[0].listParents()].length); }
const m = doc.getRoot().listMaterials()[0];
console.log('mat', { base: !!m.getBaseColorTexture(), normal: !!m.getNormalTexture(), mr: !!m.getMetallicRoughnessTexture(), metal: m.getMetallicFactor(), rough: m.getRoughnessFactor() });
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const pos = prim.getAttribute('POSITION'), nrm = prim.getAttribute('NORMAL');
const n = pos.getCount(), p = [0, 0, 0], q = [0, 0, 0];
const rot = (v) => { let [x, y, z] = v; for (let k = 0; k < ((ROT % 4) + 4) % 4; k++) [x, z] = [z, -x]; return [x, y, z]; };
let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
for (let i = 0; i < n; i++) { const r = rot(pos.getElement(i, p)); for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], r[a]); max[a] = Math.max(max[a], r[a]); } }
const s = HEIGHT / (max[1] - min[1]);
const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
for (let i = 0; i < n; i++) {
  const r = rot(pos.getElement(i, p));
  pos.setElement(i, [(r[0] - cx) * s, (r[1] - min[1]) * s, (r[2] - cz) * s]);
  if (nrm) nrm.setElement(i, rot(nrm.getElement(i, q)));
}
/** simplify on position-welded topology (the AI texture atlas is in thousands of islands, which
 * blocks a normal simplify), then give each output corner the original vertex whose UV fits the
 * other two corners best */
function seamlessSimplify(ratio) {
  return (d) => {
    const pr = d.getRoot().listMeshes()[0].listPrimitives()[0];
    const P = new Float32Array(pr.getAttribute('POSITION').getArray());
    const UV = pr.getAttribute('TEXCOORD_0').getArray(), N = pr.getAttribute('NORMAL').getArray();
    const I = new Uint32Array(pr.getIndices().getArray());
    const nv = P.length / 3;
    // attributes for the error metric: uv (seams may move only where the texture allows) + normal
    const A = new Float32Array(nv * 5);
    for (let i = 0; i < nv; i++) { A[i * 5] = UV[i * 2]; A[i * 5 + 1] = UV[i * 2 + 1]; A[i * 5 + 2] = N[i * 3]; A[i * 5 + 3] = N[i * 3 + 1]; A[i * 5 + 4] = N[i * 3 + 2]; }
    const target = Math.floor((I.length / 3) * ratio) * 3;
    const flags = (process.env.FLAGS || 'Permissive,Prune').split(',').filter(Boolean);
    const W = Number(process.env.UVW || 1);
    const [out, err] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, 5, [W, W, 0.3, 0.3, 0.3], null, target, Number(process.env.ERR || 0.05), flags);
    console.log('simplify', I.length / 3, '->', out.length / 3, 'err', err.toFixed(4), flags.join('+'));
    pr.getIndices().setArray(out);
  };
}

console.log('size', ((max[0] - min[0]) * s).toFixed(2), HEIGHT, ((max[2] - min[2]) * s).toFixed(2));
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
await doc.transform(
  weld(),
  seamlessSimplify(Number(ratioArg || 0.25)),
  dedup(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }),
  reorder({ encoder: MeshoptEncoder }),
  quantize(),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
const p2 = doc.getRoot().listMeshes()[0].listPrimitives()[0];
console.log('verts', p2.getAttribute('POSITION').getCount(), 'tris', p2.getIndices().getCount() / 3);
