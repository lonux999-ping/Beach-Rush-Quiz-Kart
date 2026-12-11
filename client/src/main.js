// Entry point client: state machine (menu -> pilih/lobby -> balapan -> hasil).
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
    onStartRace: (context) => startMultiplayerRace(context),
  });
  showLoading(false);
}

function openSelect() {
  select = new VehicleSelect({ onStart: (vehicleType) => startSinglePlayer(vehicleType) });
  window.__select = select;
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
      window.__game = game;
      showLoading(false);
    } catch (error) {
      showError(error);
    }
  }, 60);
}

function startMultiplayerRace(context) {
  if (lobby) {
    lobby.dispose({ keepNetwork: true });
    lobby = null;
  }
  showLoading(true);

  setTimeout(() => {
    try {
      game = new Game(
        container,
        input,
        context.vehicleType,
        {
          onExit: () => {
            const network = context.network;
            game.dispose();
            game = null;
            input.down.clear();
            network.disconnect();
            openMenu();
          },
        },
        context
      );
      game.start();
      window.__game = game;
      showLoading(false);
    } catch (error) {
      showError(error);
    }
  }, 60);
}

openMenu();
