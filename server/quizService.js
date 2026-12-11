// Quiz otoritatif server: soal acak tanpa ulang, timer 10 detik, validasi jawaban.
import { readFileSync } from 'node:fs';
import { CONFIG } from '../client/src/config.js';
import { mulberry32 } from '../client/src/core/MathUtils.js';

const questions = JSON.parse(
  readFileSync(new URL('./data/questions.json', import.meta.url), 'utf8')
);
const QUIZ = CONFIG.QUIZ;

export class QuizService {
  constructor({ track, io, roomCode, itemService }) {
    this.track = track;
    this.io = io;
    this.roomCode = roomCode;
    this.itemService = itemService;

    this.rng = mulberry32(1337);
    this.usedQuestions = new Set();
    this.nextQuizId = 1;
    this.boxes = track
      .getQuizBoxPositions(QUIZ.boxCount, QUIZ.rowCount)
      .map((entry, index) => ({
        index,
        active: true,
        respawnAt: 0,
        position: entry.position,
        // Kendaraan yang sudah mengambil kotak ini tidak bisa mendapatkannya lagi.
        consumedBy: new Set(),
      }));
  }

  getBoxStates() {
    return this.boxes.map((box) => box.active);
  }

  #pickQuestion() {
    if (this.usedQuestions.size >= questions.length) this.usedQuestions.clear();
    let index;
    do {
      index = Math.floor(this.rng() * questions.length);
    } while (this.usedQuestions.has(index));
    this.usedQuestions.add(index);
    return questions[index];
  }

  #startQuiz(racer, raceTime) {
    const question = this.#pickQuestion();
    const quiz = {
      id: this.nextQuizId++,
      correctIndex: question.answerIndex,
      funFact: question.funFact,
      expiresAt: raceTime + CONFIG.QUIZ_TIME_MS / 1000,
      answerAt:
        raceTime +
        (QUIZ.botDelayMinMs + this.rng() * (QUIZ.botDelayMaxMs - QUIZ.botDelayMinMs)) / 1000,
    };
    racer.quiz = quiz;
    racer.vehicle.beginQuiz(CONFIG.QUIZ_TIME_MS / 1000);

    if (racer.socketId) {
      this.io.to(racer.socketId).emit('quiz:question', {
        quizId: quiz.id,
        question: question.question,
        options: question.options,
        expiresAt: quiz.expiresAt,
        durationMs: CONFIG.QUIZ_TIME_MS,
      });
    }
  }

  // choiceIndex null = waktu habis / jawaban terlambat.
  answer(racer, raceTime, choiceIndex) {
    const quiz = racer.quiz;
    if (!quiz) return null;

    let choice = choiceIndex;
    if (
      choice !== null &&
      raceTime > quiz.expiresAt + QUIZ.answerToleranceMs / 1000
    ) {
      choice = null;
    }

    const correct = choice === quiz.correctIndex;
    let reward = null;
    if (correct) {
      racer.vehicle.endQuiz();
      reward = this.rng() < 0.5 ? 'boost' : 'rocket';
      this.itemService.give(racer, reward);
    } else {
      racer.vehicle.stun(CONFIG.STUN_MS / 1000);
      this.io.to(this.roomCode).emit('player:stunned', {
        id: racer.id,
        until: raceTime + CONFIG.STUN_MS / 1000,
        reason: 'quiz',
      });
    }

    if (racer.socketId) {
      this.io.to(racer.socketId).emit('quiz:result', {
        correct,
        reward,
        funFact: quiz.funFact,
      });
    }
    racer.quizCooldownUntil = raceTime + QUIZ.pickupCooldownMs / 1000;
    racer.quiz = null;
    return { correct, reward };
  }

  handleAnswer(racer, payload, raceTime) {
    if (!racer.quiz) return;
    const quizId = Number(payload?.quizId);
    if (racer.quiz.id !== quizId) return;
    const choice = payload?.choiceIndex;
    const valid =
      Number.isInteger(choice) && choice >= 0 && choice <= 3 ? choice : null;
    this.answer(racer, raceTime, valid);
  }

  update(dt, racers, raceTime) {
    // Respawn box.
    for (const box of this.boxes) {
      if (!box.active && raceTime >= box.respawnAt) box.active = true;
    }

    // Pickup box.
    for (const racer of racers) {
      if (racer.finished || racer.quiz) continue;
      if (racer.vehicle.state !== 'DRIVING') continue;
      if (raceTime < (racer.quizCooldownUntil ?? 0)) continue;
      for (const box of this.boxes) {
        if (!box.active) continue;
        if (box.consumedBy.has(racer.id)) continue;
        const dx = racer.vehicle.position.x - box.position.x;
        const dz = racer.vehicle.position.z - box.position.z;
        if (dx * dx + dz * dz > QUIZ.pickupRadius * QUIZ.pickupRadius) continue;
        box.consumedBy.add(racer.id);
        box.active = false;
        box.respawnAt = raceTime + CONFIG.QUIZBOX_RESPAWN_MS / 1000;
        this.#startQuiz(racer, raceTime);
        break;
      }
    }

    // Bot menjawab / waktu habis.
    for (const racer of racers) {
      const quiz = racer.quiz;
      if (!quiz) continue;

      if (raceTime >= quiz.expiresAt) {
        this.answer(racer, raceTime, null);
        continue;
      }

      if (!racer.isBot || raceTime < quiz.answerAt) continue;

      const difficulty = racer.bot?.difficulty ?? racer.difficulty ?? 'normal';
      const accuracy = QUIZ.botAccuracy[difficulty] ?? 0.65;
      let choice;
      if (this.rng() < accuracy) {
        choice = quiz.correctIndex;
      } else {
        const wrong = [0, 1, 2, 3].filter((index) => index !== quiz.correctIndex);
        choice = wrong[Math.floor(this.rng() * wrong.length)];
      }
      this.answer(racer, raceTime, choice);
    }
  }
}
