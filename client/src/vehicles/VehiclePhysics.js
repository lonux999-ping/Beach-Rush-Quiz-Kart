// Fisika arcade kendaraan: titik dengan heading, velocity, drift ringan.
// Dipakai player (dan nanti bot/server) - tidak bergantung pada model 3D.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, damp } from '../core/MathUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

export class VehiclePhysics {
  constructor(type, { terrain, track }) {
    const meta = CONFIG.VEHICLES.find((vehicle) => vehicle.id === type);
    if (!meta) throw new Error(`Kendaraan tidak dikenal: ${type}`);

    this.type = type;
    this.meta = meta;
    this.stats = meta.stats;
    this.terrain = terrain;
    this.track = track;

    const P = CONFIG.VEHICLE_PHYSICS;
    this.maxSpeed = P.baseTopSpeed + this.stats.topSpeed * P.topSpeedPerStat;
    this.acceleration = P.baseAcceleration + this.stats.acceleration * P.accelerationPerStat;
    this.steerRate = P.baseSteerRate + this.stats.handling * P.steerPerHandling;

    this.position = new THREE.Vector3();
    this.heading = new THREE.Vector3(0, 0, -1);
    this.forward = new THREE.Vector3(0, 0, -1);
    this.speed = 0;
    this.yaw = 0;
    this.steer = 0;
    this.slip = 0;
    this.pitch = 0;
    this.roll = 0;
    this.surface = 'hardSand';
    this.drifting = false;
    this.speedRatio = 0;
    // Pengali kecepatan maksimum (dipakai bot untuk rubber-banding / kesulitan).
    this.speedMultiplier = 1;

    // State machine: DRIVING -> QUIZ_FROZEN -> (DRIVING | STUNNED) -> DRIVING
    this.state = 'DRIVING';
    this.ghost = false;
    this.quizRemaining = 0;
    this.stunRemaining = 0;
    this.immunityRemaining = 0;
    this.boostRemaining = 0;
    this.spinning = false;
    this.spinAngle = 0;
    this._nearScratch = { distance: 0, index: 0 };
  }

  spawn(slot) {
    this.position.copy(slot.position);
    this.yaw = slot.yaw;
    this.speed = 0;
    this.steer = 0;
    this.slip = 0;
    this.#updateHeading();
    this.#snapToGround(1 / 60);
  }

  get speedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  // Kebal dari rocket selama quiz/ghost atau immunity setelah stun.
  isImmune() {
    return this.ghost || this.immunityRemaining > 0;
  }

  beginQuiz(durationSeconds) {
    if (this.state !== 'DRIVING') return false;
    this.state = 'QUIZ_FROZEN';
    this.quizRemaining = durationSeconds;
    this.ghost = true;
    return true;
  }

  endQuiz() {
    if (this.state !== 'QUIZ_FROZEN') return;
    this.state = 'DRIVING';
    this.quizRemaining = 0;
    this.ghost = false;
  }

  stun(durationSeconds, { spin = false } = {}) {
    this.state = 'STUNNED';
    this.stunRemaining = Math.max(this.stunRemaining, durationSeconds);
    this.quizRemaining = 0;
    this.spinning = spin;
    this.ghost = true;
  }

  applyBoost(durationSeconds) {
    this.boostRemaining = Math.max(this.boostRemaining, durationSeconds);
  }

  // Sinkronisasi dari snapshot server (multiplayer) tanpa mereset spin-out.
  syncFromServer({
    quizRemaining = 0,
    stunRemaining = 0,
    boostRemaining = 0,
    immunityRemaining = 0,
    ghost = false,
  }) {
    this.boostRemaining = Math.max(0, boostRemaining);
    this.immunityRemaining = Math.max(0, immunityRemaining);
    this.ghost = ghost;

    if (quizRemaining > 0.02) {
      this.state = 'QUIZ_FROZEN';
      this.quizRemaining = quizRemaining;
    } else if (stunRemaining > 0.02) {
      this.state = 'STUNNED';
      this.stunRemaining = stunRemaining;
    } else if (this.state === 'QUIZ_FROZEN' || this.state === 'STUNNED') {
      this.state = 'DRIVING';
      this.quizRemaining = 0;
      this.stunRemaining = 0;
      this.spinning = false;
      this.spinAngle = 0;
    }
  }

  #updateTimers(dt) {
    if (this.immunityRemaining > 0) {
      this.immunityRemaining = Math.max(0, this.immunityRemaining - dt);
    }
    if (this.boostRemaining > 0) {
      this.boostRemaining = Math.max(0, this.boostRemaining - dt);
    }

    if (this.state === 'STUNNED') {
      this.stunRemaining -= dt;
      if (this.spinning) this.spinAngle += dt * 12;
      if (this.stunRemaining <= 0) {
        this.state = 'DRIVING';
        this.stunRemaining = 0;
        this.ghost = false;
        this.spinning = false;
        this.spinAngle = 0;
        this.immunityRemaining = CONFIG.HIT_IMMUNITY_MS / 1000;
      }
    }

    if (this.state === 'QUIZ_FROZEN') {
      this.quizRemaining = Math.max(0, this.quizRemaining - dt);
    }
  }

  #surfaceSpeedMult(surface) {
    const base = CONFIG.SURFACES[surface] ?? CONFIG.SURFACES.hardSand;
    let mult = base.speed;
    if (base.gripPenalty) {
      mult *= 0.6 + (this.stats.sandGrip / 10) * 0.4;
    }
    return mult;
  }

  #surfaceHandlingMult(surface) {
    const base = CONFIG.SURFACES[surface] ?? CONFIG.SURFACES.hardSand;
    let mult = base.handling;
    if (base.gripPenalty) {
      mult *= 0.75 + (this.stats.sandGrip / 10) * 0.25;
    }
    return mult;
  }

  #updateHeading() {
    this.heading.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.forward.copy(this.heading).applyAxisAngle(UP, this.slip);
  }

  #snapToGround(dt) {
    const P = CONFIG.VEHICLE_PHYSICS;
    const ground = this.terrain.heightAt(this.position.x, this.position.z) + P.rideHeight;
    this.position.y = ground;

    const fx = this.heading.x;
    const fz = this.heading.z;
    const d = P.groundSampleDistance;
    const ahead = this.terrain.heightAt(this.position.x + fx * d, this.position.z + fz * d);
    const behind = this.terrain.heightAt(this.position.x - fx * d, this.position.z - fz * d);
    const rightX = -fz;
    const rightZ = fx;
    const right = this.terrain.heightAt(
      this.position.x + rightX * d * 0.8,
      this.position.z + rightZ * d * 0.8
    );
    const left = this.terrain.heightAt(
      this.position.x - rightX * d * 0.8,
      this.position.z - rightZ * d * 0.8
    );

    this.pitch = damp(this.pitch, Math.atan2(ahead - behind, d * 2), P.pitchLambda, dt);
    this.roll = damp(this.roll, Math.atan2(right - left, d * 1.6), P.rollLambda, dt);
  }

  update(dt, input) {
    const P = CONFIG.VEHICLE_PHYSICS;
    this.#updateTimers(dt);

    const canDrive = this.state === 'DRIVING';
    this.surface = this.track.surfaceAt(this.position);
    const speedMult = this.#surfaceSpeedMult(this.surface);
    const handlingMult = this.#surfaceHandlingMult(this.surface);
    const boostMult = this.boostRemaining > 0 ? CONFIG.BOOST_MULT : 1;
    const maxSpeed = this.maxSpeed * speedMult * this.speedMultiplier * boostMult;

    if (canDrive) {
      const throttle = input.throttle;
      if (throttle > 0) {
        this.speed += this.acceleration * throttle * dt;
      } else if (throttle < 0) {
        if (this.speed > 0.5) this.speed -= P.brakePower * dt;
        else this.speed = Math.max(-P.reverseSpeed, this.speed - this.acceleration * 0.5 * dt);
      }
    } else {
      // Quiz/stun: input diabaikan, kendaraan mengerem otomatis dengan halus.
      this.speed = damp(this.speed, 0, 7, dt);
    }

    this.speed -= this.speed * P.drag * dt;
    this.speed = clamp(this.speed, -P.reverseSpeed, maxSpeed);

    const speedFactor = clamp(Math.abs(this.speed) / P.steerMinSpeed, 0, 1);
    this.drifting = canDrive && input.drift && Math.abs(this.speed) > 10;
    const steerTarget = canDrive
      ? input.steer * (this.drifting ? P.driftSteerMult : 1)
      : 0;
    this.steer = damp(this.steer, steerTarget, canDrive ? 10 : 8, dt);

    const direction = this.speed >= 0 ? 1 : -1;
    this.yaw -=
      this.steer * this.steerRate * dt * speedFactor * handlingMult * direction;

    // Slip membuat arah laju tertinggal dari arah hadap saat drift.
    const slipSteer = clamp(this.steer, -1, 1);
    const slipTarget =
      this.drifting && canDrive ? -slipSteer * P.driftMaxSlip * speedFactor : 0;
    this.slip = damp(
      this.slip,
      slipTarget,
      this.drifting ? 6 : P.driftGripRecovery,
      dt
    );
    if (this.drifting) {
      this.speed -= Math.abs(this.steer) * this.speed * P.driftSpeedLoss * dt;
    }

    this.#updateHeading();
    this.position.addScaledVector(this.forward, this.speed * dt);

    const limit = CONFIG.WORLD.size / 2 - 30;
    this.position.x = clamp(this.position.x, -limit, limit);
    this.position.z = clamp(this.position.z, -limit, limit);

    this.#constrainToTrack();
    this.#snapToGround(dt);
    this.speedRatio = Math.abs(this.speed) / this.maxSpeed;
  }

  // Dinding trek tak terlihat: jaga kendaraan tetap di jalur.
  #constrainToTrack() {
    const TRACK = CONFIG.TRACK;
    const maxLateral = TRACK.halfWidth + TRACK.shoulder;
    const near = this.track.nearestSample(this.position.x, this.position.z, this._nearScratch);
    if (near.distance <= maxLateral) return;

    const sample = this.track.samples[near.index];
    const dx = this.position.x - sample.position.x;
    const dz = this.position.z - sample.position.z;
    const length = Math.hypot(dx, dz) || 1;
    this.position.x = sample.position.x + (dx / length) * maxLateral;
    this.position.z = sample.position.z + (dz / length) * maxLateral;

    // Pantulan: kecepatan berkurang 30% dan arah disejajarkan dengan trek.
    this.speed *= TRACK.wallSpeedLoss;
    this.slip = 0;
    const trackYaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    let delta = trackYaw - this.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.yaw += delta * TRACK.wallAlignStrength;
    this.#updateHeading();
  }
}
