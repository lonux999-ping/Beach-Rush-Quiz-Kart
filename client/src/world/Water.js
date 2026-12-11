// Laut: plane besar dengan shader gelombang, gradasi tosca -> biru, dan busa pantai.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const WORLD = CONFIG.WORLD;
const HEIGHT_RANGE_MIN = -20;
const HEIGHT_RANGE_MAX = 40;
const HEIGHT_TEXTURE_RES = 128;

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;
varying vec3 vWorldPos;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  float wave = sin(world.x * 0.02 + uTime * 0.9) * 0.32
             + sin(world.z * 0.031 - uTime * 1.25) * 0.26
             + sin((world.x + world.z) * 0.011 + uTime * 0.5) * 0.45;
  world.y += wave;
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform sampler2D uHeightMap;
uniform vec2 uWorldSize;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
varying vec3 vWorldPos;

float terrainHeight(vec2 xz) {
  vec2 uv = xz / uWorldSize + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return -20.0;
  return texture2D(uHeightMap, uv).r * 60.0 - 20.0;
}

vec3 toSRGB(vec3 c) {
  vec3 low = c * 12.92;
  vec3 high = 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055;
  return mix(high, low, step(c, vec3(0.0031308)));
}

void main() {
  float depth = max(0.0, -terrainHeight(vWorldPos.xz));
  vec3 col = mix(uShallow, uDeep, smoothstep(0.4, 7.0, depth));

  // Normal gelombang sederhana untuk kilau matahari.
  float nx = sin(vWorldPos.x * 0.05 + uTime * 1.3) * 0.06
           + sin(vWorldPos.z * 0.09 - uTime * 0.7) * 0.04;
  float nz = cos(vWorldPos.z * 0.06 + uTime * 1.1) * 0.06
           + cos(vWorldPos.x * 0.08 + uTime * 0.5) * 0.04;
  vec3 normal = normalize(vec3(nx, 1.0, nz));
  float spec = pow(max(dot(normal, normalize(uSunDir)), 0.0), 90.0);
  col += vec3(1.0, 0.95, 0.8) * spec * 0.9;

  // Busa di pantai.
  float shore = smoothstep(1.4, 0.15, depth);
  float bands = 0.5 + 0.5 * sin(depth * 9.0 - uTime * 2.2 + sin(vWorldPos.x * 0.06) * 2.0);
  float foam = shore * smoothstep(0.35, 0.85, bands);
  col = mix(col, uFoam, foam * 0.85);

  float alpha = mix(0.62, 0.94, smoothstep(0.5, 8.0, depth));
  alpha = max(alpha, foam * 0.9);

  float fog = smoothstep(uFogNear, uFogFar, distance(vWorldPos, cameraPosition));
  col = mix(col, uFogColor, fog);

  gl_FragColor = vec4(toSRGB(col), alpha);
}
`;

export class Water {
  constructor(scene, terrain) {
    this.terrain = terrain;
    this.time = { value: 0 };

    const uniforms = {
      uTime: this.time,
      uHeightMap: { value: this.#buildHeightTexture() },
      uWorldSize: { value: new THREE.Vector2(WORLD.size, WORLD.size) },
      uDeep: { value: new THREE.Color(CONFIG.COLORS.waterDeep) },
      uShallow: { value: new THREE.Color(CONFIG.COLORS.waterShallow) },
      uFoam: { value: new THREE.Color(CONFIG.COLORS.foam) },
      uSunDir: { value: new THREE.Vector3(...CONFIG.ENV.sunOffset).normalize() },
      uFogColor: { value: new THREE.Color(CONFIG.COLORS.fog) },
      uFogNear: { value: CONFIG.ENV.fogNear },
      uFogFar: { value: CONFIG.ENV.fogFar },
    };

    const geometry = new THREE.PlaneGeometry(4200, 4200, 160, 160);
    geometry.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.position.y = WORLD.seaLevel;
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  // Texture kecil berisi tinggi terrain -> shader menghitung kedalaman & busa.
  #buildHeightTexture() {
    const res = HEIGHT_TEXTURE_RES;
    const data = new Uint8Array(res * res);
    const span = HEIGHT_RANGE_MAX - HEIGHT_RANGE_MIN;
    for (let iz = 0; iz < res; iz++) {
      for (let ix = 0; ix < res; ix++) {
        const x = ((ix + 0.5) / res - 0.5) * WORLD.size;
        const z = ((iz + 0.5) / res - 0.5) * WORLD.size;
        const h = this.terrain.heightAt(x, z);
        const normalized = THREE.MathUtils.clamp((h - HEIGHT_RANGE_MIN) / span, 0, 1);
        data[iz * res + ix] = Math.round(normalized * 255);
      }
    }
    const texture = new THREE.DataTexture(
      data,
      res,
      res,
      THREE.RedFormat,
      THREE.UnsignedByteType
    );
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    return texture;
  }

  update(dt) {
    this.time.value += dt;
  }
}
