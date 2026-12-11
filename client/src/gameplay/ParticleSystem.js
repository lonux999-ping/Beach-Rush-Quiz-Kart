// Partikel prosedural (debu pasir, percikan air, boost) dengan satu draw call.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const VERTEX_SHADER = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (260.0 / max(1.0, -mvPosition.z));
  gl_Position = projectionMatrix * mvPosition;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

vec3 toSRGB(vec3 c) {
  vec3 low = c * 12.92;
  vec3 high = 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055;
  return mix(high, low, step(c, vec3(0.0031308)));
}

void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  float alpha = vAlpha * smoothstep(0.5, 0.1, d);
  gl_FragColor = vec4(toSRGB(vColor), alpha);
}
`;

export class ParticleSystem {
  constructor(scene) {
    this.max = CONFIG.PARTICLES.max;
    this.cursor = 0;
    this.active = 0;

    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.sizes = new Float32Array(this.max);
    this.alphas = new Float32Array(this.max);

    this.velocities = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max);
    this.gravity = new Float32Array(this.max);

    this.palette = {};
    for (const [name, preset] of Object.entries(CONFIG.PARTICLES)) {
      if (preset && typeof preset === 'object' && preset.color !== undefined) {
        this.palette[name] = new THREE.Color(preset.color);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    const positionAttribute = new THREE.BufferAttribute(this.positions, 3);
    positionAttribute.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', positionAttribute);
    this.geometry.setAttribute(
      'aColor',
      new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.geometry.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage)
    );
    this.geometry.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage)
    );

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.name = 'particles';
    scene.add(this.points);
  }

  // preset: 'dust' | 'splash' | 'boost'
  emit(presetName, position, count = 1) {
    const preset = CONFIG.PARTICLES[presetName];
    const color = this.palette[presetName];
    if (!preset || !color) return;

    for (let i = 0; i < count; i++) {
      const index = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const offset = index * 3;

      this.positions[offset] = position.x + (Math.random() - 0.5) * preset.spread;
      this.positions[offset + 1] = position.y + (Math.random() - 0.5) * preset.spread * 0.5;
      this.positions[offset + 2] = position.z + (Math.random() - 0.5) * preset.spread;

      this.velocities[offset] = (Math.random() - 0.5) * preset.speed;
      this.velocities[offset + 1] = preset.up * (0.4 + Math.random() * 0.8);
      this.velocities[offset + 2] = (Math.random() - 0.5) * preset.speed;

      const variation = 0.85 + Math.random() * 0.3;
      this.colors[offset] = color.r * variation;
      this.colors[offset + 1] = color.g * variation;
      this.colors[offset + 2] = color.b * variation;

      const life = preset.life * (0.7 + Math.random() * 0.6);
      this.life[index] = life;
      this.maxLife[index] = life;
      this.sizes[index] = preset.size * (0.6 + Math.random() * 0.8);
      this.alphas[index] = 1;
      this.gravity[index] = preset.gravity;
    }
  }

  update(dt) {
    let active = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        continue;
      }

      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      active++;

      const offset = i * 3;
      const drag = Math.max(0, 1 - 1.6 * dt);
      this.velocities[offset] *= drag;
      this.velocities[offset + 1] += this.gravity[i] * dt;
      this.velocities[offset + 2] *= drag;

      this.positions[offset] += this.velocities[offset] * dt;
      this.positions[offset + 1] += this.velocities[offset + 1] * dt;
      this.positions[offset + 2] += this.velocities[offset + 2] * dt;

      this.alphas[i] = this.life[i] / this.maxLife[i];
    }
    this.active = active;

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  dispose() {
    this.points.parent?.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
  }
}
