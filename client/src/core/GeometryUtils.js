// Helper geometri Three.js: pewarnaan vertex, merge, dan pembuangan resource.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Beri warna vertex seragam pada geometry (untuk material vertexColors).
// uv dihapus agar semua geometry hasil paint bisa digabung dengan aman.
export function paintGeometry(geometry, color) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute('uv');
  return geo;
}

// Gabungkan mesh statis bersaudara yang berbagi material yang sama (hemat draw call).
// Rekursif ke child Group; mesh dengan userData.noMerge dibiarkan (mis. suspensi).
export function mergeDirectMeshes(group) {
  const buckets = new Map();
  for (const child of group.children) {
    if (!child.isMesh || child.userData.noMerge) continue;
    if (!buckets.has(child.material)) buckets.set(child.material, []);
    buckets.get(child.material).push(child);
  }

  for (const [material, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const geometries = meshes.map((mesh) => {
      mesh.updateMatrix();
      const geometry = mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrix);
      geometry.deleteAttribute('uv');
      geometry.deleteAttribute('color');
      return geometry;
    });
    const merged = mergeGeometries(geometries);
    if (!merged) continue;
    const mergedMesh = new THREE.Mesh(merged, material);
    mergedMesh.castShadow = meshes.some((mesh) => mesh.castShadow);
    mergedMesh.receiveShadow = meshes.some((mesh) => mesh.receiveShadow);
    group.add(mergedMesh);
    for (const mesh of meshes) group.remove(mesh);
  }

  for (const child of [...group.children]) {
    if (child.isGroup) mergeDirectMeshes(child);
  }
}

// Dispose semua geometry, material, dan texture di bawah root.
export function disposeObject3D(root) {
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      if (Array.isArray(object.material)) {
        for (const material of object.material) materials.add(material);
      } else {
        materials.add(object.material);
      }
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value && value.isTexture) value.dispose();
    }
    material.dispose();
  }
}

