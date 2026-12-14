/**
 * Sky things (dome, clouds, rainbow) drawn on the far plane, so they show however short the camera's
 * view distance is. The forest only draws what is closer than its fog (everything further is fog
 * coloured anyway), which saves the GPU a lot; these layers are the exception.
 */
import * as THREE from 'three';

/** for a ShaderMaterial's vertex shader: put the vertex on the far plane */
export const FAR_VERTEX = 'gl_Position.z = gl_Position.w;';

/** the same for a built-in material (Basic / Standard ...) */
export function onFarPlane<M extends THREE.Material>(m: M): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + FAR_VERTEX);
  };
  m.customProgramCacheKey = () => 'farSky';
  return m;
}
