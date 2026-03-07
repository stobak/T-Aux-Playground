import { Entity } from "./engine.js";

const SHIP_RADIUS = 18;
const BULLET_RADIUS = 3;
const BULLET_LIFESPAN = 2;
const DEFAULT_BACK_THRUST_MULTIPLIER = 0.6;
const DEFAULT_SPREAD_RADIANS = 0.18;
const INVINCIBILITY_DURATION = 1.5;
const DAMAGE_FLASH_DURATION = 0.2;

export class Bullet extends Entity {
  constructor(x, y, rotation, speed, inheritedVelocity = null) {
    super(x, y, BULLET_RADIUS);

    const sourceVelocity = inheritedVelocity ?? { vx: 0, vy: 0 };

    this.rotation = rotation;
    this.damage = 1;
    this.life = BULLET_LIFESPAN;
    this.friendly = true;
    this.isEnemy = false;
    this._trail = [];
    this.vx = Math.cos(rotation) * speed + sourceVelocity.vx;
    this.vy = Math.sin(rotation) * speed + sourceVelocity.vy;
  }

  update(dt) {
    super.update(dt);
    this.life -= dt;

    if (this.life <= 0) {
      this.active = false;
    }
  }
}

export class Ship extends Entity {
  constructor(x = 0, y = 0, options = {}) {
    super(x, y, options.radius ?? SHIP_RADIUS);

    this.stats = {
      speed: 300,
      rotationSpeed: 4,
      fireRate: 0.25,
      bulletSpeed: 500,
      shieldMax: 100,
      magnetRange: 0,
      multiShot: 1,
      ...(options.stats ?? {}),
    };

    this.rotation = options.rotation ?? -Math.PI / 2;
    this.shield = options.shield ?? this.stats.shieldMax;
    this.fireCooldown = 0;
    this.thrusting = false;
    this.invincibleTimer = 0;
    this.damageFlashTimer = 0;
  }

  get isInvincible() {
    return this.invincibleTimer > 0;
  }

  update(dt, input = null) {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
    this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);

    const controls = this.resolveControls(input);
    const spawnedBullets = [];

    if (controls.left) {
      this.rotation -= this.stats.rotationSpeed * dt;
    }

    if (controls.right) {
      this.rotation += this.stats.rotationSpeed * dt;
    }

    this.thrusting = false;

    if (controls.up) {
      this.applyThrust(this.stats.speed, dt);
      this.thrusting = true;
    }

    if (controls.down) {
      this.applyThrust(-this.stats.speed * DEFAULT_BACK_THRUST_MULTIPLIER, dt);
      this.thrusting = true;
    }

    this.clampVelocity();
    super.update(dt);

    if (!this.thrusting) {
      this.vx *= 0.985;
      this.vy *= 0.985;

      if (Math.hypot(this.vx, this.vy) < 5) {
        this.vx = 0;
        this.vy = 0;
      }
    }

    if (controls.shoot) {
      const bullets = this.shoot();

      for (let index = 0; index < bullets.length; index += 1) {
        spawnedBullets.push(bullets[index]);
      }
    }

    return spawnedBullets;
  }

  applyThrust(amount, dt) {
    this.vx += Math.cos(this.rotation) * amount * dt;
    this.vy += Math.sin(this.rotation) * amount * dt;
  }

  clampVelocity() {
    const speed = Math.hypot(this.vx, this.vy);
    const maxSpeed = this.stats.speed;

    if (speed <= maxSpeed || speed === 0) {
      return;
    }

    const scale = maxSpeed / speed;
    this.vx *= scale;
    this.vy *= scale;
  }

  shoot() {
    if (this.fireCooldown > 0 || !this.active) {
      return [];
    }

    this.fireCooldown = this.stats.fireRate;

    const bulletCount = Math.max(1, Math.floor(this.stats.multiShot ?? 1));
    const spreadStep = bulletCount === 1 ? 0 : DEFAULT_SPREAD_RADIANS / (bulletCount - 1);
    const startOffset = bulletCount === 1 ? 0 : -DEFAULT_SPREAD_RADIANS / 2;
    const bullets = [];

    for (let index = 0; index < bulletCount; index += 1) {
      const angleOffset = startOffset + (spreadStep * index);
      const rotation = this.rotation + angleOffset;
      const spawnDistance = this.radius + BULLET_RADIUS + 4;
      const x = this.x + Math.cos(rotation) * spawnDistance;
      const y = this.y + Math.sin(rotation) * spawnDistance;

      bullets.push(
        new Bullet(x, y, rotation, this.stats.bulletSpeed, {
          vx: this.vx,
          vy: this.vy,
        }),
      );
    }

    return bullets;
  }

  takeDamage(amount = 0) {
    if (!this.active) {
      return this.shield;
    }

    const reduced = amount * (1 - (this.stats.damageReduction ?? 0));
    const appliedDamage = Math.max(0, reduced);

    if (appliedDamage === 0) {
      return this.shield;
    }

    this.shield = Math.max(0, this.shield - appliedDamage);
    this.invincibleTimer = INVINCIBILITY_DURATION;
    this.damageFlashTimer = DAMAGE_FLASH_DURATION;

    if (this.shield <= 0) {
      this.active = false;
    }

    return this.shield;
  }

  reset(position = {}) {
    this.x = position.x ?? this.x;
    this.y = position.y ?? this.y;
    this.vx = 0;
    this.vy = 0;
    this.shield = this.stats.shieldMax;
    this.fireCooldown = 0;
    this.invincibleTimer = 0;
    this.damageFlashTimer = 0;
    this.active = true;
  }

  resolveControls(input) {
    if (!input) {
      return {
        up: false,
        down: false,
        left: false,
        right: false,
        shoot: false,
      };
    }

    if (typeof input.getMovementState === "function") {
      return input.getMovementState();
    }

    return {
      up: Boolean(input.up),
      down: Boolean(input.down),
      left: Boolean(input.left),
      right: Boolean(input.right),
      shoot: Boolean(input.shoot),
    };
  }
}
