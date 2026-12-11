// Menu utama: mulai balapan solo melawan bot.
export class Lobby {
  constructor({ onSinglePlayer }) {
    this.onSinglePlayer = onSinglePlayer;
    this.root = document.createElement('div');
    this.root.id = 'lobby';
    this.root.className = 'lobby-screen';
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (event) => this.#onClick(event));
    this.#render();
  }

  #render() {
    this.root.innerHTML = `
      <div class="menu-card">
        <p class="eyebrow">🏖️ Balapan santai di pantai</p>
        <h1>Beach Rush<br />Quiz Kart</h1>
        <p class="menu-sub">Kendarai kart, jawab quiz, tembak roket, dan jadi yang pertama finis!</p>
        <div class="menu-actions">
          <button class="start-button" data-action="solo" type="button">Main Sendiri</button>
        </div>
      </div>
    `;
  }

  #onClick(event) {
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    if (actionElement.dataset.action === 'solo') {
      this.dispose();
      this.onSinglePlayer();
    }
  }

  dispose() {
    this.root.remove();
  }
}
