// Model prosedural Sedan: bodi 2 bagian (kap + kabin), kaca gelap transparan,
// 4 roda bervelg, lampu depan/belakang, spoiler, bumper, spion, warna metalik.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp } from '../core/MathUtils.js';
import { disposeObject3D } from '../core/GeometryUtils.js';

const META = CONFIG.VEHICLES.find((vehicle) => vehicle.id === 'sedan');

function makeWheel(radius, width, tireMaterial, rimMaterial) {
  const group = new THREE.Group();

  const tireGeometry = new THREE.CylinderGeometry(radius, radius, width, 14);
  tireGeometry.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeometry, tireMaterial);
  tire.castShadow = true;
  group.add(tire);

  const rimGeometry = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 10);
  rimGeometry.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(rimGeometry, rimMaterial));

  const hubGeometry = new THREE.CylinderGeometry(radius * 0.15, radius * 0.15, width + 0.1, 8);
  hubGeometry.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(hubGeometry, rimMaterial));

  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.03, radius * 1.05, 0.05),
      rimMaterial
    );
    spoke.rotation.x = (i / 5) * Math.PI;
    group.add(spoke);
  }
  return group;
}

export class Sedan {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'vehicle-sedan';
    this.tilt = new THREE.Group();
    this.group.add(this.tilt);

    this.wheels = [];
    this.frontPivots = [];
    this.wheelRadius = 0.38;
    this.wheelSpin = 0;
    this.time = 0;

    this.#build();
  }

  #build() {
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: META.color,
      roughness: 0.32,
      metalness: 0.55,
      flatShading: true,
    });
    const creamMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff1d6,
      roughness: 0.5,
      metalness: 0.1,
    });
    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0x14313d,
      roughness: 0.12,
      metalness: 0.65,
      transparent: true,
      opacity: 0.86,
    });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.75 });
    const tireMaterial = new THREE.MeshStandardMaterial({
      color: 0x17171b,
      roughness: 0.95,
      flatShading: true,
    });
    const rimMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9dde3,
      metalness: 0.9,
      roughness: 0.25,
    });
    const headlightMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff6cf,
      emissive: 0xffe9a8,
      emissiveIntensity: 1.4,
    });
    const tailMaterial = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff2010,
      emissiveIntensity: 1.2,
    });
    const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf2c99b, roughness: 0.85 });
    const shirtMaterial = new THREE.MeshStandardMaterial({
      color: 0xff7a59,
      roughness: 0.85,
      flatShading: true,
    });

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(1.05, 2.05, 1);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // Bodi bawah (chassis + kap + bagasi).
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.42, 3.7), bodyMaterial);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.tilt.add(chassis);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.2, 1.15), bodyMaterial);
    hood.position.set(0, 0.8, -1.22);
    hood.castShadow = true;
    this.tilt.add(hood);

    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.18, 0.85), bodyMaterial);
    trunk.position.set(0, 0.8, 1.42);
    trunk.castShadow = true;
    this.tilt.add(trunk);

    // Kabin kaca + atap + pilar.
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.48, 1.8), glassMaterial);
    cabin.position.set(0, 1.06, 0.12);
    this.tilt.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.09, 1.55), bodyMaterial);
    roof.position.set(0, 1.33, 0.12);
    roof.castShadow = true;
    this.tilt.add(roof);

    for (const [x, z, w, d] of [
      [-0.64, -0.72, 0.09, 0.1],
      [0.64, -0.72, 0.09, 0.1],
      [-0.64, 0.92, 0.09, 0.1],
      [0.64, 0.92, 0.09, 0.1],
      [-0.64, 0.1, 0.09, 0.12],
      [0.64, 0.1, 0.09, 0.12],
    ]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), bodyMaterial);
      pillar.position.set(x, 1.05, z);
      this.tilt.add(pillar);
    }

    // Spoiler kecil.
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.32), creamMaterial);
    spoiler.position.set(0, 1.0, 1.78);
    spoiler.castShadow = true;
    this.tilt.add(spoiler);
    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.08), darkMaterial);
      stand.position.set(side * 0.5, 0.92, 1.78);
      this.tilt.add(stand);
    }

    // Bumper depan/belakang.
    for (const z of [-1.94, 1.94]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.16, 0.2), creamMaterial);
      bumper.position.set(0, 0.42, z);
      bumper.castShadow = true;
      this.tilt.add(bumper);
    }

    // Lampu depan & belakang.
    for (const side of [-1, 1]) {
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.06), headlightMaterial);
      headlight.position.set(side * 0.52, 0.68, -1.93);
      this.tilt.add(headlight);

      const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.06), tailMaterial);
      taillight.position.set(side * 0.52, 0.7, 1.93);
      this.tilt.add(taillight);

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.22), bodyMaterial);
      mirror.position.set(side * 0.82, 1.02, -0.52);
      this.tilt.add(mirror);
    }

    // Pengemudi samar di balik kaca.
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), skinMaterial);
    head.position.set(-0.34, 1.16, 0.1);
    this.tilt.add(head);
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.24), shirtMaterial);
    shoulder.position.set(-0.34, 0.95, 0.12);
    this.tilt.add(shoulder);

    // Roda.
    for (const [x, z, front] of [
      [-0.82, -1.25, true],
      [0.82, -1.25, true],
      [-0.82, 1.3, false],
      [0.82, 1.3, false],
    ]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.38, z);
      const wheel = makeWheel(0.38, 0.3, tireMaterial, rimMaterial);
      pivot.add(wheel);
      this.tilt.add(pivot);
      this.wheels.push(wheel);
      if (front) this.frontPivots.push(pivot);
    }
  }

  update(dt, state) {
    this.time += dt;
    const speedFactor = clamp(Math.abs(state.speed) / 30, 0, 1);

    this.wheelSpin -= (state.speed * dt) / this.wheelRadius;
    for (const wheel of this.wheels) wheel.rotation.x = this.wheelSpin;
    for (const pivot of this.frontPivots) pivot.rotation.y = state.steer * 0.4;

    const bodyRoll = state.steer * 0.05 * speedFactor;
    this.tilt.rotation.x = state.pitch;
    this.tilt.rotation.z = state.roll + bodyRoll;
    this.tilt.position.y = Math.sin(this.time * 11) * 0.008 * speedFactor;
  }

  dispose() {
    disposeObject3D(this.group);
  }
}
