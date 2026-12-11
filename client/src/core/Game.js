// Loop utama: renderer, scene, kamera chase, balapan, quiz, item, HUD.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Track } from '../world/Track.js';
import { Terrain } from '../world/Terrain.js';
import { Water } from '../world/Water.js';
import { Environment } from '../world/Environment.js';
import { Props } from '../world/Props.js';
import { VehicleFactory } from '../vehicles/VehicleFactory.js';
import { RaceManager } from '../gameplay/RaceManager.js';
import { BotController } from '../gameplay/BotController.js';
import { QuizBoxSystem } from '../gameplay/QuizBox.js';
import { ItemSystem } from '../gameplay/ItemSystem.js';
import { ParticleSystem } from '../gameplay/ParticleSystem.js';
import { HUD } from '../ui/HUD.js';
import { QuizPanel } from '../ui/QuizPanel.js';
import { Results } from '../ui/Results.js';
import { disposeObject3D } from './GeometryUtils.js';
import { damp } from './MathUtils.js';
import { AudioSystem } from './Audio.js';

const BOT_TYPES = ['sedan', 'jeep', 'motorcycle'];

export class Game {
  constructor(container, input, vehicleType = 'sedan', callbacks = {}) {
    this.container = container;
    this.input = input;
    this.callbacks = callbacks;
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.results = null;
    this._prevUseItem = false;
    this.audio = new AudioSystem();
    this._lastCountdownSound = null;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, CONFIG.RENDER.maxPixelRatio)
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CONFIG.RENDER.toneMappingExposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      CONFIG.RENDER.cameraFov,
      1,
      CONFIG.RENDER.cameraNear,
      CONFIG.RENDER.cameraFar
    );

    // Urutan penting: Track -> Terrain (meratakan trek) -> sisanya.
    this.track = new Track(this.scene);
    this.terrain = new Terrain(this.scene, this.track);
    this.water = new Water(this.scene, this.terrain);
    this.environment = new Environment(this.scene, {
      terrain: this.terrain,
      track: this.track,
    });
    this.props = new Props(this.scene, { track: this.track, terrain: this.terrain });
    this.particles = new ParticleSystem(this.scene);
    this._particlePosition = new THREE.Vector3();

    // --- Kendaraan pemain ---
    this.vehicleType = vehicleType;
    this.vehicleModel = VehicleFactory.createModel(vehicleType);
    this.scene.add(this.vehicleModel.group);
    this.vehiclePhysics = VehicleFactory.createPhysics(vehicleType, {
      terrain: this.terrain,
      track: this.track,
    });

    this.vehiclePhysics.spawn(this.track.startGrid[CONFIG.MAX_PLAYERS - 1]);

    this.#setupSingleplayer();

    this.audio.onMuteChange = (muted) => this.hud.setMuted(muted);
    this.hud.soundButton?.addEventListener('click', () => this.audio.toggleMute());

    this.inputState = this.input.read();
    this._desiredCameraPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();

    this._fpsFrames = 0;
    this._fpsTime = 0;

    this.#resize();
    this._onResize = () => this.#resize();
    window.addEventListener('resize', this._onResize);

    // Kamera langsung di belakang kendaraan saat mulai.
    this.#updateCamera(1, true);
    this.renderer.render(this.scene, this.camera);
  }

  #setupSingleplayer() {
    this.race = new RaceManager(this.track);
    const playerMeta = VehicleFactory.getMeta(this.vehicleType);
    this.playerRacer = this.race.addRacer({
      name: 'Kamu',
      isPlayer: true,
      vehicle: this.vehiclePhysics,
      color: playerMeta.color,
      vehicleName: playerMeta.name,
    });
    this.playerRacer.model = this.vehicleModel;

    this.botRacers = [];
    for (let i = 0; i < CONFIG.BOTS.count; i++) {
      const type = BOT_TYPES[i % BOT_TYPES.length];
      const meta = VehicleFactory.getMeta(type);
      const physics = VehicleFactory.createPhysics(type, {
        terrain: this.terrain,
        track: this.track,
      });
      physics.spawn(this.track.startGrid[i]);

      const model = VehicleFactory.createModel(type);
      model.group.position.copy(physics.position);
      model.group.rotation.y = physics.yaw;
      this.scene.add(model.group);

      const difficulty =
        CONFIG.BOTS.difficultyCycle[i % CONFIG.BOTS.difficultyCycle.length];
      const bot = new BotController({
        physics,
        track: this.track,
        difficulty,
        name: CONFIG.BOTS.names[i],
      });
      const racer = this.race.addRacer({
        name: CONFIG.BOTS.names[i],
        isPlayer: false,
        vehicle: physics,
        color: meta.color,
        vehicleName: meta.name,
      });
      racer.bot = bot;
      racer.model = model;
      this.botRacers.push(racer);
    }
    this.race.computeStandings();

    this.itemSystem = new ItemSystem({
      scene: this.scene,
      track: this.track,
      terrain: this.terrain,
      onSound: (name) => this.audio.play(name),
    });
    this.quizPanel = new QuizPanel({
      onChoose: (index) => this.#answerPlayerQuiz(index),
    });
    this.quizSystem = new QuizBoxSystem({
      scene: this.scene,
      track: this.track,
      itemSystem: this.itemSystem,
      onPlayerQuiz: (payload) => {
        this.input.clearQuizChoices();
        this.quizPanel.show(payload);
        this.audio.play('quiz');
      },
      onPlayerResult: (result) => {
        this.quizPanel.showResult(result);
        this.hud.showFunFact(result.funFact);
        this.audio.play(result.correct ? 'correct' : 'wrong');
      },
    });

    this.hud = new HUD({ track: this.track, laps: this.race.laps });
  }

  start() {
    this.renderer.setAnimationLoop(() => this.#frame());
  }

  stop() {
    this.renderer.setAnimationLoop(null);
  }

  #frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
    this.input.read(this.inputState);

    this.#updateSingleplayer(dt);

    const racingNow = this.race.state === 'racing';
    this.audio.updateEngine(this.vehiclePhysics.speedRatio, racingNow);

    this.#syncVehicles(dt);
    this.#updateVehicleParticles(dt);
    this.#updateCamera(dt);
    this.environment.update(dt, this.vehiclePhysics.position);
    this.water.update(dt);
    this.#updateHud(dt);

    this.renderer.render(this.scene, this.camera);
    this.#updateFps(dt);
  }

  #updateVehicleParticles(dt) {
    const racers = this.race.racers;
    for (const racer of racers) {
      const vehicle = racer.vehicle;
      const speed = Math.abs(vehicle.speed ?? 0);
      if (speed < 3) continue;

      racer._particleTimer = (racer._particleTimer ?? 0) + dt * (10 + speed * 0.7);
      const count = Math.floor(racer._particleTimer);
      if (count <= 0) continue;
      racer._particleTimer -= count;

      const position = this._particlePosition
        .copy(vehicle.position)
        .addScaledVector(vehicle.forward, -1.1);
      position.y += 0.2;

      const surface = vehicle.surface ?? this.track.surfaceAt(position);
      if (surface === 'shallowWater') this.particles.emit('splash', position, count);
      else if (surface === 'looseSand' || surface === 'offTrack') {
        this.particles.emit('dust', position, count);
      }
      if (vehicle.boostRemaining > 0) this.particles.emit('boost', position, count + 1);
    }
    this.particles.update(dt);
  }

  #updateSingleplayer(dt) {
    if (this.race.state === 'racing') {
      this.vehiclePhysics.update(dt, this.inputState);
      for (const racer of this.botRacers) {
        racer.bot.update(dt, {
          racers: this.race.racers,
          playerTotal: this.playerRacer.total,
          botTotal: racer.total,
        });
      }
      this.quizSystem.update(dt, this.race.racers, true);
      this.itemSystem.update(dt, this.race.racers);
      this.#handlePlayerQuizInput();
      this.#handleItemInput();
      this.#updateBotItems();
      this.race.update(dt);
    } else if (this.race.state === 'countdown') {
      this.quizSystem.update(dt, this.race.racers, false);
      this.race.update(dt);
    }

    if (this.playerRacer.finished && !this.results) this.#showResults();
  }

  #syncVehicles(dt) {
    for (const racer of this.race.racers) {
      const vehicle = racer.vehicle;
      const model = racer.model;
      model.group.position.copy(vehicle.position);
      model.group.rotation.y = vehicle.yaw + vehicle.spinAngle;
      model.update(dt, vehicle);

      if (racer._ghost !== vehicle.ghost) {
        racer._ghost = vehicle.ghost;
        VehicleFactory.setGhost(model, vehicle.ghost);
      }
    }
  }

  #handlePlayerQuizInput() {
    if (!this.playerRacer.quiz) return;
    const choice = this.input.consumeQuizChoice();
    if (choice !== null) this.quizPanel.choose(choice);
  }

  #answerPlayerQuiz(index) {
    const racer = this.playerRacer;
    if (!racer.quiz || racer.quiz.answered) return;
    this.quizSystem.answer(racer, index);
  }

  #handleItemInput() {
    const pressed = this.inputState.useItem && !this._prevUseItem;
    this._prevUseItem = this.inputState.useItem;
    if (!pressed) return;
    if (this.playerRacer.item === 'boost') this.audio.play('boost');
    this.itemSystem.use(this.playerRacer, this.race.racers);
  }

  #updateBotItems() {
    for (const racer of this.botRacers) {
      if (!racer.item || racer.finished) continue;
      if (racer.vehicle.state !== 'DRIVING') continue;

      if (racer.item === 'boost') {
        if (Math.abs(racer.bot.input.steer) < 0.2) {
          this.itemSystem.use(racer, this.race.racers);
        }
      } else if (racer.item === 'rocket') {
        const target = this.itemSystem.findTarget(racer, this.race.racers);
        if (!target) continue;
        const dx = target.vehicle.position.x - racer.vehicle.position.x;
        const dz = target.vehicle.position.z - racer.vehicle.position.z;
        if (Math.hypot(dx, dz) < 45) {
          this.itemSystem.use(racer, this.race.racers);
        }
      }
    }
  }

  #countdownText() {
    return this.race.countdownDisplay;
  }

  #updateHud(dt) {
    const countdownText = this.#countdownText();
    if (countdownText && countdownText !== this._lastCountdownSound) {
      this.audio.play(countdownText === 'GO!' ? 'go' : 'countdown');
    }
    this._lastCountdownSound = countdownText;

    const player = this.playerRacer;
    this.hud.update(
      {
        countdown: countdownText,
        lap: Math.min(player.lap, this.race.laps),
        laps: this.race.laps,
        place: player.place,
        totalRacers: this.race.racers.length,
        timeMs: this.race.raceTime * 1000,
        speedKmh: this.vehiclePhysics.speedKmh,
        speedRatio: this.vehiclePhysics.speedRatio,
      },
      dt
    );
    this.hud.setItem(player.item);
    this.hud.drawMinimap(this.race.racers, dt);

    if (this.quizPanel.active && player.quiz) {
      this.quizPanel.setRemaining(
        this.quizSystem.remainingMs(player),
        CONFIG.QUIZ_TIME_MS
      );
    }
    this.quizPanel.update(dt);
  }

  #showResults() {
    this.quizPanel.hide();
    this.audio.play('finish');
    this.race.computeStandings();
    this.results = new Results({
      standings: this.race.standings,
      raceTime: this.race.raceTime,
      onRestart: this.callbacks.onRestart,
      onExit: this.callbacks.onExit,
    });
  }

  #updateCamera(dt, snap = false) {
    const forward = this.vehiclePhysics.forward;
    const desired = this._desiredCameraPos
      .copy(this.vehiclePhysics.position)
      .addScaledVector(forward, -CONFIG.CAMERA.distance);
    desired.y += CONFIG.CAMERA.height;

    // Jangan sampai kamera masuk ke bukit pasir.
    const ground =
      this.terrain.heightAt(desired.x, desired.z) + CONFIG.CAMERA.minTerrainClearance;
    if (desired.y < ground) desired.y = ground;

    const blend = snap ? 1 : 1 - Math.exp(-CONFIG.CAMERA.followLambda * dt);
    this.camera.position.lerp(desired, blend);

    this._lookTarget
      .copy(this.vehiclePhysics.position)
      .addScaledVector(forward, CONFIG.CAMERA.lookAhead);
    this._lookTarget.y += CONFIG.CAMERA.lookHeight;
    this.camera.lookAt(this._lookTarget);

    // FOV melebar saat boost.
    const boosting = this.playerRacer.vehicle.boostRemaining > 0;
    const targetFov = CONFIG.RENDER.cameraFov + (boosting ? CONFIG.ITEM.boostFov : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  #updateFps(dt) {
    this._fpsFrames++;
    this._fpsTime += dt;
    if (this._fpsTime < 0.5) return;
    const fps = Math.round(this._fpsFrames / this._fpsTime);
    this.hud.setFps(fps);
    this._fpsFrames = 0;
    this._fpsTime = 0;
  }

  #resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, CONFIG.RENDER.maxPixelRatio)
    );
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    this.results?.dispose();
    this.results = null;
    this.quizPanel?.dispose();
    this.quizSystem?.dispose();
    this.itemSystem?.dispose();
    this.particles?.dispose();
    this.audio?.dispose();
    this.hud?.dispose();
    this.hud = null;
    disposeObject3D(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
