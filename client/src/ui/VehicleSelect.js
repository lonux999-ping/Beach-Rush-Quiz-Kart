// Layar pilih kendaraan: kartu 3 kendaraan + preview 3D berputar.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { VehicleFactory } from '../vehicles/VehicleFactory.js';

const STAT_LABELS = {
  topSpeed: 'Top speed',
  acceleration: 'Akselerasi',
  handling: 'Handling',
  sandGrip: 'Grip pasir',
  weight: 'Bobot',
};

export class VehicleSelect {
  constructor({ onStart }) {
    this.onStart = onStart;
    this.selectedIndex = 0;
    this.spin = 0;
    this.clock = new THREE.Clock();
    this.model = null;
    this.started = false;
    this.previewState = {
      speed: 3,
      steer: 0,
      slip: 0,
      pitch: 0,
      roll: 0,
      drifting: false,
      surface: 'hardSand',
    };

    this.#buildDom();
    this.#buildPreview();
    this.#select(0);
    this.#bindKeys();
    this.renderer.setAnimationLoop(() => this.#frame());
  }

  #buildDom() {
    const root = document.createElement('div');
    root.id = 'vehicle-select';

    const cards = CONFIG.VEHICLES.map(
      (vehicle, index) => `
      <button class="vehicle-card" data-index="${index}" type="button">
        <span class="card-dot" style="--dot:#${vehicle.color
          .toString(16)
          .padStart(6, '0')}"></span>
        <span class="card-name">${vehicle.name}</span>
        <span class="card-tagline">${vehicle.tagline}</span>
        <span class="card-stats">
          ${Object.entries(vehicle.stats)
            .map(
              ([key, value]) => `
            <span class="stat-row">
              <span class="stat-label">${STAT_LABELS[key] ?? key}</span>
              <span class="stat-bar"><span class="stat-fill" style="width:${
                value * 10
              }%"></span></span>
            </span>`
            )
            .join('')}
        </span>
      </button>`
    ).join('');

    root.innerHTML = `
      <div class="select-inner">
        <header class="select-header">
          <p class="eyebrow">🏖️ Beach Rush Quiz Kart</p>
          <h1>Pilih Kendaraan</h1>
          <p class="subtitle">Tiap kendaraan punya karakter berbeda di pasir pantai.</p>
        </header>
        <div class="select-layout">
          <div class="preview">
            <div class="preview-canvas"></div>
            <div class="preview-name">${CONFIG.VEHICLES[0].name}</div>
          </div>
          <div class="cards">${cards}</div>
        </div>
        <footer class="select-footer">
          <button id="start-race" class="start-button" type="button">Mulai Balapan ▶</button>
          <p class="hint">← → pilih · Enter mulai</p>
        </footer>
      </div>
    `;

    document.body.appendChild(root);
    this.dom = root;
    this.nameElement = root.querySelector('.preview-name');
    this.startButton = root.querySelector('#start-race');
    this.cards = [...root.querySelectorAll('.vehicle-card')];

    this.cards.forEach((card, index) => {
      card.addEventListener('click', () => this.#select(index));
      card.addEventListener('dblclick', () => this.#start());
    });
    this.startButton.addEventListener('click', () => this.#start());
  }

  #buildPreview() {
    const host = this.dom.querySelector('.preview-canvas');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.camera.position.set(4.6, 3.0, 5.6);
    this.camera.lookAt(0, 0.9, 0);

    this.scene.add(new THREE.HemisphereLight(0xbfe3ff, 0xe6c07f, 0.9));

    const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
    sun.position.set(4, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -6;
    sun.shadow.camera.right = 6;
    sun.shadow.camera.top = 6;
    sun.shadow.camera.bottom = -6;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 30;
    this.scene.add(sun);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.6, 0.25, 40),
      new THREE.MeshStandardMaterial({ color: 0xf3dda0, roughness: 1 })
    );
    disc.position.y = -0.14;
    disc.receiveShadow = true;
    this.scene.add(disc);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.08, 8, 60),
      new THREE.MeshStandardMaterial({ color: 0xff7a59, roughness: 0.6 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    this.scene.add(ring);

    this._onResize = () => this.#resize();
    window.addEventListener('resize', this._onResize);
    this.#resize();
  }

  #resize() {
    if (!this.renderer || !this.dom) return;
    const host = this.dom.querySelector('.preview-canvas');
    const width = host.clientWidth || 480;
    const height = host.clientHeight || 320;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  #select(index) {
    if (this.started) return;
    const count = CONFIG.VEHICLES.length;
    this.selectedIndex = ((index % count) + count) % count;
    this.cards.forEach((card, i) =>
      card.classList.toggle('active', i === this.selectedIndex)
    );
    const meta = CONFIG.VEHICLES[this.selectedIndex];
    this.nameElement.textContent = meta.name;
    this.#setModel(meta.id);
  }

  #setModel(type) {
    if (this.model) {
      this.scene.remove(this.model.group);
      this.model.dispose();
    }
    this.model = VehicleFactory.createModel(type);
    this.model.group.rotation.y = this.spin;
    this.scene.add(this.model.group);
  }

  #bindKeys() {
    this._onKeyDown = (event) => {
      if (this.started) return;
      if (event.code === 'ArrowLeft') {
        this.#select(this.selectedIndex - 1);
        event.preventDefault();
      } else if (event.code === 'ArrowRight') {
        this.#select(this.selectedIndex + 1);
        event.preventDefault();
      } else if (event.code === 'Enter' || event.code === 'Space') {
        this.#start();
        event.preventDefault();
      } else if (/^Digit[1-3]$/.test(event.code)) {
        this.#select(Number(event.code.slice(5)) - 1);
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  #start() {
    if (this.started) return;
    this.started = true;
    this.startButton.disabled = true;
    this.onStart(CONFIG.VEHICLES[this.selectedIndex].id);
  }

  #frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.spin += dt * 0.5;
    if (this.model) {
      this.model.group.rotation.y = this.spin;
      this.model.update(dt, this.previewState);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('resize', this._onResize);
    this.renderer.setAnimationLoop(null);
    if (this.model) this.model.dispose();
    this.renderer.dispose();
    this.dom.remove();
  }
}
