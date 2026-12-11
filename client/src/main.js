// Entry point client: state machine (menu -> pilih -> balapan -> hasil).
import { Game } from './core/Game.js';
import { Input } from './core/Input.js';
import { VehicleSelect } from './ui/VehicleSelect.js';
import { Lobby } from './ui/Lobby.js';

const container = document.getElementById('app');
const loading = document.getElementById('loading');
const input = new Input();

let game = null;
let select = null;
let lobby = null;

function showLoading(visible) {
  loading.classList.toggle('hidden', !visible);
}

function showError(error) {
  console.error(error);
  loading.classList.add('error');
  loading.textContent = `Gagal memuat game: ${error.message}`;
}

function openMenu() {
  lobby = new Lobby({
    onSinglePlayer: () => {
      lobby = null;
      openSelect();
    },
  });
  showLoading(false);
}

function openSelect() {
  select = new VehicleSelect({ onStart: (vehicleType) => startSinglePlayer(vehicleType) });
}

function startSinglePlayer(vehicleType) {
  if (select) {
    select.dispose();
    select = null;
  }
  showLoading(true);

  setTimeout(() => {
    try {
      game = new Game(container, input, vehicleType, {
        onRestart: () => {
          const type = game.vehicleType;
          game.dispose();
          game = null;
          input.down.clear();
          startSinglePlayer(type);
        },
        onExit: () => {
          game.dispose();
          game = null;
          input.down.clear();
          openMenu();
        },
      });
      game.start();
      showLoading(false);
    } catch (error) {
      showError(error);
    }
  }, 60);
}

openMenu();
