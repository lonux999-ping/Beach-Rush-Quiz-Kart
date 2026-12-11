// Factory kendaraan: menyatukan model visual + fisika berdasarkan tipe.
import { CONFIG } from '../config.js';
import { mergeDirectMeshes } from '../core/GeometryUtils.js';
import { Motorcycle } from './Motorcycle.js';
import { Sedan } from './Sedan.js';
import { Jeep } from './Jeep.js';
import { VehiclePhysics } from './VehiclePhysics.js';

const MODELS = {
  motorcycle: Motorcycle,
  sedan: Sedan,
  jeep: Jeep,
};

export class VehicleFactory {
  static createModel(type) {
    const Model = MODELS[type];
    if (!Model) throw new Error(`Kendaraan tidak dikenal: ${type}`);
    const model = new Model();
    // Gabungkan mesh statis per material untuk menekan jumlah draw call.
    mergeDirectMeshes(model.group);
    return model;
  }

  static createPhysics(type, world) {
    return new VehiclePhysics(type, world);
  }

  static getMeta(type) {
    return CONFIG.VEHICLES.find((vehicle) => vehicle.id === type);
  }

  // Semi-transparan saat quiz/stun (mode ghost), lalu pulihkan material asli.
  static setGhost(model, active) {
    model.group.traverse((object) => {
      if (!object.isMesh || !object.material) return;
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      for (const material of materials) {
        if (!material.userData.ghostBackup) {
          material.userData.ghostBackup = {
            transparent: material.transparent,
            opacity: material.opacity,
            depthWrite: material.depthWrite,
          };
        }
        if (active) {
          material.transparent = true;
          material.opacity = Math.min(material.userData.ghostBackup.opacity, 0.35);
          material.depthWrite = false;
        } else {
          const backup = material.userData.ghostBackup;
          material.transparent = backup.transparent;
          material.opacity = backup.opacity;
          material.depthWrite = backup.depthWrite;
        }
      }
    });
  }
}
