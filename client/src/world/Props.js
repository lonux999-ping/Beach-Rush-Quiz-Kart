// Props dekoratif: gawang start, bendera trek, payung pantai, kapal terdampar, lengkung karang.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { mulberry32 } from '../core/MathUtils.js';
import { paintGeometry } from '../core/GeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);
const TRACK = CONFIG.TRACK;
const WORLD = CONFIG.WORLD;

function makeBannerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, '#ff8a5c');
  gradient.addColorStop(1, '#ff5e3a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Strip kotak-kotak di tepi atas & bawah.
  const cell = 32;
  for (let x = 0; x < canvas.width; x += cell) {
    for (const y of [0, canvas.height - cell / 2]) {
      ctx.fillStyle = (x / cell) % 2 === 0 ? '#ffffff' : '#263238';
      ctx.fillRect(x, y, cell, cell / 2);
    }
  }

  ctx.font = 'bold 86px Fredoka, Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(38,50,56,0.35)';
  ctx.lineWidth = 8;
  ctx.strokeText('BEACH RUSH', canvas.width / 2, canvas.height / 2 + 4);
  ctx.fillText('BEACH RUSH', canvas.width / 2, canvas.height / 2 + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class Props {
  constructor(scene, { track, terrain }) {
    this.track = track;
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.group.name = 'props';
    scene.add(this.group);

    this._near = { distance: 0, index: 0 };
    this.#buildStartGate();
    this.#buildFlags();
    this.#buildUmbrellas();
    this.#buildShipwreck();
    this.#buildRockArch(0.46);
  }

  #sampleAt(progress) {
    const count = this.track.samples.length;
    const index = Math.round(progress * count) % count;
    return this.track.samples[index];
  }

  #buildStartGate() {
    const sample = this.#sampleAt(0);
    const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);

    const woodMaterial = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.wood,
      roughness: 0.9,
    });
    const pillarGeometry = new THREE.BoxGeometry(1.3, 9, 1.3);
    const sideOffset = TRACK.halfWidth + 2.4;

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeometry, woodMaterial);
      pillar.position.copy(sample.position).addScaledVector(sample.lateral, side * sideOffset);
      pillar.position.y += 4.5;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.group.add(pillar);
    }

    const bannerGeometry = new THREE.PlaneGeometry(sideOffset * 2 + 1.3, 2.6);
    const bannerMaterial = new THREE.MeshStandardMaterial({
      map: makeBannerTexture(),
      side: THREE.DoubleSide,
      roughness: 0.8,
    });
    const banner = new THREE.Mesh(bannerGeometry, bannerMaterial);
    banner.position.copy(sample.position).addScaledVector(UP, 8.1);
    banner.rotation.y = yaw;
    banner.castShadow = true;
    this.group.add(banner);
  }

  #buildFlags() {
    const parts = [];
    const pole = new THREE.CylinderGeometry(0.07, 0.09, 3.2, 5);
    pole.translate(0, 1.6, 0);
    parts.push(paintGeometry(pole, 0xf5f0e6));

    const flag = new THREE.BufferGeometry();
    flag.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([0.08, 3.15, 0, 1.35, 2.85, 0, 0.08, 2.55, 0]),
        3
      )
    );
    flag.computeVertexNormals();
    parts.push(paintGeometry(flag, CONFIG.COLORS.stripeB));

    const geometry = mergeGeometries(parts);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    const step = 6;
    const count = Math.floor(this.track.samples.length / step);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'track-flags';
    mesh.castShadow = true;
    mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    for (let n = 0; n < count; n++) {
      const sample = this.track.samples[n * step];
      const side = n % 2 === 0 ? 1 : -1;
      dummy.position
        .copy(sample.position)
        .addScaledVector(sample.lateral, side * (TRACK.halfWidth + 1.5));
      dummy.rotation.set(0, Math.atan2(-sample.tangent.x, -sample.tangent.z), 0);
      dummy.scale.setScalar(0.9 + ((n * 37) % 10) / 40);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  #buildCanopyGeometry(color) {
    const geometry = new THREE.ConeGeometry(2.2, 1.0, 10, 1, true).toNonIndexed();
    const position = geometry.attributes.position;
    const colors = new Float32Array(position.count * 3);
    const a = new THREE.Color(color);
    const b = new THREE.Color(CONFIG.COLORS.umbrellaB);

    for (let v = 0; v < position.count; v += 3) {
      const x = position.getX(v);
      const z = position.getZ(v);
      const sector = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 10);
      const c = sector % 2 === 0 ? a : b;
      for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (v + k) * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.deleteAttribute('uv');
    return geometry;
  }

  #buildUmbrellas() {
    const rng = mulberry32(2024);
    const canopyPalette = [CONFIG.COLORS.umbrellaA, CONFIG.COLORS.umbrellaC, 0xffc94d];
    const poleMaterial = new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.8 });

    for (let i = 0; i < 6; i++) {
      let x = 0;
      let z = 0;
      let h = 0;
      let ok = false;
      for (let attempt = 0; attempt < 80 && !ok; attempt++) {
        x = (rng() - 0.5) * 620;
        z = WORLD.shoreZ - 6 - rng() * 34;
        h = this.terrain.heightAt(x, z);
        this.track.nearestSample(x, z, this._near);
        ok = h > 0.25 && h < 3 && this._near.distance > 20;
      }
      if (!ok) continue;

      const umbrella = new THREE.Group();
      umbrella.position.set(x, h, z);
      umbrella.rotation.y = rng() * Math.PI * 2;

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6),
        poleMaterial
      );
      pole.position.y = 1.7;
      pole.castShadow = true;
      umbrella.add(pole);

      const canopy = new THREE.Mesh(
        this.#buildCanopyGeometry(canopyPalette[i % canopyPalette.length]),
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.85,
          side: THREE.DoubleSide,
          flatShading: true,
        })
      );
      canopy.position.y = 3.3;
      canopy.castShadow = true;
      umbrella.add(canopy);

      const towel = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.05, 2.2),
        new THREE.MeshStandardMaterial({
          color: i % 2 ? CONFIG.COLORS.umbrellaC : CONFIG.COLORS.stripeB,
          roughness: 1,
        })
      );
      towel.position.set(1.4, 0.03, 0.9);
      towel.rotation.y = rng() * Math.PI;
      towel.receiveShadow = true;
      umbrella.add(towel);

      this.group.add(umbrella);
    }
  }

  #buildShipwreck() {
    const x = -330;
    const z = WORLD.shoreZ + 8;
    const h = this.terrain.heightAt(x, z);

    const group = new THREE.Group();
    group.position.set(x, h, z);
    group.rotation.set(0.08, 0.9, 0.16);

    const darkWood = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.woodDark,
      roughness: 0.95,
      flatShading: true,
    });
    const lightWood = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.wood,
      roughness: 0.9,
      flatShading: true,
    });

    const hullGeometry = new THREE.CapsuleGeometry(2.4, 11, 4, 8);
    hullGeometry.rotateZ(Math.PI / 2);
    hullGeometry.scale(1, 0.72, 1.1);
    const hull = new THREE.Mesh(hullGeometry, darkWood);
    hull.position.y = 1.0;
    hull.castShadow = true;
    hull.receiveShadow = true;
    group.add(hull);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 9, 6), lightWood);
    mast.position.set(-1.2, 5, 0);
    mast.rotation.z = 0.45;
    mast.castShadow = true;
    group.add(mast);

    const sailGeometry = new THREE.BufferGeometry();
    sailGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([0, 0, 0, 0, 4.4, 0, 2.8, 1.2, 0, 0, 4.4, 0, 2.2, 4.2, 0, 2.8, 1.2, 0]),
        3
      )
    );
    sailGeometry.computeVertexNormals();
    const sail = new THREE.Mesh(
      sailGeometry,
      new THREE.MeshStandardMaterial({
        color: 0xf1e6cf,
        roughness: 1,
        side: THREE.DoubleSide,
      })
    );
    sail.position.set(-1.6, 6.2, 0.1);
    sail.rotation.z = 0.45;
    group.add(sail);

    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 4 + i), lightWood);
      plank.position.set(-4 + i * 2.4, 0.8 + i * 0.35, (i % 2 ? 1 : -1) * 1.6);
      plank.rotation.set(0.1 * i, 0.5 * i, 0.3);
      plank.castShadow = true;
      group.add(plank);
    }

    this.group.add(group);
  }

  #buildRockArch(progress) {
    const sample = this.#sampleAt(progress);
    const material = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.rock,
      roughness: 1,
      flatShading: true,
    });
    const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
    const rng = mulberry32(909);
    const group = new THREE.Group();

    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const rock = new THREE.Mesh(rockGeometry, material);
        rock.position
          .copy(sample.position)
          .addScaledVector(sample.lateral, side * (TRACK.halfWidth + 4.5 + rng() * 3))
          .addScaledVector(sample.tangent, (i - 1) * 4);
        rock.position.y += 1.5 + rng() * 4;
        const size = 3.6 + rng() * 2.6;
        rock.scale.set(size, size * (0.7 + rng() * 0.4), size * 0.9);
        rock.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
        rock.castShadow = true;
        rock.receiveShadow = true;
        group.add(rock);
      }
    }

    const lintel = new THREE.Mesh(rockGeometry, material);
    lintel.position.copy(sample.position).addScaledVector(UP, 9.5);
    lintel.scale.set(9.5, 2.6, 4.2);
    lintel.rotation.set(0.1, Math.atan2(-sample.lateral.z, sample.lateral.x), 0.06);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    group.add(lintel);

    this.group.add(group);
  }
}
