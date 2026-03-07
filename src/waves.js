import { Asteroid, ASTEROID_SIZES, Boss, Mine } from "./asteroids.js";
import { UpgradeSystem } from "./upgrades.js";

const DEFAULT_WIDTH = 1024;
const DEFAULT_HEIGHT = 768;

function nowInSeconds() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now() / 1000;
  }

  return Date.now() / 1000;
}

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function hasActiveAsteroids(gameState) {
  return Array.isArray(gameState?.asteroids) && gameState.asteroids.some((asteroid) => asteroid?.active);
}

function getMineCountForWave(waveNumber) {
  if (waveNumber < 7 || waveNumber > 9) {
    return 0;
  }

  return Math.max(1, waveNumber - 6);
}

function shouldSpawnBoss(waveNumber) {
  return waveNumber >= 10 && waveNumber % 5 === 0;
}

export class WaveManager {
  constructor(options = {}) {
    this.wave = 0;
    this.intermissionSeconds = options.intermissionSeconds ?? 3;
    this.upgradeSystem = options.upgradeSystem ?? new UpgradeSystem();
    this.intermissionEndsAt = 0;
    this.inIntermission = false;
  }

  check(gameState) {
    if (!gameState || gameState.gameOver) {
      return [];
    }

    if (!Array.isArray(gameState.asteroids)) {
      gameState.asteroids = [];
    }

    if (this.wave === 0 && !hasActiveAsteroids(gameState) && !this.inIntermission) {
      return this.startWave(gameState, 1);
    }

    if (!hasActiveAsteroids(gameState) && !this.inIntermission) {
      this.startIntermission(gameState);
      return [];
    }

    if (
      this.inIntermission
      && gameState.upgradePhase !== true
      && nowInSeconds() >= this.intermissionEndsAt
    ) {
      gameState.upgradePhase = false;
      gameState.upgrades = [];
      return this.startWave(gameState, this.wave + 1);
    }

    return [];
  }

  startIntermission(gameState) {
    this.inIntermission = true;
    this.intermissionEndsAt = nowInSeconds() + this.intermissionSeconds;
    gameState.upgradePhase = true;
    gameState.upgrades = this.upgradeSystem.rollOptions(3);
    gameState.intermissionEndsAt = this.intermissionEndsAt;
  }

  startWave(gameState, waveNumber = this.wave + 1) {
    const asteroids = this.createWaveAsteroids(gameState, waveNumber);

    this.wave = waveNumber;
    this.inIntermission = false;
    this.intermissionEndsAt = 0;
    gameState.wave = waveNumber;
    gameState.gridActive = waveNumber >= 4;
    gameState.upgradePhase = false;
    gameState.upgrades = [];
    gameState.intermissionEndsAt = 0;
    gameState.waveAnnouncement = `Wave ${waveNumber}`;

    gameState.asteroids.push(...asteroids);
    return asteroids;
  }

  createWaveAsteroids(gameState, waveNumber = this.wave + 1) {
    const count = Math.min(16, waveNumber + 2);
    const speedMultiplier = Math.min(2.25, 1 + ((waveNumber - 1) * 0.08));
    const asteroids = [];

    for (let index = 0; index < count; index += 1) {
      const spawn = this.getSpawnPosition(gameState, 40);

      asteroids.push(new Asteroid(
        spawn.x,
        spawn.y,
        ASTEROID_SIZES.LARGE,
        {
          vx: spawn.vx,
          vy: spawn.vy,
          speedMultiplier,
        },
      ));
    }

    const mineCount = getMineCountForWave(waveNumber);
    for (let index = 0; index < mineCount; index += 1) {
      const spawn = this.getSpawnPosition(gameState, 24);
      asteroids.push(new Mine(
        spawn.x,
        spawn.y,
        {
          crystalValue: 1,
        },
      ));
    }

    if (shouldSpawnBoss(waveNumber)) {
      const spawn = this.getSpawnPosition(gameState, 96);
      asteroids.push(new Boss(
        spawn.x,
        spawn.y,
        {
          vx: spawn.vx * 0.35,
          vy: spawn.vy * 0.35,
        },
      ));
    }

    return asteroids;
  }

  getSpawnPosition(gameState, radius) {
    const width = gameState?.screenWidth ?? DEFAULT_WIDTH;
    const height = gameState?.screenHeight ?? DEFAULT_HEIGHT;
    const ship = gameState?.ship ?? null;
    const safeDistance = radius + 180;
    let x = width * 0.5;
    let y = height * 0.5;

    for (let attempt = 0; attempt < 16; attempt += 1) {
      x = randomRange(radius, width - radius);
      y = randomRange(radius, height - radius);

      if (!ship) {
        break;
      }

      const dx = x - ship.x;
      const dy = y - ship.y;

      if (dx * dx + dy * dy >= safeDistance * safeDistance) {
        break;
      }
    }

    const angle = Math.atan2(height * 0.5 - y, width * 0.5 - x) + randomRange(-0.55, 0.55);
    const speed = randomRange(16, 36);

    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
    };
  }

  selectUpgrade(gameState, upgradeId, stats = gameState?.ship?.stats) {
    const upgrade = this.upgradeSystem.applyUpgrade(upgradeId, stats);

    if (upgrade) {
      gameState.upgradePhase = false;
      gameState.upgrades = [];
    }

    return upgrade;
  }

  skipUpgrade(gameState) {
    if (!gameState) {
      return;
    }

    gameState.upgradePhase = false;
    gameState.upgrades = [];
  }
}
