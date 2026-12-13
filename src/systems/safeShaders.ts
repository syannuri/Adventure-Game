import * as THREE from 'three';

/**
 * drei's <Sparkles> computes its alpha as `0.05 / distanceToCenter`, which is infinite on the one
 * pixel that lands exactly on a sparkle's centre. Blending turns that into NaN, and the bloom pass
 * then smears the NaN over the whole frame (a sudden dark-blue screen). Clamping alpha to 0..1 in a
 * chunk every built-in and drei material includes keeps those frames intact; for every other
 * material alpha is already in range, so nothing else changes.
 */
const GUARD = 'gl_FragColor.a = clamp( gl_FragColor.a, 0.0, 1.0 );\n';
if (!THREE.ShaderChunk.tonemapping_fragment.startsWith(GUARD)) {
  THREE.ShaderChunk.tonemapping_fragment = GUARD + THREE.ShaderChunk.tonemapping_fragment;
}
