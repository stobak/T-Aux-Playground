const TAU = Math.PI * 2;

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

export class ParticleSystem {
  constructor(options = {}) {
    this.width = options.width ?? 1024;
    this.height = options.height ?? 768;
    this.maxParticles = options.maxParticles ?? 350;
    this.particles = [];
  }

  resize(width = this.width, height = this.height) {
    this.width = width;
    this.height = height;
  }

  clear() {
    this.particles.length = 0;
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

  update(dt = 1 / 60) {
    const frameDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
    const dragFactor = 60 * frameDt;

    try {
      const nextParticles = [];

      for (const particle of this.particles) {
        if (!particle) {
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
          particle.active = particle.life > 0;

          if (particle.active) {
            nextParticles.push(particle);
          }
        } catch (error) {
          this.logParticleError("particle update", error);
        }
      }

      this.particles = nextParticles;

      if (this.particles.length > this.maxParticles) {
        this.particles.splice(0, this.particles.length - this.maxParticles);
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
          drag: 0.90,
          color,
          glowColor: color,
          glow: randomBetween(16, 32),
          shape: Math.random() > 0.45 ? "streak" : "glow",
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
        shape: "ring",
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
          shape: Math.random() > 0.6 ? "streak" : "glow",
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
          shape: diamond ? "diamond" : "glow",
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
          shape: streak ? "streak" : "glow",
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
        shape: "ring",
        lineWidth: 2.8,
        alpha: 0.82,
      })
    );

    return particles;
  }

  addParticle(particle) {
    const color = normalizeColor(particle.color, VOID_NEON_PALETTE.textHigh);
    const glowColor = normalizeColor(particle.glowColor ?? color, color);
    const normalized = {
      x: particle.x ?? 0,
      y: particle.y ?? 0,
      vx: particle.vx ?? 0,
      vy: particle.vy ?? 0,
      size: clamp(particle.size ?? 2, 0.2, 64),
      grow: particle.grow ?? 0,
      life: Math.max(0.01, particle.life ?? 0.3),
      maxLife: Math.max(0.01, particle.maxLife ?? particle.life ?? 0.3),
      drag: clamp(particle.drag ?? 0.98, 0, 1),
      color,
      glowColor,
      glow: particle.glow ?? 10,
      shape: particle.shape ?? "glow",
      spin: particle.spin ?? 0,
      rotation: particle.rotation ?? 0,
      alpha: particle.alpha ?? 1,
      length: particle.length ?? 8,
      lineWidth: particle.lineWidth ?? 1.4,
      comboAccent: particle.comboAccent ?? true,
      active: true,
    };

    this.particles.push(normalized);
    if (this.particles.length > this.maxParticles) {
      this.particles.shift();
    }
    return normalized;
  }
}

export default ParticleSystem;
