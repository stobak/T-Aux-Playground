function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toPositive(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function disconnectNode(node) {
  if (!node || typeof node.disconnect !== "function") {
    return;
  }

  try {
    node.disconnect();
  } catch (error) {
    // Nodes may already be disconnected.
  }
}

function setPercussiveEnvelope(gainParam, startTime, peak, decaySeconds, attackSeconds = 0.003) {
  const safePeak = Math.max(0.0001, peak);
  gainParam.setValueAtTime(0.0001, startTime);
  gainParam.exponentialRampToValueAtTime(safePeak, startTime + attackSeconds);
  gainParam.exponentialRampToValueAtTime(0.0001, startTime + decaySeconds);
}

function setSustainEnvelope(gainParam, startTime, peak, attackSeconds, holdUntil, releaseEnd) {
  const safePeak = Math.max(0.0001, peak);
  const attackEnd = startTime + Math.max(0.002, attackSeconds);
  const sustainEnd = Math.max(attackEnd, holdUntil);
  const safeReleaseEnd = Math.max(sustainEnd + 0.01, releaseEnd);
  gainParam.setValueAtTime(0.0001, startTime);
  gainParam.exponentialRampToValueAtTime(safePeak, attackEnd);
  gainParam.setValueAtTime(safePeak, sustainEnd);
  gainParam.exponentialRampToValueAtTime(0.0001, safeReleaseEnd);
}

const SYNTHWAVE_LOOKAHEAD_SECONDS = 0.1;
const SYNTHWAVE_SCHEDULER_INTERVAL_MS = 25;
const SYNTHWAVE_BASE_TEMPO = 125;
const SYNTHWAVE_BPM_PER_WAVE = 2;
const SYNTHWAVE_PITCH_SHIFT_FACTOR = 0.7;
const SYNTHWAVE_MUSIC_LEVEL = 0.18;
const SYNTHWAVE_BASS_PATTERN = Object.freeze([82, 82, 110, 123]);
const SYNTHWAVE_ARP_PATTERN = Object.freeze([440, 554, 659, 880]);

class SynthwaveEngine {
  constructor(manager) {
    this.manager = manager;
    this.waveNumber = 1;
    this.tempo = SYNTHWAVE_BASE_TEMPO;
    this.timeScale = 1;
    this.pitchMultiplier = 1;
    this.isRunning = false;
    this.schedulerId = null;
    this.nextStepTime = 0;
    this.stepIndex = 0;
    this.pendingWaveSweep = false;
    this.activeSources = new Set();

    this.musicOutput = null;
    this.kickBus = null;
    this.bassInput = null;
    this.bassFilterA = null;
    this.bassFilterB = null;
    this.bassBus = null;
    this.arpFilter = null;
    this.arpDryGain = null;
    this.arpDelay = null;
    this.arpDelayFeedback = null;
    this.arpWetGain = null;
    this.arpBus = null;
    this.hatBus = null;
  }

  get context() {
    return this.manager.context;
  }

  get masterGain() {
    return this.manager.masterGain;
  }

  safe(label, callback, fallback = null) {
    try {
      return callback();
    } catch (error) {
      this.manager.logAudioError(`music.${label}`, error);
      return fallback;
    }
  }

  calculateTempo(waveNumber = this.waveNumber) {
    return SYNTHWAVE_BASE_TEMPO + (Math.max(1, Math.floor(waveNumber)) - 1) * SYNTHWAVE_BPM_PER_WAVE;
  }

  getSixteenthDuration() {
    return 60 / this.tempo / 4;
  }

  getArpLayerCount() {
    return Math.min(3, 1 + Math.floor((Math.max(1, this.waveNumber) - 1) / 3));
  }

  getPitchMultiplierForScale(scale = this.timeScale) {
    return scale < 0.95 ? SYNTHWAVE_PITCH_SHIFT_FACTOR : 1;
  }

  ensureNodes() {
    return this.safe("ensureNodes", () => {
      const context = this.context;
      if (!context || !this.masterGain) {
        return null;
      }

      if (this.musicOutput) {
        return this.musicOutput;
      }

      this.musicOutput = context.createGain();
      this.musicOutput.gain.value = 0.0001;

      this.kickBus = context.createGain();
      this.kickBus.gain.value = 0.85;

      this.bassInput = context.createGain();
      this.bassInput.gain.value = 1;
      this.bassFilterA = context.createBiquadFilter();
      this.bassFilterA.type = "lowpass";
      this.bassFilterA.frequency.value = 400;
      this.bassFilterA.Q.value = 0.9;
      this.bassFilterB = context.createBiquadFilter();
      this.bassFilterB.type = "lowpass";
      this.bassFilterB.frequency.value = 400;
      this.bassFilterB.Q.value = 0.9;
      this.bassBus = context.createGain();
      this.bassBus.gain.value = 0.45;

      this.arpFilter = context.createBiquadFilter();
      this.arpFilter.type = "lowpass";
      this.arpFilter.frequency.value = 2400;
      this.arpFilter.Q.value = 4.2;
      this.arpDryGain = context.createGain();
      this.arpDryGain.gain.value = 1;
      this.arpDelay = context.createDelay(0.35);
      this.arpDelay.delayTime.value = 0.16;
      this.arpDelayFeedback = context.createGain();
      this.arpDelayFeedback.gain.value = 0.16;
      this.arpWetGain = context.createGain();
      this.arpWetGain.gain.value = 0.26;
      this.arpBus = context.createGain();
      this.arpBus.gain.value = 0.32;

      this.hatBus = context.createGain();
      this.hatBus.gain.value = 0.14;

      this.kickBus.connect(this.musicOutput);

      this.bassInput.connect(this.bassFilterA);
      this.bassFilterA.connect(this.bassFilterB);
      this.bassFilterB.connect(this.bassBus);
      this.bassBus.connect(this.musicOutput);

      this.arpFilter.connect(this.arpDryGain);
      this.arpDryGain.connect(this.arpBus);
      this.arpFilter.connect(this.arpDelay);
      this.arpDelay.connect(this.arpWetGain);
      this.arpWetGain.connect(this.arpBus);
      this.arpDelay.connect(this.arpDelayFeedback);
      this.arpDelayFeedback.connect(this.arpDelay);
      this.arpBus.connect(this.musicOutput);

      this.hatBus.connect(this.musicOutput);
      this.musicOutput.connect(this.masterGain);

      return this.musicOutput;
    }, null);
  }

  registerSource(source, data = {}) {
    return this.safe("registerSource", () => {
      if (!source) {
        return null;
      }

      const voice = {
        source,
        cleanupNodes: Array.isArray(data.cleanupNodes) ? data.cleanupNodes : [],
        startsAt: data.startsAt ?? 0,
        endsAt: data.endsAt ?? 0,
        baseFrequency: data.baseFrequency,
        rampToFrequency: data.rampToFrequency,
        rampDuration: data.rampDuration,
        cleanedUp: false,
      };

      const previousOnEnded = source.onended;
      source.onended = () => {
        this.cleanupSource(voice);
        if (typeof previousOnEnded === "function") {
          previousOnEnded();
        }
      };

      this.activeSources.add(voice);
      return voice;
    }, null);
  }

  cleanupSource(voice) {
    this.safe("cleanupSource", () => {
      if (!voice || voice.cleanedUp) {
        return;
      }

      voice.cleanedUp = true;
      this.activeSources.delete(voice);
      disconnectNode(voice.source);

      for (const node of voice.cleanupNodes ?? []) {
        disconnectNode(node);
      }
    });
  }

  stopAllSources(stopAt = null) {
    return this.safe("stopAllSources", () => {
      const context = this.context;
      const fallbackStopTime = context ? context.currentTime : 0;
      const stopTime = stopAt ?? fallbackStopTime;

      for (const voice of [...this.activeSources]) {
        if (!voice?.source || typeof voice.source.stop !== "function") {
          this.cleanupSource(voice);
          continue;
        }

        try {
          voice.source.stop(stopTime);
        } catch (error) {
          this.cleanupSource(voice);
        }
      }
    });
  }

  applyPitchShiftToActiveSources() {
    return this.safe("applyPitchShiftToActiveSources", () => {
      const context = this.context;
      if (!context) {
        return;
      }

      const now = context.currentTime;
      for (const voice of this.activeSources) {
        const frequencyParam = voice?.source?.frequency;
        if (!frequencyParam || !Number.isFinite(voice.baseFrequency)) {
          continue;
        }

        const voiceStart = voice.startsAt ?? now;
        const applyTime = voiceStart > now ? voiceStart : now;
        const baseFrequency = voice.baseFrequency;
        const targetFrequency = Math.max(1, baseFrequency * this.pitchMultiplier);

        frequencyParam.cancelScheduledValues(applyTime);

        if (Number.isFinite(voice.rampToFrequency)) {
          const rampDuration = Math.max(0.01, voice.rampDuration ?? 0.1);
          const rampEnd = Math.min(voice.endsAt ?? voiceStart + rampDuration, voiceStart + rampDuration);
          const progress = voiceStart >= now ? 0 : clamp((now - voiceStart) / rampDuration, 0, 1);
          const currentBaseFrequency = baseFrequency + (voice.rampToFrequency - baseFrequency) * progress;
          frequencyParam.setValueAtTime(Math.max(1, currentBaseFrequency * this.pitchMultiplier), applyTime);
          if (rampEnd > applyTime + 0.002) {
            frequencyParam.exponentialRampToValueAtTime(
              Math.max(1, voice.rampToFrequency * this.pitchMultiplier),
              rampEnd
            );
          }
          continue;
        }

        frequencyParam.setValueAtTime(targetFrequency, applyTime);
      }
    });
  }

  triggerWaveTransitionSweep() {
    return this.safe("triggerWaveTransitionSweep", () => {
      const context = this.context;
      if (!context || !this.bassFilterA || !this.bassFilterB) {
        this.pendingWaveSweep = true;
        return;
      }

      const now = context.currentTime;
      for (const filter of [this.bassFilterA, this.bassFilterB]) {
        filter.frequency.cancelScheduledValues(now);
        filter.frequency.setValueAtTime(Math.max(120, filter.frequency.value || 400), now);
        filter.frequency.linearRampToValueAtTime(2000, now + 0.5);
        filter.frequency.linearRampToValueAtTime(400, now + 1.0);
      }

      this.pendingWaveSweep = false;
    });
  }

  start() {
    return this.safe("start", () => {
      const context = this.context;
      if (!context || context.state !== "running") {
        return null;
      }

      this.ensureNodes();
      if (!this.musicOutput) {
        return null;
      }

      if (this.isRunning && this.schedulerId !== null) {
        return this;
      }

      const now = context.currentTime;
      this.isRunning = true;
      this.tempo = this.calculateTempo(this.waveNumber);
      this.nextStepTime = now + 0.05;
      this.musicOutput.gain.cancelScheduledValues(now);
      this.musicOutput.gain.setValueAtTime(Math.max(0.0001, this.musicOutput.gain.value), now);
      this.musicOutput.gain.linearRampToValueAtTime(SYNTHWAVE_MUSIC_LEVEL, now + 0.35);

      if (this.pendingWaveSweep) {
        this.triggerWaveTransitionSweep();
      }

      this.scheduleAhead();
      this.schedulerId = globalThis.setInterval(() => {
        this.scheduleAhead();
      }, SYNTHWAVE_SCHEDULER_INTERVAL_MS);

      return this;
    }, null);
  }

  stop() {
    return this.safe("stop", () => {
      if (this.schedulerId !== null) {
        globalThis.clearInterval(this.schedulerId);
        this.schedulerId = null;
      }

      this.isRunning = false;

      const context = this.context;
      if (context && this.musicOutput) {
        const now = context.currentTime;
        this.musicOutput.gain.cancelScheduledValues(now);
        this.musicOutput.gain.setValueAtTime(Math.max(0.0001, this.musicOutput.gain.value), now);
        this.musicOutput.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        this.stopAllSources(now + 0.2);
      } else {
        this.stopAllSources();
      }

      this.nextStepTime = 0;
      this.stepIndex = 0;
      return null;
    });
  }

  setWave(waveNumber) {
    return this.safe("setWave", () => {
      const normalizedWave = Math.max(1, Math.floor(waveNumber || 1));
      const previousWave = this.waveNumber;
      this.waveNumber = normalizedWave;
      this.tempo = this.calculateTempo(normalizedWave);

      if (previousWave !== normalizedWave && previousWave > 0) {
        if (this.isRunning) {
          this.triggerWaveTransitionSweep();
        } else {
          this.pendingWaveSweep = true;
        }
      }

      return this.waveNumber;
    }, this.waveNumber);
  }

  setTimeScale(scale) {
    return this.safe("setTimeScale", () => {
      const normalizedScale = Number.isFinite(scale) ? clamp(scale, 0.1, 1) : 1;
      const nextPitchMultiplier = this.getPitchMultiplierForScale(normalizedScale);
      this.timeScale = normalizedScale;

      if (nextPitchMultiplier !== this.pitchMultiplier) {
        this.pitchMultiplier = nextPitchMultiplier;
        this.applyPitchShiftToActiveSources();
      }

      return this.timeScale;
    }, this.timeScale);
  }

  scheduleAhead() {
    return this.safe("scheduleAhead", () => {
      const context = this.context;
      if (!this.isRunning || !context || context.state !== "running") {
        return;
      }

      const now = context.currentTime;
      if (!Number.isFinite(this.nextStepTime) || this.nextStepTime < now - 1) {
        this.nextStepTime = now + 0.05;
      }

      while (this.nextStepTime < now + SYNTHWAVE_LOOKAHEAD_SECONDS) {
        this.scheduleStep(this.stepIndex, this.nextStepTime);
        this.stepIndex += 1;
        this.nextStepTime += this.getSixteenthDuration();
      }
    });
  }

  scheduleStep(stepIndex, time) {
    return this.safe("scheduleStep", () => {
      const sixteenthStep = stepIndex % 16;
      if (sixteenthStep % 4 === 0) {
        this.scheduleKick(time);
      }

      if (sixteenthStep % 2 === 0) {
        this.scheduleHiHat(time);
      }

      this.scheduleArp(stepIndex, time);

      if (sixteenthStep === 0) {
        this.scheduleBass(Math.floor(stepIndex / 16), time);
      }
    });
  }

  scheduleKick(time) {
    return this.safe("scheduleKick", () => {
      const context = this.context;
      if (!context || !this.kickBus) {
        return null;
      }

      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(55 * this.pitchMultiplier, time);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, 30 * this.pitchMultiplier), time + 0.1);
      setPercussiveEnvelope(gain.gain, time, 0.55, time + 0.1 - time, 0.004);

      oscillator.connect(gain);
      gain.connect(this.kickBus);
      oscillator.start(time);
      oscillator.stop(time + 0.12);

      this.registerSource(oscillator, {
        cleanupNodes: [gain],
        startsAt: time,
        endsAt: time + 0.12,
        baseFrequency: 55,
        rampToFrequency: 30,
        rampDuration: 0.1,
      });

      return oscillator;
    }, null);
  }

  scheduleBass(barIndex, time) {
    return this.safe("scheduleBass", () => {
      const context = this.context;
      if (!context || !this.bassInput) {
        return null;
      }

      const frequency = SYNTHWAVE_BASS_PATTERN[barIndex % SYNTHWAVE_BASS_PATTERN.length];
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const noteDuration = (60 / this.tempo) * 4;
      const sustainUntil = time + Math.max(0.06, noteDuration - 0.12);
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(frequency * this.pitchMultiplier, time);
      setSustainEnvelope(gain.gain, time, 0.28, 0.02, sustainUntil, time + noteDuration);

      oscillator.connect(gain);
      gain.connect(this.bassInput);
      oscillator.start(time);
      oscillator.stop(time + noteDuration + 0.05);

      this.registerSource(oscillator, {
        cleanupNodes: [gain],
        startsAt: time,
        endsAt: time + noteDuration + 0.05,
        baseFrequency: frequency,
      });

      return oscillator;
    }, null);
  }

  scheduleArp(stepIndex, time) {
    return this.safe("scheduleArp", () => {
      const context = this.context;
      if (!context || !this.arpFilter) {
        return;
      }

      const baseFrequency = SYNTHWAVE_ARP_PATTERN[stepIndex % SYNTHWAVE_ARP_PATTERN.length];
      const layerCount = this.getArpLayerCount();

      for (let layerIndex = 0; layerIndex < layerCount; layerIndex += 1) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const octaveMultiplier = 2 ** layerIndex;
        const frequency = baseFrequency * octaveMultiplier;
        const peak = 0.16 / (1 + layerIndex * 0.35);

        oscillator.type = "square";
        oscillator.frequency.setValueAtTime(frequency * this.pitchMultiplier, time);
        setPercussiveEnvelope(gain.gain, time, peak, 0.05, 0.003);

        oscillator.connect(gain);
        gain.connect(this.arpFilter);
        oscillator.start(time);
        oscillator.stop(time + 0.08);

        this.registerSource(oscillator, {
          cleanupNodes: [gain],
          startsAt: time,
          endsAt: time + 0.08,
          baseFrequency: frequency,
        });
      }
    });
  }

  scheduleHiHat(time) {
    return this.safe("scheduleHiHat", () => {
      const context = this.context;
      const buffer = this.manager.getNoiseBuffer();
      if (!context || !buffer || !this.hatBus) {
        return null;
      }

      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();

      source.buffer = buffer;
      filter.type = "highpass";
      filter.frequency.setValueAtTime(8000, time);
      filter.Q.value = 0.7;
      setPercussiveEnvelope(gain.gain, time, 0.24, 0.03, 0.001);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.hatBus);
      source.start(time);
      source.stop(time + 0.04);

      this.registerSource(source, {
        cleanupNodes: [filter, gain],
        startsAt: time,
        endsAt: time + 0.04,
      });

      return source;
    }, null);
  }

  destroy() {
    return this.safe("destroy", () => {
      this.stop();

      for (const voice of [...this.activeSources]) {
        this.cleanupSource(voice);
      }

      for (const node of [
        this.kickBus,
        this.bassInput,
        this.bassFilterA,
        this.bassFilterB,
        this.bassBus,
        this.arpFilter,
        this.arpDryGain,
        this.arpDelay,
        this.arpDelayFeedback,
        this.arpWetGain,
        this.arpBus,
        this.hatBus,
        this.musicOutput,
      ]) {
        disconnectNode(node);
      }

      this.musicOutput = null;
      this.kickBus = null;
      this.bassInput = null;
      this.bassFilterA = null;
      this.bassFilterB = null;
      this.bassBus = null;
      this.arpFilter = null;
      this.arpDryGain = null;
      this.arpDelay = null;
      this.arpDelayFeedback = null;
      this.arpWetGain = null;
      this.arpBus = null;
      this.hatBus = null;
    });
  }
}

export class AudioManager {
  constructor(options = {}) {
    this.masterVolume = clamp(options.volume ?? 0.45, 0, 1);
    this.muted = Boolean(options.muted);
    this.context = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.thrustNodes = null;
    this.musicEngine = null;
    this.currentWave = 1;
    this.timeScale = 1;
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

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("keydown", this.boundMuteKey);
    }
  }

  get isMuted() {
    return this.muted;
  }

  runAudioOperation(label, callback, fallback = null) {
    try {
      return callback();
    } catch (error) {
      this.logAudioError(label, error);
      return fallback;
    }
  }

  async resume() {
    try {
      const context = this.ensureContext();
      if (!context) {
        return null;
      }

      if (context.state === "suspended") {
        await context.resume();
      }

      return context;
    } catch (error) {
      this.logAudioError("resume", error);
      return null;
    }
  }

  ensureContext() {
    return this.runAudioOperation("ensureContext", () => {
      if (this.context) {
        if (!this.musicEngine) {
          this.musicEngine = new SynthwaveEngine(this);
          this.musicEngine.setWave(this.currentWave);
          this.musicEngine.setTimeScale(this.timeScale);
        }
        return this.context;
      }

      const globalWindow = typeof window !== "undefined" ? window : null;
      const AudioContextClass = globalWindow?.AudioContext || globalWindow?.webkitAudioContext;
      if (!AudioContextClass) {
        return null;
      }

      this.context = new AudioContextClass();
      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.context.destination);

      this.musicEngine = new SynthwaveEngine(this);
      this.musicEngine.setWave(this.currentWave);
      this.musicEngine.setTimeScale(this.timeScale);

      return this.context;
    }, null);
  }

  setMuted(muted) {
    return this.runAudioOperation("setMuted", () => {
      this.muted = Boolean(muted);

      if (this.masterGain && this.context) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.context.currentTime, 0.03);
      }

      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(
          new CustomEvent("asteroid-miner:mute", {
            detail: { muted: this.muted },
          })
        );
      }

      return this.muted;
    }, this.muted);
  }

  toggleMute() {
    return this.runAudioOperation("toggleMute", () => {
      const muted = this.setMuted(!this.muted);
      if (!muted) {
        this.play("chime", { volume: 0.16 });
        this.startMusic();
      }
      return muted;
    }, this.muted);
  }

  logAudioError(label, error) {
    console.error(`[AudioManager] ${label} failed:`, error);
  }

  startMusic() {
    return this.runAudioOperation("startMusic", () => {
      const context = this.ensureContext();
      if (!context || !this.musicEngine) {
        return null;
      }

      if (context.state === "suspended") {
        void context.resume().then(() => {
          this.runAudioOperation("startMusic.resume", () => this.musicEngine?.start(), null);
        }).catch((error) => {
          this.logAudioError("startMusic.resume", error);
        });
        return null;
      }

      return this.musicEngine.start();
    }, null);
  }

  stopMusic() {
    return this.runAudioOperation("stopMusic", () => this.musicEngine?.stop() ?? null, null);
  }

  setWave(waveNumber) {
    return this.runAudioOperation("setWave", () => {
      this.currentWave = Math.max(1, Math.floor(waveNumber || 1));
      this.ensureContext();
      this.musicEngine?.setWave(this.currentWave);
      return this.currentWave;
    }, this.currentWave);
  }

  setTimeScale(scale) {
    return this.runAudioOperation("setTimeScale", () => {
      this.timeScale = Number.isFinite(scale) ? clamp(scale, 0.1, 1) : 1;
      this.ensureContext();
      this.musicEngine?.setTimeScale(this.timeScale);
      return this.timeScale;
    }, this.timeScale);
  }

  play(eventName, options = {}) {
    return this.runAudioOperation("play", () => {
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
        case "shipdeath":
          return this.playShipDeath(options);
        default:
          return null;
      }
    }, null);
  }

  update(gameState = {}) {
    return this.runAudioOperation("update", () => {
      if (gameState.gameOver) {
        this.stopThrust();
        this.stopMusic();
        return;
      }

      const wave = Math.max(0, Math.floor(gameState.wave ?? 0));
      if (wave > 0) {
        this.setWave(wave);
        this.setTimeScale(gameState.timeScale ?? 1);
        this.startMusic();
      } else {
        this.setTimeScale(gameState.timeScale ?? 1);
      }

      const ship = gameState.ship;
      const thrusting = Boolean(ship?.thrusting || ship?.isThrusting || ship?.accelerating || ship?.engineOn);
      const speed = Math.hypot(ship?.vx ?? 0, ship?.vy ?? 0);
      const intensity = clamp((ship?.thrust ?? ship?.thrustPower ?? 1) * 0.75 + speed / 600, 0.15, 1);
      this.setThrusting(thrusting, intensity);
    }, undefined);
  }

  setThrusting(active, intensity = 0.7) {
    return this.runAudioOperation("setThrusting", () => {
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
    });
  }

  stopThrust() {
    return this.runAudioOperation("stopThrust", () => {
      if (!this.thrustNodes || !this.context) {
        return;
      }

      const now = this.context.currentTime;
      this.thrustNodes.gain.gain.setTargetAtTime(0.0001, now, 0.08);
    });
  }

  playLaser(options = {}) {
    return this.runAudioOperation("playLaser", () => {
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
    }, null);
  }

  playExplosion(options = {}) {
    return this.runAudioOperation("playExplosion", () => {
      const context = this.context;
      if (!context || this.muted) {
        return null;
      }

      const now = context.currentTime;
      const noise = context.createBufferSource();
      noise.buffer = this.getNoiseBuffer();

      const noiseFilter = context.createBiquadFilter();
      noiseFilter.type = options.noiseFilterType ?? "lowpass";
      noiseFilter.frequency.setValueAtTime(toPositive(options.noiseStartFrequency, 520), now);
      if (Number.isFinite(options.noiseEndFrequency) && options.noiseEndFrequency > 0) {
        noiseFilter.frequency.exponentialRampToValueAtTime(options.noiseEndFrequency, now + toPositive(options.noiseDuration, 0.42));
      }

      const noiseGain = context.createGain();
      const noiseAttack = toPositive(options.noiseAttack, 0.01);
      const noiseDuration = toPositive(options.noiseDuration, 0.42);
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.exponentialRampToValueAtTime((options.volume ?? 0.22) + 0.0001, now + noiseAttack);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + noiseDuration);

      const rumble = context.createOscillator();
      const rumbleGain = context.createGain();
      const rumbleDuration = toPositive(options.rumbleDuration, 0.5);
      rumble.type = options.rumbleType ?? "sine";
      rumble.frequency.setValueAtTime(toPositive(options.rumbleStart, 90), now);
      rumble.frequency.exponentialRampToValueAtTime(toPositive(options.rumbleEnd, 32), now + rumbleDuration);
      rumbleGain.gain.setValueAtTime(0.0001, now);
      rumbleGain.gain.exponentialRampToValueAtTime((options.rumbleVolume ?? 0.16) + 0.0001, now + toPositive(options.rumbleAttack, 0.02));
      rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + rumbleDuration + 0.02);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.masterGain);

      rumble.connect(rumbleGain);
      rumbleGain.connect(this.masterGain);

      noise.start(now);
      noise.stop(now + toPositive(options.noiseStop, noiseDuration + 0.03));
      rumble.start(now);
      rumble.stop(now + rumbleDuration + 0.05);
      return { noise, rumble };
    }, null);
  }

  playDing(options = {}) {
    return this.runAudioOperation("playDing", () => {
      const context = this.context;
      if (!context || this.muted) {
        return null;
      }

      const now = context.currentTime;
      const first = this.playTone({ frequency: 1046, type: "triangle", start: now, duration: 0.16, volume: options.volume ?? 0.08 });
      const second = this.playTone({ frequency: 1568, type: "sine", start: now + 0.045, duration: 0.2, volume: (options.volume ?? 0.08) * 0.8 });
      return [first, second];
    }, null);
  }

  playChime(options = {}) {
    return this.runAudioOperation("playChime", () => {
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
    }, null);
  }

  playShipHit(options = {}) {
    return this.runAudioOperation("playShipHit", () => {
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
    }, null);
  }

  playShipDeath(options = {}) {
    return this.runAudioOperation("playShipDeath", () => {
      const context = this.context;
      if (!context || this.muted) {
        return null;
      }

      const now = context.currentTime;
      const explosion = this.playExplosion({
        volume: options.explosionVolume ?? 0.3,
        noiseDuration: 0.72,
        noiseStop: 0.78,
        noiseStartFrequency: 360,
        noiseEndFrequency: 120,
        rumbleType: "triangle",
        rumbleStart: 74,
        rumbleEnd: 24,
        rumbleDuration: 0.88,
        rumbleVolume: 0.22,
      });

      const tone = context.createOscillator();
      const toneFilter = context.createBiquadFilter();
      const toneGain = context.createGain();
      tone.type = "sawtooth";
      tone.frequency.setValueAtTime(400, now);
      tone.frequency.exponentialRampToValueAtTime(60, now + 0.8);
      toneFilter.type = "lowpass";
      toneFilter.frequency.setValueAtTime(900, now);
      toneFilter.frequency.exponentialRampToValueAtTime(160, now + 0.8);
      toneGain.gain.setValueAtTime(0.0001, now);
      toneGain.gain.exponentialRampToValueAtTime((options.toneVolume ?? 0.14) + 0.0001, now + 0.03);
      toneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
      tone.connect(toneFilter);
      toneFilter.connect(toneGain);
      toneGain.connect(this.masterGain);
      tone.start(now);
      tone.stop(now + 0.84);

      const noiseBurst = context.createBufferSource();
      noiseBurst.buffer = this.getNoiseBuffer();
      const burstFilter = context.createBiquadFilter();
      const burstGain = context.createGain();
      burstFilter.type = "bandpass";
      burstFilter.frequency.setValueAtTime(420, now);
      burstFilter.Q.value = 0.8;
      burstGain.gain.setValueAtTime(0.0001, now);
      burstGain.gain.exponentialRampToValueAtTime((options.burstVolume ?? 0.18) + 0.0001, now + 0.012);
      burstGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      noiseBurst.connect(burstFilter);
      burstFilter.connect(burstGain);
      burstGain.connect(this.masterGain);
      noiseBurst.start(now);
      noiseBurst.stop(now + 0.24);

      return { explosion, tone, noiseBurst };
    }, null);
  }

  playPause(options = {}) {
    return this.runAudioOperation("playPause", () => {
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
    }, null);
  }

  playTone({ frequency, type, start, duration, volume }) {
    return this.runAudioOperation("playTone", () => {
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
    }, null);
  }

  getNoiseBuffer() {
    return this.runAudioOperation("getNoiseBuffer", () => {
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
    }, null);
  }

  destroy() {
    return this.runAudioOperation("destroy", () => {
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("keydown", this.boundMuteKey);
      }

      this.stopMusic();

      if (this.musicEngine) {
        this.musicEngine.destroy();
        this.musicEngine = null;
      }

      if (this.thrustNodes) {
        try {
          this.thrustNodes.oscA.stop();
          this.thrustNodes.oscB.stop();
        } catch (error) {
          this.logAudioError("destroy.stopThrust", error);
        }

        disconnectNode(this.thrustNodes.oscA);
        disconnectNode(this.thrustNodes.oscB);
        disconnectNode(this.thrustNodes.filter);
        disconnectNode(this.thrustNodes.gain);
        this.thrustNodes = null;
      }
    });
  }
}

export default AudioManager;
