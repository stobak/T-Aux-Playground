const TAU = Math.PI * 2;

const DEFAULT_PALETTE = {
  background: "#050816",
  backgroundAccent: "#0d1531",
  cyan: "#00ffff",
  cyanSoft: "#7df9ff",
  gold: "#ffd700",
  goldSoft: "#fff0a8",
  asteroid: "#7a8eaa",
  asteroidFill: "rgba(90, 110, 145, 0.18)",
  explosion: "#ff6633",
  explosionSoft: "#ffd166",
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function wrap(value, size) {
  const wrapped = value % size;
  return wrapped < 0 ? wrapped + size : wrapped;
}

function magnitude(vx = 0, vy = 0) {
  return Math.hypot(vx, vy);
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function isFiniteNumber(value) {
  return Number.isFinite(value);
}

function normalizeRotation(rotation = 0) {
  return isFiniteNumber(rotation) ? rotation : 0;
}

function getThrustIntensity(ship) {
  if (!ship) {
    return 0;
  }

  const booleanFlags = ["thrusting", "isThrusting", "accelerating", "engineOn"];
  for (const key of booleanFlags) {
    if (ship[key]) {
      return 1;
    }
  }

  const numericFields = ["thrust", "thrustPower", "throttle", "engineLevel"];
  for (const key of numericFields) {
    if (isFiniteNumber(ship[key]) && ship[key] > 0) {
      return clamp(ship[key], 0, 1);
    }
  }

  if (ship.ax || ship.ay) {
    return clamp(magnitude(ship.ax, ship.ay) / 300, 0.25, 1);
  }

  return 0;
}

function drawDiamond(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.8, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.8, 0);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas, options = {}) {
    if (!canvas) {
      throw new Error("Renderer requires a canvas element.");
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.palette = { ...DEFAULT_PALETTE, ...options.palette };
    this.width = options.width ?? canvas.width ?? 1024;
    this.height = options.height ?? canvas.height ?? 768;
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.time = 0;
    this.starLayers = this.createStarLayers(options.starDensity);
    this.asteroidShapes = new WeakMap();
    this.shakeX = 0;
    this.shakeY = 0;
    this._shakeAmplitude = 0;
    this._shakeDuration = 0;
    this._shakeTimer = 0;
    this._bgGradient = null;
    this._vignetteGradient = null;
    this._gradientWidth = 0;
    this._gradientHeight = 0;
    this.ctx.imageSmoothingEnabled = true;
  }

  resize(width = this.canvas.width, height = this.canvas.height) {
    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;
    this.starLayers = this.createStarLayers();
    this._bgGradient = null;
    this._vignetteGradient = null;
    this._gradientWidth = 0;
    this._gradientHeight = 0;
  }

  getContext() {
    return this.ctx;
  }

  logDrawError(label, error) {
    console.error(`[Renderer] ${label} failed:`, error);
  }

  safeDraw(label, drawCallback) {
    try {
      drawCallback();
    } catch (error) {
      this.logDrawError(label, error);
    }
  }

  shake(amplitude = 0, duration = 0) {
    const nextAmplitude = isFiniteNumber(amplitude) ? Math.max(0, amplitude) : 0;
    const nextDuration = isFiniteNumber(duration) ? Math.max(0, duration) : 0;

    if (nextAmplitude <= 0 || nextDuration <= 0) {
      return;
    }

    const currentStrength =
      this._shakeTimer > 0 && this._shakeDuration > 0
        ? this._shakeAmplitude * (this._shakeTimer / this._shakeDuration)
        : 0;

    this._shakeAmplitude = Math.max(currentStrength, nextAmplitude);
    this._shakeDuration = Math.max(this._shakeTimer, nextDuration);
    this._shakeTimer = Math.max(this._shakeTimer, nextDuration);
  }

  updateShake(dt) {
    if (this._shakeTimer <= 0 || this._shakeAmplitude <= 0 || this._shakeDuration <= 0) {
      this.shakeX = 0;
      this.shakeY = 0;
      this._shakeAmplitude = 0;
      this._shakeDuration = 0;
      this._shakeTimer = 0;
      return;
    }

    this._shakeTimer = Math.max(0, this._shakeTimer - dt);
    const intensity = clamp(this._shakeTimer / this._shakeDuration, 0, 1);
    const amplitude = this._shakeAmplitude * intensity;

    if (amplitude <= 0.01) {
      this.shakeX = 0;
      this.shakeY = 0;
    } else {
      this.shakeX = randomBetween(-amplitude, amplitude);
      this.shakeY = randomBetween(-amplitude, amplitude);
    }

    if (this._shakeTimer === 0) {
      this._shakeAmplitude = 0;
      this._shakeDuration = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  createStarLayers(starDensity = 1) {
    const layerSpecs = [
      { count: Math.round(70 * starDensity), size: [0.8, 1.5], alpha: [0.18, 0.4], parallax: 0.06, drift: 1.5 },
      { count: Math.round(45 * starDensity), size: [1.2, 2.1], alpha: [0.28, 0.6], parallax: 0.12, drift: 4 },
      { count: Math.round(25 * starDensity), size: [1.8, 3.2], alpha: [0.4, 0.9], parallax: 0.22, drift: 7 },
    ];

    return layerSpecs.map((spec, layerIndex) => ({
      ...spec,
      stars: Array.from({ length: spec.count }, () => ({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: randomBetween(spec.size[0], spec.size[1]),
        alpha: randomBetween(spec.alpha[0], spec.alpha[1]),
        twinkle: randomBetween(0.8, 2.5),
        phase: Math.random() * TAU,
        hue: layerIndex === 2 && Math.random() > 0.6 ? this.palette.goldSoft : this.palette.cyanSoft,
      })),
    }));
  }

  draw(gameState = {}, dt = 1 / 60) {
    const frameDt = isFiniteNumber(dt) && dt > 0 ? dt : 1 / 60;
    this.time += frameDt;
    this.updateShake(frameDt);
    const state = this.normalizeState(gameState);
    const { ctx } = this;

    ctx.save();
    try {
      ctx.translate(this.shakeX, this.shakeY);
      this.safeDraw("background", () => this.drawBackground(state));
      this.safeDraw("particles", () => this.drawParticles(state.particles));
      this.safeDraw("asteroids", () => this.drawAsteroids(state.asteroids));
      this.safeDraw("threat indicators", () =>
        this.drawThreatIndicators(state.asteroids, state.screenWidth, state.screenHeight)
      );
      this.safeDraw("crystals", () => this.drawCrystals(state.crystals));
      this.safeDraw("bullets", () => this.drawBullets(state.bullets));
      this.safeDraw("ship", () => this.drawShip(state.ship, state));

      if (state.bannerText) {
        this.safeDraw("banner", () => this.drawBanner(state.bannerText));
      }
    } catch (error) {
      this.logDrawError("frame", error);
    } finally {
      ctx.restore();
    }
  }

  normalizeState(gameState) {
    return {
      bullets: Array.isArray(gameState.bullets) ? gameState.bullets : [],
      asteroids: Array.isArray(gameState.asteroids) ? gameState.asteroids : [],
      crystals: Array.isArray(gameState.crystals) ? gameState.crystals : [],
      particles: Array.isArray(gameState.particles) ? gameState.particles : [],
      screenWidth: isFiniteNumber(gameState.screenWidth) && gameState.screenWidth > 0 ? gameState.screenWidth : this.width,
      screenHeight: isFiniteNumber(gameState.screenHeight) && gameState.screenHeight > 0 ? gameState.screenHeight : this.height,
      ship: gameState.ship ?? null,
      bannerText: gameState.bannerText ?? gameState.waveMessage ?? "",
      shield: gameState.shield ?? 0,
      maxShield: gameState.maxShield ?? 100,
    };
  }

  drawBackground(gameState) {
    const { ctx } = this;
    const ship = gameState.ship;
    const shipX = ship?.x ?? this.width * 0.5;
    const shipY = ship?.y ?? this.height * 0.5;
    const overscan = Math.ceil(Math.max(Math.abs(this.shakeX), Math.abs(this.shakeY), 24));

    this.ensureBackgroundGradients();

    ctx.fillStyle = this._bgGradient;
    ctx.fillRect(-overscan, -overscan, this.width + overscan * 2, this.height + overscan * 2);

    this.drawNebula(shipX, shipY);
    this.drawStarLayers(shipX, shipY);

    ctx.fillStyle = this._vignetteGradient;
    ctx.fillRect(-overscan, -overscan, this.width + overscan * 2, this.height + overscan * 2);
  }

  ensureBackgroundGradients() {
    if (
      this._bgGradient &&
      this._vignetteGradient &&
      this._gradientWidth === this.width &&
      this._gradientHeight === this.height
    ) {
      return;
    }

    const { ctx } = this;
    this._gradientWidth = this.width;
    this._gradientHeight = this.height;

    const background = ctx.createLinearGradient(0, 0, this.width, this.height);
    background.addColorStop(0, this.palette.background);
    background.addColorStop(0.55, this.palette.backgroundAccent);
    background.addColorStop(1, "#02040d");
    this._bgGradient = background;

    const vignette = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      Math.min(this.width, this.height) * 0.15,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.7
    );
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(0, 0, 0, 0.45)");
    this._vignetteGradient = vignette;
  }

  drawNebula(shipX, shipY) {
    const { ctx } = this;
    const nebulae = [
      {
        x: this.width * 0.23 - shipX * 0.018,
        y: this.height * 0.28 - shipY * 0.014,
        radius: 220,
        color: "rgba(0, 255, 255, 0.07)",
      },
      {
        x: this.width * 0.78 - shipX * 0.03,
        y: this.height * 0.65 - shipY * 0.02,
        radius: 280,
        color: "rgba(255, 163, 102, 0.08)",
      },
      {
        x: this.width * 0.58 - shipX * 0.012,
        y: this.height * 0.16 - shipY * 0.01,
        radius: 180,
        color: "rgba(92, 124, 250, 0.08)",
      },
    ];

    ctx.save();
    try {
      ctx.globalCompositeOperation = "screen";

      for (const nebula of nebulae) {
        const gradient = ctx.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.radius);
        gradient.addColorStop(0, nebula.color);
        gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(nebula.x, nebula.y, nebula.radius, 0, TAU);
        ctx.fill();
      }
    } finally {
      ctx.restore();
    }
  }

  drawStarLayers(shipX, shipY) {
    const { ctx } = this;
    ctx.save();
    try {
      for (const layer of this.starLayers) {
        for (const star of layer.stars) {
          const x = wrap(star.x - shipX * layer.parallax + this.time * layer.drift, this.width);
          const y = wrap(star.y - shipY * layer.parallax * 0.75, this.height);
          const alpha = star.alpha * (0.7 + Math.sin(this.time * star.twinkle + star.phase) * 0.3);

          ctx.globalAlpha = alpha;
          ctx.shadowBlur = layer.size[1] * 4;
          ctx.shadowColor = star.hue;
          ctx.fillStyle = star.hue;
          ctx.beginPath();
          ctx.arc(x, y, star.size, 0, TAU);
          ctx.fill();
        }
      }
    } finally {
      ctx.restore();
    }
  }

  drawShip(ship, gameState) {
    if (!ship || ship.active === false) {
      return;
    }

    const { ctx } = this;
    const radius = ship.radius ?? 16;
    const thrustIntensity = getThrustIntensity(ship);
    const invincible = Boolean(ship.isInvincible) || (ship.invincibleTimer ?? 0) > 0;
    const blinkAlpha = invincible && Math.floor(this.time / 0.1) % 2 === 1 ? 0.3 : 1;
    const damageFlashActive = (ship.damageFlashTimer ?? 0) > 0;
    const shipStroke = damageFlashActive ? "#ff7070" : this.palette.cyan;
    const shipFill = damageFlashActive ? "rgba(255, 96, 96, 0.18)" : "rgba(0, 255, 255, 0.12)";
    const cockpitFill = damageFlashActive ? "#ffd3d3" : this.palette.cyanSoft;
    const shipShadow = damageFlashActive ? "rgba(255, 92, 92, 0.9)" : this.palette.cyan;

    ctx.save();
    try {
      ctx.translate(ship.x ?? this.width * 0.5, ship.y ?? this.height * 0.5);
      ctx.rotate(normalizeRotation(ship.rotation));
      ctx.globalAlpha = blinkAlpha;

      if (thrustIntensity > 0) {
        const flameLength = radius * (1.2 + 0.45 * Math.sin(this.time * 34)) * thrustIntensity;
        ctx.fillStyle = "rgba(255, 136, 68, 0.85)";
        ctx.shadowColor = this.palette.explosion;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(-radius * 1.05, 0);
        ctx.lineTo(-radius * 0.35, radius * 0.4);
        ctx.lineTo(-radius - flameLength, 0);
        ctx.lineTo(-radius * 0.35, -radius * 0.4);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "rgba(255, 244, 179, 0.9)";
        ctx.beginPath();
        ctx.moveTo(-radius * 0.85, 0);
        ctx.lineTo(-radius * 0.25, radius * 0.22);
        ctx.lineTo(-radius * 0.75 - flameLength * 0.65, 0);
        ctx.lineTo(-radius * 0.25, -radius * 0.22);
        ctx.closePath();
        ctx.fill();
      }

      ctx.shadowColor = shipShadow;
      ctx.shadowBlur = 22;
      ctx.fillStyle = shipFill;
      ctx.strokeStyle = shipStroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(radius * 1.25, 0);
      ctx.lineTo(-radius * 0.8, radius * 0.78);
      ctx.lineTo(-radius * 0.34, 0);
      ctx.lineTo(-radius * 0.8, -radius * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = cockpitFill;
      ctx.beginPath();
      ctx.moveTo(radius * 0.25, 0);
      ctx.lineTo(-radius * 0.25, radius * 0.28);
      ctx.lineTo(-radius * 0.25, -radius * 0.28);
      ctx.closePath();
      ctx.fill();
    } finally {
      ctx.restore();
    }

    const shieldRatio = clamp((gameState.shield ?? 0) / Math.max(1, gameState.maxShield ?? 100), 0, 1);
    if (shieldRatio > 0.01) {
      ctx.save();
      try {
        ctx.translate(ship.x ?? this.width * 0.5, ship.y ?? this.height * 0.5);
        ctx.globalAlpha = blinkAlpha;
        ctx.strokeStyle = `rgba(0, 255, 255, ${0.08 + shieldRatio * 0.18})`;
        ctx.lineWidth = 2.4;
        ctx.shadowColor = this.palette.cyanSoft;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 6 + Math.sin(this.time * 4) * 1.5, 0, TAU);
        ctx.stroke();
      } finally {
        ctx.restore();
      }
    }
  }

  drawAsteroids(asteroids) {
    const { ctx } = this;

    for (const asteroid of asteroids) {
      let saved = false;
      try {
        if (!asteroid || asteroid.active === false) {
          continue;
        }

        const hasVertices = Array.isArray(asteroid.vertices) && asteroid.vertices.length >= 3;
        const shape = hasVertices ? null : this.getAsteroidShape(asteroid);
        const points = hasVertices ? asteroid.vertices : shape?.points;
        if (!Array.isArray(points) || points.length < 3) {
          continue;
        }

        ctx.save();
        saved = true;
        ctx.translate(asteroid.x ?? 0, asteroid.y ?? 0);
        ctx.rotate(normalizeRotation(asteroid.rotation) + (shape?.spin ?? 0) * this.time * 0.08);
        ctx.fillStyle = this.palette.asteroidFill;
        ctx.strokeStyle = this.palette.asteroid;
        ctx.lineWidth = asteroid.size === "small" ? 1.5 : 2.2;
        ctx.shadowColor = "rgba(125, 156, 199, 0.22)";
        ctx.shadowBlur = 10;
        ctx.beginPath();

        points.forEach((point, index) => {
          if (!point) {
            return;
          }

          if (index === 0) {
            ctx.moveTo(point.x ?? 0, point.y ?? 0);
          } else {
            ctx.lineTo(point.x ?? 0, point.y ?? 0);
          }
        });

        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const pointCount = points.length;
        const detailA = points[1 % pointCount];
        const detailB = points[4 % pointCount];
        const detailC = points[7 % pointCount];

        if (detailA && detailB && detailC) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo((detailA.x ?? 0) * 0.35, (detailA.y ?? 0) * 0.35);
          ctx.lineTo((detailB.x ?? 0) * 0.2, (detailB.y ?? 0) * 0.2);
          ctx.lineTo((detailC.x ?? 0) * 0.3, (detailC.y ?? 0) * 0.3);
          ctx.stroke();
        }
      } catch (error) {
        this.logDrawError("asteroid", error);
      } finally {
        if (saved) {
          ctx.restore();
        }
      }
    }
  }

  getAsteroidShape(asteroid) {
    if (this.asteroidShapes.has(asteroid)) {
      return this.asteroidShapes.get(asteroid);
    }

    const radius = asteroid.radius ?? 28;
    const points = [];
    const segments = Math.max(9, Math.round(radius / 4));
    const seed = Math.random() * 1000;

    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * TAU;
      const variance = 0.7 + Math.sin(seed + angle * 3.7) * 0.12 + Math.random() * 0.22;
      const distance = radius * variance;
      points.push({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
      });
    }

    const shape = {
      spin: randomBetween(-1.2, 1.2),
      points,
    };
    this.asteroidShapes.set(asteroid, shape);
    return shape;
  }

  drawCrystals(crystals) {
    const { ctx } = this;
    const crystalProfiles = {
      1: { scale: 1, glow: 16 },
      2: { scale: 1.3, glow: 22 },
      3: { scale: 1.6, glow: 30 },
    };

    for (const crystal of crystals) {
      let saved = false;
      try {
        if (!crystal || crystal.active === false) {
          continue;
        }

        const value = clamp(Math.round(crystal.value ?? 1), 1, 3);
        const profile = crystalProfiles[value] ?? crystalProfiles[1];
        const pulse = 0.9 + Math.sin(this.time * 6 + (crystal.x ?? 0) * 0.02) * 0.12;
        const size = 8 * profile.scale * pulse;
        const remainingLifetime = isFiniteNumber(crystal.remainingLifetime)
          ? crystal.remainingLifetime
          : isFiniteNumber(crystal.lifetime) && isFiniteNumber(crystal.age)
            ? Math.max(0, crystal.lifetime - crystal.age)
            : Infinity;
        const fadeAlpha = remainingLifetime < 3 ? clamp(remainingLifetime / 3, 0, 1) : 1;

        if (fadeAlpha <= 0) {
          continue;
        }

        ctx.save();
        saved = true;
        ctx.translate(crystal.x ?? 0, crystal.y ?? 0);
        ctx.rotate(Math.PI / 4 + this.time * 0.8);
        ctx.globalAlpha = fadeAlpha;
        ctx.shadowColor = this.palette.gold;
        ctx.shadowBlur = profile.glow;
        ctx.fillStyle = value >= 3 ? "rgba(255, 215, 0, 0.42)" : "rgba(255, 215, 0, 0.32)";
        ctx.strokeStyle = this.palette.gold;
        ctx.lineWidth = value >= 3 ? 2.2 : 1.8;
        drawDiamond(ctx, size);
        ctx.fill();
        ctx.stroke();

        if (value >= 3) {
          ctx.globalAlpha = fadeAlpha * 0.55;
          ctx.strokeStyle = "rgba(255, 235, 168, 0.9)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, size * 1.55 + Math.sin(this.time * 5 + (crystal.y ?? 0) * 0.015) * 1.4, 0, TAU);
          ctx.stroke();
        }

        ctx.fillStyle = this.palette.goldSoft;
        ctx.globalAlpha = fadeAlpha * 0.85;
        drawDiamond(ctx, size * 0.42);
        ctx.fill();
      } catch (error) {
        this.logDrawError("crystal", error);
      } finally {
        if (saved) {
          ctx.restore();
        }
      }
    }
  }

  drawBullets(bullets) {
    const { ctx } = this;

    for (const bullet of bullets) {
      let saved = false;
      try {
        if (!bullet || bullet.active === false) {
          continue;
        }

        const radius = bullet.radius ?? 2.8;
        const speed = magnitude(bullet.vx, bullet.vy);
        const trail = clamp(speed / 950, 0.2, 0.8) * 10;
        const angle = Math.atan2(bullet.vy ?? 0, bullet.vx ?? 0);

        ctx.save();
        saved = true;
        ctx.translate(bullet.x ?? 0, bullet.y ?? 0);
        ctx.rotate(angle);
        ctx.strokeStyle = "rgba(0, 255, 255, 0.55)";
        ctx.lineWidth = radius;
        ctx.lineCap = "round";
        ctx.shadowColor = this.palette.cyan;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(-trail, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();

        ctx.fillStyle = this.palette.cyanSoft;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, TAU);
        ctx.fill();
      } catch (error) {
        this.logDrawError("bullet", error);
      } finally {
        if (saved) {
          ctx.restore();
        }
      }
    }
  }

  drawParticles(particles) {
    const { ctx } = this;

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

        ctx.save();
        saved = true;
        ctx.translate(particle.x ?? 0, particle.y ?? 0);
        ctx.rotate((particle.rotation ?? 0) + this.time * (particle.spin ?? 0));
        ctx.globalAlpha = alpha;
        ctx.shadowColor = particle.glowColor ?? particle.color ?? this.palette.cyan;
        ctx.shadowBlur = particle.glow ?? 12;
        ctx.fillStyle = particle.color ?? this.palette.cyan;
        ctx.strokeStyle = particle.color ?? this.palette.cyan;
        ctx.lineWidth = particle.lineWidth ?? 1.2;

        if (particle.shape === "streak") {
          const trail = particle.length ?? Math.max(4, size * 2.8);
          const angle = Math.atan2(particle.vy ?? 0, particle.vx ?? 0);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(-trail, 0);
          ctx.lineTo(0, 0);
          ctx.stroke();
        } else if (particle.shape === "ring") {
          ctx.beginPath();
          ctx.arc(0, 0, size * 1.5, 0, TAU);
          ctx.stroke();
        } else if (particle.shape === "diamond") {
          drawDiamond(ctx, size);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, size, 0, TAU);
          ctx.fill();
        }
      } catch (error) {
        this.logDrawError("particle", error);
      } finally {
        if (saved) {
          ctx.restore();
        }
      }
    }
  }

  drawThreatIndicators(asteroids, screenWidth = this.width, screenHeight = this.height) {
    if (!Array.isArray(asteroids) || asteroids.length === 0) {
      return;
    }

    const { ctx } = this;
    const width = isFiniteNumber(screenWidth) && screenWidth > 0 ? screenWidth : this.width;
    const height = isFiniteNumber(screenHeight) && screenHeight > 0 ? screenHeight : this.height;
    const edgePadding = 14;
    const indicatorSize = 8;
    const threatRange = 200;

    ctx.save();
    try {
      ctx.fillStyle = "rgba(255, 100, 80, 0.6)";
      ctx.shadowColor = "rgba(255, 100, 80, 0.4)";
      ctx.shadowBlur = 12;

      for (const asteroid of asteroids) {
        let saved = false;
        try {
          if (!asteroid || asteroid.active === false) {
            continue;
          }

          const x = asteroid.x;
          const y = asteroid.y;
          if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
            continue;
          }

          const offLeft = x < 0;
          const offRight = x > width;
          const offTop = y < 0;
          const offBottom = y > height;
          if (!(offLeft || offRight || offTop || offBottom)) {
            continue;
          }

          const candidateEdges = [];
          if (offLeft) {
            candidateEdges.push({ edge: "left", distance: -x });
          }
          if (offRight) {
            candidateEdges.push({ edge: "right", distance: x - width });
          }
          if (offTop) {
            candidateEdges.push({ edge: "top", distance: -y });
          }
          if (offBottom) {
            candidateEdges.push({ edge: "bottom", distance: y - height });
          }

          candidateEdges.sort((a, b) => a.distance - b.distance);
          const nearest = candidateEdges[0];
          if (!nearest || nearest.distance > threatRange) {
            continue;
          }

          let indicatorX = clamp(x, edgePadding + indicatorSize, width - edgePadding - indicatorSize);
          let indicatorY = clamp(y, edgePadding + indicatorSize, height - edgePadding - indicatorSize);

          if (nearest.edge === "left") {
            indicatorX = edgePadding;
          } else if (nearest.edge === "right") {
            indicatorX = width - edgePadding;
          } else if (nearest.edge === "top") {
            indicatorY = edgePadding;
          } else if (nearest.edge === "bottom") {
            indicatorY = height - edgePadding;
          }

          const angle = Math.atan2(y - indicatorY, x - indicatorX);
          ctx.save();
          saved = true;
          ctx.translate(indicatorX, indicatorY);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(indicatorSize, 0);
          ctx.lineTo(-indicatorSize * 0.7, indicatorSize * 0.55);
          ctx.lineTo(-indicatorSize * 0.7, -indicatorSize * 0.55);
          ctx.closePath();
          ctx.fill();
        } catch (error) {
          this.logDrawError("threat indicator", error);
        } finally {
          if (saved) {
            ctx.restore();
          }
        }
      }
    } finally {
      ctx.restore();
    }
  }

  drawBanner(text) {
    const { ctx } = this;
    ctx.save();
    try {
      ctx.translate(this.width * 0.5, this.height * 0.18);
      ctx.fillStyle = "rgba(4, 11, 27, 0.78)";
      ctx.strokeStyle = "rgba(0, 255, 255, 0.45)";
      ctx.lineWidth = 2;
      ctx.shadowColor = this.palette.cyan;
      ctx.shadowBlur = 18;
      const width = 260;
      const height = 56;
      ctx.beginPath();
      ctx.roundRect(-width / 2, -height / 2, width, height, 16);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#d7ffff";
      ctx.font = '700 24px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 1);
    } finally {
      ctx.restore();
    }
  }
}

export default Renderer;
