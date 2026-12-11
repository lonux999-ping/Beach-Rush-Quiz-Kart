// Aturan balapan: countdown, checkpoint berurutan, lap, posisi, finish, standings.
import { CONFIG } from '../config.js';

export class RaceManager {
  constructor(track, laps = CONFIG.LAPS) {
    this.track = track;
    this.laps = laps;
    this.racers = [];
    this.standings = [];
    this.state = 'countdown'; // countdown | racing | finished
    this.countdown = CONFIG.RACE.countdownSeconds;
    this.raceTime = 0;
    this.finishedCount = 0;
    this._standingsTimer = 0;
    this._nextId = 0;
  }

  addRacer({ name, isPlayer = false, vehicle, color = 0xffffff, vehicleName = '' }) {
    const progress = this.track.getNearestProgress(vehicle.position);
    const racer = {
      id: this._nextId++,
      name,
      isPlayer,
      vehicle,
      color,
      vehicleName,
      progress,
      // Total progress kumulatif (bisa negatif di belakang garis start).
      total: progress > 0.5 ? progress - 1 : progress,
      nextCheckpoint: 1,
      lap: 1,
      finished: false,
      finishTime: null,
      place: this.racers.length + 1,
      bot: null,
      model: null,
      item: null,
      quiz: null,
    };
    this.racers.push(racer);
    return racer;
  }

  get playerRacer() {
    return this.racers.find((racer) => racer.isPlayer) ?? null;
  }

  get countdownDisplay() {
    if (this.state === 'countdown') return String(Math.max(1, Math.ceil(this.countdown)));
    if (this.raceTime < 1) return 'GO!';
    return null;
  }

  update(dt) {
    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.state = 'racing';
        this.raceTime = 0;
      }
      return;
    }

    if (this.state !== 'racing') return;

    this.raceTime += dt;
    for (const racer of this.racers) this.#updateRacer(racer);

    this._standingsTimer -= dt;
    if (this._standingsTimer <= 0) {
      this.computeStandings();
      this._standingsTimer = 1 / CONFIG.RACE.positionUpdateHz;
    }
  }

  #updateRacer(racer) {
    if (racer.finished) return;

    const current = this.track.getNearestProgress(racer.vehicle.position);
    let delta = current - racer.progress;
    if (delta > 0.5) delta -= 1;
    else if (delta < -0.5) delta += 1;
    racer.progress = current;
    racer.total += delta;

    // Checkpoint harus dilewati berurutan; garis finish dihitung setelah semua checkpoint.
    const checkpointCount = this.track.checkpoints.length;
    const next = racer.nextCheckpoint;
    const expected =
      next === 0 ? racer.lap : racer.lap - 1 + next / checkpointCount;
    if (racer.total < expected) return;

    if (next === 0) {
      racer.lap += 1;
      if (racer.lap > this.laps) {
        racer.finished = true;
        racer.finishTime = this.raceTime;
        this.finishedCount += 1;
        if (racer.isPlayer) this.state = 'finished';
      } else {
        racer.nextCheckpoint = 1;
      }
    } else {
      racer.nextCheckpoint = (next + 1) % checkpointCount;
    }
  }

  computeStandings() {
    this.standings = this.racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.total - a.total;
    });
    this.standings.forEach((racer, index) => {
      racer.place = index + 1;
    });
    return this.standings;
  }
}
