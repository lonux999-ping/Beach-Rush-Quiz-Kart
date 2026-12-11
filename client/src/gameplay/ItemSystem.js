// Item & proyektil: Boost (api + FOV), Rocket homing, spin-out, efek ledakan.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const ITEM = CONFIG.ITEM;
const FORWARD = new THREE.Vector3(0, 0, -1);

export class ItemSystem {
  constructor({ scene, track, terrain, remote = false, onSound = null }) {
    this.scene = scene;
    this.track = track;
    this.terrain = terrain;
    // Mode remote (multiplayer): proyektil disinkronkan dari server.
    this.remote = remote;
    this.onSound = onSound;
    this.projectiles = [];
    this.remoteRockets = new Map();
    this.effects = [];
    this.flames = new Map();
    this._target = new THREE.Vector3();
    this._direction = new THREE.Vector3();
  }

  give(racer, item) {
    racer.item = item;
  }

  use(racer, racers) {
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

  // Lawan terdekat di depan yang tidak sedang kebal (dipakai rocket & bot).
  findTarget(owner, racers) {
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

  #spawnRocket(racer, racers) {
    const vehicle = racer.vehicle;
    const target = this.findTarget(racer, racers);

    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xe8eef2,
      metalness: 0.6,
      roughness: 0.3,
    });
    const noseMaterial = new THREE.MeshStandardMaterial({ color: 0xff6b52, roughness: 0.5 });
    const flameMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.75, 8), bodyMaterial);
    body.rotation.x = Math.PI / 2;
    group.add(body);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 8), noseMaterial);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.52;
    group.add(nose);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 8), flameMaterial);
    flame.rotation.x = Math.PI / 2;
    flame.position.z = 0.62;
    group.add(flame);

    const position = vehicle.position
      .clone()
      .addScaledVector(vehicle.forward, ITEM.rocketSpawnOffset);
    position.y += ITEM.rocketHeight;
    group.position.copy(position);
    this.scene.add(group);

    this.projectiles.push({
      mesh: group,
      position,
      direction: vehicle.forward.clone(),
      target,
      owner: racer,
      life: ITEM.rocketLife,
      flame,
      materials: [bodyMaterial, noseMaterial, flameMaterial],
    });
    this.onSound?.('rocket');
  }

  #removeProjectile(index) {
    const rocket = this.projectiles[index];
    this.scene.remove(rocket.mesh);
    rocket.mesh.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
    });
    for (const material of rocket.materials) material.dispose();
    this.projectiles.splice(index, 1);
  }

  #spawnExplosion(position) {
    const geometry = new THREE.IcosahedronGeometry(0.55, 0);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const group = new THREE.Group();
    group.position.copy(position);
    for (let i = 0; i < 7; i++) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.direction = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() * 0.8,
        Math.random() - 0.5
      ).normalize();
      mesh.userData.speed = 4 + Math.random() * 7;
      group.add(mesh);
    }
    this.scene.add(group);
    this.effects.push({
      group,
      geometry,
      material,
      life: ITEM.explosionMs / 1000,
      maxLife: ITEM.explosionMs / 1000,
    });
  }

  #updateProjectiles(dt, racers) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const rocket = this.projectiles[i];
      rocket.life -= dt;
      if (rocket.life <= 0) {
        this.#removeProjectile(i);
        continue;
      }

      // Homing ringan ke target.
      if (rocket.target && !rocket.target.finished) {
        const target = rocket.target.vehicle.position;
        this._target.set(
          target.x - rocket.position.x,
          target.y + 0.8 - rocket.position.y,
          target.z - rocket.position.z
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

      // Hancur menabrak bukit / dinding trek.
      const ground = this.terrain.heightAt(rocket.position.x, rocket.position.z);
      if (rocket.position.y < ground + 0.3) {
        this.#spawnExplosion(rocket.position);
        this.#removeProjectile(i);
        continue;
      }

      // Tabrakan dengan kendaraan (yang kebal dilewati).
      let hit = null;
      for (const racer of racers) {
        if (racer === rocket.owner || racer.finished) continue;
        const vehicle = racer.vehicle;
        const dx = vehicle.position.x - rocket.position.x;
        const dy = vehicle.position.y + 0.8 - rocket.position.y;
        const dz = vehicle.position.z - rocket.position.z;
        if (dx * dx + dy * dy + dz * dz > ITEM.rocketHitRadius * ITEM.rocketHitRadius) continue;
        if (vehicle.isImmune()) continue;
        hit = racer;
        break;
      }

      if (hit) {
        hit.vehicle.stun(CONFIG.ROCKET_SPIN_MS / 1000, { spin: true });
        this.#spawnExplosion(rocket.position);
        this.onSound?.('hit');
        this.#removeProjectile(i);
        continue;
      }

      rocket.mesh.position.copy(rocket.position);
      rocket.mesh.quaternion.setFromUnitVectors(FORWARD, rocket.direction);
      rocket.flame.scale.setScalar(0.85 + Math.random() * 0.4);
    }
  }

  #updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      effect.life -= dt;
      if (effect.life <= 0) {
        this.scene.remove(effect.group);
        effect.geometry.dispose();
        effect.material.dispose();
        this.effects.splice(i, 1);
        continue;
      }
      const fade = effect.life / effect.maxLife;
      effect.material.opacity = fade * 0.95;
      for (const child of effect.group.children) {
        child.position.addScaledVector(child.userData.direction, child.userData.speed * dt);
        child.scale.setScalar(0.6 + (1 - fade) * 1.8);
      }
    }
  }

  #createFlame(racer) {
    const group = new THREE.Group();
    const outerMaterial = new THREE.MeshBasicMaterial({
      color: 0xff7a2f,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.3, 8), outerMaterial);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(0, 0.55, 2.05);
    group.add(outer);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.8, 8), innerMaterial);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(0, 0.55, 1.95);
    group.add(inner);

    group.visible = false;
    racer.model.group.add(group);
    return group;
  }

  #updateFlames(racers) {
    for (const racer of racers) {
      const boosting = racer.vehicle.boostRemaining > 0;
      let flame = this.flames.get(racer);
      if (!flame && boosting) {
        flame = this.#createFlame(racer);
        this.flames.set(racer, flame);
      }
      if (!flame) continue;
      flame.visible = boosting;
      if (boosting) {
        const scale = 0.85 + Math.random() * 0.45;
        flame.scale.set(scale, scale, 0.9 + Math.random() * 0.6);
      }
    }
  }

  update(dt, racers) {
    if (!this.remote) this.#updateProjectiles(dt, racers);
    this.#updateEffects(dt);
    this.#updateFlames(racers);
  }

  // Efek ledakan dari event server (multiplayer).
  explodeAt(position) {
    this.#spawnExplosion(position);
  }

  // Sinkronkan roket server: buat/update/hapus mesh sesuai daftar snapshot.
  applyProjectiles(list) {
    if (!Array.isArray(list)) return;
    const seen = new Set();
    for (const entry of list) {
      seen.add(entry.id);
      let rocket = this.remoteRockets.get(entry.id);
      if (!rocket) {
        rocket = this.#createRemoteRocket();
        this.scene.add(rocket.group);
        this.remoteRockets.set(entry.id, rocket);
      }
      rocket.group.position.set(entry.pos[0], entry.pos[1], entry.pos[2]);
      rocket.group.rotation.y = entry.rot;
      rocket.flame.scale.setScalar(0.85 + Math.random() * 0.4);
    }

    for (const [id, rocket] of this.remoteRockets) {
      if (seen.has(id)) continue;
      this.scene.remove(rocket.group);
      rocket.group.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
      });
      for (const material of rocket.materials) material.dispose();
      this.remoteRockets.delete(id);
    }
  }

  #createRemoteRocket() {
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xe8eef2,
      metalness: 0.6,
      roughness: 0.3,
    });
    const noseMaterial = new THREE.MeshStandardMaterial({ color: 0xff6b52, roughness: 0.5 });
    const flameMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.75, 8), bodyMaterial);
    body.rotation.x = Math.PI / 2;
    group.add(body);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 8), noseMaterial);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.52;
    group.add(nose);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 8), flameMaterial);
    flame.rotation.x = Math.PI / 2;
    flame.position.z = 0.62;
    group.add(flame);

    return { group, flame, materials: [bodyMaterial, noseMaterial, flameMaterial] };
  }

  dispose() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) this.#removeProjectile(i);
    for (const rocket of this.remoteRockets.values()) {
      this.scene.remove(rocket.group);
      rocket.group.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
      });
      for (const material of rocket.materials) material.dispose();
    }
    this.remoteRockets.clear();
    for (const effect of this.effects) {
      this.scene.remove(effect.group);
      effect.geometry.dispose();
      effect.material.dispose();
    }
    this.effects = [];
    for (const flame of this.flames.values()) {
      flame.parent?.remove(flame);
      flame.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) object.material.dispose();
      });
    }
    this.flames.clear();
  }
}
