// Trek loop berbasis spline: geometri, checkpoint, waypoint bot, grid start, permukaan.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { fbm } from '../core/MathUtils.js';
import { baseHeightAt } from './Terrain.js';

const UP = new THREE.Vector3(0, 1, 0);
const TRACK = CONFIG.TRACK;

// Titik kontrol loop (x, z) - level design: loop ±1.4 km dengan hairpin,
// S-curve, dan tikungan lebar di tepi pantai.
const CONTROL_POINTS = [
  [0, -170],
  [110, -190],
  [205, -150],
  [250, -70],
  [215, 10],
  [165, 55],
  [205, 105],
  [160, 150],
  [70, 160],
  [-10, 135],
  [-95, 165],
  [-180, 140],
  [-245, 75],
  [-260, -20],
  [-215, -105],
  [-130, -160],
  [-55, -185],
];

// Zona permukaan trek berdasarkan progress (0..1). Sisanya pasir padat.
const SURFACE_ZONES = [
  { from: 0.14, to: 0.22, surface: 'looseSand' },
  { from: 0.44, to: 0.52, surface: 'looseSand' },
  { from: 0.72, to: 0.8, surface: 'looseSand' },
];

export class Track {
  constructor(scene = null) {
    this._near = { distance: 0, index: 0 };
    this.curve = this.#buildCurve();
    this.length = this.curve.getLength();
    this.samples = this.#buildSamples();
    this.checkpoints = this.#buildCheckpoints();
    this.waypoints = this.#buildWaypoints();
    this.startGrid = this.#buildStartGrid();
    // scene null = mode headless (dipakai server multiplayer).
    if (scene) {
      this.group = this.#buildVisuals();
      scene.add(this.group);
    }
  }

  #buildCurve() {
    const points = CONTROL_POINTS.map(
      ([x, z]) => new THREE.Vector3(x, baseHeightAt(x, z) + 0.35, z)
    );
    return new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.5);
  }

  #buildSamples() {
    const count = Math.max(64, Math.round(this.length / TRACK.sampleSpacing));
    const samples = [];
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const position = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const lateral = new THREE.Vector3().crossVectors(tangent, UP).normalize();
      samples.push({ index: i, progress: t, position, tangent, lateral, surface: 'hardSand' });
    }
    for (const sample of samples) sample.surface = this.#surfaceFor(sample);
    return samples;
  }

  #surfaceFor(sample) {
    if (baseHeightAt(sample.position.x, sample.position.z) < 0.9) return 'shallowWater';
    for (const zone of SURFACE_ZONES) {
      if (sample.progress >= zone.from && sample.progress < zone.to) return zone.surface;
    }
    return 'hardSand';
  }

  #buildCheckpoints() {
    const checkpoints = [];
    for (let i = 0; i < TRACK.checkpointCount; i++) {
      const progress = i / TRACK.checkpointCount;
      checkpoints.push({ index: i, progress, position: this.curve.getPointAt(progress) });
    }
    return checkpoints;
  }

  #buildWaypoints() {
    const waypoints = [];
    for (let i = 0; i < this.samples.length; i += 3) {
      const sample = this.samples[i];
      const offset = Math.sin(sample.progress * Math.PI * 6) * 2.5;
      waypoints.push({
        progress: sample.progress,
        position: sample.position.clone().addScaledVector(sample.lateral, offset),
      });
    }
    return waypoints;
  }

  #buildStartGrid() {
    const grid = [];
    for (let i = 0; i < TRACK.gridSlots; i++) {
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? 1 : -1;
      const back = TRACK.gridFirstRowOffset + row * TRACK.gridRowSpacing;
      const t = (((1 - back / this.length) % 1) + 1) % 1;
      const position = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const lateral = new THREE.Vector3().crossVectors(tangent, UP).normalize();
      grid.push({
        index: i,
        position: position.clone().addScaledVector(lateral, side * TRACK.gridColumnOffset),
        yaw: Math.atan2(-tangent.x, -tangent.z),
      });
    }
    return grid;
  }

  // Mencari sample trek terdekat dari posisi XZ (tanpa alokasi bila `out` diberikan).
  nearestSample(x, z, out = { distance: 0, index: 0 }) {
    let best = Infinity;
    let bestIndex = 0;
    for (let i = 0; i < this.samples.length; i++) {
      const p = this.samples[i].position;
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
        bestIndex = i;
      }
    }
    out.distance = Math.sqrt(best);
    out.index = bestIndex;
    return out;
  }

  getPointAt(t, target = new THREE.Vector3()) {
    const u = ((t % 1) + 1) % 1;
    return this.curve.getPointAt(u, target);
  }

  getNearestProgress(position) {
    const near = this.nearestSample(position.x, position.z, this._near);
    return this.samples[near.index].progress;
  }

  // Titik trek paling lurus di tiap irisan progress (dipakai Quiz Box).
  getStraightestSamples(count, margin = 0.04) {    const samples = this.samples;
    const total = samples.length;
    const chosen = [];
    for (let slice = 0; slice < count; slice++) {
      const from = margin + (slice / count) * (1 - margin * 2);
      const to = margin + ((slice + 1) / count) * (1 - margin * 2);
      let best = null;
      let bestScore = Infinity;
      for (let i = 0; i < total; i++) {
        const sample = samples[i];
        if (sample.progress < from || sample.progress >= to) continue;
        const next = samples[(i + 1) % total];
        const curvature = 1 - sample.tangent.dot(next.tangent);
        if (curvature < bestScore) {
          bestScore = curvature;
          best = sample;
        }
      }
      if (best) chosen.push(best);
    }
    return chosen;
  }

  // Posisi Quiz Box: beberapa baris melintang (4 kotak per baris) di bagian lurus.
  getQuizBoxPositions(count, rows = 1) {
    const rowSamples = this.getStraightestSamples(rows);
    const halfWidth = CONFIG.QUIZ.rowHalfWidth;
    const positions = [];
    for (const sample of rowSamples) {
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : -halfWidth + (i / (count - 1)) * halfWidth * 2;
        positions.push({
          progress: sample.progress,
          position: sample.position.clone().addScaledVector(sample.lateral, offset),
        });
      }
    }
    return positions;
  }

  // hardSand | looseSand | shallowWater | offTrack
  surfaceAt(position) {
    const near = this.nearestSample(position.x, position.z, this._near);
    const sample = this.samples[near.index];
    if (near.distance > TRACK.halfWidth + TRACK.shoulder) {
      return baseHeightAt(position.x, position.z) < 0.4 ? 'shallowWater' : 'offTrack';
    }
    if (near.distance > TRACK.halfWidth * 0.7 && sample.surface === 'hardSand') {
      return 'looseSand';
    }
    return sample.surface;
  }

  #buildVisuals() {
    const group = new THREE.Group();
    group.name = 'track';

    const palette = {
      hardSand: new THREE.Color(CONFIG.COLORS.roadHard),
      looseSand: new THREE.Color(CONFIG.COLORS.roadLoose),
      shallowWater: new THREE.Color(CONFIG.COLORS.roadWater),
    };

    const ribbon = this.#buildRibbon({
      width: TRACK.width,
      yOffset: 0.18,
      colorAt: (index, sample, out) => {
        out.copy(palette[sample.surface] ?? palette.hardSand);
        out.multiplyScalar(0.94 + fbm(sample.progress * 120, 3.7, 2) * 0.12);
      },
    });
    ribbon.receiveShadow = true;
    group.add(ribbon);

    const stripeA = new THREE.Color(CONFIG.COLORS.stripeA);
    const stripeB = new THREE.Color(CONFIG.COLORS.stripeB);
    for (const side of [-1, 1]) {
      group.add(
        this.#buildRibbon({
          centerOffset: side * (TRACK.halfWidth - 0.5),
          width: 0.5,
          yOffset: 0.26,
          colorAt: (index, sample, out) => {
            out.copy(Math.floor(index / 4) % 2 === 0 ? stripeA : stripeB);
          },
        })
      );
    }

    group.add(this.#buildStartLine());
    return group;
  }

  #buildRibbon({ centerOffset = 0, width, yOffset, colorAt }) {
    const N = this.samples.length;
    const positions = new Float32Array(N * 2 * 3);
    const colors = new Float32Array(N * 2 * 3);
    const uvs = new Float32Array(N * 2 * 2);
    const indices = new Uint32Array(N * 6);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const color = new THREE.Color();

    for (let i = 0; i < N; i++) {
      const sample = this.samples[i];
      a.copy(sample.position).addScaledVector(sample.lateral, centerOffset - width / 2);
      b.copy(sample.position).addScaledVector(sample.lateral, centerOffset + width / 2);
      a.y += yOffset;
      b.y += yOffset;

      positions.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
      colorAt(i, sample, color);
      colors.set([color.r, color.g, color.b, color.r, color.g, color.b], i * 6);
      const v = (sample.progress * this.length) / 8;
      uvs.set([0, v, 1, v], i * 4);
    }

    for (let i = 0; i < N; i++) {
      const next = (i + 1) % N;
      const a0 = i * 2;
      const b0 = i * 2 + 1;
      const a1 = next * 2;
      const b1 = next * 2 + 1;
      indices.set([a0, b0, a1, b0, b1, a1], i * 6);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
    });
    return new THREE.Mesh(geometry, material);
  }

  #buildStartLine() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const cols = 12;
    const rows = 3;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#263238';
        ctx.fillRect(
          (x * canvas.width) / cols,
          (y * canvas.height) / rows,
          canvas.width / cols,
          canvas.height / rows
        );
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;

    const geometry = new THREE.PlaneGeometry(TRACK.width - 0.6, 3);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ map: texture, roughness: 1 })
    );
    const sample = this.samples[0];
    mesh.position.copy(sample.position).addScaledVector(UP, 0.28);
    mesh.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    mesh.receiveShadow = true;
    return mesh;
  }
}
