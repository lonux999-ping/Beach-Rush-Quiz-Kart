// Quiz Box 3D + alur quiz client-side (singleplayer): soal acak tanpa ulang,
// timer 10 detik, jawaban benar -> item, salah/waktu habis -> stun.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { mulberry32 } from '../core/MathUtils.js';
import questions from '../../../server/data/questions.json';

const QUIZ = CONFIG.QUIZ;
const UP = new THREE.Vector3(0, 1, 0);

function makeQuestionTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, '#2ec4b6');
  gradient.addColorStop(1, '#0e7490');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.font = 'bold 170px Fredoka, Arial, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 128, 138);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class QuizBoxSystem {
  constructor({
    scene,
    track,
    itemSystem,
    onPlayerQuiz = null,
    onPlayerResult = null,
    remote = false,
  }) {
    this.scene = scene;
    this.track = track;
    this.itemSystem = itemSystem;
    this.onPlayerQuiz = onPlayerQuiz;
    this.onPlayerResult = onPlayerResult;
    // Mode remote (multiplayer): hanya visual, pickup/quiz diurus server.
    this.remote = remote;

    this.time = 0;
    this.rng = mulberry32(20240607);
    this.usedQuestions = new Set();
    this.boxes = [];
    this.group = new THREE.Group();
    this.group.name = 'quiz-boxes';
    scene.add(this.group);

    this.#buildBoxes();
  }

  #buildBoxes() {
    const texture = makeQuestionTexture();
    this.texture = texture;
    this.boxMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xfff3cf,
      emissiveMap: texture,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.1,
    });
    this.boxGeometry = new THREE.BoxGeometry(2.1, 2.1, 2.1);
    this.ringGeometry = new THREE.TorusGeometry(1.9, 0.06, 6, 28);
    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.85,
    });

    // Barisan 4 kotak melintang, diulang di beberapa titik trek (sama dengan server).
    for (const [index, entry] of this.track
      .getQuizBoxPositions(QUIZ.boxCount, QUIZ.rowCount)
      .entries()) {
      const mesh = new THREE.Mesh(this.boxGeometry, this.boxMaterial);
      mesh.position.copy(entry.position).addScaledVector(UP, QUIZ.boxHeight);
      mesh.castShadow = true;
      this.group.add(mesh);

      const ring = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(mesh.position);
      ring.position.y -= 0.7;
      this.group.add(ring);

      this.boxes.push({
        index,
        mesh,
        ring,
        baseY: mesh.position.y,
        phase: index * 1.3,
        active: true,
        respawnAt: 0,
        // Kendaraan yang sudah mengambil kotak ini tidak bisa mendapatkannya lagi.
        consumedBy: new Set(),
      });
    }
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

  #startQuiz(racer) {
    const question = this.#pickQuestion();
    const startedAt = this.time;
    const expiresAt = startedAt + CONFIG.QUIZ_TIME_MS / 1000;
    racer.quiz = {
      id: question.id,
      question: question.question,
      options: question.options,
      correctIndex: question.answerIndex,
      funFact: question.funFact,
      startedAt,
      expiresAt,
      answerAt:
        startedAt +
        (QUIZ.botDelayMinMs + this.rng() * (QUIZ.botDelayMaxMs - QUIZ.botDelayMinMs)) / 1000,
      answered: false,
    };
    racer.vehicle.beginQuiz(CONFIG.QUIZ_TIME_MS / 1000);

    if (racer.isPlayer) {
      this.onPlayerQuiz?.({
        id: question.id,
        question: question.question,
        options: question.options,
        expiresAt,
        durationMs: CONFIG.QUIZ_TIME_MS,
      });
    }
  }

  remainingMs(racer) {
    if (!racer.quiz) return 0;
    return Math.max(0, (racer.quiz.expiresAt - this.time) * 1000);
  }

  answer(racer, choiceIndex) {
    const quiz = racer.quiz;
    if (!quiz || quiz.answered) return null;

    // Toleransi latensi kecil, selebihnya dianggap waktu habis.
    let choice = choiceIndex;
    if (
      choice !== null &&
      this.time > quiz.expiresAt + QUIZ.answerToleranceMs / 1000
    ) {
      choice = null;
    }

    quiz.answered = true;
    const correct = choice === quiz.correctIndex;
    const vehicle = racer.vehicle;

    let reward = null;
    if (correct) {
      vehicle.endQuiz();
      reward = this.rng() < 0.5 ? 'boost' : 'rocket';
      this.itemSystem.give(racer, reward);
    } else {
      vehicle.stun(CONFIG.STUN_MS / 1000);
    }

    const result = {
      correct,
      choice,
      correctIndex: quiz.correctIndex,
      funFact: quiz.funFact,
      reward,
    };
    racer.quizCooldownUntil = this.time + QUIZ.pickupCooldownMs / 1000;
    if (racer.isPlayer) this.onPlayerResult?.(result);
    racer.quiz = null;
    return result;
  }

  update(dt, racers, canPickup = true) {
    this.time += dt;

    for (const box of this.boxes) {
      if (!box.active) {
        // Di mode remote, respawn dikendalikan server lewat applyBoxStates.
        if (!this.remote && this.time >= box.respawnAt) {
          box.active = true;
          box.mesh.visible = true;
          box.ring.visible = true;
        }
        continue;
      }
      box.mesh.rotation.y += dt * 1.1;
      box.mesh.rotation.x = Math.sin(this.time * 0.7 + box.phase) * 0.18;
      box.mesh.position.y = box.baseY + Math.sin(this.time * 1.8 + box.phase) * 0.25;
      box.ring.rotation.z += dt * 0.8;
      box.ring.position.y = box.mesh.position.y - 0.7;
    }

    if (this.remote) return;

    if (canPickup) {
      for (const racer of racers) {
        if (racer.finished || racer.quiz) continue;
        if (racer.vehicle.state !== 'DRIVING') continue;
        if (this.time < (racer.quizCooldownUntil ?? 0)) continue;
        for (const box of this.boxes) {
          if (!box.active) continue;
          if (box.consumedBy.has(racer.id)) continue;
          const dx = racer.vehicle.position.x - box.mesh.position.x;
          const dz = racer.vehicle.position.z - box.mesh.position.z;
          if (dx * dx + dz * dz > QUIZ.pickupRadius * QUIZ.pickupRadius) continue;
          box.consumedBy.add(racer.id);
          box.active = false;
          box.mesh.visible = false;
          box.ring.visible = false;
          box.respawnAt = this.time + CONFIG.QUIZBOX_RESPAWN_MS / 1000;
          this.#startQuiz(racer);
          break;
        }
      }
    }

    for (const racer of racers) {
      const quiz = racer.quiz;
      if (!quiz || quiz.answered) continue;

      if (this.time >= quiz.expiresAt) {
        this.answer(racer, null);
        continue;
      }
      if (racer.isPlayer) continue;

      if (this.time >= quiz.answerAt) {
        const difficulty = racer.bot?.difficulty ?? 'normal';
        const accuracy = QUIZ.botAccuracy[difficulty] ?? 0.65;
        let choice;
        if (this.rng() < accuracy) {
          choice = quiz.correctIndex;
        } else {
          const wrong = [0, 1, 2, 3].filter((index) => index !== quiz.correctIndex);
          choice = wrong[Math.floor(this.rng() * wrong.length)];
        }
        this.answer(racer, choice);
      }
    }
  }

  // Mode remote: server mengirim daftar box aktif (boolean per index).
  applyBoxStates(states) {
    if (!Array.isArray(states)) return;
    for (let i = 0; i < this.boxes.length && i < states.length; i++) {
      const box = this.boxes[i];
      const active = Boolean(states[i]);
      if (box.active === active) continue;
      box.active = active;
      box.mesh.visible = active;
      box.ring.visible = active;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.boxGeometry.dispose();
    this.ringGeometry.dispose();
    this.boxMaterial.dispose();
    this.ringMaterial.dispose();
    this.texture.dispose();
  }
}
