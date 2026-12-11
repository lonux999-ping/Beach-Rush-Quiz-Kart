// Bot offline: pure-pursuit mengikuti waypoint trek, dengan rubber-banding ringan.
import { CONFIG } from '../config.js';
import { clamp } from '../core/MathUtils.js';

export class BotController {
  constructor({ physics, track, difficulty = 'normal', name = 'Bot' }) {
    this.physics = physics;
    this.track = track;
    this.name = name;
    this.difficulty = difficulty;
    this.settings = CONFIG.BOTS.difficulty[difficulty] ?? CONFIG.BOTS.difficulty.normal;
    this.input = { throttle: 1, steer: 0, drift: false, useItem: false };
  }

  // Target waypoint: yang paling dekat dengan posisi look-ahead di depan.
  #findTarget(progress, lookAhead) {
    const waypoints = this.track.waypoints;
    let best = waypoints[0];
    let bestScore = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const waypoint = waypoints[i];
      let relative = waypoint.progress - progress;
      if (relative < 0) relative += 1;
      const score = Math.abs(relative - lookAhead);
      if (score < bestScore) {
        bestScore = score;
        best = waypoint;
      }
    }
    return best;
  }

  update(dt, context = {}) {
    const physics = this.physics;
    const progress = this.track.getNearestProgress(physics.position);
    const lookAhead = this.settings.lookAhead + physics.speedRatio * 0.006;
    const target = this.#findTarget(progress, lookAhead);

    const dx = target.position.x - physics.position.x;
    const dz = target.position.z - physics.position.z;
    const desiredYaw = Math.atan2(-dx, -dz);
    let diff = desiredYaw - physics.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    // Separation sederhana dari kendaraan lain di depan.
    let steerBias = 0;
    let throttleScale = 1;
    for (const other of context.racers ?? []) {
      if (other.vehicle === physics) continue;
      const position = other.vehicle.position;
      const ox = position.x - physics.position.x;
      const oz = position.z - physics.position.z;
      const distanceSq = ox * ox + oz * oz;
      if (distanceSq > 49 || distanceSq < 0.01) continue;
      const forwardDot = ox * physics.forward.x + oz * physics.forward.z;
      if (forwardDot <= 0) continue;
      const lateralDot = ox * -physics.forward.z + oz * physics.forward.x;
      steerBias -= Math.sign(lateralDot) * 0.35;
      throttleScale = Math.min(throttleScale, 0.85);
    }

    const steer = clamp(-diff * this.settings.steerGain + steerBias, -1, 1);

    const absDiff = Math.abs(diff);
    let throttle = 1;
    if (absDiff > 1.1) throttle = -0.15;
    else if (absDiff > 0.65) throttle = 0.4;
    else if (absDiff > 0.35) throttle = 0.75;
    throttle *= throttleScale;

    // Rubber-banding: di depan melambat, di belakang mengejar (maks ±8%).
    const delta =
      context.playerTotal !== undefined ? context.playerTotal - (context.botTotal ?? 0) : 0;
    const band = clamp(delta * 0.5, -0.08, 0.08);
    physics.speedMultiplier = this.settings.speed * (1 + band);

    this.input.throttle = throttle;
    this.input.steer = steer;
    this.input.drift =
      this.difficulty === 'hard' && absDiff > 0.45 && physics.speed > 18;
    physics.update(dt, this.input);
  }
}
