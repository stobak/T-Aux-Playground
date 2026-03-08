import { Entity } from "./engine.js";

const FULL_TURN = Math.PI * 2;
const DEFAULT_MINE_RADIUS = 15;
const DEFAULT_MINE_DAMAGE = 30;
const DEFAULT_MINE_SCORE = 75;
const DEFAULT_BOSS_RADIUS = 80;
const DEFAULT_BOSS_HEALTH = 10;
const DEFAULT_BOSS_SCORE = 1000;
const DEFAULT_BOSS_FIRE_INTERVAL = 2;
const DEFAULT_BOSS_BULLET_SPEED = 220;
const DEFAULT_BOSS_BULLET_DAMAGE = 12;
const DEFAULT_BOSS_BULLET_LIFETIME = 4;
const ASTEROID_SCORE_VALUES = Object.freeze({
  large: 100,
  medium: 50,
  small: 25,
});

export const ASTEROID_SIZES = Object.freeze({
  LARGE: "large",
  MEDIUM: "medium",
  SMALL: "small",
});

export const ASTEROID_CONFIG = Object.freeze({
  large: Object.freeze({
    radius: 40,
    health: 3,
    crystalValue: 3,
    fragmentSize: "medium",
    fragmentCount: 2,
    speedMin: 18,
    speedMax: 34,
    vertexMin: 10,
    vertexMax: 14,
  }),
  medium: Object.freeze({
    radius: 25,
    health: 2,
    crystalValue: 2,
    fragmentSize: "small",
    fragmentCount: 2,
    speedMin: 30,
    speedMax: 52,
    vertexMin: 8,
    vertexMax: 11,
  }),
  small: Object.freeze({
    radius: 12,
    health: 1,
    crystalValue: 1,
    fragmentSize: null,
    fragmentCount: 0,
    speedMin: 45,
    speedMax: 75,
    vertexMin: 7,
    vertexMax: 9,
  }),
});

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function randomInt(min, max) {
  return Math.floor(randomRange(min, max + 1));
}

function createVelocity(config) {
  const angle = randomRange(0, FULL_TURN);
  const speed = randomRange(config.speedMin, config.speedMax);

  return {
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
  };
}

function createSpin(min, max) {
  const spin = randomRange(min, max);

  if (Math.abs(spin) >= 0.08) {
    return spin;
  }

  return spin < 0 ? -0.08 : 0.08;
}

function createVertices(radius, count) {
  const vertices = [];
  const step = FULL_TURN / count;

  for (let index = 0; index < count; index += 1) {
    const angle = index * step + randomRange(-step * 0.22, step * 0.22);
    const distance = radius * randomRange(0.72, 1.14);

    vertices.push({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
    });
  }

  return vertices;
}

function createRegularVertices(radius, count) {
  const vertices = [];

  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * FULL_TURN;
    vertices.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    });
  }

  return vertices;
}

function createDestroyResult(entity, options = {}) {
  return {
    destroyed: true,
    asteroid: entity,
    fragments: options.fragments ?? [],
    crystalValue: options.crystalValue ?? entity?.crystalValue ?? 0,
    scoreValue: options.scoreValue ?? entity?.scoreValue ?? 0,
  };
}

export class HostileBullet extends Entity {
  constructor(x, y, rotation, speed, options = {}) {
    super(x, y, options.radius ?? 5);

    const inheritedVx = options.vx ?? 0;
    const inheritedVy = options.vy ?? 0;

    this.rotation = rotation;
    this.damage = options.damage ?? DEFAULT_BOSS_BULLET_DAMAGE;
    this.life = options.life ?? DEFAULT_BOSS_BULLET_LIFETIME;
    this.wrap = options.wrap ?? false;
    this.friendly = false;
    this.isEnemy = true;
    this.owner = options.owner ?? "boss";
    this.color = options.color ?? "#FFFFFF";
    this._trail = [];
    this.vx = Math.cos(rotation) * speed + inheritedVx;
    this.vy = Math.sin(rotation) * speed + inheritedVy;
  }

  update(dt) {
    super.update(dt);
    this.life -= dt;

    if (this.life <= 0) {
      this.active = false;
    }
  }
}

export class Asteroid extends Entity {
  constructor(x, y, size = ASTEROID_SIZES.LARGE, options = {}) {
    const config = ASTEROID_CONFIG[size] ?? ASTEROID_CONFIG.large;
    const health = options.health ?? config.health;
    const speedMultiplier = options.speedMultiplier ?? 1;

    super(x, y, config.radius);

    const velocity = createVelocity(config);

    this.entityType = "asteroid";
    this.size = size in ASTEROID_CONFIG ? size : ASTEROID_SIZES.LARGE;
    this.health = health;
    this.maxHealth = health;
    this.scoreValue = options.scoreValue ?? ASTEROID_SCORE_VALUES[this.size] ?? 0;
    this.crystalValue = options.crystalValue ?? config.crystalValue;
    this.rotation = options.rotation ?? randomRange(0, FULL_TURN);
    this.rotationSpeed = options.rotationSpeed ?? createSpin(-0.35, 0.35);
    this.vertices = options.vertices ?? createVertices(
      this.radius,
      options.vertexCount ?? randomInt(config.vertexMin, config.vertexMax),
    );
    this.vx = (options.vx ?? velocity.vx) * speedMultiplier;
    this.vy = (options.vy ?? velocity.vy) * speedMultiplier;

    // 3D tumble rotation (visual only)
    this.meshVariant = options.meshVariant ?? Math.floor(Math.random() * 5);
    this.tumbleX = options.tumbleX ?? randomRange(0, FULL_TURN);
    this.tumbleY = options.tumbleY ?? randomRange(0, FULL_TURN);
    this.tumbleZ = this.rotation;
    const tumbleScale = size === "large" ? 0.6 : size === "small" ? 1.5 : 1.0;
    this.tumbleSpeedX = options.tumbleSpeedX ?? createSpin(-0.5, 0.5) * tumbleScale;
    this.tumbleSpeedY = options.tumbleSpeedY ?? createSpin(-0.7, 0.7) * tumbleScale;
    this.tumbleSpeedZ = this.rotationSpeed;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.rotationSpeed * dt;
    this.tumbleX += this.tumbleSpeedX * dt;
    this.tumbleY += this.tumbleSpeedY * dt;
    this.tumbleZ += this.tumbleSpeedZ * dt;
  }

  hit(amount = 1) {
    return this.takeDamage(amount);
  }

  damage(amount = 1) {
    return this.takeDamage(amount);
  }

  takeDamage(amount = 1) {
    if (!this.active) {
      return createDestroyResult(this, {
        crystalValue: 0,
        scoreValue: 0,
      });
    }

    this.health = Math.max(0, this.health - amount);

    if (this.health > 0) {
      return {
        destroyed: false,
        asteroid: this,
        fragments: [],
        crystalValue: 0,
        scoreValue: 0,
      };
    }

    return this.destroy();
  }

  destroy(options = {}) {
    if (!this.active) {
      return createDestroyResult(this, {
        crystalValue: 0,
        scoreValue: 0,
      });
    }

    this.active = false;

    return createDestroyResult(this, {
      fragments: options.skipFragments === true ? [] : this.split(),
      crystalValue: this.crystalValue,
      scoreValue: this.scoreValue,
    });
  }

  split() {
    const config = ASTEROID_CONFIG[this.size];

    if (!config.fragmentSize || config.fragmentCount <= 0) {
      return [];
    }

    const fragments = [];
    const baseAngle = Math.atan2(this.vy, this.vx) || randomRange(0, FULL_TURN);
    const angleStep = FULL_TURN / config.fragmentCount;

    for (let index = 0; index < config.fragmentCount; index += 1) {
      const angle = baseAngle + angleStep * index + randomRange(-0.28, 0.28);
      const speed = randomRange(35, 70);
      const offset = this.radius * 0.45;

      fragments.push(new Asteroid(
        this.x + Math.cos(angle) * offset,
        this.y + Math.sin(angle) * offset,
        config.fragmentSize,
        {
          vx: this.vx * 0.4 + Math.cos(angle) * speed,
          vy: this.vy * 0.4 + Math.sin(angle) * speed,
          rotation: randomRange(0, FULL_TURN),
          rotationSpeed: createSpin(-0.6, 0.6),
        },
      ));
    }

    return fragments;
  }

  getTransformedVertices() {
    const sin = Math.sin(this.rotation);
    const cos = Math.cos(this.rotation);

    return this.vertices.map((vertex) => ({
      x: this.x + vertex.x * cos - vertex.y * sin,
      y: this.y + vertex.x * sin + vertex.y * cos,
    }));
  }
}

export class Mine extends Entity {
  constructor(x, y, options = {}) {
    const radius = options.radius ?? DEFAULT_MINE_RADIUS;
    super(x, y, radius);

    this.entityType = "mine";
    this.size = "mine";
    this.baseRadius = radius;
    this.health = options.health ?? 1;
    this.maxHealth = this.health;
    this.scoreValue = options.scoreValue ?? DEFAULT_MINE_SCORE;
    this.crystalValue = options.crystalValue ?? 1;
    this.contactDamage = options.contactDamage ?? DEFAULT_MINE_DAMAGE;
    this.rotation = options.rotation ?? randomRange(0, FULL_TURN);
    this.rotationSpeed = options.rotationSpeed ?? createSpin(-0.6, 0.6);
    this.pulseFrequency = options.pulseFrequency ?? 2;
    this.pulseTime = options.pulseTime ?? randomRange(0, FULL_TURN);
    this.vertices = createRegularVertices(this.radius, 16);
    this.wrap = options.wrap ?? false;

    // 3D tumble (visual only)
    this.meshVariant = options.meshVariant ?? Math.floor(Math.random() * 5);
    this.tumbleX = options.tumbleX ?? randomRange(0, FULL_TURN);
    this.tumbleY = options.tumbleY ?? randomRange(0, FULL_TURN);
    this.tumbleZ = this.rotation;
    this.tumbleSpeedX = options.tumbleSpeedX ?? createSpin(-0.3, 0.3);
    this.tumbleSpeedY = options.tumbleSpeedY ?? createSpin(-0.3, 0.3);
    this.tumbleSpeedZ = this.rotationSpeed;
  }

  update(dt) {
    this.rotation += this.rotationSpeed * dt;
    this.tumbleX += this.tumbleSpeedX * dt;
    this.tumbleY += this.tumbleSpeedY * dt;
    this.tumbleZ += this.tumbleSpeedZ * dt;
    this.pulseTime += dt;
    this.radius = this.baseRadius * (1 + (Math.sin(this.pulseTime * FULL_TURN * this.pulseFrequency) * 0.12));
    this.vertices = createRegularVertices(this.radius, 16);
  }

  hit(amount = 1) {
    return this.takeDamage(amount);
  }

  damage(amount = 1) {
    return this.takeDamage(amount);
  }

  takeDamage(amount = 1) {
    if (!this.active) {
      return createDestroyResult(this, {
        crystalValue: 0,
        scoreValue: 0,
      });
    }

    this.health = Math.max(0, this.health - amount);

    if (this.health > 0) {
      return {
        destroyed: false,
        asteroid: this,
        fragments: [],
        crystalValue: 0,
        scoreValue: 0,
      };
    }

    return this.destroy();
  }

  destroy() {
    if (!this.active) {
      return createDestroyResult(this, {
        crystalValue: 0,
        scoreValue: 0,
      });
    }

    this.active = false;
    return createDestroyResult(this);
  }
}

export class Boss extends Entity {
  constructor(x, y, options = {}) {
    const radius = options.radius ?? DEFAULT_BOSS_RADIUS;
    super(x, y, radius);

    this.entityType = "boss";
    this.size = "boss";
    this.health = options.health ?? DEFAULT_BOSS_HEALTH;
    this.maxHealth = this.health;
    this.scoreValue = options.scoreValue ?? DEFAULT_BOSS_SCORE;
    this.crystalValue = options.crystalValue ?? 5;
    this.contactDamage = options.contactDamage ?? 20;
    this.rotation = options.rotation ?? randomRange(0, FULL_TURN);
    this.rotationSpeed = options.rotationSpeed ?? createSpin(-0.18, 0.18);
    this.vertices = options.vertices ?? createRegularVertices(this.radius, 8);
    this.vx = options.vx ?? randomRange(-16, 16);
    this.vy = options.vy ?? randomRange(-16, 16);
    this.fireInterval = options.fireInterval ?? DEFAULT_BOSS_FIRE_INTERVAL;
    this.fireCooldown = options.fireCooldown ?? this.fireInterval;
    this.bulletSpeed = options.bulletSpeed ?? DEFAULT_BOSS_BULLET_SPEED;
    this.bulletDamage = options.bulletDamage ?? DEFAULT_BOSS_BULLET_DAMAGE;
    this.bulletLifetime = options.bulletLifetime ?? DEFAULT_BOSS_BULLET_LIFETIME;

    // 3D tumble (visual only — slow, ominous)
    this.meshVariant = options.meshVariant ?? Math.floor(Math.random() * 5);
    this.tumbleX = options.tumbleX ?? randomRange(0, FULL_TURN);
    this.tumbleY = options.tumbleY ?? randomRange(0, FULL_TURN);
    this.tumbleZ = this.rotation;
    this.tumbleSpeedX = options.tumbleSpeedX ?? createSpin(-0.15, 0.15);
    this.tumbleSpeedY = options.tumbleSpeedY ?? createSpin(-0.15, 0.15);
    this.tumbleSpeedZ = this.rotationSpeed;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.rotationSpeed * dt;
    this.tumbleX += this.tumbleSpeedX * dt;
    this.tumbleY += this.tumbleSpeedY * dt;
    this.tumbleZ += this.tumbleSpeedZ * dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (this.fireCooldown > 0 || !this.active) {
      return null;
    }

    this.fireCooldown = this.fireInterval;

    return {
      bullets: this.fireSpread(),
    };
  }

  fireSpread() {
    const bullets = [];
    const bulletCount = 8;
    const angleStep = FULL_TURN / bulletCount;
    const spawnDistance = this.radius + 10;

    for (let index = 0; index < bulletCount; index += 1) {
      const angle = this.rotation + (angleStep * index);
      bullets.push(
        new HostileBullet(
          this.x + Math.cos(angle) * spawnDistance,
          this.y + Math.sin(angle) * spawnDistance,
          angle,
          this.bulletSpeed,
          {
            damage: this.bulletDamage,
            life: this.bulletLifetime,
            vx: this.vx,
            vy: this.vy,
            owner: "boss",
            color: "#FFFFFF",
          },
        ),
      );
    }

    return bullets;
  }

  hit(amount = 1) {
    return this.takeDamage(amount);
  }

  damage(amount = 1) {
    return this.takeDamage(amount);
  }

  takeDamage(amount = 1) {
    if (!this.active) {
      return createDestroyResult(this, {
        crystalValue: 0,
        scoreValue: 0,
      });
    }

    this.health = Math.max(0, this.health - amount);

    if (this.health > 0) {
      return {
        destroyed: false,
        asteroid: this,
        fragments: [],
        crystalValue: 0,
        scoreValue: 0,
      };
    }

    return this.destroy();
  }

  destroy() {
    if (!this.active) {
      return createDestroyResult(this, {
        crystalValue: 0,
        scoreValue: 0,
      });
    }

    this.active = false;
    return createDestroyResult(this);
  }
}
