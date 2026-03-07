import { Entity } from "./engine.js";

export const GEOM_RADIUS = 6;
export const CRYSTAL_RADIUS = GEOM_RADIUS;
export const CRYSTAL_LIFETIME = 10;
export const GEOM_MULTIPLIER_BONUS = 0.1;

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

export class Geom extends Entity {
  constructor(x, y, value = 1, options = {}) {
    super(x, y, options.radius ?? GEOM_RADIUS);

    this.resourceType = options.resourceType ?? "geom";
    this.value = Math.max(1, Math.floor(value ?? 1));
    this.multiplierValue = Number.isFinite(options.multiplierValue)
      ? Math.max(0, options.multiplierValue)
      : GEOM_MULTIPLIER_BONUS;
    this.lifetime = options.lifetime ?? CRYSTAL_LIFETIME;
    this.age = 0;
    this.rotation = options.rotation ?? randomRange(0, Math.PI * 2);
    this.rotationSpeed = options.rotationSpeed ?? randomRange(-2.2, 2.2);
    this.vx = options.vx ?? randomRange(-26, 26);
    this.vy = options.vy ?? randomRange(-26, 26);
    this.pulseOffset = options.pulseOffset ?? randomRange(0, Math.PI * 2);
    this.color = options.color ?? "#FFFF00";
    this.shape = options.shape ?? "square";
  }

  update(dt) {
    this.age += dt;

    if (this.age >= this.lifetime) {
      this.active = false;
      return;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.rotationSpeed * dt;
  }

  applyMagnet(ship, dt) {
    const range = ship?.stats?.magnetRange ?? 0;

    if (!range || !ship) {
      return false;
    }

    const dx = ship.x - this.x;
    const dy = ship.y - this.y;
    const distanceSquared = dx * dx + dy * dy;

    if (distanceSquared === 0 || distanceSquared > range * range) {
      return false;
    }

    const distance = Math.sqrt(distanceSquared);
    const pull = 140 + ((1 - distance / range) * 240);

    this.vx += (dx / distance) * pull * dt;
    this.vy += (dy / distance) * pull * dt;

    return true;
  }

  collect() {
    if (!this.active) {
      return 0;
    }

    this.active = false;
    return this.value;
  }

  get remainingLifetime() {
    return Math.max(0, this.lifetime - this.age);
  }
}

export class Crystal extends Geom {
  constructor(x, y, value = 1, options = {}) {
    super(x, y, value, options);
  }
}
