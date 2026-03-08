const TAU = Math.PI * 2;

export const SHAPE_GLOW = 0;
export const SHAPE_STREAK = 1;
export const SHAPE_RING = 2;
export const SHAPE_DIAMOND = 3;
export const SHAPE_CHUNK = 4;
export const SHAPE_SPARK = 5;

const DEFAULT_MAX_PARTICLES = 800;
const GPU_INSTANCE_STRIDE = 12;
const GPU_BUFFER_CAPACITY = 800;

const VOID_NEON_PALETTE = Object.freeze({
  primaryCyan: "#00F0FF",
  accentGold: "#FFD700",
  dangerRed: "#FF3E3E",
  comboMagenta: "#FF00FF",
  bgVoid: "#020408",
  textHigh: "#F0F9FF",
  textLow: "#6B8BA4",
});

const COLOR_ALIASES = new Map(
  Object.entries({
    "#00ffff": VOID_NEON_PALETTE.primaryCyan,
    "#7df9ff": VOID_NEON_PALETTE.textHigh,
    "#ffd700": VOID_NEON_PALETTE.accentGold,
    "#fff0a8": VOID_NEON_PALETTE.textHigh,
    "#ffd166": VOID_NEON_PALETTE.accentGold,
    "#ff944d": VOID_NEON_PALETTE.accentGold,
    "#ff9b54": VOID_NEON_PALETTE.accentGold,
    "#ff9f54": VOID_NEON_PALETTE.accentGold,
    "#ff6633": VOID_NEON_PALETTE.dangerRed,
    "#ff6f3c": VOID_NEON_PALETTE.dangerRed,
    "#ff8f7a": VOID_NEON_PALETTE.dangerRed,
    "#fff3d1": VOID_NEON_PALETTE.textHigh,
    "#fff4c6": VOID_NEON_PALETTE.textHigh,
    "#ffffff": VOID_NEON_PALETTE.textHigh,
    "rgba(255, 213, 168, 0.85)": VOID_NEON_PALETTE.accentGold,
  })
);

const COLOR_RGB_CACHE = new Map();
const DEFAULT_RGB = parseHexColorToRgbFloats(VOID_NEON_PALETTE.textHigh) ?? [1, 1, 1];

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getComboActive(options = {}) {
  return options.comboActive === true || (Number.isFinite(options.combo) && options.combo >= 3);
}

function normalizeColor(color, fallback = VOID_NEON_PALETTE.textHigh) {
  if (typeof color !== "string" || !color.trim()) {
    return fallback;
  }

  const normalized = color.trim();
  return COLOR_ALIASES.get(normalized.toLowerCase()) ?? normalized;
}

function resolveEffectColors(colors, fallbackColors, options = {}) {
  const base = Array.isArray(colors) && colors.length > 0 ? colors : fallbackColors;
  const resolved = base.map((color) => normalizeColor(color)).filter(Boolean);

  if (getComboActive(options) && !resolved.includes(VOID_NEON_PALETTE.comboMagenta)) {
    resolved.push(VOID_NEON_PALETTE.comboMagenta);
  }

  return resolved;
}

function parseHexColorToRgbFloats(color) {
  if (typeof color !== "string") {
    return null;
  }

  const normalized = color.trim();
  if (!normalized.startsWith("#")) {
    return null;
  }

  const hex = normalized.slice(1);
  const expanded = hex.length === 3 ? hex.split("").map((value) => value + value).join("") : hex;
  if (expanded.length !== 6) {
    return null;
  }

  const value = Number.parseInt(expanded, 16);
  if (!Number.isFinite(value)) {
    return null;
  }

  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
  ];
}

function getColorRgbFloats(color) {
  const normalized = normalizeColor(color, VOID_NEON_PALETTE.textHigh);
  const cached = COLOR_RGB_CACHE.get(normalized);
  if (cached) {
    return cached;
  }

  const parsed = parseHexColorToRgbFloats(normalized) ?? DEFAULT_RGB;
  COLOR_RGB_CACHE.set(normalized, parsed);
  return parsed;
}

function normalizeShape(shape) {
  switch (shape) {
    case SHAPE_STREAK:
    case "streak":
      return SHAPE_STREAK;
    case SHAPE_RING:
    case "ring":
      return SHAPE_RING;
    case SHAPE_DIAMOND:
    case "diamond":
      return SHAPE_DIAMOND;
    case SHAPE_CHUNK:
    case "chunk":
      return SHAPE_CHUNK;
    case SHAPE_SPARK:
    case "spark":
      return SHAPE_SPARK;
    case SHAPE_GLOW:
    case "glow":
    default:
      return SHAPE_GLOW;
  }
}

function createParticle(poolIndex) {
  return {
    poolIndex,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rotation: 0,
    spin: 0,
    size: 2,
    grow: 0,
    life: 0,
    maxLife: 0.3,
    drag: 0.98,
    color: VOID_NEON_PALETTE.textHigh,
    glowColor: VOID_NEON_PALETTE.textHigh,
    glow: 10,
    shape: SHAPE_GLOW,
    length: 8,
    lineWidth: 1.4,
    active: false,
    alpha: 1,
    comboAccent: true,
    _rgb: DEFAULT_RGB,
  };
}

function resetParticleDefaults(particle) {
  particle.x = 0;
  particle.y = 0;
  particle.vx = 0;
  particle.vy = 0;
  particle.rotation = 0;
  particle.spin = 0;
  particle.size = 2;
  particle.grow = 0;
  particle.life = 0;
  particle.maxLife = 0.3;
  particle.drag = 0.98;
  particle.color = VOID_NEON_PALETTE.textHigh;
  particle.glowColor = VOID_NEON_PALETTE.textHigh;
  particle.glow = 10;
  particle.shape = SHAPE_GLOW;
  particle.length = 8;
  particle.lineWidth = 1.4;
  particle.active = false;
  particle.alpha = 1;
  particle.comboAccent = true;
  particle._rgb = DEFAULT_RGB;
  return particle;
}

export class ParticleSystem {
  constructor(options = {}) {
    this.width = options.width ?? 1024;
    this.height = options.height ?? 768;
    this.maxParticles = Math.max(1, Math.floor(options.maxParticles ?? DEFAULT_MAX_PARTICLES));
    this.particles = new Array(this.maxParticles);
    this.freeList = new Uint32Array(this.maxParticles);
    this.freeListIndex = this.maxParticles;
    this._gpuBuffer = new Float32Array(GPU_BUFFER_CAPACITY * GPU_INSTANCE_STRIDE);
    this._gpuInstanceData = { buffer: this._gpuBuffer, count: 0 };

    for (let index = 0; index < this.maxParticles; index += 1) {
      this.particles[index] = createParticle(index);
      this.freeList[index] = this.maxParticles - index - 1;
    }
  }

  resize(width = this.width, height = this.height) {
    this.width = width;
    this.height = height;
  }

  clear() {
    try {
      this.freeListIndex = this.maxParticles;

      for (let index = 0; index < this.maxParticles; index += 1) {
        resetParticleDefaults(this.particles[index]);
        this.freeList[index] = this.maxParticles - index - 1;
      }

      this._gpuInstanceData.count = 0;
    } catch (error) {
      this.logParticleError("clear", error);
    }
  }

  sync(gameState) {
    if (gameState) {
      gameState.particles = this.particles;
    }
    return gameState;
  }

  logParticleError(label, error) {
    console.error(`[ParticleSystem] ${label} failed:`, error);
  }

  releaseParticle(index, particle = this.particles[index]) {
    if (!particle || particle.active === false) {
      return particle;
    }

    resetParticleDefaults(particle);

    if (this.freeListIndex < this.maxParticles) {
      this.freeList[this.freeListIndex] = index;
      this.freeListIndex += 1;
    }

    return particle;
  }

  findOldestParticleIndex() {
    let oldestIndex = 0;
    let lowestLife = Infinity;

    for (let index = 0; index < this.maxParticles; index += 1) {
      const particle = this.particles[index];
      if (!particle?.active) {
        return index;
      }

      const life = Number.isFinite(particle.life) ? particle.life : Infinity;
      if (life < lowestLife) {
        lowestLife = life;
        oldestIndex = index;
      }
    }

    return oldestIndex;
  }

  acquireParticle() {
    if (this.maxParticles <= 0) {
      return null;
    }

    let index;
    if (this.freeListIndex > 0) {
      this.freeListIndex -= 1;
      index = this.freeList[this.freeListIndex];
    } else {
      index = this.findOldestParticleIndex();
    }

    const particle = this.particles[index];
    return particle ? resetParticleDefaults(particle) : null;
  }

  update(dt = 1 / 60) {
    const frameDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
    const dragFactor = 60 * frameDt;

    try {
      for (let index = 0; index < this.maxParticles; index += 1) {
        const particle = this.particles[index];
        if (!particle?.active) {
          continue;
        }

        try {
          particle.x = (particle.x ?? 0) + (particle.vx ?? 0) * frameDt;
          particle.y = (particle.y ?? 0) + (particle.vy ?? 0) * frameDt;

          const drag = Math.pow(particle.drag ?? 0.98, dragFactor);
          particle.vx = (particle.vx ?? 0) * drag;
          particle.vy = (particle.vy ?? 0) * drag;

          particle.rotation = (particle.rotation ?? 0) + (particle.spin ?? 0) * frameDt;
          particle.life = (particle.life ?? 0) - frameDt;
          particle.size = Math.max(0.2, (particle.size ?? 1) + (particle.grow ?? 0) * frameDt);

          if (particle.life <= 0) {
            this.releaseParticle(index, particle);
          }
        } catch (error) {
          this.logParticleError("particle update", error);
          this.releaseParticle(index, particle);
        }
      }
    } catch (error) {
      this.logParticleError("update", error);
    }

    return this.particles;
  }

  getInstanceData() {
    const buffer = this._gpuBuffer;
    let activeCount = 0;

    try {
      for (let index = 0; index < this.maxParticles; index += 1) {
        const particle = this.particles[index];
        if (!particle?.active) {
          continue;
        }

        if (activeCount >= GPU_BUFFER_CAPACITY) {
          break;
        }

        const offset = activeCount * GPU_INSTANCE_STRIDE;
        const rgb = particle._rgb ?? DEFAULT_RGB;
        const glowMul = Math.max(1, (particle.glow ?? 10) / 10);

        buffer[offset] = particle.x ?? 0;
        buffer[offset + 1] = particle.y ?? 0;
        buffer[offset + 2] = particle.vx ?? 0;
        buffer[offset + 3] = particle.vy ?? 0;
        buffer[offset + 4] = particle.size ?? 0;
        buffer[offset + 5] = (rgb[0] ?? DEFAULT_RGB[0]) * glowMul;
        buffer[offset + 6] = (rgb[1] ?? DEFAULT_RGB[1]) * glowMul;
        buffer[offset + 7] = (rgb[2] ?? DEFAULT_RGB[2]) * glowMul;
        buffer[offset + 8] = clamp(particle.alpha ?? 1, 0, 1);
        buffer[offset + 9] = Math.max(0, particle.life ?? 0);
        buffer[offset + 10] = Math.max(0.01, particle.maxLife ?? particle.life ?? 0.01);
        buffer[offset + 11] = particle.shape ?? SHAPE_GLOW;
        activeCount += 1;
      }
    } catch (error) {
      this.logParticleError("getInstanceData", error);
    }

    this._gpuInstanceData.count = activeCount;
    return this._gpuInstanceData;
  }

  handleEvent(eventName, payload = {}) {
    switch (eventName) {
      case "asteroidHit":
      case "explosion":
        return this.spawnExplosion(payload.x, payload.y, payload);
      case "crystalCollected":
      case "collection":
        return this.spawnCollection(payload.x, payload.y, payload);
      case "thrust":
        return this.spawnThrust(payload.x, payload.y, payload.angle ?? 0, payload);
      case "shipHit":
        return this.spawnExplosion(payload.x, payload.y, {
          ...payload,
          count: payload.count ?? 45,
          radius: payload.radius ?? 10,
        });
      case "shipDeath":
        return this.spawnShipDeath(payload.x ?? payload.ship?.x ?? 0, payload.y ?? payload.ship?.y ?? 0, payload);
      default:
        return [];
    }
  }

  spawnExplosion(x = 0, y = 0, options = {}) {
    const count = options.count ?? 35;
    const speed = options.speed ?? 380;
    const radius = options.radius ?? 0;
    const drag = options.drag ?? 0.9;
    const baseGlow = options.glow ?? 24;
    const baseSize = options.size ?? 6;
    const colors = resolveEffectColors(
      options.colors,
      [
        VOID_NEON_PALETTE.dangerRed,
        VOID_NEON_PALETTE.accentGold,
        VOID_NEON_PALETTE.textHigh,
        VOID_NEON_PALETTE.primaryCyan,
      ],
      options
    );
    const particles = [];

    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * TAU + randomBetween(-0.22, 0.22);
      const velocity = randomBetween(speed * 0.25, speed);
      const color = colors[index % colors.length];
      const life = randomBetween(0.5, 1.4);
      particles.push(
        this.addParticle({
          x: x + Math.cos(angle) * randomBetween(0, radius),
          y: y + Math.sin(angle) * randomBetween(0, radius),
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          size: randomBetween(baseSize * 0.4, baseSize),
          grow: randomBetween(-baseSize * 0.4, -baseSize * 0.13),
          life,
          maxLife: life,
          drag,
          color,
          glowColor: color,
          glow: randomBetween(baseGlow * 0.67, baseGlow * 1.33),
          shape: Math.random() > 0.45 ? SHAPE_STREAK : SHAPE_GLOW,
          length: randomBetween(10, 24),
          lineWidth: randomBetween(1.2, 2.8),
          spin: randomBetween(-8, 8),
        })
      );
    }

    particles.push(
      this.addParticle({
        x,
        y,
        vx: 0,
        vy: 0,
        size: radius ? radius * 0.4 : 6,
        grow: 46,
        life: 0.2,
        maxLife: 0.2,
        drag: 1,
        color: VOID_NEON_PALETTE.accentGold,
        glowColor: VOID_NEON_PALETTE.dangerRed,
        glow: 12,
        shape: SHAPE_RING,
        lineWidth: 1.8,
      })
    );

    return particles;
  }

  spawnThrust(x = 0, y = 0, angle = 0, options = {}) {
    const count = options.count ?? 4;
    const spread = options.spread ?? 0.45;
    const speed = options.speed ?? 120;
    const colors = resolveEffectColors(
      options.colors,
      [VOID_NEON_PALETTE.accentGold, VOID_NEON_PALETTE.primaryCyan, VOID_NEON_PALETTE.textHigh],
      options
    );
    const particles = [];

    for (let index = 0; index < count; index += 1) {
      const particleAngle = angle + Math.PI + randomBetween(-spread, spread);
      const velocity = randomBetween(speed * 0.5, speed);
      const color = colors[index % colors.length];
      const life = randomBetween(0.12, 0.28);

      particles.push(
        this.addParticle({
          x: x + Math.cos(angle + Math.PI) * randomBetween(4, 12),
          y: y + Math.sin(angle + Math.PI) * randomBetween(4, 12),
          vx: Math.cos(particleAngle) * velocity,
          vy: Math.sin(particleAngle) * velocity,
          size: randomBetween(1.6, 3.2),
          grow: randomBetween(-2.6, -0.9),
          life,
          maxLife: life,
          drag: 0.82,
          color,
          glowColor: color,
          glow: randomBetween(8, 16),
          shape: Math.random() > 0.6 ? SHAPE_STREAK : SHAPE_GLOW,
          length: randomBetween(5, 12),
          lineWidth: randomBetween(1, 2),
          spin: randomBetween(-5, 5),
        })
      );
    }

    return particles;
  }

  spawnCollection(x = 0, y = 0, options = {}) {
    const count = options.count ?? 14;
    const speed = options.speed ?? 180;
    const colors = resolveEffectColors(
      options.colors,
      [VOID_NEON_PALETTE.accentGold, VOID_NEON_PALETTE.textHigh],
      options
    );
    const particles = [];

    for (let index = 0; index < count; index += 1) {
      const angle = randomBetween(0, TAU);
      const velocity = randomBetween(speed * 0.25, speed);
      const diamond = Math.random() > 0.45;
      const life = randomBetween(0.22, 0.58);
      const color = diamond ? colors[0] : colors[Math.min(1, colors.length - 1)];
      particles.push(
        this.addParticle({
          x,
          y,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          size: randomBetween(1.8, 3.6),
          grow: randomBetween(-1.8, -0.4),
          life,
          maxLife: life,
          drag: 0.88,
          color,
          glowColor: VOID_NEON_PALETTE.accentGold,
          glow: randomBetween(10, 18),
          shape: diamond ? SHAPE_DIAMOND : SHAPE_GLOW,
          spin: randomBetween(-7, 7),
        })
      );
    }

    return particles;
  }

  spawnShipDeath(x = 0, y = 0, options = {}) {
    const count = 60;
    const radius = options.radius ?? 18;
    const speed = options.speed ?? 340;
    const lifetime = options.lifetime ?? 1.2;
    const colors = resolveEffectColors(
      options.colors,
      [
        VOID_NEON_PALETTE.primaryCyan,
        VOID_NEON_PALETTE.textHigh,
        VOID_NEON_PALETTE.accentGold,
        VOID_NEON_PALETTE.dangerRed,
      ],
      options
    );
    const particles = [];

    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * TAU + randomBetween(-0.2, 0.2);
      const velocity = randomBetween(speed * 0.35, speed * 1.05);
      const color = colors[index % colors.length];
      const life = randomBetween(lifetime * 0.65, lifetime);
      const spawnRadius = randomBetween(0, radius);
      const streak = Math.random() > 0.35;

      particles.push(
        this.addParticle({
          x: x + Math.cos(angle) * spawnRadius,
          y: y + Math.sin(angle) * spawnRadius,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          size: randomBetween(2.4, 6.8),
          grow: randomBetween(-2.8, 0.6),
          life,
          maxLife: life,
          drag: 0.9,
          color,
          glowColor: color === VOID_NEON_PALETTE.textHigh ? VOID_NEON_PALETTE.primaryCyan : color,
          glow: randomBetween(14, 28),
          shape: streak ? SHAPE_STREAK : SHAPE_GLOW,
          length: randomBetween(8, 20),
          lineWidth: randomBetween(1.4, 3.1),
          spin: randomBetween(-10, 10),
        })
      );
    }

    particles.push(
      this.addParticle({
        x,
        y,
        vx: 0,
        vy: 0,
        size: radius * 0.85,
        grow: 58,
        life: lifetime,
        maxLife: lifetime,
        drag: 1,
        color: VOID_NEON_PALETTE.accentGold,
        glowColor: VOID_NEON_PALETTE.primaryCyan,
        glow: 20,
        shape: SHAPE_RING,
        lineWidth: 2.8,
        alpha: 0.82,
      })
    );

    return particles;
  }

  spawnDebris(x = 0, y = 0, options = {}) {
    const count = options.count ?? 8;
    const speed = options.speed ?? 260;
    const color = options.color ?? VOID_NEON_PALETTE.comboMagenta;
    const baseLife = options.life ?? 1.2;
    const drag = options.drag ?? 0.92;
    const baseGlow = options.glow ?? 13;
    const baseSize = options.size ?? 8;
    const particles = [];

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + randomBetween(-0.4, 0.4);
      const velocity = randomBetween(speed * 0.3, speed);
      const life = randomBetween(baseLife * 0.5, baseLife * 1.5);
      particles.push(
        this.addParticle({
          x: x + Math.cos(angle) * randomBetween(0, 8),
          y: y + Math.sin(angle) * randomBetween(0, 8),
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          size: randomBetween(baseSize * 0.4, baseSize),
          grow: randomBetween(-baseSize * 0.4, -baseSize * 0.06),
          life,
          maxLife: life,
          drag,
          color,
          glowColor: color,
          glow: randomBetween(baseGlow * 0.6, baseGlow * 1.4),
          shape: SHAPE_CHUNK,
          spin: randomBetween(-12, 12),
        })
      );
    }
    return particles;
  }

  spawnImpactSparks(x = 0, y = 0, options = {}) {
    const count = options.count ?? 6;
    const speed = options.speed ?? 400;
    const baseLife = options.life ?? 0.16;
    const baseSize = options.size ?? 4;
    const baseGlow = options.glow ?? 12;
    const particles = [];

    for (let i = 0; i < count; i++) {
      const angle = randomBetween(0, TAU);
      const velocity = randomBetween(speed * 0.5, speed);
      const life = randomBetween(baseLife * 0.5, baseLife * 1.5);
      particles.push(
        this.addParticle({
          x,
          y,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          size: randomBetween(baseSize * 0.4, baseSize),
          grow: -baseSize,
          life,
          maxLife: life,
          drag: 0.85,
          color: VOID_NEON_PALETTE.textHigh,
          glowColor: VOID_NEON_PALETTE.primaryCyan,
          glow: baseGlow,
          shape: SHAPE_SPARK,
          spin: 0,
        })
      );
    }
    return particles;
  }

  addParticle(particle = {}) {
    const target = this.acquireParticle();
    if (!target) {
      return null;
    }

    const color = normalizeColor(particle.color, VOID_NEON_PALETTE.textHigh);
    const glowColor = normalizeColor(particle.glowColor ?? color, color);
    const life = Math.max(0.01, particle.life ?? 0.3);

    target.x = particle.x ?? 0;
    target.y = particle.y ?? 0;
    target.vx = particle.vx ?? 0;
    target.vy = particle.vy ?? 0;
    target.size = clamp(particle.size ?? 2, 0.2, 64);
    target.grow = particle.grow ?? 0;
    target.life = life;
    target.maxLife = Math.max(0.01, particle.maxLife ?? life);
    target.drag = clamp(particle.drag ?? 0.98, 0, 1);
    target.color = color;
    target.glowColor = glowColor;
    target.glow = particle.glow ?? 10;
    target.shape = normalizeShape(particle.shape);
    target.spin = particle.spin ?? 0;
    target.rotation = particle.rotation ?? 0;
    target.alpha = particle.alpha ?? 1;
    target.length = particle.length ?? 8;
    target.lineWidth = particle.lineWidth ?? 1.4;
    target.comboAccent = particle.comboAccent ?? true;
    target._rgb = getColorRgbFloats(color);
    target.active = true;

    return target;
  }
}

export default ParticleSystem;
