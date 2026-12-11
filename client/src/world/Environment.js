// Lingkungan: langit, matahari + bayangan, kabut, awan, pohon kelapa, batu, semak.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { mulberry32 } from '../core/MathUtils.js';
import { paintGeometry } from '../core/GeometryUtils.js';

const ENV = CONFIG.ENV;
const WORLD = CONFIG.WORLD;

const SKY_VERTEX = /* glsl */ `
varying vec3 vWorldPosition;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPosition = world.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
varying vec3 vWorldPosition;

vec3 toSRGB(vec3 c) {
  vec3 low = c * 12.92;
  vec3 high = 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055;
  return mix(high, low, step(c, vec3(0.0031308)));
}

void main() {
  vec3 dir = normalize(vWorldPosition);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
  col = mix(col, uTop, smoothstep(0.18, 0.75, h));
  float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 350.0);
  col += uSunColor * sun * 0.8;
  float glow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 8.0);
  col += uSunColor * glow * 0.12;
  gl_FragColor = vec4(toSRGB(col), 1.0);
}
`;

export class Environment {
  constructor(scene, { terrain, track }) {
    this.terrain = terrain;
    this.track = track;
    this.group = new THREE.Group();
    this.group.name = 'environment';
    scene.add(this.group);

    scene.fog = new THREE.Fog(CONFIG.COLORS.fog, ENV.fogNear, ENV.fogFar);
    scene.background = new THREE.Color(CONFIG.COLORS.skyHorizon);

    this.sunDirection = new THREE.Vector3(...ENV.sunOffset).normalize();
    this.sunOffset = new THREE.Vector3(...ENV.sunOffset);

    this.#buildLights(scene);
    this.#buildSky();
    this.#buildClouds();
    this.#buildPalms();
    this.#buildRocks();
    this.#buildBushes();
  }

  #buildLights(scene) {
    const hemi = new THREE.HemisphereLight(0xbfe3ff, 0xe6c07f, 0.65);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
    sun.castShadow = true;
    const s = ENV.shadowCameraSize;
    sun.shadow.mapSize.set(CONFIG.RENDER.shadowMapSize, CONFIG.RENDER.shadowMapSize);
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 700;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.4;
    sun.target = new THREE.Object3D();
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;
  }

  #buildSky() {
    const geometry = new THREE.SphereGeometry(1900, 32, 16);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(CONFIG.COLORS.skyTop) },
        uMid: { value: new THREE.Color(CONFIG.COLORS.skyMid) },
        uHorizon: { value: new THREE.Color(CONFIG.COLORS.skyHorizon) },
        uSunColor: { value: new THREE.Color(CONFIG.COLORS.sun) },
        uSunDir: { value: this.sunDirection.clone() },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const sky = new THREE.Mesh(geometry, material);
    sky.frustumCulled = false;
    sky.name = 'sky';
    this.group.add(sky);
  }

  #buildClouds() {
    const rng = mulberry32(4242);
    const material = new THREE.MeshLambertMaterial({
      color: CONFIG.COLORS.cloud,
      flatShading: true,
      transparent: true,
      opacity: 0.95,
    });
    this.clouds = new THREE.Group();
    this.clouds.name = 'clouds';

    for (let i = 0; i < ENV.cloudCount; i++) {
      const parts = [];
      const blobs = 3 + Math.floor(rng() * 3);
      for (let b = 0; b < blobs; b++) {
        const geometry = new THREE.IcosahedronGeometry(1, 1);
        const size = 6 + rng() * 8;
        geometry.scale(size, size * 0.45, size * 0.7);
        geometry.translate((rng() - 0.5) * 40, (rng() - 0.5) * 5, (rng() - 0.5) * 14);
        parts.push(geometry);
      }
      const cloud = new THREE.Mesh(mergeGeometries(parts), material);
      cloud.position.set((rng() - 0.5) * 950, 120 + rng() * 80, (rng() - 0.5) * 950);
      this.clouds.add(cloud);
    }
    this.group.add(this.clouds);
  }

  #buildPalmGeometry() {
    const parts = [];

    const trunk = new THREE.CylinderGeometry(0.3, 0.62, 7, 6, 4, false);
    trunk.translate(0, 3.5, 0);
    const trunkPos = trunk.attributes.position;
    for (let i = 0; i < trunkPos.count; i++) {
      const y = trunkPos.getY(i);
      const t = y / 7;
      trunkPos.setX(i, trunkPos.getX(i) + t * t * 1.5);
    }
    trunk.computeVertexNormals();
    parts.push(paintGeometry(trunk, CONFIG.COLORS.palmTrunk));

    const crown = new THREE.Vector3(1.5, 7, 0);
    const rng = mulberry32(99);
    const frondCount = 7;
    for (let i = 0; i < frondCount; i++) {
      const frond = new THREE.ConeGeometry(0.6, 4.6, 3, 1, false);
      frond.translate(0, 2.3, 0);
      frond.scale(0.26, 1, 1);
      frond.rotateZ(-Math.PI / 2 - 0.3 - rng() * 0.2);
      frond.rotateY((i / frondCount) * Math.PI * 2 + rng() * 0.4);
      frond.translate(crown.x, crown.y - 0.1, crown.z);
      parts.push(
        paintGeometry(
          frond,
          i % 3 === 0 ? CONFIG.COLORS.palmLeafDark : CONFIG.COLORS.palmLeaf
        )
      );
    }

    for (let i = 0; i < 3; i++) {
      const nut = new THREE.SphereGeometry(0.28, 6, 5);
      const angle = (i / 3) * Math.PI * 2;
      nut.translate(
        crown.x + Math.cos(angle) * 0.35,
        crown.y - 0.3,
        crown.z + Math.sin(angle) * 0.35
      );
      parts.push(paintGeometry(nut, CONFIG.COLORS.coconut));
    }

    return mergeGeometries(parts);
  }

  #buildPalms() {
    const geometry = this.#buildPalmGeometry();
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, ENV.palmCount);
    mesh.name = 'palms';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const rng = mulberry32(1337);
    const dummy = new THREE.Object3D();
    const near = { distance: 0, index: 0 };
    const tint = new THREE.Color();
    let placed = 0;

    for (let attempt = 0; attempt < 4000 && placed < ENV.palmCount; attempt++) {
      const x = (rng() - 0.5) * WORLD.size * 0.85;
      const z = (rng() - 0.5) * WORLD.size * 0.85;
      const h = this.terrain.heightAt(x, z);
      if (h < 1.2 || h > 22) continue;
      this.track.nearestSample(x, z, near);
      if (near.distance < 26) continue;
      const slope =
        Math.abs(this.terrain.heightAt(x + 3, z) - h) +
        Math.abs(this.terrain.heightAt(x, z + 3) - h);
      if (slope > 3.5) continue;

      const scale = 0.75 + rng() * 0.65;
      dummy.position.set(x, h - 0.15, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      mesh.setColorAt(placed, tint.setScalar(0.82 + rng() * 0.25));
      placed++;
    }

    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  #buildRocks() {
    const geometry = new THREE.DodecahedronGeometry(1, 0);
    geometry.scale(1.2, 0.75, 1);
    const material = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.rock,
      roughness: 1,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, ENV.rockCount);
    mesh.name = 'rocks';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const rng = mulberry32(777);
    const dummy = new THREE.Object3D();
    const near = { distance: 0, index: 0 };
    const tint = new THREE.Color();
    let placed = 0;

    for (let attempt = 0; attempt < 3000 && placed < ENV.rockCount; attempt++) {
      const x = (rng() - 0.5) * WORLD.size * 0.9;
      const z = (rng() - 0.5) * WORLD.size * 0.9;
      const h = this.terrain.heightAt(x, z);
      if (h < -2 || h > 16) continue;
      this.track.nearestSample(x, z, near);
      if (near.distance < 15) continue;

      const size = 0.8 + rng() * 3.4;
      dummy.position.set(x, h - size * 0.25, z);
      dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      dummy.scale.set(size * (0.8 + rng() * 0.5), size * (0.6 + rng() * 0.5), size);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      mesh.setColorAt(placed, tint.setHSL(0.09, 0.08 + rng() * 0.08, 0.42 + rng() * 0.18));
      placed++;
    }

    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  #buildBushes() {
    const geometry = new THREE.IcosahedronGeometry(0.9, 0);
    geometry.scale(1, 0.72, 1);
    const material = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.bush,
      roughness: 1,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, ENV.bushCount);
    mesh.name = 'bushes';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const rng = mulberry32(31337);
    const dummy = new THREE.Object3D();
    const near = { distance: 0, index: 0 };
    const tint = new THREE.Color();
    let placed = 0;

    for (let attempt = 0; attempt < 3000 && placed < ENV.bushCount; attempt++) {
      const x = (rng() - 0.5) * WORLD.size * 0.85;
      const z = (rng() - 0.5) * WORLD.size * 0.85;
      const h = this.terrain.heightAt(x, z);
      if (h < 0.8 || h > 14) continue;
      this.track.nearestSample(x, z, near);
      if (near.distance < 18) continue;

      const size = 0.5 + rng() * 1.2;
      dummy.position.set(x, h + size * 0.15, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(size, size * (0.7 + rng() * 0.5), size);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      mesh.setColorAt(placed, tint.setHSL(0.3 + rng() * 0.06, 0.45, 0.32 + rng() * 0.12));
      placed++;
    }

    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  update(dt, target) {
    // Matahari & shadow camera mengikuti pemain.
    this.sun.position.copy(target).add(this.sunOffset);
    this.sun.target.position.copy(target);
    this.sun.target.updateMatrixWorld();
    if (this.clouds) this.clouds.rotation.y += dt * 0.003;
  }
}
