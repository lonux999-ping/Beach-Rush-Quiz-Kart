// Panel quiz 10 detik: pertanyaan, 4 pilihan, progress bar, feedback fun fact.
export class QuizPanel {
  constructor({ onChoose }) {
    this.onChoose = onChoose;
    this.answered = false;
    this.active = false;
    this.resultTimer = 0;
    this.options = [];

    this.root = document.createElement('div');
    this.root.id = 'quiz-panel';
    this.root.className = 'quiz-panel hidden';
    this.root.innerHTML = `
      <div class="quiz-head">
        <span class="quiz-badge">QUIZ!</span>
        <div class="quiz-timer"><i id="quiz-timer-fill" class="good"></i></div>
      </div>
      <p class="quiz-question" id="quiz-question"></p>
      <div class="quiz-options">
        ${[0, 1, 2, 3]
          .map(
            (index) => `
          <button class="quiz-option" data-index="${index}" type="button">
            <b>${index + 1}</b><span></span>
          </button>`
          )
          .join('')}
      </div>
      <p class="quiz-feedback" id="quiz-feedback"></p>
      <p class="quiz-hint">🎮 Stik: A / B / X / Y = pilihan 1-4</p>
    `;
    document.body.appendChild(this.root);

    this.questionElement = this.root.querySelector('#quiz-question');
    this.timerFill = this.root.querySelector('#quiz-timer-fill');
    this.feedbackElement = this.root.querySelector('#quiz-feedback');
    this.optionButtons = [...this.root.querySelectorAll('.quiz-option')];
    this.optionButtons.forEach((button) => {
      button.addEventListener('click', () => this.choose(Number(button.dataset.index)));
    });
  }

  show(payload) {
    this.active = true;
    this.answered = false;
    this.resultTimer = 0;
    this.options = payload.options;

    this.questionElement.textContent = payload.question;
    this.feedbackElement.textContent = '';
    this.root.classList.remove('hidden', 'result');

    this.optionButtons.forEach((button, index) => {
      button.className = 'quiz-option';
      button.disabled = false;
      button.querySelector('span').textContent = payload.options[index] ?? '';
    });

    const duration = payload.durationMs ?? 10000;
    this.setRemaining(duration, duration);
  }

  setRemaining(remainingMs, totalMs) {
    if (!this.active) return;
    const fraction = Math.max(0, Math.min(1, remainingMs / totalMs));
    this.timerFill.style.width = `${fraction * 100}%`;
    this.timerFill.className = fraction > 0.5 ? 'good' : fraction > 0.25 ? 'warn' : 'danger';
  }

  // Dipakai tombol pilihan maupun tombol 1-4.
  choose(index) {
    if (!this.active || this.answered) return;
    this.answered = true;
    for (const button of this.optionButtons) button.disabled = true;
    this.onChoose?.(index);
  }

  showResult(result) {
    if (!this.active) return;
    this.answered = true;
    this.root.classList.add('result');
    for (const button of this.optionButtons) button.disabled = true;

    this.optionButtons[result.correctIndex]?.classList.add('correct');
    if (result.choice !== null && result.choice !== undefined) {
      this.optionButtons[result.choice].classList.add(result.correct ? 'correct' : 'wrong');
    }

    const prefix =
      result.choice === null || result.choice === undefined
        ? '⏱️ Waktu habis!'
        : result.correct
          ? '✅ Benar!'
          : '❌ Salah.';
    const reward =
      result.reward === 'boost'
        ? ' ⚡ Kamu dapat Boost!'
        : result.reward === 'rocket'
          ? ' 🚀 Kamu dapat Rocket!'
          : '';
    this.feedbackElement.textContent = `${prefix}${reward} ${result.funFact}`;
    this.timerFill.style.width = '0%';
    this.resultTimer = 3.4;
  }

  update(dt) {
    if (this.resultTimer > 0) {
      this.resultTimer -= dt;
      if (this.resultTimer <= 0) this.hide();
    }
  }

  hide() {
    this.active = false;
    this.answered = false;
    this.resultTimer = 0;
    this.root.classList.add('hidden');
  }

  dispose() {
    this.root.remove();
  }
}
