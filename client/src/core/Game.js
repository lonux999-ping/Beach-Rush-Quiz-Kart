// Loop utama: renderer, scene, kamera chase, balapan, quiz, item, HUD.
// Mode multiplayer: snapshot server + prediksi lokal + interpolasi pemain lain.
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

function createRemoteVehicle() {
  return {
    position: new THREE.Vector3(),
    forward: new THREE.Vector3(0, 0, -1),
    yaw: 0,
    speed: 0,
    steer: 0,
    slip: 0,
    pitch: 0,
    roll: 0,
    drifting: false,
    boostRemaining: 0,
    ghost: false,
    spinAngle: 0,
    state: 'DRIVING',
    speedRatio: 0,
  };
}

function lerpAngle(a, b, t) {
  let delta = b - a;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return a + delta * t;
}

export class Game {
  constructor(container, input, vehicleType = 'sedan', callbacks = {}, multiplayer = null) {
    this.container = container;
    this.input = input;
    this.callbacks = callbacks;
    this.multiplayer = multiplayer;
    this.playerId = multiplayer?.playerId ?? null;
    this.network = multiplayer?.network ?? null;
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

    const localEntry = multiplayer?.roster.find((entry) => entry.id === multiplayer.playerId);
    this.vehiclePhysics.spawn(
      this.track.startGrid[localEntry?.slot ?? CONFIG.MAX_PLAYERS - 1]
    );

    if (multiplayer) this.#setupMultiplayer();
    else this.#setupSingleplayer();

    this.audio.onMuteChange = (muted) => this.hud.setMuted(muted);
    this.hud.soundButton?.addEventListener('click', () => this.audio.toggleMute());

    this.inputState = this.input.read();
    this._desiredCameraPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._reconcileTarget = new THREE.Vector3();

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

  #setupMultiplayer() {
    const { playerId, roster } = this.multiplayer;
    this.remotes = new Map();
    this.botRacers = [];
    this.activeQuizId = null;
    this.quizShownAt = 0;

    this.serverState = 'countdown';
    this.serverCountdown =
      this.multiplayer.countdown ?? CONFIG.MULTIPLAYER.countdownSeconds;
    this.serverTime = 0;
    this.serverPlayer = null;
    this.goFlash = 0;
    this._wasCountdown = true;
    this._inputAccumulator = 0;
    this._inputSeq = 0;
    this._netUnsubs = [];

    const playerMeta = VehicleFactory.getMeta(this.vehicleType);
    this.playerRacer = {
      id: playerId,
      name: 'Kamu',
      isPlayer: true,
      vehicle: this.vehiclePhysics,
      color: playerMeta.color,
      vehicleName: playerMeta.name,
      item: null,
      quiz: null,
      finished: false,
      lap: 1,
      place: 1,
      total: 0,
      model: this.vehicleModel,
    };

    for (const entry of roster) {
      if (entry.id === playerId) continue;
      const meta = VehicleFactory.getMeta(entry.vehicle);
      const model = VehicleFactory.createModel(entry.vehicle);
      this.scene.add(model.group);
      const remote = {
        id: entry.id,
        name: entry.name,
        isBot: entry.isBot,
        isPlayer: false,
        color: meta.color,
        vehicleName: meta.name,
        model,
        vehicle: createRemoteVehicle(),
        buffer: [],
        lastEntry: null,
        _ghost: false,
      };
      this.remotes.set(entry.id, remote);
    }
    this.viewRacers = [this.playerRacer, ...this.remotes.values()];

    this.itemSystem = new ItemSystem({
      scene: this.scene,
      track: this.track,
      terrain: this.terrain,
      remote: true,
    });
    this.quizSystem = new QuizBoxSystem({
      scene: this.scene,
      track: this.track,
      itemSystem: this.itemSystem,
      remote: true,
    });
    this.quizPanel = new QuizPanel({
      onChoose: (index) => this.#answerPlayerQuiz(index),
    });
    this.hud = new HUD({ track: this.track, laps: CONFIG.LAPS });
    this.#bindMultiplayerEvents();
  }

  #bindMultiplayerEvents() {
    const bind = (event, handler) => {
      this._netUnsubs.push(this.network.on(event, handler));
    };
    bind('state:snapshot', (snapshot) => this.#onSnapshot(snapshot));
    bind('race:countdown', (payload) => {
      this.serverCountdown = payload.seconds;
    });
    bind('quiz:question', (payload) => this.#onQuizQuestion(payload));
    bind('quiz:result', (result) => this.#onQuizResult(result));
    bind('player:stunned', (payload) => this.#onPlayerStunned(payload));
    bind('item:rocketFired', () => this.audio.play('rocket'));
    bind('item:rocketHit', (payload) => {
      this.audio.play('hit');
      this.itemSystem.explodeAt(
        new THREE.Vector3(payload.pos[0], payload.pos[1], payload.pos[2])
      );
    });
    bind('race:finish', (payload) => {
      if (payload.id !== this.playerId) return;
      this.audio.play('finish');
      this.hud.showFunFact(`🏁 Finis! Posisi ${payload.place} - menunggu hasil...`);
    });
    bind('race:results', (payload) => this.#onRaceResults(payload));
    bind('disconnect', () => this.#onConnectionLost());
  }

  #onConnectionLost() {
    if (this._connectionLost) return;
    this._connectionLost = true;
    this.quizPanel.hide();
    this.hud.showFunFact('Koneksi terputus. Kembali ke menu...');
    setTimeout(() => this.callbacks.onExit?.(), 2000);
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

    if (this.multiplayer) this.#updateMultiplayer(dt);
    else this.#updateSingleplayer(dt);

    const racingNow = this.multiplayer
      ? this.serverState === 'racing'
      : this.race.state === 'racing';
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
    const racers = this.multiplayer ? this.viewRacers : this.race.racers;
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

  #updateMultiplayer(dt) {
    if (this.serverState === 'racing') {
      this.vehiclePhysics.update(dt, this.inputState);
      this.#sendInput(dt);
      this.#handlePlayerQuizInput();
      this.#handleItemInput();
    }

    const now = performance.now();
    for (const remote of this.remotes.values()) this.#updateRemote(remote, dt, now);
    this.quizSystem.update(dt, [], false);
    this.itemSystem.update(dt, this.viewRacers);

    if (this.serverState === 'racing' && this._wasCountdown) this.goFlash = 1;
    this._wasCountdown = this.serverState === 'countdown';
    if (this.goFlash > 0) this.goFlash = Math.max(0, this.goFlash - dt);
  }

  #sendInput(dt) {
    this._inputAccumulator += dt;
    if (this._inputAccumulator < 1 / CONFIG.INPUT_HZ) return;
    this._inputAccumulator = 0;
    this.network.emit('player:input', {
      seq: ++this._inputSeq,
      throttle: this.inputState.throttle,
      steer: this.inputState.steer,
      drift: this.inputState.drift,
      t: Date.now(),
    });
  }

  #onSnapshot(snapshot) {
    this.serverTime = snapshot.time;
    this.serverState = snapshot.state;
    this.serverCountdown = snapshot.countdown;

    for (const entry of snapshot.players) {
      if (entry.id === this.playerId) {
        this.serverPlayer = entry;
        this.#reconcileLocal(entry);
      } else {
        const remote = this.remotes.get(entry.id);
        if (remote) this.#pushRemoteSnapshot(remote, entry);
      }
    }

    this.itemSystem.applyProjectiles(snapshot.projectiles);
    this.quizSystem.applyBoxStates(snapshot.boxes);
  }

  #reconcileLocal(entry) {
    const physics = this.vehiclePhysics;
    this._reconcileTarget.set(entry.pos[0], entry.pos[1], entry.pos[2]);
    const error = physics.position.distanceTo(this._reconcileTarget);

    if (error > 8) {
      physics.position.copy(this._reconcileTarget);
      physics.yaw = entry.rot;
    } else {
      physics.position.lerp(this._reconcileTarget, 0.15);
      physics.yaw = lerpAngle(physics.yaw, entry.rot, 0.2);
    }
    physics.speed += (entry.speed - physics.speed) * 0.3;
    physics.syncFromServer({
      quizRemaining: Math.max(0, entry.quizUntil - this.serverTime),
      stunRemaining: Math.max(0, entry.stunUntil - this.serverTime),
      boostRemaining: Math.max(0, entry.boostUntil - this.serverTime),
      immunityRemaining: Math.max(0, entry.immunityUntil - this.serverTime),
      ghost: entry.ghost,
    });

    this.playerRacer.item = entry.item;
    this.playerRacer.lap = entry.lap;
    this.playerRacer.place = entry.place;
    this.playerRacer.finished = entry.finished;
  }

  #pushRemoteSnapshot(remote, entry) {
    remote.name = entry.name;
    remote.isBot = entry.isBot;
    remote.buffer.push({
      t: performance.now(),
      x: entry.pos[0],
      y: entry.pos[1],
      z: entry.pos[2],
      yaw: entry.rot,
      speed: entry.speed,
    });
    if (remote.buffer.length > CONFIG.MULTIPLAYER.snapshotBufferSize) {
      remote.buffer.shift();
    }
    remote.lastEntry = entry;
  }

  #updateRemote(remote, dt, now) {
    const buffer = remote.buffer;
    if (buffer.length === 0) return;

    const renderTime = now - CONFIG.MULTIPLAYER.interpolationDelayMs;
    while (buffer.length > 2 && buffer[1].t <= renderTime) buffer.shift();

    let a;
    let b;
    let alpha;
    if (buffer.length === 1 || buffer[0].t >= renderTime) {
      a = buffer[0];
      b = a;
      alpha = 0;
    } else {
      a = buffer[0];
      b = buffer[1];
      alpha = Math.max(0, Math.min(1, (renderTime - a.t) / Math.max(1, b.t - a.t)));
    }

    const vehicle = remote.vehicle;
    vehicle.position.set(
      a.x + (b.x - a.x) * alpha,
      a.y + (b.y - a.y) * alpha,
      a.z + (b.z - a.z) * alpha
    );
    vehicle.yaw = lerpAngle(a.yaw, b.yaw, alpha);
    vehicle.speed = a.speed + (b.speed - a.speed) * alpha;
    vehicle.forward.set(-Math.sin(vehicle.yaw), 0, -Math.cos(vehicle.yaw));

    const latest = remote.lastEntry;
    if (latest) {
      vehicle.boostRemaining = Math.max(0, latest.boostUntil - this.serverTime);
      vehicle.ghost = latest.ghost;
      vehicle.surface = this.track.surfaceAt(vehicle.position);
      if (latest.stunUntil > this.serverTime) vehicle.spinAngle += dt * 12;
      else vehicle.spinAngle = 0;
    }
  }

  #onQuizQuestion(payload) {
    this.activeQuizId = payload.quizId;
    this.quizShownAt = performance.now();
    this.input.clearQuizChoices();
    this.audio.play('quiz');
    this.quizPanel.show({
      ...payload,
      durationMs: payload.durationMs ?? CONFIG.QUIZ_TIME_MS,
    });
  }

  #onQuizResult(result) {
    this.activeQuizId = null;
    this.quizPanel.showResult(result);
    this.audio.play(result.correct ? 'correct' : 'wrong');
    if (result.funFact) this.hud.showFunFact(result.funFact);
  }

  #onPlayerStunned(payload) {
    if (payload.id !== this.playerId) return;
    if (payload.reason === 'rocket') {
      this.vehiclePhysics.spinning = true;
      this.hud.showFunFact('💥 Kena roket! Kamu spin-out sebentar...');
    }
  }

  #onRaceResults(payload) {
    if (this.results) return;
    this.quizPanel.hide();
    const standings = payload.standings.map((entry) => ({
      ...entry,
      isPlayer: entry.id === this.playerId,
    }));
    const me = standings.find((entry) => entry.isPlayer);
    this.results = new Results({
      standings,
      raceTime: me?.finishTime ?? this.serverTime,
      onExit: this.callbacks.onExit,
      exitLabel: 'Kembali ke Menu',
    });
  }

  #syncVehicles(dt) {
    const racers = this.multiplayer
      ? [this.playerRacer, ...this.remotes.values()]
      : this.race.racers;

    for (const racer of racers) {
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
    if (this.multiplayer) {
      if (!this.activeQuizId) return;
    } else if (!this.playerRacer.quiz) {
      return;
    }
    const choice = this.input.consumeQuizChoice();
    if (choice !== null) this.quizPanel.choose(choice);
  }

  #answerPlayerQuiz(index) {
    if (this.multiplayer) {
      if (!this.activeQuizId) return;
      this.network.emit('quiz:answer', {
        quizId: this.activeQuizId,
        choiceIndex: index,
      });
      return;
    }
    const racer = this.playerRacer;
    if (!racer.quiz || racer.quiz.answered) return;
    this.quizSystem.answer(racer, index);
  }

  #handleItemInput() {
    const pressed = this.inputState.useItem && !this._prevUseItem;
    this._prevUseItem = this.inputState.useItem;
    if (!pressed) return;
    if (this.playerRacer.item === 'boost') this.audio.play('boost');
    if (this.multiplayer) this.network.emit('item:use', {});
    else this.itemSystem.use(this.playerRacer, this.race.racers);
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
    if (this.multiplayer) {
      if (this.serverState === 'countdown') {
        return String(Math.max(1, Math.ceil(this.serverCountdown)));
      }
      return this.goFlash > 0 ? 'GO!' : null;
    }
    return this.race.countdownDisplay;
  }

  #updateHud(dt) {
    const countdownText = this.#countdownText();
    if (countdownText && countdownText !== this._lastCountdownSound) {
      this.audio.play(countdownText === 'GO!' ? 'go' : 'countdown');
    }
    this._lastCountdownSound = countdownText;

    if (this.multiplayer) {
      const entry = this.serverPlayer;

      this.hud.update(
        {
          countdown: countdownText,
          lap: Math.min(entry?.lap ?? 1, CONFIG.LAPS),
          laps: CONFIG.LAPS,
          place: entry?.place ?? this.playerRacer.place,
          totalRacers: this.multiplayer.roster.length,
          timeMs: this.serverTime * 1000,
          speedKmh: this.vehiclePhysics.speedKmh,
          speedRatio: this.vehiclePhysics.speedRatio,
        },
        dt
      );
      this.hud.setItem(this.playerRacer.item);
      this.hud.drawMinimap(this.viewRacers, dt);

      if (this.activeQuizId) {
        const remaining = Math.max(
          0,
          CONFIG.QUIZ_TIME_MS - (performance.now() - this.quizShownAt)
        );
        this.quizPanel.setRemaining(remaining, CONFIG.QUIZ_TIME_MS);
      }
      this.quizPanel.update(dt);
      return;
    }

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
    for (const unsubscribe of this._netUnsubs ?? []) unsubscribe();
    this._netUnsubs = [];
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
