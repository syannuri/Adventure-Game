import { useMemo } from 'react';
import * as THREE from 'three';
import { toLocal } from './houseLayout';
import { homeFlat, LOW_POOL, POND_Y, rapidsLevel, rapidsQuery, campMask, CAMP_HILL, CAMP_PATH_HALF, CAMP_POND, CAMP_ROCK, CAMPFIRE, cliffMask, distToCampPath, RIVER_HALF, riverQuery, BROOK_GLADE, BROOK_HALF, brookDist, hippoMask, OVAL, ovalQuery, STAND, BUG_MEADOW, COURSE_HALF, creekDepth, GIANT, distToCourse, distToPath, distToRoad, distToTrail, LAKE, MAIN_R, MEADOW, mudAt, parkMask, PARTY, PLAZA, POND, ROAD_HALF, STREAM_HALF, streamQuery, terrainHeight, TRACK_HALF, trackQuery, VALLEY, WILD } from './layout';
import { mulberry32, smoothstep } from '../../../utils/math';

/** Adds natural variation to the ground colour: soft grass patches, mossy spots and fine speckle. */
function groundDetailShader(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec3 vGroundPos;
      float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gNoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 gp = vGroundPos.xz;
      float big = gNoise(gp * 0.12) * 0.6 + gNoise(gp * 0.35) * 0.4;
      float fine = gNoise(gp * 3.1) * 0.5 + gNoise(gp * 7.3) * 0.5;
      float green = diffuseColor.g - max(diffuseColor.r, diffuseColor.b); // only modulate grassy areas
      float grassy = smoothstep(0.02, 0.15, green);
      vec3 moss = vec3(0.24, 0.42, 0.2);
      vec3 sun = vec3(0.62, 0.74, 0.32);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(moss, sun, big), 0.18 * grassy);
      diffuseColor.rgb *= 0.92 + fine * 0.14;`,
    );
}

/** Height-mapped ground with painted vertex colours: grass variation, dirt path, shore, meadow. */
/** `low`: a coarser grid for the fast graphics mode (the ground's height comes from terrainHeight, not this mesh) */
export function Terrain({ low = false }: { low?: boolean }) {
  const geo = useMemo(() => {
    // the forest (-100..100) plus the road and Happy Valley to the east (up to x = 140) and the Mud
    // Circuit to the south-east (up to z = 150), and Taman Rimba to the west (from x = -150)
    // and the racecourse to the north (from z = -150)
    const k = low ? 0.62 : 1;
    const g = new THREE.PlaneGeometry(290, 300, Math.round(319 * k), Math.round(330 * k));
    g.rotateX(-Math.PI / 2);
    g.translate(-5, 0, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grassA = new THREE.Color('#6fbf55');
    const grassB = new THREE.Color('#4f9e45');
    const grassC = new THREE.Color('#8fcf62');
    const hill = new THREE.Color('#3f8445');
    const path = new THREE.Color('#d8b47a');
    const pathEdge = new THREE.Color('#b99a5e');
    const sand = new THREE.Color('#e3d39a');
    const meadow = new THREE.Color('#9fd86c');
    const dirt = new THREE.Color('#b8875a');
    const dirtDark = new THREE.Color('#9a6c45');
    const mud = new THREE.Color('#5e3f26');
    const kerbR = new THREE.Color('#e8584f');
    const kerbW = new THREE.Color('#f6efe2');
    const partySand = new THREE.Color('#f0d49a');
    const turfA = new THREE.Color('#7fcc5a');
    const turfB = new THREE.Color('#6ab84c');
    const sandTrack = new THREE.Color('#d9b27c');
    const sandDark = new THREE.Color('#c29a64');
    const rock = new THREE.Color('#9a9488');
    const rockDark = new THREE.Color('#7d776c');
    const c = new THREE.Color();
    const rnd = mulberry32(5);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeight(x, z);
      pos.setY(i, y);
      const n = Math.sin(x * 0.21 + Math.cos(z * 0.17) * 2) * 0.5 + 0.5;
      const n2 = Math.sin(x * 0.9 + z * 0.7) * 0.5 + 0.5;
      c.copy(grassA).lerp(grassB, n * 0.75).lerp(grassC, n2 * 0.25 + rnd() * 0.06);
      const r = Math.hypot(x, z);
      const dv = Math.hypot(x - VALLEY.x, z - VALLEY.z);
      const dr = distToRoad(x, z);
      const pm = parkMask(x, z);
      const dW = Math.hypot(x - WILD.x, z - WILD.z);
      const dG = Math.hypot(x - GIANT.x, z - GIANT.z);
      c.lerp(hill, Math.min(smoothstep(GIANT.r, GIANT.r + 12, dG), smoothstep(MAIN_R - 6, MAIN_R + 15, r), smoothstep(VALLEY.r, VALLEY.r + 18, dv), smoothstep(5, 16, dr), smoothstep(WILD.r, WILD.r + 16, dW), r > MAIN_R - 6 ? smoothstep(3, 12, distToTrail(x, z)) : 1) * 0.7 * (1 - pm));
      // Taman Rimba: sunny grass, a flowery meadow, a sandy lake shore and the Root Run's mud pit
      if (dW < WILD.r + 4) {
        c.lerp(meadow, (1 - smoothstep(WILD.r - 8, WILD.r + 2, dW)) * 0.3);
        const dB = Math.hypot(x - BUG_MEADOW.x, z - BUG_MEADOW.z);
        c.lerp(meadow, (1 - smoothstep(BUG_MEADOW.r * 0.5, BUG_MEADOW.r + 1.5, dB)) * 0.55);
        const dL = Math.hypot(x - LAKE.x, z - LAKE.z);
        c.lerp(sand, (1 - smoothstep(LAKE.r - 0.5, LAKE.r + 1.6, dL)) * 0.8);
        const dC = distToCourse(x, z);
        c.lerp(dirtDark, (1 - smoothstep(COURSE_HALF, COURSE_HALF + 0.8, dC)) * 0.6);
        c.lerp(mud, (1 - smoothstep(COURSE_HALF - 0.7, COURSE_HALF - 0.1, dC)) * (0.85 + n2 * 0.1));
      }
      // the Giant Tree: mossy ground round the roots, a trodden ring of earth and a sunny lawn
      if (dG < GIANT.r + 4) {
        c.lerp(meadow, (1 - smoothstep(GIANT.r - 4, GIANT.r + 3, dG)) * 0.35);
        c.lerp(pathEdge, (1 - smoothstep(8.6, 9.8, dG)) * smoothstep(5.6, 6.6, dG) * 0.55);
        c.lerp(path, (1 - smoothstep(8.0, 9.0, dG)) * smoothstep(6.2, 7.0, dG) * 0.5);
        c.lerp(hill, (1 - smoothstep(3.6, 5.8, dG)) * 0.55);
      }
      // Happy Valley: a sunny meadow and the trodden festival square
      c.lerp(meadow, (1 - smoothstep(VALLEY.r - 6, VALLEY.r + 2, dv)) * 0.35);
      c.lerp(pathEdge, (1 - smoothstep(PLAZA.r - 1.5, PLAZA.r + 1, dv)) * 0.3);
      c.lerp(path, (1 - smoothstep(PLAZA.r - 3, PLAZA.r - 0.5, dv)) * 0.55);
      // the jeep road: two wheel ruts with grass between them
      const rutW = (1 - smoothstep(ROAD_HALF - 0.5, ROAD_HALF + 0.3, dr)) * (0.9 - 0.4 * (1 - smoothstep(0.2, 0.6, dr)));
      c.lerp(pathEdge, (1 - smoothstep(ROAD_HALF, ROAD_HALF + 0.9, dr)) * 0.35);
      c.lerp(path, rutW * (0.75 + n2 * 0.15));
      // the Mud Circuit: a wide earth road with red-and-white kerbs, and muddy puddles
      if (pm > 0) {
        c.lerp(meadow, pm * 0.25);
        const q = trackQuery(x, z, 3);
        if (q && q.d < TRACK_HALF + 1.5) {
          const road = 1 - smoothstep(TRACK_HALF - 0.3, TRACK_HALF + 0.25, q.d);
          c.lerp(n2 > 0.5 ? dirt : dirtDark, road * (0.85 + n2 * 0.1));
          // tyre-worn darker lanes
          const lane = Math.abs(Math.abs(q.d) - 1.6);
          c.lerp(dirtDark, road * (1 - smoothstep(0.2, 0.7, lane)) * 0.35);
          const kerb = smoothstep(TRACK_HALF - 0.1, TRACK_HALF + 0.15, q.d) * (1 - smoothstep(TRACK_HALF + 0.55, TRACK_HALF + 0.85, q.d));
          c.lerp(Math.floor(q.s / 1.6) % 2 ? kerbR : kerbW, kerb * 0.85);
          const m = mudAt(x, z, q);
          c.lerp(mud, m * 0.92);
        }
        // the creek across the bottom straight: a sandy bed under the water
        if (q && q.d < TRACK_HALF + 7) c.lerp(sand, smoothstep(0.08, 0.5, creekDepth(q)) * 0.9);
      }
      // the racecourse: bright mown turf in stripes, a raked sandy oval and a trodden apron at the stand
      const hm = hippoMask(x, z);
      if (hm > 0) {
        c.lerp(Math.floor((x + 400) / 4) % 2 ? turfA : turfB, hm * 0.8);
        const o = ovalQuery(x, z);
        const on = 1 - smoothstep(OVAL.half - 0.25, OVAL.half + 0.2, o.d);
        if (on > 0) {
          // harrow lines along the track
          const rake = Math.abs(Math.sin(o.off * 5.2)) * 0.5 + n2 * 0.3;
          c.lerp(sandTrack, on * 0.92).lerp(sandDark, on * rake * 0.35);
        }
        const ax = Math.abs(x - STAND.x) - STAND.w / 2 - 1;
        const az = Math.abs(z - (STAND.z - 1)) - STAND.d / 2 - 1.4;
        c.lerp(pathEdge, (1 - smoothstep(0, 1.2, Math.max(ax, az))) * 0.55);
      }
      // the brook behind the stable: a pebbly, sandy bed and damp banks
      if (hm > 0 && Math.abs(x - BROOK_GLADE.x) < 18 && Math.abs(z - BROOK_GLADE.z) < 14) c.lerp(sand, (1 - smoothstep(BROOK_HALF - 0.2, BROOK_HALF + 1.1, brookDist(x, z))) * 0.85);
      // the Party Field: a round, sandy play ground
      const dParty = Math.hypot(x - PARTY.x, z - PARTY.z);
      c.lerp(partySand, (1 - smoothstep(PARTY.r - 0.6, PARTY.r + 0.4, dParty)) * 0.75);
      c.lerp(pathEdge, (1 - smoothstep(PARTY.r + 0.2, PARTY.r + 1.2, dParty)) * smoothstep(PARTY.r - 0.8, PARTY.r, dParty) * 0.5);
      const dm = Math.hypot(x - MEADOW.x, z - MEADOW.z);
      c.lerp(meadow, (1 - smoothstep(MEADOW.r * 0.4, MEADOW.r + 2, dm)) * 0.6);
      const dp = distToPath(x, z);
      const pathW = 1 - smoothstep(0.9, 1.9, dp);
      const pathEdgeW = 1 - smoothstep(1.6, 2.4, dp);
      c.lerp(pathEdge, pathEdgeW * 0.35);
      c.lerp(path, pathW * (0.8 + n2 * 0.15));
      const dPond = Math.hypot(x - POND.x, z - POND.z);
      c.lerp(sand, (1 - smoothstep(POND.r - 0.5, POND.r + 1.6, dPond)) * 0.8);
      // sandy, pebbly stream bed and banks
      const sq = streamQuery(x, z);
      if (sq) c.lerp(sand, (1 - smoothstep(STREAM_HALF - 0.1, STREAM_HALF + 1.1, sq.d)) * 0.75);
      // the campsite: sunny grass, trodden footpaths, the campfire's earth, a sandy river bed and pond shore
      const cm = campMask(x, z);
      if (cm > 0) {
        c.lerp(grassA, cm * 0.6).lerp(meadow, cm * 0.3);
        const dcp = distToCampPath(x, z);
        c.lerp(pathEdge, (1 - smoothstep(CAMP_PATH_HALF, CAMP_PATH_HALF + 0.9, dcp)) * 0.4);
        c.lerp(path, (1 - smoothstep(CAMP_PATH_HALF - 0.5, CAMP_PATH_HALF + 0.1, dcp)) * (0.75 + n2 * 0.15));
        const dfire = Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z);
        c.lerp(dirt, (1 - smoothstep(CAMPFIRE.r - 1.5, CAMPFIRE.r + 0.5, dfire)) * 0.55);
        c.lerp(dirtDark, (1 - smoothstep(1.2, 2.2, dfire)) * 0.6);
        const rq = riverQuery(x, z);
        c.lerp(sand, (1 - smoothstep(RIVER_HALF - 0.2, RIVER_HALF + 1.0, rq.d)) * 0.8);
        // the rapids river runs in a little gully: pebbly banks, grey rock where it is steep
        const pq = rapidsQuery(x, z);
        c.lerp(sand, (1 - smoothstep(RIVER_HALF - 0.2, RIVER_HALF + 1.6, pq.d)) * 0.8);
        c.lerp(n2 > 0.5 ? rock : rockDark, (1 - smoothstep(RIVER_HALF + 0.2, RIVER_HALF + 1.2 + (POND_Y - rapidsLevel(pq.s)) * 1.4, pq.d)) * smoothstep(RIVER_HALF - 0.3, RIVER_HALF + 0.3, pq.d) * Math.min(1, (POND_Y - rapidsLevel(pq.s)) * 0.9) * 0.7);
        c.lerp(sand, (1 - smoothstep(LOW_POOL.r - 0.5, LOW_POOL.r + 1.5, Math.hypot(x - LOW_POOL.x, z - LOW_POOL.z))) * 0.8);
        c.lerp(sand, (1 - smoothstep(CAMP_POND.r - 0.5, CAMP_POND.r + 1.5, Math.hypot(x - CAMP_POND.x, z - CAMP_POND.z))) * 0.8);
        const dh = Math.hypot(x - CAMP_HILL.x, z - CAMP_HILL.z);
        c.lerp(grassC, (1 - smoothstep(CAMP_HILL.r - 4, CAMP_HILL.r, dh)) * 0.35);
        // the rock outcrop
        const drk = Math.hypot(x - CAMP_ROCK.x, z - CAMP_ROCK.z);
        c.lerp(n2 > 0.5 ? rock : rockDark, (1 - smoothstep(CAMP_ROCK.r - 0.5, CAMP_ROCK.r + 0.8, drk)) * 0.92);
      }
      // Anet's garden: a bright, neatly mown lawn
      const hf = homeFlat(x, z);
      if (hf > 0) c.lerp(Math.floor((toLocal(x, z).z + 40) / 2.2) % 2 ? turfA : turfB, hf * 0.55).lerp(grassA, hf * 0.2);
      // the edge of the world: grassy hills, and bare rock on the cliffs behind the camp
      const cl = cliffMask(x, z);
      if (cl > 0) c.lerp(Math.floor(y * 1.3) % 2 ? rock : rockDark, cl * 0.9);
      // subtle darkening in hollows -> fake ambient occlusion
      c.multiplyScalar(0.9 + smoothstep(-1.2, 1.5, y) * 0.12);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [low]);

  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} metalness={0} onBeforeCompile={groundDetailShader} />
    </mesh>
  );
}
