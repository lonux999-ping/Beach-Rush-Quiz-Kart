// Model prosedural Jeep: bodi kotak kekar, ban offroad bergerigi, bumper baja,
// roll bar, ban serep, kaca depan tegak, lampu bulat, suspensi terlihat naik-turun.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { clamp } from '../core/MathUtils.js';
import { disposeObject3D } from '../core/GeometryUtils.js';

const META = CONFIG.VEHICLES.find((vehicle) => vehicle.id === 'jeep');

function makeOffroadWheel(radius, width, tireMaterial, rimMaterial) {
  const group = new THREE.Group();

  const parts = [];
  const tire = new THREE.CylinderGeometry(radius, radius, width, 12);
  tire.rotateZ(Math.PI / 2);
  parts.push(tire);

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const knob = new THREE.BoxGeometry(width * 0.92, 0.1, 0.18);
    knob.rotateX(angle);
    knob.translate(0, Math.cos(angle) * radius, Math.sin(angle) * radius);
    parts.push(knob);
  }

  const merged = mergeGeometries(parts.map((geometry) => geometry.toNonIndexed()));
  const tireMesh = new THREE.Mesh(merged, tireMaterial);
  tireMesh.castShadow = true;
  group.add(tireMesh);

  const rimGeometry = new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, width + 0.02, 8);
  rimGeometry.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(rimGeometry, rimMaterial));

  const hubGeometry = new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, width + 0.12, 8);
  hubGeometry.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(hubGeometry, rimMaterial));

  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.03, radius * 0.8, 0.06),
      rimMaterial
    );
    spoke.rotation.x = (i / 5) * Math.PI;
    group.add(spoke);
  }
  return group;
}

function cylinderBetween(a, b, radius, material, segments = 6) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, segments),
    material
  );
  mesh.position.copy(a).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  return mesh;
}

export class Jeep {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'vehicle-jeep';
    this.tilt = new THREE.Group();
    this.group.add(this.tilt);

    this.body = new THREE.Group();
    this.tilt.add(this.body);

    this.wheels = [];
    this.wheelPivots = [];
    this.frontPivots = [];
    this.springs = [];
    this.wheelRadius = 0.52;
    this.wheelSpin = 0;
    this.time = 0;

    this.#build();
  }

  #build() {
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: META.color,
      roughness: 0.55,
      metalness: 0.2,
      flatShading: true,
    });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.8 });
    const steelMaterial = new THREE.MeshStandardMaterial({
      color: 0x8d99a6,
      metalness: 0.75,
      roughness: 0.35,
    });
    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0x14313d,
      roughness: 0.12,
      metalness: 0.6,
      transparent: true,
      opacity: 0.85,
    });
    const tireMaterial = new THREE.MeshStandardMaterial({
      color: 0x17171b,
      roughness: 0.95,
      flatShading: true,
    });
    const rimMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9dde3,
      metalness: 0.9,
      roughness: 0.3,
    });
    const headlightMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff6cf,
      emissive: 0xffe9a8,
      emissiveIntensity: 1.5,
    });
    const tailMaterial = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff2010,
      emissiveIntensity: 1.1,
    });
    const seatMaterial = new THREE.MeshStandardMaterial({ color: 0x6e4626, roughness: 0.9 });
    const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf2c99b, roughness: 0.85 });
    const shirtMaterial = new THREE.MeshStandardMaterial({
      color: 0x2ec4b6,
      roughness: 0.85,
      flatShading: true,
    });

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(1.15, 2.1, 1);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // Bodi utama.
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.5, 2.9), bodyMaterial);
    tub.position.set(0, 0.88, 0.25);
    tub.castShadow = true;
    tub.receiveShadow = true;
    this.body.add(tub);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.38, 1.3), bodyMaterial);
    hood.position.set(0, 0.94, -1.15);
    hood.castShadow = true;
    this.body.add(hood);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.5, 0.12), darkMaterial);
    grille.position.set(0, 0.85, -1.9);
    this.body.add(grille);

    for (let i = 0; i < 7; i++) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.06), bodyMaterial);
      slit.position.set(-0.54 + i * 0.18, 0.85, -1.97);
      this.body.add(slit);
    }

    // Bumper baja + bull bar.
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.2, 0.3), steelMaterial);
    bumper.position.set(0, 0.56, -1.99);
    bumper.castShadow = true;
    this.body.add(bumper);

    for (const side of [-1, 1]) {
      this.body.add(
        cylinderBetween(
          new THREE.Vector3(side * 0.5, 0.62, -2.0),
          new THREE.Vector3(side * 0.5, 1.28, -2.0),
          0.045,
          steelMaterial
        )
      );
    }
    this.body.add(
      cylinderBetween(
        new THREE.Vector3(-0.5, 1.26, -2.0),
        new THREE.Vector3(0.5, 1.26, -2.0),
        0.045,
        steelMaterial
      )
    );

    // Fender di atas roda.
    for (const [x, z] of [
      [-0.9, -1.3],
      [0.9, -1.3],
      [-0.9, 1.35],
      [0.9, 1.35],
    ]) {
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.9), darkMaterial);
      fender.position.set(x, 0.98, z);
      this.body.add(fender);
    }

    // Kaca depan tegak + frame.
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.62, 0.05), glassMaterial);
    windshield.position.set(0, 1.52, -0.58);
    this.body.add(windshield);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.07), darkMaterial);
      pillar.position.set(side * 0.72, 1.52, -0.58);
      this.body.add(pillar);
    }
    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.07), darkMaterial);
    topFrame.position.set(0, 1.85, -0.58);
    this.body.add(topFrame);

    // Roll bar.
    for (const side of [-1, 1]) {
      this.body.add(
        cylinderBetween(
          new THREE.Vector3(side * 0.7, 1.12, 0.5),
          new THREE.Vector3(side * 0.7, 1.95, 0.55),
          0.055,
          steelMaterial
        )
      );
    }
    this.body.add(
      cylinderBetween(
        new THREE.Vector3(-0.7, 1.94, 0.55),
        new THREE.Vector3(0.7, 1.94, 0.55),
        0.055,
        steelMaterial
      )
    );

    // Kursi + pengemudi.
    for (const x of [-0.4, 0.4]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.5), seatMaterial);
      seat.position.set(x, 1.12, 0.35);
      this.body.add(seat);
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.14), seatMaterial);
      backrest.position.set(x, 1.35, 0.62);
      this.body.add(backrest);
    }

    const driverTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.24, 3, 8), shirtMaterial);
    driverTorso.position.set(-0.4, 1.42, 0.3);
    this.body.add(driverTorso);

    const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skinMaterial);
    driverHead.position.set(-0.4, 1.72, 0.28);
    driverHead.castShadow = true;
    this.body.add(driverHead);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), bodyMaterial);
    cap.position.set(-0.4, 1.77, 0.28);
    this.body.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.16), bodyMaterial);
    brim.position.set(-0.4, 1.74, 0.16);
    this.body.add(brim);

    // Lampu bulat depan & lampu belakang.
    for (const side of [-1, 1]) {
      const headlight = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10),
        headlightMaterial
      );
      headlight.rotation.x = Math.PI / 2;
      headlight.position.set(side * 0.55, 1.0, -1.99);
      this.body.add(headlight);

      const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.06), tailMaterial);
      taillight.position.set(side * 0.6, 0.9, 1.72);
      this.body.add(taillight);
    }

    // Ban serep di belakang.
    const spare = makeOffroadWheel(0.48, 0.28, tireMaterial, rimMaterial);
    spare.position.set(0, 1.1, 1.85);
    spare.rotation.y = Math.PI / 2;
    this.body.add(spare);

    // Roda + suspensi.
    for (const [x, z, front] of [
      [-0.88, -1.3, true],
      [0.88, -1.3, true],
      [-0.88, 1.35, false],
      [0.88, 1.35, false],
    ]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.57, z);
      pivot.userData.baseY = 0.57;

      const wheel = makeOffroadWheel(0.52, 0.4, tireMaterial, rimMaterial);
      pivot.add(wheel);
      this.tilt.add(pivot);
      this.wheels.push(wheel);
      this.wheelPivots.push(pivot);
      if (front) this.frontPivots.push(pivot);

      const spring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.42, 6),
        steelMaterial
      );
      spring.position.set(x * 0.82, 0.86, z);
      spring.userData.noMerge = true; // dianimasikan sendiri
      this.body.add(spring);
      this.springs.push(spring);
    }
  }

  update(dt, state) {
    this.time += dt;
    const speedFactor = clamp(Math.abs(state.speed) / 30, 0, 1);

    this.wheelSpin -= (state.speed * dt) / this.wheelRadius;
    for (const wheel of this.wheels) wheel.rotation.x = this.wheelSpin;
    for (const pivot of this.frontPivots) pivot.rotation.y = state.steer * 0.32;

    // Suspensi terlihat bergerak sesuai kecepatan.
    for (let i = 0; i < this.wheelPivots.length; i++) {
      const pivot = this.wheelPivots[i];
      const phase = i * 1.7;
      const bounce = Math.sin(this.time * 9 + phase) * 0.055 * speedFactor;
      pivot.position.y = pivot.userData.baseY + bounce;
      const spring = this.springs[i];
      if (spring) spring.scale.y = 1 + bounce * 3.2;
    }

    this.body.position.y = Math.sin(this.time * 9 + 0.6) * 0.035 * speedFactor;
    this.body.rotation.z = Math.sin(this.time * 7 + 0.3) * 0.012 * speedFactor;

    this.tilt.rotation.x = state.pitch;
    this.tilt.rotation.z = state.roll + state.steer * 0.03 * speedFactor;
  }

  dispose() {
    disposeObject3D(this.group);
  }
}
