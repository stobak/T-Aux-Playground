import { Renderer } from "./renderer.js";

const TAU = Math.PI * 2;

export const SHAPE_GLOW = 0;
export const SHAPE_STREAK = 1;
export const SHAPE_RING = 2;
export const SHAPE_DIAMOND = 3;

const DEFAULT_MAX_PARTICLES = 350;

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

function parseColor(color) {
  if (typeof color !== "string") {
    return null;
  }

  const normalized = color.trim();
  if (!normalized) {
    return null;
  }

  if (normalized.startsWith("#")) {
    const hex = normalized.slice(1);
    const expanded = hex.length === 3 ? hex.split("").map((value) => value + value).join("") : hex;
    if (expanded.length !== 6) {
      return null;
    }

    const value = Number.parseInt(expanded, 16);
    if (!Number.isFinite(value)) {
      return null;
    }

    return {
      r: (value >> 16) & 255,
      g: (value >> 8) & 255,
      b: value & 255,
    };
  }

  const match = normalized.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i
  );
  if (!match) {
    return null;
  }

  return {
    r: clamp(Number.parseFloat(match[1]), 0, 255),
    g: clamp(Number.parseFloat(match[2]), 0, 255),
    b: clamp(Number.parseFloat(match[3]), 0, 255),
  };
}

function mixColors(colorA, colorB, weight = 0.5) {
  const parsedA = parseColor(colorA);
  const parsedB = parseColor(colorB);
  if (!parsedA || !parsedB) {
    return weight >= 0.5 ? colorB : colorA;
  }

  const t = clamp(weight, 0, 1);
  return `rgb(${Math.round(parsedA.r + (parsedB.r - parsedA.r) * t)}, ${Math.round(
    parsedA.g + (parsedB.g - parsedA.g) * t
  )}, ${Math.round(parsedA.b + (parsedB.b - parsedA.b) * t)})`;
}

function drawDiamondShape(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.8, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.8, 0);
  ctx.closePath();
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
  return particle;
}

const PARTICLE_RENDER_PATCH = Symbol.for("taaux.rendererParticleShapePatch");

function patchRendererParticleShapes() {
  if (typeof Renderer !== "function" || Renderer.prototype[PARTICLE_RENDER_PATCH]) {
    return;
  }

  Renderer.prototype.drawParticles = function drawParticles(particles, combo = 0) {
    const { ctx } = this;
    const comboActive = combo >= 3;
    this._particleGlowBudget = 8;

    for (const particle of particles) {
      let saved = false;
      try {
        if (!particle || particle.active === false) {
          continue;
        }

        const maxLife = Math.max(0.0001, particle.maxLife ?? particle.life ?? 1);
        const lifeRatio = clamp((particle.life ?? maxLife) / maxLife, 0, 1);
        const alpha = clamp((particle.alpha ?? 1) * lifeRatio, 0, 1);
        const size = (particle.size ?? 2.5) * (0.45 + (1 - lifeRatio) * 0.9);
        let fillColor = particle.color ?? this.palette.primaryCyan;
        let glowColor = particle.glowColor ?? particle.color ?? this.palette.primaryCyan;

        if (comboActive && particle.comboAccent !== false) {
          const comboPhase =
            0.5 +
            Math.sin(this.time * 18 + (particle.x ?? 0) * 0.05 + (particle.y ?? 0) * 0.05) * 0.5;
          const blend = 0.18 + comboPhase * 0.34;
          fillColor = mixColors(fillColor, this.palette.comboMagenta, blend);
          glowColor = mixColors(glowColor, this.palette.comboMagenta, Math.min(0.85, blend + 0.12));
        }

        ctx.save();
        saved = true;
        ctx.translate(particle.x ?? 0, particle.y ?? 0);
        ctx.rotate(particle.rotation ?? 0);
        ctx.globalAlpha = alpha;
        if (this._particleGlowBudget > 0 && (particle.glow ?? 0) > 0) {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = Math.min(particle.glow ?? 12, 20);
          this._particleGlowBudget -= 1;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillStyle = fillColor;
        ctx.strokeStyle = fillColor;
        ctx.lineWidth = particle.lineWidth ?? 1.2;

        switch (particle.shape) {
          case SHAPE_STREAK:
          case "streak": {
            const trail = particle.length ?? Math.max(4, size * 2.8);
            const angle = Math.atan2(particle.vy ?? 0, particle.vx ?? 0);
            ctx.rotate(angle);
            ctx.beginPath();
            ctx.moveTo(-trail, 0);
            ctx.lineTo(0, 0);
            ctx.stroke();
            break;
          }
          case SHAPE_RING:
          case "ring":
            ctx.beginPath();
            ctx.arc(0, 0, size * 1.5, 0, TAU);
            ctx.stroke();
            break;
          case SHAPE_DIAMOND:
          case "diamond":
            drawDiamondShape(ctx, size);
            ctx.fill();
            break;
          case SHAPE_GLOW:
          case "glow":
          default:
            ctx.beginPath();
            ctx.arc(0, 0, size, 0, TAU);
            ctx.fill();
            break;
        }
      } catch (error) {
        this.logDrawError("particle", error);
      } finally {
        if (saved) {
          ctx.restore();
        }
      }
    }
  };

  Object.defineProperty(Renderer.prototype, PARTICLE_RENDER_PATCH, {
    value: true,
    configurable: false,
    enumerable: false,
    writable: false,
  });
}

patchRendererParticleShapes();

export class ParticleSystem {
  constructor(options = {}) {
    this.width = options.width ?? 1024;
    this.height = options.height ?? 768;
    this.maxParticles = Math.max(1, Math.floor(options.maxParticles ?? DEFAULT_MAX_PARTICLES));
    this.particles = new Array(this.maxParticles);
    this.freeList = new Uint32Array(this.maxParticles);
    this.freeListIndex = this.maxParticles;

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
          const drag = Math.pow(particle.drag ?? 0.98, dragFactor);
          particle.vx = (particle.vx ?? 0) * drag;
          particle.vy = (particle.vy ?? 0) * drag;
          particle.x = (particle.x ?? 0) + (particle.vx ?? 0) * frameDt;
          particle.y = (particle.y ?? 0) + (particle.vy ?? 0) * frameDt;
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
          size: randomBetween(2.5, 6.0),
          grow: randomBetween(-2.4, -0.8),
          life,
          maxLife: life,
          drag: 0.9,
          color,
          glowColor: color,
          glow: randomBetween(16, 32),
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
    target.active = true;

    return target;
  }
}

export default ParticleSystem;
