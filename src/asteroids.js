import { Entity } from './engine.js';

const FULL_TURN = Math.PI * 2;

export const ASTEROID_SIZES = Object.freeze({
  LARGE: 'large',
  MEDIUM: 'medium',
  SMALL: 'small'
});

export const ASTEROID_CONFIG = Object.freeze({
  large: Object.freeze({
    radius: 40,
    health: 3,
    crystalValue: 3,
    fragmentSize: 'medium',
    fragmentCount: 2,
    speedMin: 18,
    speedMax: 34,
    vertexMin: 10,
    vertexMax: 14
  }),
  medium: Object.freeze({
    radius: 25,
    health: 2,
    crystalValue: 2,
    fragmentSize: 'small',
    fragmentCount: 2,
    speedMin: 30,
    speedMax: 52,
    vertexMin: 8,
    vertexMax: 11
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
    vertexMax: 9
  })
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
    vy: Math.sin(angle) * speed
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
      y: Math.sin(angle) * distance
    });
  }

  return vertices;
}

export class Asteroid extends Entity {
  constructor(x, y, size = ASTEROID_SIZES.LARGE, options = {}) {
    const config = ASTEROID_CONFIG[size] ?? ASTEROID_CONFIG.large;
    const health = options.health ?? config.health;
    const speedMultiplier = options.speedMultiplier ?? 1;

    super(x, y, config.radius);

    const velocity = createVelocity(config);

    this.size = size in ASTEROID_CONFIG ? size : ASTEROID_SIZES.LARGE;
    this.health = health;
    this.maxHealth = health;
    this.crystalValue = options.crystalValue ?? config.crystalValue;
    this.rotation = options.rotation ?? randomRange(0, FULL_TURN);
    this.rotationSpeed = options.rotationSpeed ?? createSpin(-0.35, 0.35);
    this.vertices = options.vertices ?? createVertices(
      this.radius,
      options.vertexCount ?? randomInt(config.vertexMin, config.vertexMax)
    );
    this.vx = (options.vx ?? velocity.vx) * speedMultiplier;
    this.vy = (options.vy ?? velocity.vy) * speedMultiplier;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.rotationSpeed * dt;
  }

  hit(amount = 1) {
    return this.takeDamage(amount);
  }

  damage(amount = 1) {
    return this.takeDamage(amount);
  }

  takeDamage(amount = 1) {
    if (!this.active) {
      return {
        destroyed: true,
        asteroid: this,
        fragments: [],
        crystalValue: 0
      };
    }

    this.health = Math.max(0, this.health - amount);

    if (this.health > 0) {
      return {
        destroyed: false,
        asteroid: this,
        fragments: [],
        crystalValue: 0
      };
    }

    return this.destroy();
  }

  destroy() {
    if (!this.active) {
      return {
        destroyed: true,
        asteroid: this,
        fragments: [],
        crystalValue: 0
      };
    }

    this.active = false;

    return {
      destroyed: true,
      asteroid: this,
      fragments: this.split(),
      crystalValue: this.crystalValue
    };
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
          rotationSpeed: createSpin(-0.6, 0.6)
        }
      ));
    }

    return fragments;
  }

  getTransformedVertices() {
    const sin = Math.sin(this.rotation);
    const cos = Math.cos(this.rotation);

    return this.vertices.map((vertex) => ({
      x: this.x + vertex.x * cos - vertex.y * sin,
      y: this.y + vertex.x * sin + vertex.y * cos
    }));
  }
}
