// Bot untuk slot kosong di room multiplayer (logika sisi server).
import { BotController } from '../client/src/gameplay/BotController.js';

export class BotManager {
  constructor({ track }) {
    this.track = track;
  }

  attach(racer) {
    racer.bot = new BotController({
      physics: racer.vehicle,
      track: this.track,
      difficulty: racer.difficulty ?? 'normal',
      name: racer.name,
    });
  }

  update(dt, racers) {
    // Rubber-banding memakai progres pemain manusia terbaik.
    let playerTotal;
    for (const racer of racers) {
      if (racer.isBot || racer.finished) continue;
      if (playerTotal === undefined || racer.total > playerTotal) playerTotal = racer.total;
    }

    for (const racer of racers) {
      if (!racer.isBot || !racer.bot || racer.finished) continue;
      racer.bot.update(dt, {
        racers,
        playerTotal,
        botTotal: racer.total,
      });
    }
  }
}
