/**
 * Anet's clothes at home: her everyday pinafore, pyjamas, a flowery kimono and a bath towel.
 *
 * The sculpted HD model is one textured mesh, so the outfits are painted on in its shader: the
 * mustard pinafore (and the striped T-shirt) are found by their colour and place on the body and
 * filled with the outfit's own pattern, keeping the sculpt's folds and shading; the boots become
 * slippers. Pyjamas and the kimono also cover the legs. Small extra pieces (the kimono's obi bow, a
 * towel wrapped round the hair) are separate meshes on the bones.
 *
 * The outfit is stored with the rest of what Anet wears (save.equipped.outfit), so friends in online
 * play see it too.
 */
import * as THREE from 'three';

export type OutfitId = 'main' | 'piyama' | 'kimono' | 'handuk';
export const OUTFITS: { id: OutfitId; icon: string }[] = [
  { id: 'main', icon: '👗' },
  { id: 'piyama', icon: '🌙' },
  { id: 'kimono', icon: '👘' },
  { id: 'handuk', icon: '🛁' },
];
export const OUTFIT_INDEX: Record<string, number> = { main: 0, piyama: 1, kimono: 2, handuk: 3 };
export const outfitOf = (eq: Record<string, string> | undefined): OutfitId => (eq?.outfit && eq.outfit in OUTFIT_INDEX ? (eq.outfit as OutfitId) : 'main');

/** uniforms shared by one HD material */
export function outfitUniforms() {
  return { uOutfit: { value: 0 } };
}

/**
 * Patch the HD material: vSculpt carries the bind-pose (sculpt space) position, the fragment shader
 * swaps clothing colours for the outfit. Sculpt space: feet at y 0, knees ~0.32, hips 0.6,
 * shoulders 1.02, neck 1.07; x to Anet's left, z forward.
 */
export function patchOutfitShader(mat: THREE.MeshStandardMaterial, u: ReturnType<typeof outfitUniforms>) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.uOutfit = u.uOutfit;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSculpt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_SKINNING\nvSculpt = (bindMatrix * vec4(position, 1.0)).xyz;\n#else\nvSculpt = position;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSculpt;
uniform int uOutfit;
vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }
float dotsAt(vec2 p, float r) { vec2 f = fract(p) - 0.5; return 1.0 - smoothstep(r - 0.03, r + 0.03, length(f)); }
float flower(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5 + (fract(sin(dot(cell, vec2(12.9, 78.2))) * 43758.5) - 0.5) * 0.25;
  float a = atan(f.y, f.x);
  float r = length(f);
  float petal = 0.24 + 0.08 * cos(a * 5.0);
  return 1.0 - smoothstep(petal - 0.03, petal + 0.02, r);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
if (uOutfit > 0) {
  vec3 sc = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  float mx = max(sc.r, max(sc.g, sc.b));
  float mn = min(sc.r, min(sc.g, sc.b));
  float sat = (mx - mn) / max(mx, 0.001);
  float lum = dot(sc, vec3(0.299, 0.587, 0.114));
  vec3 P = vSculpt;
  // mustard pinafore + yellow stripes: warm, strongly coloured, between the knees and the shoulders
  float warm = step(sc.b + 0.08, sc.g) * step(sc.g, sc.r + 0.06);
  float body = smoothstep(0.3, 0.36, P.y) * (1.0 - smoothstep(1.03, 1.08, P.y));
  float fabric = warm * smoothstep(0.45, 0.6, sat) * smoothstep(0.38, 0.5, mx) * body;
  // white T-shirt stripes on the chest and the short sleeves
  float shirtZone = smoothstep(0.82, 0.86, P.y) * (1.0 - smoothstep(1.05, 1.09, P.y)) * (1.0 - smoothstep(0.24, 0.27, abs(P.x)));
  float white = (1.0 - smoothstep(0.16, 0.24, sat)) * smoothstep(0.62, 0.72, mx) * shirtZone;
  float shirt = max(white, warm * smoothstep(0.4, 0.55, sat) * shirtZone);
  // boots and socks
  float feet = 1.0 - smoothstep(0.13, 0.16, P.y);
  // bare legs between the boots and the hem (pyjama trousers / the long kimono)
  float skin = smoothstep(0.18, 0.3, sat) * (1.0 - smoothstep(0.42, 0.5, sat)) * smoothstep(0.5, 0.6, mx);
  float legs = skin * smoothstep(0.13, 0.17, P.y) * (1.0 - smoothstep(0.4, 0.44, P.y)) * (1.0 - smoothstep(0.17, 0.2, abs(P.x)));
  float shade = clamp(lum / mix(0.5, 0.82, white), 0.45, 1.25);
  float ang = atan(P.x, P.z);
  vec2 uv = vec2(ang * 1.6, P.y * 9.0);
  vec3 cloth = vec3(1.0);
  vec3 shoe = vec3(1.0);
  vec3 top = vec3(1.0);
  float coverLegs = 0.0;
  if (uOutfit == 1) {
    // pyjamas: soft blue with white dots and little yellow moons
    cloth = mix(toLin(vec3(0.56, 0.71, 1.0)), vec3(1.0), dotsAt(uv * 1.3, 0.16));
    cloth = mix(cloth, toLin(vec3(1.0, 0.85, 0.35)), dotsAt(uv * 0.65 + 0.37, 0.1));
    top = cloth;
    shoe = toLin(vec3(1.0, 0.62, 0.75));
    coverLegs = 1.0;
  } else if (uOutfit == 2) {
    // kimono: pink with white and yellow blossoms, a purple obi sash at the waist, white collar
    vec3 pink = toLin(vec3(1.0, 0.56, 0.72));
    cloth = mix(pink, vec3(1.0), flower(uv * 0.9));
    cloth = mix(cloth, toLin(vec3(1.0, 0.85, 0.3)), flower(uv * 0.9 + vec2(0.5, 0.5)) * 0.9);
    float obi = smoothstep(0.62, 0.64, P.y) * (1.0 - smoothstep(0.73, 0.75, P.y));
    cloth = mix(cloth, toLin(vec3(0.48, 0.37, 0.82)), obi);
    cloth = mix(cloth, toLin(vec3(1.0, 0.83, 0.3)), obi * (1.0 - smoothstep(0.006, 0.012, abs(P.y - 0.685))));
    // the crossed collar: a white band in a V on the chest
    float vline = abs(abs(P.x) - (1.04 - P.y) * 0.55);
    float collar = (1.0 - smoothstep(0.018, 0.026, vline)) * smoothstep(0.8, 0.84, P.y) * step(0.0, P.z);
    top = mix(cloth, vec3(0.97), collar);
    cloth = mix(cloth, vec3(0.97), collar);
    shoe = vec3(0.95);
    coverLegs = 1.0;
  } else {
    // bath towel: fluffy white-pink terry with a stripe; bare shoulders and legs
    float terry = 0.92 + 0.08 * sin(P.y * 420.0) * sin(ang * 60.0);
    cloth = toLin(vec3(1.0, 0.86, 0.92)) * terry;
    cloth = mix(cloth, toLin(vec3(1.0, 0.56, 0.72)), (1.0 - smoothstep(0.012, 0.02, abs(P.y - 0.48))));
    vec3 skinC = toLin(vec3(0.97, 0.82, 0.72));
    cloth = mix(cloth, skinC, smoothstep(0.88, 0.9, P.y));
    top = mix(cloth, skinC, smoothstep(0.17, 0.2, abs(P.x)));
    shoe = toLin(vec3(1.0, 0.62, 0.75));
  }
  vec3 outc = cloth * shade;
  diffuseColor.rgb = mix(diffuseColor.rgb, outc, clamp(fabric, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, top * shade, clamp(shirt, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, shoe * clamp(lum / 0.45, 0.5, 1.2), feet);
  diffuseColor.rgb = mix(diffuseColor.rgb, cloth * clamp(lum / 0.75, 0.55, 1.15), legs * coverLegs);
}`,
      );
  };
  mat.customProgramCacheKey = () => 'anet-outfit';
  mat.needsUpdate = true;
}
