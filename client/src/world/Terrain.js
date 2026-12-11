// Terrain pantai: pasir ber-vertex color, bukit pasir, dan perataan di sekitar trek.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, fbm, lerp, smoothstep } from '../core/MathUtils.js';

const WORLD = CONFIG.WORLD;
const TRACK = CONFIG.TRACK;

// Tinggi dasar terrain tanpa efek trek (profil pantai + bukit pasir).
// z > shoreZ = laut, z < shoreZ = darat.
export function baseHeightAt(x, z) {
  const inland = WORLD.shoreZ - z;

  if (inland < 0) {
    // Lereng dasar laut yang landai ke arah laut.
    return Math.max(inland * 0.16, -18) - 0.25;
  }

  const beach = Math.min(inland * 0.05, 3.4);
  const duneMask = smoothstep(14, 150, inland);
  const dunes = fbm(x * 0.006 + 11.3, z * 0.006 - 4.7, 4) * 9.5 * duneMask;
  const ridges =
    Math.max(0, fbm(x * 0.0032 - 8.1, z * 0.0032 + 5.6, 3) - 0.24) * 30 * duneMask;
  const detail =
    (fbm(x * 0.03 + 2.2, z * 0.03 + 9.4, 2) - 0.5) * 0.9 * smoothstep(0, 12, inland);

  return beach + dunes + ridges + detail;
}

export class Terrain {
  constructor(scene, track, { buildMesh = true } = {}) {
    this.track = track;
    this._near = { distance: 0, index: 0 };
    // scene null = mode headless (server): hanya height field.
    this.mesh = scene && buildMesh ? this.#buildMesh() : null;
    if (this.mesh) scene.add(this.mesh);
  }

  // Tinggi final: terrain dasar + perataan di sekitar trek.
  heightAt(x, z) {
    const base = baseHeightAt(x, z);
    this.track.nearestSample(x, z, this._near);
    if (this._near.distance > WORLD.trackFlattenRadius) return base;

    const trackY = this.track.samples[this._near.index].position.y;
    const blend = 1 - smoothstep(
      TRACK.halfWidth + TRACK.shoulder,
      WORLD.trackFlattenRadius,
      this._near.distance
    );
    return lerp(base, trackY, blend);
  }

  #buildMesh() {
    const geometry = new THREE.PlaneGeometry(
      WORLD.size,
      WORLD.size,
      WORLD.segments,
      WORLD.segments
    );
    geometry.rotateX(-Math.PI / 2);

    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      position.setY(i, this.heightAt(position.getX(i), position.getZ(i)));
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();

    const colors = new Float32Array(position.count * 3);
    const normal = geometry.attributes.normal;
    const c = new THREE.Color();
    const wet = new THREE.Color(CONFIG.COLORS.sandWet);
    const dry = new THREE.Color(CONFIG.COLORS.sandDry);
    const dune = new THREE.Color(CONFIG.COLORS.sandDune);
    const high = new THREE.Color(CONFIG.COLORS.sandHigh);

    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const slope = 1 - clamp(normal.getY(i), 0, 1);

      if (y < 0.35) c.copy(wet);
      else if (y < 2.6) c.copy(wet).lerp(dry, smoothstep(0.35, 2.6, y));
      else c.copy(dry).lerp(dune, smoothstep(2.6, 9, y));
      if (y > 9) c.lerp(high, smoothstep(9, 18, y));

      // Variasi organik + penggelapan lereng.
      const variation = 0.94 + fbm(x * 0.05, z * 0.05, 2) * 0.12;
      const shade = (1 - slope * 0.45) * variation;
      colors[i * 3] = c.r * shade;
      colors[i * 3 + 1] = c.g * shade;
      colors[i * 3 + 2] = c.b * shade;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }
}
