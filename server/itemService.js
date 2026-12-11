// Item otoritatif server: Boost, Rocket homing, stun/spin-out.
import * as THREE from 'three';
import { CONFIG } from '../client/src/config.js';

const ITEM = CONFIG.ITEM;

export class ItemService {
  constructor({ track, terrain, io, roomCode }) {
    this.track = track;
    this.terrain = terrain;
    this.io = io;
    this.roomCode = roomCode;
    this.projectiles = [];
    this.nextId = 1;
    this._target = new THREE.Vector3();
    this._direction = new THREE.Vector3();
  }

  give(racer, item) {
    racer.item = item;
  }

  use(racer, racers, raceTime) {
    if (!racer.item || racer.finished) return false;
    if (racer.vehicle.state !== 'DRIVING') return false;

    const item = racer.item;
    racer.item = null;
    if (item === 'boost') {
      racer.vehicle.applyBoost(CONFIG.BOOST_MS / 1000);
    } else if (item === 'rocket') {
      this.#spawnRocket(racer, racers);
    }
    return true;
  }

  #findTarget(owner, racers) {
    let best = null;
    let bestDistance = Infinity;
    for (const racer of racers) {
      if (racer === owner || racer.finished) continue;
      const vehicle = racer.vehicle;
      if (vehicle.isImmune()) continue;
      const dx = vehicle.position.x - owner.vehicle.position.x;
      const dz = vehicle.position.z - owner.vehicle.position.z;
      const ahead = dx * owner.vehicle.forward.x + dz * owner.vehicle.forward.z;
      if (ahead <= 0) continue;
      const distance = Math.hypot(dx, dz);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = racer;
      }
    }
    return best;
  }

  #spawnRocket(owner, racers) {
    const target = this.#findTarget(owner, racers);
    const vehicle = owner.vehicle;
    const position = vehicle.position
      .clone()
      .addScaledVector(vehicle.forward, ITEM.rocketSpawnOffset);
    position.y += ITEM.rocketHeight;

    const projectile = {
      id: this.nextId++,
      ownerId: owner.id,
      position,
      direction: vehicle.forward.clone(),
      targetId: target?.id ?? null,
      life: ITEM.rocketLife,
    };
    this.projectiles.push(projectile);

    this.io.to(this.roomCode).emit('item:rocketFired', {
      id: projectile.id,
      ownerId: projectile.ownerId,
      pos: [position.x, position.y, position.z],
      rot: Math.atan2(-projectile.direction.x, -projectile.direction.z),
    });
  }

  update(dt, racers, raceTime) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const rocket = this.projectiles[i];
      rocket.life -= dt;
      if (rocket.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Homing ringan ke target.
      const target = rocket.targetId != null
        ? racers.find((racer) => racer.id === rocket.targetId)
        : null;
      if (target && !target.finished) {
        this._target.set(
          target.vehicle.position.x - rocket.position.x,
          target.vehicle.position.y + 0.8 - rocket.position.y,
          target.vehicle.position.z - rocket.position.z
        );
        if (this._target.lengthSq() > 0.0001) {
          this._target.normalize();
          const angle = rocket.direction.angleTo(this._target);
          if (angle > 0.0001) {
            const t = Math.min(1, (ITEM.rocketTurnRate * dt) / angle);
            rocket.direction.lerp(this._target, t).normalize();
          }
        }
      }

      rocket.position.addScaledVector(rocket.direction, ITEM.rocketSpeed * dt);

      // Hancur menabrak bukit / dinding.
      const ground = this.terrain.heightAt(rocket.position.x, rocket.position.z);
      if (rocket.position.y < ground + 0.3) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Kena kendaraan.
      let hit = null;
      for (const racer of racers) {
        if (racer.finished) continue;
        if (racer.id === rocket.ownerId) continue;
        const vehicle = racer.vehicle;
        const dx = vehicle.position.x - rocket.position.x;
        const dy = vehicle.position.y + 0.8 - rocket.position.y;
        const dz = vehicle.position.z - rocket.position.z;
        if (dx * dx + dy * dy + dz * dz > ITEM.rocketHitRadius * ITEM.rocketHitRadius) continue;
        if (vehicle.isImmune()) continue;
        hit = racer;
        break;
      }

      if (!hit) continue;
      hit.vehicle.stun(CONFIG.ROCKET_SPIN_MS / 1000, { spin: true });
      this.io.to(this.roomCode).emit('item:rocketHit', {
        id: rocket.id,
        targetId: hit.id,
        pos: [rocket.position.x, rocket.position.y, rocket.position.z],
      });
      this.io.to(this.roomCode).emit('player:stunned', {
        id: hit.id,
        until: raceTime + CONFIG.ROCKET_SPIN_MS / 1000,
        reason: 'rocket',
      });
      this.projectiles.splice(i, 1);
    }
  }

  getProjectiles() {
    return this.projectiles.map((rocket) => ({
      id: rocket.id,
      pos: [
        Math.round(rocket.position.x * 100) / 100,
        Math.round(rocket.position.y * 100) / 100,
        Math.round(rocket.position.z * 100) / 100,
      ],
      rot: Math.round(Math.atan2(-rocket.direction.x, -rocket.direction.z) * 1000) / 1000,
    }));
  }
}
