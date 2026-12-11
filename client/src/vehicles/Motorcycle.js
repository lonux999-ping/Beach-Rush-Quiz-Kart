// Model prosedural Motor: bodi ramping, 2 roda besar, setang, knalpot,
// lampu menyala, pengendara berhelm yang ikut miring saat belok.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp } from '../core/MathUtils.js';
import { disposeObject3D } from '../core/GeometryUtils.js';

const META = CONFIG.VEHICLES.find((vehicle) => vehicle.id === 'motorcycle');

function makeWheel(radius, width, tireMaterial, rimMaterial) {
  const group = new THREE.Group();

  const tireGeometry = new THREE.CylinderGeometry(radius, radius, width, 14);
  tireGeometry.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeometry, tireMaterial);
  tire.castShadow = true;
  group.add(tire);

  const rimGeometry = new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width + 0.02, 10);
  rimGeometry.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(rimGeometry, rimMaterial));

  const hubGeometry = new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width + 0.12, 8);
  hubGeometry.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(hubGeometry, rimMaterial));

  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.04, radius * 0.86, 0.045),
      rimMaterial
    );
    spoke.rotation.x = (i / 4) * Math.PI;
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
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  mesh.castShadow = true;
  return mesh;
}

export class Motorcycle {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'vehicle-motorcycle';
    this.tilt = new THREE.Group();
    this.group.add(this.tilt);

    this.wheels = [];
    this.frontPivot = null;
    this.frontWheel = null;
    this.wheelRadius = 0.48;
    this.wheelSpin = 0;
    this.time = 0;

    this.#build();
  }

  #build() {
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: META.color,
      roughness: 0.48,
      metalness: 0.2,
      flatShading: true,
    });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.8 });
    const chromeMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9dde3,
      metalness: 0.9,
      roughness: 0.25,
    });
    const seatMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.95 });
    const tireMaterial = new THREE.MeshStandardMaterial({
      color: 0x17171b,
      roughness: 0.95,
      flatShading: true,
    });
    const lightMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff6cf,
      emissive: 0xffe9a8,
      emissiveIntensity: 1.5,
    });
    const jacketMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff1d6,
      roughness: 0.8,
      flatShading: true,
    });
    const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf2c99b, roughness: 0.85 });
    const helmetMaterial = new THREE.MeshStandardMaterial({
      color: META.color,
      roughness: 0.35,
      metalness: 0.15,
      flatShading: true,
    });
    const visorMaterial = new THREE.MeshStandardMaterial({
      color: 0x1a2a33,
      roughness: 0.15,
      metalness: 0.6,
    });

    // Bayangan blob (tetap datar, tidak ikut miring).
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
    shadow.scale.set(0.55, 1.5, 1);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // Rangka, mesin, tangki, jok.
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 1.5), darkMaterial);
    frame.position.set(0, 0.68, 0.1);
    frame.castShadow = true;
    this.tilt.add(frame);

    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.46), darkMaterial);
    engine.position.set(0, 0.52, 0.08);
    engine.castShadow = true;
    this.tilt.add(engine);

    const tank = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), bodyMaterial);
    tank.scale.set(0.34, 0.24, 0.5);
    tank.position.set(0, 0.92, -0.16);
    tank.castShadow = true;
    this.tilt.add(tank);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.62), seatMaterial);
    seat.position.set(0, 0.9, 0.62);
    seat.castShadow = true;
    this.tilt.add(seat);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.34), bodyMaterial);
    tail.position.set(0, 0.94, 1.0);
    this.tilt.add(tail);

    // Knalpot.
    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 0.95, 8),
      chromeMaterial
    );
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.22, 0.5, 0.42);
    exhaust.castShadow = true;
    this.tilt.add(exhaust);

    // Roda belakang + swingarm.
    const rearWheel = makeWheel(0.48, 0.24, tireMaterial, chromeMaterial);
    rearWheel.position.set(0, 0.48, 1.08);
    this.tilt.add(rearWheel);
    this.wheels.push(rearWheel);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.85), darkMaterial);
      arm.position.set(side * 0.13, 0.52, 0.62);
      arm.rotation.x = -0.08;
      this.tilt.add(arm);
    }

    // Depan: pivot setang + garpu + roda.
    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0.94, -0.78);
    this.frontPivot = frontPivot;
    this.tilt.add(frontPivot);

    for (const side of [-1, 1]) {
      frontPivot.add(
        cylinderBetween(
          new THREE.Vector3(side * 0.11, 0.02, 0.04),
          new THREE.Vector3(side * 0.11, -0.9, -0.36),
          0.035,
          chromeMaterial
        )
      );
    }

    const frontWheel = makeWheel(0.48, 0.2, tireMaterial, chromeMaterial);
    frontWheel.position.set(0, -0.46, -0.34);
    frontPivot.add(frontWheel);
    this.wheels.push(frontWheel);
    this.frontWheel = frontWheel;

    const handlebar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.74, 6),
      chromeMaterial
    );
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 0.04, 0);
    frontPivot.add(handlebar);

    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 6), darkMaterial);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(side * 0.32, 0.04, 0);
      frontPivot.add(grip);
    }

    const headlight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10),
      lightMaterial
    );
    headlight.rotation.x = Math.PI / 2;
    headlight.position.set(0, 0.06, -0.2);
    frontPivot.add(headlight);

    // Fender depan kecil.
    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.6), bodyMaterial);
    frontFender.position.set(0, -0.52, -0.34);
    frontPivot.add(frontFender);

    // Pengendara.
    const rider = new THREE.Group();
    rider.position.set(0, 0, 0);
    this.tilt.add(rider);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 3, 8), jacketMaterial);
    torso.position.set(0, 1.24, 0.22);
    torso.rotation.x = -0.5;
    torso.castShadow = true;
    rider.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skinMaterial);
    head.position.set(0, 1.55, 0.02);
    head.castShadow = true;
    rider.add(head);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMaterial
    );
    helmet.position.set(0, 1.6, 0.0);
    helmet.rotation.x = -0.15;
    rider.add(helmet);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), visorMaterial);
    visor.position.set(0, 1.56, -0.15);
    rider.add(visor);

    for (const side of [-1, 1]) {
      rider.add(
        cylinderBetween(
          new THREE.Vector3(side * 0.17, 1.36, 0.12),
          new THREE.Vector3(side * 0.32, 1.0, -0.74),
          0.05,
          jacketMaterial
        )
      );
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), skinMaterial);
      hand.position.set(side * 0.32, 0.98, -0.74);
      rider.add(hand);

      rider.add(
        cylinderBetween(
          new THREE.Vector3(side * 0.15, 1.0, 0.32),
          new THREE.Vector3(side * 0.24, 0.56, 0.42),
          0.07,
          darkMaterial
        )
      );
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.26), darkMaterial);
      boot.position.set(side * 0.24, 0.5, 0.34);
      rider.add(boot);
    }

    this.group.scale.setScalar(1.04);
  }

  update(dt, state) {
    this.time += dt;
    const speedFactor = clamp(Math.abs(state.speed) / 30, 0, 1);

    this.wheelSpin -= (state.speed * dt) / this.wheelRadius;
    for (const wheel of this.wheels) wheel.rotation.x = this.wheelSpin;

    if (this.frontPivot) this.frontPivot.rotation.y = state.steer * 0.35;

    const lean = -state.steer * 0.45 * speedFactor;
    const wobble = Math.sin(this.time * 16) * 0.012 * speedFactor;
    this.tilt.rotation.x = state.pitch;
    this.tilt.rotation.z = state.roll + lean + wobble;
  }

  dispose() {
    disposeObject3D(this.group);
  }
}
