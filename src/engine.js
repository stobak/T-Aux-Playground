const DEFAULT_WIDTH = 1024;
const DEFAULT_HEIGHT = 768;
const DEFAULT_FIXED_TIMESTEP = 1 / 60;
const DEFAULT_MAX_FRAME_TIME = 0.25;
const DEFAULT_TIME_SCALE = 1.0;
const DEFAULT_TIME_DISTORTION_SCALE = 0.6;
const DEFAULT_TIME_DISTORTION_DURATION_MS = 300;
const DEFAULT_SCORE_MULTIPLIER = 1.0;
const DEFAULT_BOMBS = 3;
const KILL_CHAIN_TARGET = 5;
const KILL_CHAIN_WINDOW_MS = 500;
const SCORE_MULTIPLIER_STEP = 0.1;
const BOMB_KEY_CODE = "KeyB";
const BOMB_MAX_RADIUS = 1500;
const BOMB_DURATION_MS = 600;
const DEATH_SLOW_MO_DURATION_MS = 1000;
const DEATH_SLOW_MO_END_SCALE = 0.1;
const BULLET_TRAIL_LENGTH = 6;
const ENTITY_CLEANUP_INTERVAL_FRAMES = 60;
const KILL_TIMESTAMP_CAPACITY = 20;
const ASTEROID_SCORE_VALUES = Object.freeze({
  small: 25,
  medium: 50,
  large: 100,
  mine: 75,
  boss: 1000,
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value) {
  return Number.isFinite(value);
}

function toPositiveNumber(value, fallback) {
  return isFiniteNumber(value) && value > 0 ? value : fallback;
}

function lerp(start, end, amount) {
  return start + ((end - start) * amount);
}

function isEditableTarget(target) {
  const tagName = String(target?.tagName ?? "").toUpperCase();
  return (
    tagName === "INPUT"
    || tagName === "TEXTAREA"
    || tagName === "SELECT"
    || target?.isContentEditable === true
  );
}

function getEnemyScoreValue(enemy) {
  if (isFiniteNumber(enemy?.scoreValue)) {
    return Math.max(0, enemy.scoreValue);
  }

  const sizeKey = typeof enemy?.size === "string"
    ? enemy.size.toLowerCase()
    : String(enemy?.entityType ?? "").toLowerCase();

  return ASTEROID_SCORE_VALUES[sizeKey] ?? 0;
}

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
      bombEffects: [],
      score: 0,
      highScore: 0,
      wave: 1,
      combo: 0,
      comboTimer: 0,
      maxCombo: 0,
      crystalsHeld: 0,
      shield: 0,
      maxShield: 0,
      scoreMultiplier: DEFAULT_SCORE_MULTIPLIER,
      geomMultiplier: DEFAULT_SCORE_MULTIPLIER,
      bombs: DEFAULT_BOMBS,
      gridActive: false,
      gameOver: false,
      upgradePhase: false,
      upgrades: [],
      screenWidth: width,
      screenHeight: height,
      timeScale: DEFAULT_TIME_SCALE,
    };

    this.accumulator = 0;
    this.lastTimestamp = 0;
    this.running = false;
    this.rafId = null;
    this.timeScale = DEFAULT_TIME_SCALE;
    this.timeDistortion = null;
    this.deathSlowMo = null;
    this.gameFrozen = false;
    this.killTimestamps = new Float64Array(KILL_TIMESTAMP_CAPACITY);
    this.killTimestampStart = 0;
    this.killTimestampCount = 0;
    this.cleanupFrameCounter = 0;
    this.pendingBomb = false;
    this.actionTarget = this.input?.target ?? globalThis?.window ?? null;
    this.boundActionKeyDown = this.handleActionKeyDown.bind(this);

    this.stepFrame = this.stepFrame.bind(this);
    this.attachActionHandlers();
    this.syncRuntimeState();
  }

  attachActionHandlers() {
    if (!this.actionTarget?.addEventListener) {
      return;
    }

    this.actionTarget.addEventListener("keydown", this.boundActionKeyDown);
  }

  handleActionKeyDown(event) {
    if (!event || event.repeat || isEditableTarget(event.target)) {
      return;
    }

    if (this.state?.paused || this.state?.upgradePhase || this.state?.gameOver) {
      return;
    }

    const code = String(event.code ?? "");
    const key = String(event.key ?? "").toLowerCase();

    if (code !== BOMB_KEY_CODE && key !== "b") {
      return;
    }

    this.pendingBomb = true;

    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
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

    Object.assign(this.state, partialState);

    if (restartingGame) {
      this.state.combo = partialState.combo ?? 0;
      this.state.comboTimer = partialState.comboTimer ?? 0;
      this.state.maxCombo = partialState.maxCombo ?? 0;
      this.state.bombs = partialState.bombs ?? DEFAULT_BOMBS;
      this.state.gridActive = partialState.gridActive ?? false;
      this.state.scoreMultiplier = partialState.scoreMultiplier ?? DEFAULT_SCORE_MULTIPLIER;
      this.state.geomMultiplier = this.state.scoreMultiplier;
      this.state.bombEffects = [];
      this.clearTemporalState();
    }

    if (this.state.ship) {
      this.state.shield = this.state.ship.shield;
      this.state.maxShield = this.state.ship.stats?.shieldMax ?? this.state.maxShield;
    }

    this.syncRuntimeState();
    return this.state;
  }

  syncRuntimeState() {
    this.state.bombs = Math.max(0, Math.floor(this.state.bombs ?? DEFAULT_BOMBS));
    this.state.scoreMultiplier = this.normalizeScoreMultiplier(this.state.scoreMultiplier);
    this.state.geomMultiplier = this.state.scoreMultiplier;
    this.state.gridActive = this.state.gridActive === true;
    this.state.timeScale = this.timeScale;

    if (!Array.isArray(this.state.bombEffects)) {
      this.state.bombEffects = [];
    }

    this.syncLegacyComboState();
  }

  clearTemporalState() {
    this.timeScale = DEFAULT_TIME_SCALE;
    this.timeDistortion = null;
    this.deathSlowMo = null;
    this.gameFrozen = false;
    this.killTimestampStart = 0;
    this.killTimestampCount = 0;
    this.cleanupFrameCounter = 0;
    this.pendingBomb = false;
  }

  normalizeScoreMultiplier(value) {
    if (!isFiniteNumber(value)) {
      return DEFAULT_SCORE_MULTIPLIER;
    }

    return clamp(value, DEFAULT_SCORE_MULTIPLIER, 99.9);
  }

  syncLegacyComboState() {
    const multiplier = this.normalizeScoreMultiplier(this.state.scoreMultiplier);
    const geomCount = Math.max(
      0,
      Math.round((multiplier - DEFAULT_SCORE_MULTIPLIER) / SCORE_MULTIPLIER_STEP),
    );

    this.state.combo = geomCount;
    this.state.comboTimer = geomCount > 0 ? 1 : 0;
    this.state.maxCombo = Math.max(Math.floor(this.state.maxCombo ?? 0), geomCount);
  }

  increaseScoreMultiplier(amount = SCORE_MULTIPLIER_STEP) {
    const bonus = isFiniteNumber(amount) ? Math.max(0, amount) : 0;

    if (bonus <= 0) {
      return this.state.scoreMultiplier;
    }

    this.state.scoreMultiplier = this.normalizeScoreMultiplier(
      (this.state.scoreMultiplier ?? DEFAULT_SCORE_MULTIPLIER) + bonus,
    );
    this.syncRuntimeState();
    return this.state.scoreMultiplier;
  }

  resetScoreMultiplier() {
    this.state.scoreMultiplier = DEFAULT_SCORE_MULTIPLIER;
    this.syncRuntimeState();
    return this.state.scoreMultiplier;
  }

  addScore(baseValue = 0) {
    const normalizedBase = isFiniteNumber(baseValue) ? Math.max(0, baseValue) : 0;

    if (normalizedBase <= 0) {
      return 0;
    }

    const scoreDelta = normalizedBase * this.normalizeScoreMultiplier(this.state.scoreMultiplier);
    this.state.score += scoreDelta;
    return scoreDelta;
  }

  triggerTimeDistortion(scale = DEFAULT_TIME_DISTORTION_SCALE, durationMs = DEFAULT_TIME_DISTORTION_DURATION_MS) {
    if (this.state?.gameOver || this.deathSlowMo || this.gameFrozen) {
      return false;
    }

    const normalizedScale = clamp(toPositiveNumber(scale, DEFAULT_TIME_DISTORTION_SCALE), 0.05, 1);
    const normalizedDuration = toPositiveNumber(durationMs, DEFAULT_TIME_DISTORTION_DURATION_MS);
    const remainingMs = this.timeDistortion?.remainingMs ?? 0;

    this.timeDistortion = {
      scale: Math.min(normalizedScale, this.timeDistortion?.scale ?? normalizedScale),
      remainingMs: Math.max(remainingMs, normalizedDuration),
    };
    this.timeScale = this.timeDistortion.scale;
    this.syncRuntimeState();
    return true;
  }

  updateTemporalState(dt) {
    const elapsedMs = toPositiveNumber(dt, this.fixedTimeStep) * 1000;

    if (this.gameFrozen && this.state.gameOver) {
      this.timeScale = DEATH_SLOW_MO_END_SCALE;
      return this.timeScale;
    }

    if (this.deathSlowMo) {
      this.deathSlowMo.elapsedMs = Math.min(
        this.deathSlowMo.durationMs,
        this.deathSlowMo.elapsedMs + elapsedMs,
      );

      const progress = clamp(
        this.deathSlowMo.elapsedMs / Math.max(1, this.deathSlowMo.durationMs),
        0,
        1,
      );

      this.timeScale = lerp(
        this.deathSlowMo.fromScale,
        this.deathSlowMo.toScale,
        progress,
      );

      if (progress >= 1) {
        this.timeScale = this.deathSlowMo.toScale;
        this.deathSlowMo = null;
        this.gameFrozen = true;
      }

      return this.timeScale;
    }

    if (this.timeDistortion) {
      this.timeDistortion.remainingMs -= elapsedMs;

      if (this.timeDistortion.remainingMs > 0) {
        this.timeScale = this.timeDistortion.scale;
        return this.timeScale;
      }

      this.timeDistortion = null;
    }

    this.timeScale = DEFAULT_TIME_SCALE;
    return this.timeScale;
  }

  registerKill(enemy) {
    const timestamp = this.now();
    if (this.killTimestampCount < KILL_TIMESTAMP_CAPACITY) {
      const insertIndex = (this.killTimestampStart + this.killTimestampCount) % KILL_TIMESTAMP_CAPACITY;
      this.killTimestamps[insertIndex] = timestamp;
      this.killTimestampCount += 1;
    } else {
      this.killTimestamps[this.killTimestampStart] = timestamp;
      this.killTimestampStart = (this.killTimestampStart + 1) % KILL_TIMESTAMP_CAPACITY;
    }

    while (this.killTimestampCount > 0) {
      const oldestTimestamp = this.killTimestamps[this.killTimestampStart];

      if (timestamp - oldestTimestamp <= KILL_CHAIN_WINDOW_MS) {
        break;
      }

      this.killTimestampStart = (this.killTimestampStart + 1) % KILL_TIMESTAMP_CAPACITY;
      this.killTimestampCount -= 1;
    }

    if (enemy?.entityType === "asteroid" && enemy?.size === "large") {
      this.triggerTimeDistortion();
    }

    if (this.killTimestampCount >= KILL_CHAIN_TARGET) {
      this.triggerTimeDistortion();
    }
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
      const frameDt = toPositiveNumber(dt, this.fixedTimeStep);
      const scaledDt = frameDt * this.updateTemporalState(frameDt);
      const shouldPruneInactiveEntities = this.shouldPruneInactiveEntities();
      const { state } = this;
      const { ship } = state;

      state.screenWidth = this.width;
      state.screenHeight = this.height;
      this.syncRuntimeState();

      if (state.gameOver && this.gameFrozen) {
        if (shouldPruneInactiveEntities) {
          this.pruneInactiveEntities();
        }
        return;
      }

      if (!state.gameOver && this.pendingBomb) {
        this.pendingBomb = false;
        this.activateBomb(ship);
      }

      if (ship?.active && !state.gameOver) {
        const spawnedBullets = this.runSafely(
          "Ship.update",
          () => ship.update(scaledDt, this.input, state) ?? [],
          [],
        );

        if (spawnedBullets.length > 0) {
          for (let index = 0; index < spawnedBullets.length; index += 1) {
            state.bullets.push(spawnedBullets[index]);
          }
          this.emit("bulletFired", { bullets: spawnedBullets, ship });
        }

        this.wrapEntity(ship);
        state.shield = ship.shield;
        state.maxShield = ship.stats?.shieldMax ?? state.maxShield;
      }

      this.cacheBulletTrails();
      this.updateCollection(state.bullets, scaledDt);
      this.updateCollection(state.asteroids, scaledDt);
      this.updateCollection(state.crystals, scaledDt);
      // NOTE: particles are updated by ParticleSystem.update() — do NOT double-update here
      this.updateBombEffects(frameDt);
      this.handleCollisions();
      if (shouldPruneInactiveEntities) {
        this.pruneInactiveEntities();
      }

      if (typeof this.waveManager?.check === "function") {
        this.runSafely("WaveManager.check", () => this.waveManager.check(state));
      }

      if (!state.gameOver && ship && ship.active === false) {
        this.setGameOver();
      }

      this.syncRuntimeState();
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

  cacheBulletTrails() {
    if (!Array.isArray(this.state.bullets)) {
      return;
    }

    for (const bullet of this.state.bullets) {
      if (!bullet?.active) {
        continue;
      }

      if (!Array.isArray(bullet._trail)) {
        bullet._trail = [];
      }

      bullet._trail.push({
        x: isFiniteNumber(bullet.x) ? bullet.x : 0,
        y: isFiniteNumber(bullet.y) ? bullet.y : 0,
      });

      while (bullet._trail.length > BULLET_TRAIL_LENGTH) {
        bullet._trail.shift();
      }
    }
  }

  updateCollection(collection, dt) {
    if (!Array.isArray(collection)) {
      return;
    }

    for (const entity of collection) {
      if (!entity?.active) {
        continue;
      }

      this.runSafely(`Entity.update.${entity.constructor?.name ?? "Unknown"}`, () => {
        if (typeof entity.update === "function") {
          const updateResult = entity.update(dt, this.state);

          if (Array.isArray(updateResult?.bullets) && updateResult.bullets.length > 0) {
            for (let index = 0; index < updateResult.bullets.length; index += 1) {
              const bullet = updateResult.bullets[index];

              if (bullet) {
                this.state.bullets.push(bullet);
              }
            }
          }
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

  setGameOver() {
    this.state.highScore = Math.max(this.state.highScore ?? 0, this.state.score ?? 0);

    if (!this.state.gameOver) {
      this.state.gameOver = true;
    }

    this.resetScoreMultiplier();

    if (!this.deathSlowMo && !this.gameFrozen) {
      this.timeDistortion = null;
      this.deathSlowMo = {
        elapsedMs: 0,
        durationMs: DEATH_SLOW_MO_DURATION_MS,
        fromScale: DEFAULT_TIME_SCALE,
        toScale: DEATH_SLOW_MO_END_SCALE,
      };
      this.timeScale = DEFAULT_TIME_SCALE;
      this.syncRuntimeState();
    }
  }

  activateBomb(ship) {
    if (!ship?.active || this.state.gameOver) {
      return false;
    }

    if ((this.state.bombs ?? 0) <= 0) {
      return false;
    }

    this.state.bombs = Math.max(0, this.state.bombs - 1);
    this.state.bombEffects.push({
      x: isFiniteNumber(ship.x) ? ship.x : this.width * 0.5,
      y: isFiniteNumber(ship.y) ? ship.y : this.height * 0.5,
      radius: 0,
      maxRadius: BOMB_MAX_RADIUS,
      durationMs: BOMB_DURATION_MS,
      elapsedMs: 0,
      active: true,
      hitTargets: new Set(),
    });

    this.emit("bombDetonated", {
      x: ship.x,
      y: ship.y,
      position: { x: ship.x, y: ship.y },
      bombsRemaining: this.state.bombs,
    });

    return true;
  }

  updateBombEffects(dt) {
    if (!Array.isArray(this.state.bombEffects) || this.state.bombEffects.length === 0) {
      return;
    }

    const elapsedMs = toPositiveNumber(dt, this.fixedTimeStep) * 1000;
    const activeEffects = [];

    for (const effect of this.state.bombEffects) {
      if (!effect?.active) {
        continue;
      }

      effect.elapsedMs = Math.min(effect.durationMs, (effect.elapsedMs ?? 0) + elapsedMs);
      const progress = clamp(effect.elapsedMs / Math.max(1, effect.durationMs ?? BOMB_DURATION_MS), 0, 1);
      effect.radius = (effect.maxRadius ?? BOMB_MAX_RADIUS) * progress;
      this.applyBombEffect(effect);

      if (progress < 1) {
        activeEffects.push(effect);
      }
    }

    this.state.bombEffects = activeEffects;
  }

  applyBombEffect(effect) {
    if (!effect || !Array.isArray(this.state.asteroids)) {
      return;
    }

    for (const enemy of this.state.asteroids) {
      if (!enemy?.active || enemy.entityType === "boss") {
        continue;
      }

      if (effect.hitTargets?.has(enemy)) {
        continue;
      }

      const dx = (enemy.x ?? 0) - (effect.x ?? 0);
      const dy = (enemy.y ?? 0) - (effect.y ?? 0);
      const blastRadius = Math.max(0, effect.radius ?? 0) + Math.max(0, enemy.radius ?? 0);

      if ((dx * dx) + (dy * dy) > blastRadius * blastRadius) {
        continue;
      }

      effect.hitTargets?.add(enemy);
      this.destroyEnemy(enemy, {
        cause: "bomb",
        skipFragments: true,
        bomb: effect,
      });
    }
  }

  damageEnemy(enemy, amount = 1, source = null) {
    if (!enemy?.active) {
      return {
        destroyed: false,
        asteroid: enemy,
        fragments: [],
        crystalValue: 0,
        scoreValue: 0,
      };
    }

    if (typeof enemy.takeDamage === "function") {
      return enemy.takeDamage(amount, source);
    }

    if (typeof enemy.health === "number") {
      enemy.health -= amount;

      if (enemy.health <= 0) {
        enemy.active = false;
        return {
          destroyed: true,
          asteroid: enemy,
          fragments: [],
          crystalValue: enemy.crystalValue ?? 0,
          scoreValue: getEnemyScoreValue(enemy),
        };
      }
    }

    return {
      destroyed: false,
      asteroid: enemy,
      fragments: [],
      crystalValue: 0,
      scoreValue: 0,
    };
  }

  destroyEnemy(enemy, options = {}) {
    if (!enemy?.active) {
      return null;
    }

    if (typeof enemy.destroy === "function") {
      return this.finalizeEnemyDestruction(enemy.destroy({
        skipFragments: options.skipFragments === true,
        causedBy: options.cause,
      }), {
        ...options,
        enemy,
      });
    }

    enemy.active = false;
    return this.finalizeEnemyDestruction({
      destroyed: true,
      asteroid: enemy,
      fragments: [],
      crystalValue: enemy.crystalValue ?? 0,
      scoreValue: getEnemyScoreValue(enemy),
    }, {
      ...options,
      enemy,
    });
  }

  finalizeEnemyDestruction(result, options = {}) {
    if (!result?.destroyed) {
      return result;
    }

    const enemy = options.enemy ?? result.asteroid ?? null;
    const fragments = Array.isArray(result.fragments) ? result.fragments : [];

    if (fragments.length > 0) {
      let writeIndex = 0;

      for (let readIndex = 0; readIndex < fragments.length; readIndex += 1) {
        const fragment = fragments[readIndex];

        if (!fragment) {
          continue;
        }

        fragments[writeIndex] = fragment;
        writeIndex += 1;
      }

      fragments.length = writeIndex;
    }

    if (fragments.length > 0 && Array.isArray(this.state.asteroids)) {
      for (let index = 0; index < fragments.length; index += 1) {
        this.state.asteroids.push(fragments[index]);
      }
    }

    const scoreValue = isFiniteNumber(result.scoreValue)
      ? Math.max(0, result.scoreValue)
      : getEnemyScoreValue(enemy);
    const scoreGained = options.awardScore === false ? 0 : this.addScore(scoreValue);

    if (options.recordKill !== false) {
      this.registerKill(enemy);
    }

    if (options.emitDestroyedEvent !== false) {
      this.emit("asteroidHit", {
        asteroid: enemy,
        bullet: options.source ?? null,
        bomb: options.bomb
          ? { x: options.bomb.x, y: options.bomb.y, radius: options.bomb.radius }
          : undefined,
        destroyed: true,
        scoreValue,
        scoreGained,
        x: enemy?.x ?? 0,
        y: enemy?.y ?? 0,
      });
    }

    return {
      ...result,
      asteroid: enemy,
      fragments,
      scoreValue,
      scoreGained,
    };
  }

  applyShipDamage(amount = 0, payload = {}) {
    const ship = this.state.ship;

    if (!ship?.active) {
      return true;
    }

    const previousShield = ship.shield ?? 0;
    ship.takeDamage(amount);
    this.state.shield = ship.shield;
    this.state.maxShield = ship.stats?.shieldMax ?? this.state.maxShield;

    const appliedDamage = Math.max(0, previousShield - (ship.shield ?? previousShield));
    if (appliedDamage <= 0) {
      return false;
    }

    this.resetScoreMultiplier();
    this.emit("shipHit", {
      ship,
      damage: appliedDamage,
      ...payload,
    });

    if (!ship.active) {
      this.emit("shipDeath", {
        ship,
        damage: appliedDamage,
        x: ship.x,
        y: ship.y,
        ...payload,
      });
      this.setGameOver();
      return true;
    }

    return false;
  }

  handleCollisions() {
    const { ship, bullets, asteroids, crystals } = this.state;

    for (const bullet of bullets) {
      if (!bullet?.active || bullet.isEnemy === true || bullet.friendly === false) {
        continue;
      }

      for (const asteroid of asteroids) {
        if (!asteroid?.active || !GameEngine.checkCollision(bullet, asteroid)) {
          continue;
        }

        bullet.active = false;
        const result = this.damageEnemy(asteroid, bullet.damage ?? 1, bullet);

        if (result?.destroyed) {
          this.finalizeEnemyDestruction(result, {
            enemy: asteroid,
            source: bullet,
            cause: "bullet",
          });
        } else {
          this.emit("asteroidHit", {
            asteroid,
            bullet,
            destroyed: false,
            x: bullet.x ?? asteroid.x ?? 0,
            y: bullet.y ?? asteroid.y ?? 0,
          });
        }

        break;
      }
    }

    if (!ship?.active) {
      return;
    }

    if (!ship.isInvincible) {
      for (const bullet of bullets) {
        if (!bullet?.active || bullet.isEnemy !== true) {
          continue;
        }

        if (!GameEngine.checkCollision(ship, bullet)) {
          continue;
        }

        bullet.active = false;

        if (this.applyShipDamage(bullet.damage ?? 10, { bullet })) {
          return;
        }

        break;
      }
    }

    if (ship.active && !ship.isInvincible) {
      for (const asteroid of asteroids) {
        if (!asteroid?.active || !GameEngine.checkCollision(ship, asteroid)) {
          continue;
        }

        const damage = typeof asteroid.contactDamage === "number"
          ? asteroid.contactDamage
          : (typeof asteroid.damage === "number" ? asteroid.damage : 10);

        const shipDestroyed = this.applyShipDamage(damage, { asteroid });

        if (asteroid.entityType === "mine") {
          this.destroyEnemy(asteroid, {
            cause: "mine-contact",
            skipFragments: true,
            awardScore: false,
            recordKill: false,
            emitDestroyedEvent: false,
          });
        }

        if (shipDestroyed) {
          return;
        }

        break;
      }
    }

    if (!ship.active) {
      return;
    }

    for (const crystal of crystals) {
      if (!crystal?.active || !GameEngine.checkCollision(ship, crystal)) {
        continue;
      }

      const collectedValue = typeof crystal.collect === "function"
        ? crystal.collect(ship)
        : (crystal.value ?? crystal.crystalValue ?? 1);
      const value = isFiniteNumber(collectedValue)
        ? Math.max(0, collectedValue)
        : Math.max(0, crystal.value ?? crystal.crystalValue ?? 1);
      const multiplierBonus = isFiniteNumber(crystal.multiplierValue)
        ? Math.max(0, crystal.multiplierValue)
        : 0;

      crystal.active = false;
      this.state.crystalsHeld += value;

      if (multiplierBonus > 0) {
        this.increaseScoreMultiplier(multiplierBonus);
      }

      const scoreGained = this.addScore(value);

      this.emit("crystalCollected", {
        ship,
        crystal,
        value,
        multiplierBonus,
        scoreGained,
        multiplier: this.state.scoreMultiplier,
      });
    }
  }

  pruneInactiveEntities() {
    this.compactCollectionInPlace(this.state.bullets, (entity) => !entity?.active);
    this.compactCollectionInPlace(this.state.asteroids, (entity) => !entity?.active);
    this.compactCollectionInPlace(this.state.crystals, (entity) => !entity?.active);
    // NOTE: particles use a fixed-size pool managed by ParticleSystem — do NOT compact
    this.compactCollectionInPlace(this.state.bombEffects, (effect) => effect?.active === false);
  }

  shouldPruneInactiveEntities() {
    this.cleanupFrameCounter += 1;

    if (this.cleanupFrameCounter < ENTITY_CLEANUP_INTERVAL_FRAMES) {
      return false;
    }

    this.cleanupFrameCounter = 0;
    return true;
  }

  compactCollectionInPlace(collection, shouldRemove) {
    if (!Array.isArray(collection) || collection.length === 0) {
      return;
    }

    let index = 0;

    while (index < collection.length) {
      if (!shouldRemove(collection[index])) {
        index += 1;
        continue;
      }

      const lastIndex = collection.length - 1;
      collection[index] = collection[lastIndex];
      collection.pop();
    }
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
