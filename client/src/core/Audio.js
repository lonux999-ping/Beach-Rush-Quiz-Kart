// Audio prosedural Web Audio API: mesin, SFX, dan musik latar ringan (tanpa aset).
import { CONFIG } from '../config.js';

const AUDIO = CONFIG.AUDIO;
const NOTE = (semitone) => 220 * Math.pow(2, semitone / 12);
const MUSIC_PATTERN = [0, 4, 7, 9, 7, 4, 2, 7];
const BASS_PATTERN = [0, -3, -5, -7];

export class AudioSystem {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
    this.onMuteChange = null;
    this.engine = null;
    this.musicStep = 0;

    this._onGesture = () => this.#ensure();
    window.addEventListener('pointerdown', this._onGesture);
    window.addEventListener('keydown', this._onGesture);

    this._onKeyDown = (event) => {
      if (event.code === 'KeyM') this.toggleMute();
    };
    window.addEventListener('keydown', this._onKeyDown);

    this.musicTimer = setInterval(() => this.#musicTick(), AUDIO.musicStepMs);
  }

  #ensure() {
    if (!this.context) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.context = new Ctx();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : AUDIO.masterVolume;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') this.context.resume();
    return this.context;
  }

  get ready() {
    return Boolean(this.context && this.context.state === 'running');
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : AUDIO.masterVolume;
    this.onMuteChange?.(this.muted);
  }

  #tone({ freq, to, duration = 0.15, type = 'sine', gain = 0.08, delay = 0 }) {
    if (!this.ready) return;
    const ctx = this.context;
    const now = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, now);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
  }

  #noise({ duration = 0.3, gain = 0.08, filterFreq = 800, to = 200 }) {
    if (!this.ready) return;
    const ctx = this.context;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, ctx.currentTime);
    envelope.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    source.connect(filter).connect(envelope).connect(this.master);
    source.start();
  }

  play(name) {
    switch (name) {
      case 'countdown':
        this.#tone({ freq: 440, duration: 0.12, type: 'square', gain: 0.05 });
        break;
      case 'go':
        this.#tone({ freq: 880, duration: 0.28, type: 'square', gain: 0.06 });
        break;
      case 'quiz':
        this.#tone({ freq: 660, to: 990, duration: 0.18, type: 'triangle' });
        break;
      case 'correct':
        this.#tone({ freq: 660, duration: 0.12 });
        this.#tone({ freq: 990, duration: 0.22, delay: 0.1 });
        break;
      case 'wrong':
        this.#tone({ freq: 220, to: 110, duration: 0.35, type: 'sawtooth', gain: 0.05 });
        break;
      case 'boost':
        this.#noise({ duration: 0.5, filterFreq: 400, to: 2400, gain: 0.06 });
        break;
      case 'rocket':
        this.#noise({ duration: 0.45, filterFreq: 1800, to: 300, gain: 0.06 });
        break;
      case 'hit':
        this.#noise({ duration: 0.4, filterFreq: 600, to: 80, gain: 0.12 });
        this.#tone({ freq: 90, to: 40, duration: 0.4, type: 'square', gain: 0.06 });
        break;
      case 'finish':
        [0, 4, 7, 12].forEach((semitone, index) =>
          this.#tone({
            freq: NOTE(semitone) * 2,
            duration: 0.26,
            delay: index * 0.12,
            gain: 0.06,
          })
        );
        break;
      case 'click':
        this.#tone({ freq: 520, duration: 0.06, gain: 0.03 });
        break;
      default:
        break;
    }
  }

  // Mesin: osilator dengan pitch mengikuti kecepatan.
  updateEngine(speedRatio, active) {
    if (!this.context || this.context.state !== 'running') return;

    if (!this.engine && active) {
      const ctx = this.context;
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      oscillator.connect(filter).connect(gain).connect(this.master);
      oscillator.start();
      this.engine = { oscillator, filter, gain };
    }
    if (!this.engine) return;

    const now = this.context.currentTime;
    const ratio = Math.max(0, Math.min(1, speedRatio));
    this.engine.oscillator.frequency.setTargetAtTime(55 + ratio * 95, now, 0.08);
    this.engine.filter.frequency.setTargetAtTime(400 + ratio * 900, now, 0.1);
    this.engine.gain.gain.setTargetAtTime(
      active ? AUDIO.engineVolume * (0.6 + ratio * 0.8) : 0,
      now,
      0.15
    );
  }

  #musicTick() {
    if (!this.ready || this.muted) return;
    const step = this.musicStep++;
    this.#tone({
      freq: NOTE(MUSIC_PATTERN[step % MUSIC_PATTERN.length]) * 2,
      duration: 0.22,
      type: 'triangle',
      gain: AUDIO.musicVolume,
    });
    if (step % 4 === 0) {
      this.#tone({
        freq: NOTE(BASS_PATTERN[Math.floor(step / 4) % BASS_PATTERN.length]),
        duration: 0.5,
        type: 'sine',
        gain: AUDIO.musicVolume * 1.4,
      });
    }
  }

  dispose() {
    clearInterval(this.musicTimer);
    window.removeEventListener('pointerdown', this._onGesture);
    window.removeEventListener('keydown', this._onGesture);
    window.removeEventListener('keydown', this._onKeyDown);
    if (this.engine) {
      try {
        this.engine.oscillator.stop();
      } catch {
        // sudah berhenti
      }
      this.engine = null;
    }
    this.context?.close();
    this.context = null;
  }
}
