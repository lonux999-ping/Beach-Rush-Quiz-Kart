// Loop server otoritatif (20 Hz) untuk satu room multiplayer.
import { CONFIG } from '../client/src/config.js';
import { mulberry32 } from '../client/src/core/MathUtils.js';
import { Track } from '../client/src/world/Track.js';
import { Terrain } from '../client/src/world/Terrain.js';
import { RaceManager } from '../client/src/gameplay/RaceManager.js';
import { VehiclePhysics } from '../client/src/vehicles/VehiclePhysics.js';
import { BotManager } from './botManager.js';
import { QuizService } from './quizService.js';
import { ItemService } from './itemService.js';

const BOT_TYPES = ['sedan', 'jeep', 'motorcycle'];
const round = (value) => Math.round(value * 100) / 100;
const clampInput = (value) => {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.max(-1, Math.min(1, number));
};

export class GameLoop {
  constructor({ io, room, onFinished }) {
    this.io = io;
    this.room = room;
    this.onFinished = onFinished;

    this.track = new Track();
    this.terrain = new Terrain(null, this.track);
    this.seed = Math.floor(Math.random() * 1e9);
    this.rng = mulberry32(this.seed);

    this.race = new RaceManager(this.track);
    this.race.countdown = CONFIG.MULTIPLAYER.countdownSeconds;

    this.racers = [];
    this.racerBySocket = new Map();
    this.racerById = new Map();

    this.#buildRacers();

    this.itemService = new ItemService({
      track: this.track,
      terrain: this.terrain,
      io: this.io,
      roomCode: room.code,
    });
    this.quizService = new QuizService({
      track: this.track,
      io: this.io,
      roomCode: room.code,
      itemService: this.itemService,
    });
    this.botManager = new BotManager({ track: this.track });
    this.#attachBots();

    this.race.computeStandings();
    this.tick = 0;
    this.interval = null;
    this.firstHumanFinish = null;
    this.resultsSent = false;
  }

  #buildRacers() {
    const humans = [...this.room.players.values()];
    for (const [index, player] of humans.entries()) {
      this.#addRacer({
        id: player.id,
        name: player.name,
        vehicleType: player.vehicle,
        isBot: false,
        socketId: player.id,
        slot: index,
      });
    }

    const botCount = Math.max(0, CONFIG.MAX_PLAYERS - humans.length);
    for (let i = 0; i < botCount; i++) {
      this.#addRacer({
        id: `bot-${i + 1}`,
        name: CONFIG.BOTS.names[i % CONFIG.BOTS.names.length],
        vehicleType: BOT_TYPES[i % BOT_TYPES.length],
        isBot: true,
        socketId: null,
        slot: humans.length + i,
        difficulty:
          CONFIG.BOTS.difficultyCycle[i % CONFIG.BOTS.difficultyCycle.length],
      });
    }
  }

  #addRacer({ id, name, vehicleType, isBot, socketId, slot, difficulty = 'normal' }) {
    const meta =
      CONFIG.VEHICLES.find((vehicle) => vehicle.id === vehicleType) ?? CONFIG.VEHICLES[0];
    const vehicle = new VehiclePhysics(meta.id, {
      terrain: this.terrain,
      track: this.track,
    });
    vehicle.spawn(this.track.startGrid[slot % this.track.startGrid.length]);

    const racer = this.race.addRacer({
      name,
      isPlayer: false,
      vehicle,
      color: meta.color,
      vehicleName: meta.name,
    });
    racer.id = id;
    racer.socketId = socketId;
    racer.isBot = isBot;
    racer.difficulty = difficulty;
    racer.vehicleType = meta.id;
    racer.slot = slot;
    racer.quiz = null;
    racer.item = null;
    racer.input = { throttle: 0, steer: 0, drift: false, useItem: false };
    racer.lastSeq = -1;
    racer.lastInputAt = 0;
    racer.bot = null;
    racer.finishAnnounced = false;

    this.racers.push(racer);
    this.racerById.set(id, racer);
    if (socketId) this.racerBySocket.set(socketId, racer);
    return racer;
  }

  #attachBots() {
    for (const racer of this.racers) {
      if (racer.isBot) this.botManager.attach(racer);
    }
  }

  start() {
    const roster = this.racers.map((racer) => ({
      id: racer.id,
      name: racer.name,
      vehicle: racer.vehicleType,
      isBot: racer.isBot,
      slot: racer.slot,
    }));

    this.io.to(this.room.code).emit('race:start', {
      seed: this.seed,
      trackId: 'beach',
      grid: roster,
    });
    this.io.to(this.room.code).emit('race:countdown', {
      seconds: CONFIG.MULTIPLAYER.countdownSeconds,
    });

    const tickMs = 1000 / CONFIG.SERVER_TICK_HZ;
    this.interval = setInterval(() => this.update(1 / CONFIG.SERVER_TICK_HZ), tickMs);
  }

  stop() {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  update(dt) {
    this.tick += 1;

    if (this.race.state === 'racing') {
      for (const racer of this.racers) {
        if (racer.isBot || racer.finished) continue;
        racer.vehicle.update(dt, racer.input);
      }
      this.botManager.update(dt, this.racers);
    }

    this.race.update(dt);

    if (this.race.state === 'racing') {
      this.quizService.update(dt, this.racers, this.race.raceTime);
      this.itemService.update(dt, this.racers, this.race.raceTime);
      this.#announceFinishes();
      this.#checkEnd();
    }

    this.#broadcastSnapshot();
  }

  #announceFinishes() {
    const pending = this.racers.some((racer) => racer.finished && !racer.finishAnnounced);
    if (!pending) return;
    this.race.computeStandings();

    for (const racer of this.racers) {
      if (!racer.finished || racer.finishAnnounced) continue;
      racer.finishAnnounced = true;
      if (racer.isBot) continue;
      if (this.firstHumanFinish === null) this.firstHumanFinish = racer.finishTime;
      this.io.to(this.room.code).emit('race:finish', {
        id: racer.id,
        place: racer.place,
        time: racer.finishTime,
      });
    }
  }

  #checkEnd() {
    if (this.resultsSent) return;
    const humans = this.racers.filter((racer) => !racer.isBot);
    const allFinished = humans.every((racer) => racer.finished);
    const deadlinePassed =
      this.firstHumanFinish !== null &&
      this.race.raceTime > this.firstHumanFinish + CONFIG.MULTIPLAYER.resultGraceSeconds;
    if (!allFinished && !deadlinePassed) return;
    this.#endRace();
  }

  #endRace() {
    this.resultsSent = true;
    const standings = this.race.computeStandings().map((racer) => ({
      id: racer.id,
      name: racer.name,
      color: racer.color,
      vehicleName: racer.vehicleName,
      finished: racer.finished,
      finishTime: racer.finishTime,
      lap: racer.lap,
      place: racer.place,
    }));
    this.io.to(this.room.code).emit('race:results', { standings });
    this.stop();
    this.onFinished?.();
  }

  #broadcastSnapshot() {
    const raceTime = this.race.raceTime;
    const players = this.racers.map((racer) => {
      const vehicle = racer.vehicle;
      return {
        id: racer.id,
        name: racer.name,
        vehicle: racer.vehicleType,
        isBot: racer.isBot,
        place: racer.place,
        lap: racer.lap,
        pos: [round(vehicle.position.x), round(vehicle.position.y), round(vehicle.position.z)],
        rot: round(vehicle.yaw),
        speed: round(vehicle.speed),
        ghost: vehicle.ghost,
        item: racer.item,
        finished: racer.finished,
        quizUntil:
          vehicle.state === 'QUIZ_FROZEN' ? round(raceTime + vehicle.quizRemaining) : 0,
        stunUntil:
          vehicle.state === 'STUNNED' ? round(raceTime + vehicle.stunRemaining) : 0,
        boostUntil: round(raceTime + vehicle.boostRemaining),
        immunityUntil: round(raceTime + vehicle.immunityRemaining),
      };
    });

    this.io.to(this.room.code).emit('state:snapshot', {
      tick: this.tick,
      time: round(raceTime),
      state: this.race.state,
      countdown: round(this.race.countdown),
      players,
      projectiles: this.itemService.getProjectiles(),
      boxes: this.quizService.getBoxStates(),
    });
  }

  handleInput(socketId, payload) {
    const racer = this.racerBySocket.get(socketId);
    if (!racer || racer.finished) return;
    const now = Date.now();
    if (now - racer.lastInputAt < 1000 / CONFIG.MULTIPLAYER.inputRateLimitHz) return;
    if (typeof payload?.seq === 'number' && payload.seq <= racer.lastSeq) return;
    if (typeof payload?.seq === 'number') racer.lastSeq = payload.seq;
    racer.lastInputAt = now;
    racer.input.throttle = clampInput(payload?.throttle);
    racer.input.steer = clampInput(payload?.steer);
    racer.input.drift = Boolean(payload?.drift);
  }

  handleQuizAnswer(socketId, payload) {
    const racer = this.racerBySocket.get(socketId);
    if (!racer) return;
    this.quizService.handleAnswer(racer, payload, this.race.raceTime);
  }

  handleItemUse(socketId) {
    const racer = this.racerBySocket.get(socketId);
    if (!racer) return;
    this.itemService.use(racer, this.racers, this.race.raceTime);
  }

  // Pemain disconnect saat balapan: kendaraan jadi bot, quiz dibatalkan.
  convertToBot(socketId) {
    const racer = this.racerBySocket.get(socketId);
    if (!racer) return;
    this.racerBySocket.delete(socketId);
    racer.socketId = null;
    racer.isBot = true;
    racer.name = `${racer.name} (bot)`;
    if (racer.quiz) {
      racer.quiz = null;
      racer.vehicle.endQuiz();
    }
    this.botManager.attach(racer);
  }

  dispose() {
    this.stop();
  }
}
