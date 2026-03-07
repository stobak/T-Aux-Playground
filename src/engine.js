const DEFAULT_WIDTH = 1024;
const DEFAULT_HEIGHT = 768;
const DEFAULT_FIXED_TIMESTEP = 1 / 60;
const DEFAULT_MAX_FRAME_TIME = 0.25;
const ASTEROID_SCORE_VALUES = Object.freeze({
  small: 25,
  medium: 50,
  large: 100,
});

export class Entity {
  constructor(x = 0, y = 0, radius = 0) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = radius;
    this.active = true;
    this.rotation = 0;
    this.wrap = true;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }
}

export class GameEngine {
  constructor(options = {}) {
    const {
      width = DEFAULT_WIDTH,
      height = DEFAULT_HEIGHT,
      fixedTimeStep = DEFAULT_FIXED_TIMESTEP,
      maxFrameTime = DEFAULT_MAX_FRAME_TIME,
      input = null,
      renderer = null,
      hud = null,
      waveManager = null,
      audioManager = null,
      onEvent = null,
    } = options;

    this.width = width;
    this.height = height;
    this.fixedTimeStep = fixedTimeStep;
    this.maxFrameTime = maxFrameTime;
    this.input = input;
    this.renderer = renderer;
    this.hud = hud;
    this.waveManager = waveManager;
    this.audioManager = audioManager;
    this.onEvent = onEvent;

    this.state = {
      ship: null,
      bullets: [],
      asteroids: [],
      crystals: [],
      particles: [],
      score: 0,
      highScore: 0,
      wave: 1,
      combo: 0,
      comboTimer: 0,
      maxCombo: 0,
      crystalsHeld: 0,
      shield: 0,
      maxShield: 0,
      gameOver: false,
      upgradePhase: false,
      upgrades: [],
      screenWidth: width,
      screenHeight: height,
    };

    this.accumulator = 0;
    this.lastTimestamp = 0;
    this.running = false;
    this.rafId = null;

    this.stepFrame = this.stepFrame.bind(this);
  }

  reportLoopError(scope, error) {
    console.error(`[AsteroidMiner] ${scope} error:`, error);
  }

  runSafely(scope, callback, fallback = undefined) {
    try {
      return callback();
    } catch (error) {
      this.reportLoopError(scope, error);
      return fallback;
    }
  }

  setState(partialState = {}) {
    const restartingGame = this.state.gameOver === true && partialState.gameOver === false;

    this.state = { ...this.state, ...partialState };

    if (restartingGame) {
      this.state.combo = partialState.combo ?? 0;
      this.state.comboTimer = partialState.comboTimer ?? 0;
      this.state.maxCombo = partialState.maxCombo ?? 0;
    }

    if (this.state.ship) {
      this.state.shield = this.state.ship.shield;
      this.state.maxShield = this.state.ship.stats?.shieldMax ?? this.state.maxShield;
    }

    return this.state;
  }

  addEntity(collectionName, entity) {
    if (!Array.isArray(this.state[collectionName])) {
      throw new Error(`Unknown entity collection: ${collectionName}`);
    }

    this.state[collectionName].push(entity);
    return entity;
  }

  start() {
    if (this.running) {
      return;
    }

    this.running = true;
    this.accumulator = 0;
    this.lastTimestamp = this.now();
    this.rafId = this.requestFrame(this.stepFrame);
  }

  stop() {
    if (!this.running) {
      return;
    }

    this.running = false;

    if (this.rafId !== null) {
      this.cancelFrame(this.rafId);
      this.rafId = null;
    }
  }

  step(dt = this.fixedTimeStep) {
    this.runSafely("GameEngine.step", () => {
      this.update(dt);
      this.render(0);
    });
  }

  stepFrame(timestamp) {
    if (!this.running) {
      return;
    }

    this.runSafely("GameEngine.stepFrame", () => {
      const elapsedSeconds = Math.min(
        (timestamp - this.lastTimestamp) / 1000,
        this.maxFrameTime,
      );

      this.lastTimestamp = timestamp;
      this.accumulator += elapsedSeconds;

      while (this.accumulator >= this.fixedTimeStep) {
        this.update(this.fixedTimeStep);
        this.accumulator -= this.fixedTimeStep;
      }

      const alpha = this.accumulator / this.fixedTimeStep;
      this.render(alpha);
    });

    this.rafId = this.requestFrame(this.stepFrame);
  }

  update(dt) {
    this.runSafely("GameEngine.update", () => {
      const { state } = this;
      const { ship } = state;

      if (state.gameOver) {
        return;
      }

      state.screenWidth = this.width;
      state.screenHeight = this.height;
      this.updateComboTimer(dt);

      if (ship?.active) {
        const spawnedBullets = this.runSafely(
          "Ship.update",
          () => ship.update(dt, this.input, state) ?? [],
          [],
        );

        if (spawnedBullets.length > 0) {
          state.bullets.push(...spawnedBullets);
          this.emit("bulletFired", { bullets: spawnedBullets, ship });
        }

        this.wrapEntity(ship);
        state.shield = ship.shield;
        state.maxShield = ship.stats?.shieldMax ?? state.maxShield;
      }

      this.updateCollection(state.bullets, dt);
      this.updateCollection(state.asteroids, dt);
      this.updateCollection(state.crystals, dt);
      this.updateCollection(state.particles, dt);

      this.handleCollisions();
      this.pruneInactiveEntities();

      if (typeof this.waveManager?.check === "function") {
        this.runSafely("WaveManager.check", () => this.waveManager.check(state));
      }

      if (!state.gameOver && ship && ship.active === false) {
        this.setGameOver();
      }
    });
  }

  render(alpha = 0) {
    this.runSafely("GameEngine.render", () => {
      if (typeof this.renderer?.draw === "function") {
        this.runSafely("Renderer.draw", () => this.renderer.draw(this.state, alpha));
      }

      if (typeof this.hud?.update === "function") {
        this.runSafely("Hud.update", () => this.hud.update(this.state, alpha));
      }
    });
  }

  updateCollection(collection, dt) {
    for (const entity of collection) {
      if (!entity?.active) {
        continue;
      }

      this.runSafely(`Entity.update.${entity.constructor?.name ?? "Unknown"}`, () => {
        if (typeof entity.update === "function") {
          entity.update(dt, this.state);
        }

        this.wrapEntity(entity);
      });
    }
  }

  wrapEntity(entity) {
    if (!entity?.active || entity.wrap === false) {
      return;
    }

    const radius = entity.radius ?? 0;

    if (entity.x < -radius) {
      entity.x = this.width + radius;
    } else if (entity.x > this.width + radius) {
      entity.x = -radius;
    }

    if (entity.y < -radius) {
      entity.y = this.height + radius;
    } else if (entity.y > this.height + radius) {
      entity.y = -radius;
    }
  }

  updateComboTimer(dt) {
    if (this.state.comboTimer > 0) {
      this.state.comboTimer = Math.max(0, this.state.comboTimer - dt);
    }

    if (this.state.comboTimer <= 0) {
      this.state.combo = 0;
      this.state.comboTimer = 0;
    }
  }

  setGameOver() {
    this.state.highScore = Math.max(this.state.highScore ?? 0, this.state.score ?? 0);
    this.state.gameOver = true;
  }

  handleCollisions() {
    const { ship, bullets, asteroids, crystals } = this.state;

    for (const bullet of bullets) {
      if (!bullet.active) {
        continue;
      }

      for (const asteroid of asteroids) {
        if (!asteroid.active || !GameEngine.checkCollision(bullet, asteroid)) {
          continue;
        }

        bullet.active = false;
        let destroyed = false;

        if (typeof asteroid.takeDamage === "function") {
          const result = asteroid.takeDamage(bullet.damage ?? 1, bullet);
          if (result?.fragments?.length > 0) {
            asteroids.push(...result.fragments);
          }
          destroyed = Boolean(result?.destroyed);
        } else if (typeof asteroid.health === "number") {
          asteroid.health -= bullet.damage ?? 1;

          if (asteroid.health <= 0) {
            asteroid.active = false;
            destroyed = true;
          }
        }

        if (destroyed) {
          this.state.combo += 1;
          this.state.comboTimer = 2.0;
          this.state.maxCombo = Math.max(this.state.maxCombo ?? 0, this.state.combo);

          const multiplier = Math.min(4, 1 + Math.floor(this.state.combo / 3));
          const scoreValue = ASTEROID_SCORE_VALUES[asteroid.size] ?? 0;
          this.state.score += scoreValue * multiplier;
        }

        this.emit("asteroidHit", { asteroid, bullet });
        break;
      }
    }

    if (!ship?.active) {
      return;
    }

    if (!ship.isInvincible) {
      for (const asteroid of asteroids) {
        if (!asteroid.active || !GameEngine.checkCollision(ship, asteroid)) {
          continue;
        }

        const damage = typeof asteroid.contactDamage === "number"
          ? asteroid.contactDamage
          : (typeof asteroid.damage === "number" ? asteroid.damage : 10);
        ship.takeDamage(damage);
        this.state.shield = ship.shield;

        this.emit("shipHit", { ship, asteroid, damage });

        if (!ship.active) {
          this.emit("shipDeath", { ship, asteroid, damage, x: ship.x, y: ship.y });
          this.setGameOver();
          return;
        }
      }
    }

    for (const crystal of crystals) {
      if (!crystal.active || !GameEngine.checkCollision(ship, crystal)) {
        continue;
      }

      const value = crystal.value ?? crystal.crystalValue ?? 1;

      crystal.active = false;
      this.state.crystalsHeld += value;
      this.state.score += value;

      if (typeof crystal.collect === "function") {
        crystal.collect(ship);
      }

      this.emit("crystalCollected", { ship, crystal, value });
    }
  }

  pruneInactiveEntities() {
    this.state.bullets = this.state.bullets.filter((entity) => entity?.active);
    this.state.asteroids = this.state.asteroids.filter((entity) => entity?.active);
    this.state.crystals = this.state.crystals.filter((entity) => entity?.active);
    this.state.particles = this.state.particles.filter((entity) => entity?.active);
  }

  emit(type, payload = {}) {
    const event = {
      type,
      ...payload,
      state: this.state,
      timestamp: this.now(),
    };

    if (typeof this.audioManager?.play === "function") {
      this.runSafely(`AudioManager.play.${type}`, () => this.audioManager.play(type, event));
    }

    if (typeof this.onEvent === "function") {
      this.runSafely(`GameEngine.onEvent.${type}`, () => this.onEvent(event));
    }

    return event;
  }

  now() {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }

    return Date.now();
  }

  requestFrame(callback) {
    if (typeof requestAnimationFrame === "function") {
      return requestAnimationFrame(callback);
    }

    return setTimeout(() => callback(this.now()), this.fixedTimeStep * 1000);
  }

  cancelFrame(handle) {
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(handle);
      return;
    }

    clearTimeout(handle);
  }

  static checkCollision(a, b) {
    if (!a || !b) {
      return false;
    }

    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const radius = (a.radius ?? 0) + (b.radius ?? 0);

    return (dx * dx) + (dy * dy) <= radius * radius;
  }
}
