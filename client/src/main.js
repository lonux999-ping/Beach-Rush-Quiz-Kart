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

function startMultiplayerRace(context) {
  if (lobby) {
    lobby.dispose({ keepNetwork: true });
    lobby = null;
  }
  showLoading(true);

  const leaveSession = () => {
    if (context.session?.leave) context.session.leave();
    else context.session?.disconnect?.();
  };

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
          leaveSession();
          network?.disconnect?.();
          openMenu();
        },
      },
      context
    );
    context.beginRace?.();
    game.start();
    showLoading(false);
  } catch (error) {
    game = null;
    leaveSession();
    context.network?.disconnect?.();
    showError(error);
  }
}

openMenu();
