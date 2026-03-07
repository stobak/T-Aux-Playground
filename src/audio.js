function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export class AudioManager {
  constructor(options = {}) {
    this.masterVolume = clamp(options.volume ?? 0.45, 0, 1);
    this.muted = Boolean(options.muted);
    this.context = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.thrustNodes = null;
    this.boundMuteKey = (event) => {
      if (event.repeat || event.key.toLowerCase() !== "m") {
        return;
      }

      const targetTag = event.target?.tagName;
      if (targetTag === "INPUT" || targetTag === "TEXTAREA") {
        return;
      }

      this.toggleMute();
    };

    window.addEventListener("keydown", this.boundMuteKey);
  }

  get isMuted() {
    return this.muted;
  }

  async resume() {
    const context = this.ensureContext();
    if (!context) {
      return null;
    }

    if (context.state === "suspended") {
      try {
        await context.resume();
      } catch (error) {
        return null;
      }
    }

    return context;
  }

  ensureContext() {
    if (this.context) {
      return this.context;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }

    this.context = new AudioContextClass();
    this.masterGain = this.context.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(this.context.destination);
    return this.context;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);

    if (this.masterGain && this.context) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.context.currentTime, 0.03);
    }

    window.dispatchEvent(
      new CustomEvent("asteroid-miner:mute", {
        detail: { muted: this.muted },
      })
    );

    return this.muted;
  }

  toggleMute() {
    const muted = this.setMuted(!this.muted);
    if (!muted) {
      this.play("chime", { volume: 0.16 });
    }
    return muted;
  }

  play(eventName, options = {}) {
    const normalized = String(eventName ?? "").toLowerCase();
    switch (normalized) {
      case "bulletfired":
      case "pew":
      case "laser":
      case "shoot":
        return this.playLaser(options);
      case "rumble":
      case "explosion":
      case "asteroidhit":
        return this.playExplosion(options);
      case "ding":
      case "crystalcollected":
      case "collect":
        return this.playDing(options);
      case "chime":
      case "upgrade":
      case "wavecomplete":
        return this.playChime(options);
      case "pause":
      case "paused":
      case "ui":
        return this.playPause(options);
      case "shiphit":
        return this.playShipHit(options);
      default:
        return null;
    }
  }

  update(gameState = {}) {
    const ship = gameState.ship;
    const thrusting = Boolean(ship?.thrusting || ship?.isThrusting || ship?.accelerating || ship?.engineOn);
    const speed = Math.hypot(ship?.vx ?? 0, ship?.vy ?? 0);
    const intensity = clamp((ship?.thrust ?? ship?.thrustPower ?? 1) * 0.75 + speed / 600, 0.15, 1);
    this.setThrusting(thrusting, intensity);
  }

  setThrusting(active, intensity = 0.7) {
    if (!active) {
      this.stopThrust();
      return;
    }

    const context = this.context;
    if (!context || context.state !== "running" || this.muted) {
      return;
    }

    if (!this.thrustNodes) {
      const oscA = context.createOscillator();
      const oscB = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();

      oscA.type = "sawtooth";
      oscB.type = "triangle";
      filter.type = "lowpass";
      filter.frequency.value = 520;
      filter.Q.value = 0.8;
      gain.gain.value = 0.0001;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      oscA.start();
      oscB.start();
      this.thrustNodes = { oscA, oscB, filter, gain };
    }

    const now = context.currentTime;
    const targetIntensity = clamp(intensity, 0.15, 1);
    this.thrustNodes.oscA.frequency.setTargetAtTime(72 + targetIntensity * 28, now, 0.08);
    this.thrustNodes.oscB.frequency.setTargetAtTime(108 + targetIntensity * 32, now, 0.08);
    this.thrustNodes.filter.frequency.setTargetAtTime(440 + targetIntensity * 180, now, 0.08);
    this.thrustNodes.gain.gain.setTargetAtTime(0.045 + targetIntensity * 0.05, now, 0.08);
  }

  stopThrust() {
    if (!this.thrustNodes || !this.context) {
      return;
    }

    const now = this.context.currentTime;
    this.thrustNodes.gain.gain.setTargetAtTime(0.0001, now, 0.08);
  }

  playLaser(options = {}) {
    const context = this.context;
    if (!context || this.muted) {
      return null;
    }

    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(options.frequency ?? 920, now);
    oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency ?? 260, now + 0.12);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.value = 4;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime((options.volume ?? 0.12) + 0.01, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + 0.15);
    return oscillator;
  }

  playExplosion(options = {}) {
    const context = this.context;
    if (!context || this.muted) {
      return null;
    }

    const now = context.currentTime;
    const noise = context.createBufferSource();
    noise.buffer = this.getNoiseBuffer();

    const noiseFilter = context.createBiquadFilter();
    noiseFilter.type = "lowpass";
    noiseFilter.frequency.setValueAtTime(520, now);

    const noiseGain = context.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(options.volume ?? 0.22, now + 0.01);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    const rumble = context.createOscillator();
    const rumbleGain = context.createGain();
    rumble.type = "sine";
    rumble.frequency.setValueAtTime(90, now);
    rumble.frequency.exponentialRampToValueAtTime(32, now + 0.5);
    rumbleGain.gain.setValueAtTime(0.0001, now);
    rumbleGain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    rumble.connect(rumbleGain);
    rumbleGain.connect(this.masterGain);

    noise.start(now);
    noise.stop(now + 0.45);
    rumble.start(now);
    rumble.stop(now + 0.55);
    return noise;
  }

  playDing(options = {}) {
    const context = this.context;
    if (!context || this.muted) {
      return null;
    }

    const now = context.currentTime;
    const first = this.playTone({ frequency: 1046, type: "triangle", start: now, duration: 0.16, volume: options.volume ?? 0.08 });
    const second = this.playTone({ frequency: 1568, type: "sine", start: now + 0.045, duration: 0.2, volume: (options.volume ?? 0.08) * 0.8 });
    return [first, second];
  }

  playChime(options = {}) {
    const context = this.context;
    if (!context || this.muted) {
      return null;
    }

    const now = context.currentTime;
    const volume = options.volume ?? 0.09;
    return [
      this.playTone({ frequency: 523.25, type: "triangle", start: now, duration: 0.28, volume }),
      this.playTone({ frequency: 659.25, type: "triangle", start: now + 0.08, duration: 0.3, volume: volume * 0.92 }),
      this.playTone({ frequency: 783.99, type: "sine", start: now + 0.16, duration: 0.42, volume: volume * 0.78 }),
    ];
  }

  playShipHit(options = {}) {
    const context = this.context;
    if (!context || this.muted) {
      return null;
    }

    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(240, now);
    oscillator.frequency.exponentialRampToValueAtTime(80, now + 0.22);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(options.volume ?? 0.12, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + 0.26);
    return oscillator;
  }

  playPause(options = {}) {
    const context = this.context;
    if (!context || this.muted) {
      return null;
    }

    return this.playTone({
      frequency: options.frequency ?? 800,
      type: "sine",
      start: context.currentTime,
      duration: options.duration ?? 0.04,
      volume: options.volume ?? 0.06,
    });
  }

  playTone({ frequency, type, start, duration, volume }) {
    if (!this.context) {
      return null;
    }

    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume + 0.0001, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
    return oscillator;
  }

  getNoiseBuffer() {
    if (this.noiseBuffer || !this.context) {
      return this.noiseBuffer;
    }

    const length = this.context.sampleRate * 0.5;
    this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const channel = this.noiseBuffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      channel[index] = Math.random() * 2 - 1;
    }
    return this.noiseBuffer;
  }

  destroy() {
    window.removeEventListener("keydown", this.boundMuteKey);
    if (this.thrustNodes) {
      this.thrustNodes.oscA.stop();
      this.thrustNodes.oscB.stop();
      this.thrustNodes = null;
    }
  }
}

export default AudioManager;
