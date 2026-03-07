function shuffle(items) {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const temporary = result[index];

    result[index] = result[swapIndex];
    result[swapIndex] = temporary;
  }

  return result;
}

function ensureStat(stats, key, fallback) {
  const current = stats[key];

  if (typeof current !== 'number' || Number.isNaN(current)) {
    stats[key] = fallback;
  }
}

function createUpgrade(id, name, description, cost, apply) {
  return Object.freeze({
    id,
    name,
    description,
    cost,
    apply
  });
}

export const DEFAULT_UPGRADES = Object.freeze([
  createUpgrade(
    'speed_plus',
    'Thrusters',
    '+40 ship speed and +0.4 turn speed',
    4,
    (stats) => {
      ensureStat(stats, 'speed', 300);
      ensureStat(stats, 'rotationSpeed', 4);
      stats.speed += 40;
      stats.rotationSpeed += 0.4;
    }
  ),
  createUpgrade(
    'fire_rate_plus',
    'Cycler',
    '12% faster firing and +40 bullet speed',
    5,
    (stats) => {
      ensureStat(stats, 'fireRate', 0.25);
      ensureStat(stats, 'bulletSpeed', 500);
      stats.fireRate = Math.max(0.08, Number((stats.fireRate * 0.88).toFixed(3)));
      stats.bulletSpeed += 40;
    }
  ),
  createUpgrade(
    'shield_plus',
    'Shield Bank',
    '+25 max shield and refill current shield if tracked here',
    5,
    (stats) => {
      ensureStat(stats, 'shieldMax', 100);
      stats.shieldMax += 25;

      if (typeof stats.shield === 'number') {
        stats.shield = stats.shieldMax;
      }
    }
  ),
  createUpgrade(
    'hull_plating',
    'Hull Plating',
    '+15% damage reduction up to 60%',
    3,
    (stats) => {
      stats.damageReduction = Math.min(0.6, (stats.damageReduction ?? 0) + 0.15);
    }
  ),
  createUpgrade(
    'multi_shot',
    'Split Barrel',
    '+1 projectile per shot up to 4',
    7,
    (stats) => {
      ensureStat(stats, 'multiShot', 1);
      stats.multiShot = Math.min(4, stats.multiShot + 1);
    }
  ),
  createUpgrade(
    'magnet',
    'Collector Field',
    '+90 crystal magnet range',
    4,
    (stats) => {
      ensureStat(stats, 'magnetRange', 0);
      stats.magnetRange += 90;
    }
  ),
  createUpgrade(
    'bomb_restock',
    'Bomb Restock',
    '+1 bomb',
    5,
    (stats) => {
      ensureStat(stats, 'bombs', 0);
      stats.bombs += 1;
    }
  )
]);

export class UpgradeSystem {
  constructor(upgrades = DEFAULT_UPGRADES) {
    this.upgrades = [...upgrades];
    this.currentOptions = [];
  }

  getAllUpgrades() {
    return [...this.upgrades];
  }

  getUpgrade(id) {
    return this.upgrades.find((upgrade) => upgrade.id === id) ?? null;
  }

  rollOptions(count = 3, excludedIds = []) {
    const blocked = new Set(excludedIds);
    const pool = this.upgrades.filter((upgrade) => !blocked.has(upgrade.id));

    this.currentOptions = shuffle(pool).slice(0, Math.min(count, pool.length));
    return [...this.currentOptions];
  }

  getRandomOptions(count = 3, excludedIds = []) {
    return this.rollOptions(count, excludedIds);
  }

  applyUpgrade(id, stats) {
    const upgrade = this.getUpgrade(id);

    if (!upgrade || !stats) {
      return null;
    }

    upgrade.apply(stats);
    return upgrade;
  }
}
