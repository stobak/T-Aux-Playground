const TAU = Math.PI * 2;

const DEFAULT_PALETTE = {
  primaryCyan: "#00F0FF",
  accentGold: "#FFD700",
  dangerRed: "#FF3E3E",
  comboMagenta: "#FF00FF",
  bgVoid: "#020408",
  bgPanel: "#0B121B",
  secondaryMuted: "#1A2B3C",
  textHigh: "#F0F9FF",
  textLow: "#6B8BA4",
  cyan: "#00F0FF",
  cyanSoft: "#F0F9FF",
  gold: "#FFD700",
  goldSoft: "#F0F9FF",
  asteroid: "#6B8BA4",
  asteroidFill: "#1A2B3C",
  explosion: "#FF3E3E",
  explosionSoft: "#FFD700",
};

const GRID_SPACING = 70;
const GRID_PULL_RADIUS = 80;
const GRID_MAX_DISPLACEMENT = 20;
const GRID_RIPPLE_AMPLITUDE = 50;
const GRID_RIPPLE_FREQUENCY = 0.05;
const GRID_RIPPLE_DURATION = 0.5;
const ENTITY_GLOW_BLUR = 15;
const SHIP_NEON = "#00FFFF";
const BULLET_NEON = "#00FFFF";
const ASTEROID_NEON = Object.freeze({
  large: "#FF00FF",
  medium: "#FF8C00",
  small: "#00FF00",
});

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

  const match = normalized.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (!match) {
    return null;
  }

  return {
    r: clamp(Number.parseFloat(match[1]), 0, 255),
    g: clamp(Number.parseFloat(match[2]), 0, 255),
    b: clamp(Number.parseFloat(match[3]), 0, 255),
  };
}

function withAlpha(color, alpha = 1) {
  const parsed = parseColor(color);
  if (!parsed) {
    return color;
  }

  return `rgba(${Math.round(parsed.r)}, ${Math.round(parsed.g)}, ${Math.round(parsed.b)}, ${clamp(alpha, 0, 1)})`;
}

function mixColors(colorA, colorB, weight = 0.5) {
  const parsedA = parseColor(colorA);
  const parsedB = parseColor(colorB);
  if (!parsedA || !parsedB) {
    return weight >= 0.5 ? colorB : colorA;
  }

  const t = clamp(weight, 0, 1);
  return `rgb(${Math.round(parsedA.r + (parsedB.r - parsedA.r) * t)}, ${Math.round(parsedA.g + (parsedB.g - parsedA.g) * t)}, ${Math.round(parsedA.b + (parsedB.b - parsedA.b) * t)})`;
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

function easeOutExpo(value) {
  const t = clamp(value, 0, 1);
  if (t >= 1) {
    return 1;
  }

  return 1 - Math.pow(2, -10 * t);
}

function getAsteroidNeonColor(size) {
  return ASTEROID_NEON[size] ?? ASTEROID_NEON.large;
}

function getTrailPoint(point, fallbackX = 0, fallbackY = 0) {
  return {
    x: point?.x ?? fallbackX,
    y: point?.y ?? fallbackY,
  };
}

function traceDiamondPath(ctx, x, y, size, rotation = 0) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const points = [
    [0, -size],
    [size * 0.8, 0],
    [0, size],
    [-size * 0.8, 0],
  ];

  ctx.beginPath();
  points.forEach(([px, py], index) => {
    const worldX = x + px * cos - py * sin;
    const worldY = y + px * sin + py * cos;
    if (index === 0) {
      ctx.moveTo(worldX, worldY);
    } else {
      ctx.lineTo(worldX, worldY);
    }
  });
  ctx.closePath();
}

function createBufferCanvas(width, height) {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height);
  }

  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  return null;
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
    this._starDensity =
      isFiniteNumber(options.starDensity) && options.starDensity > 0 ? options.starDensity : 1;
    this.starLayers = this.createStarLayers(this._starDensity);
    this.asteroidShapes = new WeakMap();
    this.shakeX = 0;
    this.shakeY = 0;
    this._shakeAmplitude = 0;
    this._shakeDuration = 0;
    this._shakeTimer = 0;
    this._damageFlashTimer = 0;
    this._damageFlashDuration = 0.1;
    this._lastShipDamageFlashTimer = 0;
    this._bgGradient = null;
    this._vignetteGradient = null;
    this._gradientWidth = 0;
    this._gradientHeight = 0;
    this._gridRipples = [];
    this._trackedAsteroids = new Map();
    this._shieldPulseTimer = 0;
    this._shieldPulseDuration = 0.2;
    this._chromaticAberrationTimer = 0;
    this._chromaticAberrationDuration = 0.15;
    this._postProcessWidth = 0;
    this._postProcessHeight = 0;
    this._aberrationSourceCanvas = null;
    this._aberrationSourceCtx = null;
    this._aberrationRedCanvas = null;
    this._aberrationRedCtx = null;
    this._aberrationBlueCanvas = null;
    this._aberrationBlueCtx = null;
    this._gridColumns = 0;
    this._gridRows = 0;
    this._gridPointCount = 0;
    this._gridBaseX = null;
    this._gridBaseY = null;
    this._gridCurrentX = null;
    this._gridCurrentY = null;
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = true;
    }
  }

  resize(width = this.canvas.width, height = this.canvas.height) {
    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;
    this.starLayers = this.createStarLayers(this._starDensity);
    this._bgGradient = null;
    this._vignetteGradient = null;
    this._gradientWidth = 0;
    this._gradientHeight = 0;
    this._postProcessWidth = 0;
    this._postProcessHeight = 0;
    this._aberrationSourceCanvas = null;
    this._aberrationSourceCtx = null;
    this._aberrationRedCanvas = null;
    this._aberrationRedCtx = null;
    this._aberrationBlueCanvas = null;
    this._aberrationBlueCtx = null;
    this._gridColumns = 0;
    this._gridRows = 0;
    this._gridPointCount = 0;
    this._gridBaseX = null;
    this._gridBaseY = null;
    this._gridCurrentX = null;
    this._gridCurrentY = null;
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

  flashKill(intensity = 0.25, duration = 0.12) {
    this._killFlashTimer = duration;
    this._killFlashDuration = duration;
    this._killFlashIntensity = intensity;
  }

  drawKillFlash() {
    if (!this._killFlashTimer || this._killFlashTimer <= 0) return;
    const ctx = this._ctx;
    if (!ctx) return;
    try {
      const t = this._killFlashTimer / (this._killFlashDuration || 0.12);
      const alpha = t * (this._killFlashIntensity || 0.25);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(180,240,255," + alpha + ")";
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    } catch (_) { /* ignore */ }
  }

    flashDamage(duration = this._damageFlashDuration) {
    const nextDuration = isFiniteNumber(duration) ? Math.max(0, duration) : this._damageFlashDuration;
    if (nextDuration <= 0) {
      return;
    }

    this._damageFlashDuration = nextDuration;
    this._damageFlashTimer = Math.max(this._damageFlashTimer, nextDuration);
    this.triggerChromaticAberration();
  }

  updateDamageFlash(dt, ship) {
    this._damageFlashTimer = Math.max(0, this._damageFlashTimer - dt);
    if (this._killFlashTimer > 0) this._killFlashTimer = Math.max(0, this._killFlashTimer - dt);

    const shipDamageFlashTimer = Math.max(0, ship?.damageFlashTimer ?? 0);
    if (shipDamageFlashTimer > 0 && shipDamageFlashTimer > this._lastShipDamageFlashTimer + 0.0001) {
      this.flashDamage();
      this.triggerShieldPulse();
    }
    this._lastShipDamageFlashTimer = shipDamageFlashTimer;
  }

  triggerShieldPulse(duration = this._shieldPulseDuration) {
    const nextDuration = isFiniteNumber(duration) ? Math.max(0, duration) : this._shieldPulseDuration;
    if (nextDuration <= 0) {
      return;
    }

    this._shieldPulseDuration = nextDuration;
    this._shieldPulseTimer = Math.max(this._shieldPulseTimer, nextDuration);
  }

  applyChromaticAberration() {
    if (this._chromaticAberrationTimer <= 0) return;
    const ctx = this._ctx;
    if (!ctx) return;
    const t = this._chromaticAberrationTimer / this._chromaticAberrationDuration;
    const offset = Math.round(4 * t);
    if (offset < 1) return;
    try {
      // Use lightweight overlay approach instead of pixel-by-pixel getImageData
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = t * 0.15;
      ctx.fillStyle = "rgba(255,0,0,1)";
      ctx.fillRect(offset, 0, w, h);
      ctx.fillStyle = "rgba(0,0,255,1)";
      ctx.fillRect(-offset, 0, w, h);
      ctx.restore();
    } catch (_) { /* ignore */ }
  }

  drawScanlines() {
    const ctx = this._ctx;
    if (!ctx) return;
    try {
      ctx.save();
      ctx.fillStyle = "rgba(0,0,0,0.08)";
      const h = ctx.canvas.height;
      const w = ctx.canvas.width;
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }
      ctx.restore();
    } catch (_) { /* ignore */ }
  }

  triggerChromaticAberration(duration = this._chromaticAberrationDuration) {
    const nextDuration = isFiniteNumber(duration) ? Math.max(0, duration) : this._chromaticAberrationDuration;
    if (nextDuration <= 0) {
      return;
    }

    this._chromaticAberrationDuration = nextDuration;
    this._chromaticAberrationTimer = Math.max(this._chromaticAberrationTimer, nextDuration);
  }

  addGridRipple(x = 0, y = 0, amplitude = GRID_RIPPLE_AMPLITUDE) {
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
      return;
    }

    this._gridRipples.push({
      x,
      y,
      amplitude: Math.max(0, amplitude || GRID_RIPPLE_AMPLITUDE),
      age: 0,
      duration: GRID_RIPPLE_DURATION,
      frequency: GRID_RIPPLE_FREQUENCY,
    });

    if (this._gridRipples.length > 18) {
      this._gridRipples.splice(0, this._gridRipples.length - 18);
    }
  }

  updateTransientEffects(dt, state) {
    this.updateDamageFlash(dt, state?.ship);
    this.updateGridRipples(dt);
    this.updateChromaticAberration(dt);
    this._shieldPulseTimer = Math.max(0, this._shieldPulseTimer - dt);
    this.trackAsteroidRipples(state?.asteroids);
  }

  updateGridRipples(dt) {
    if (!Array.isArray(this._gridRipples) || this._gridRipples.length === 0) {
      return;
    }

    this._gridRipples = this._gridRipples.filter((ripple) => {
      if (!ripple) {
        return false;
      }

      ripple.age = (ripple.age ?? 0) + dt;
      return ripple.age < (ripple.duration ?? GRID_RIPPLE_DURATION);
    });
  }

  updateChromaticAberration(dt) {
    this._chromaticAberrationTimer = Math.max(0, this._chromaticAberrationTimer - dt);
  }

  trackAsteroidRipples(asteroids) {
    const activeAsteroids = new Map();

    if (Array.isArray(asteroids)) {
      for (const asteroid of asteroids) {
        if (!asteroid || asteroid.active === false) {
          continue;
        }

        activeAsteroids.set(asteroid, {
          x: asteroid.x ?? 0,
          y: asteroid.y ?? 0,
          size: asteroid.size ?? "large",
        });
      }
    }

    for (const [asteroid, snapshot] of this._trackedAsteroids.entries()) {
      if (activeAsteroids.has(asteroid)) {
        continue;
      }

      if (snapshot?.size === "large") {
        this.addGridRipple(snapshot.x ?? 0, snapshot.y ?? 0, GRID_RIPPLE_AMPLITUDE);
      }
    }

    this._trackedAsteroids = activeAsteroids;
  }

  ensurePostProcessBuffers() {
    if (
      this._aberrationSourceCtx &&
      this._aberrationRedCtx &&
      this._aberrationBlueCtx &&
      this._postProcessWidth === this.width &&
      this._postProcessHeight === this.height
    ) {
      return;
    }

    this._postProcessWidth = this.width;
    this._postProcessHeight = this.height;
    this._aberrationSourceCanvas = createBufferCanvas(this.width, this.height);
    this._aberrationRedCanvas = createBufferCanvas(this.width, this.height);
    this._aberrationBlueCanvas = createBufferCanvas(this.width, this.height);
    this._aberrationSourceCtx = this._aberrationSourceCanvas?.getContext?.("2d") ?? null;
    this._aberrationRedCtx = this._aberrationRedCanvas?.getContext?.("2d") ?? null;
    this._aberrationBlueCtx = this._aberrationBlueCanvas?.getContext?.("2d") ?? null;
  }

  createStarLayers(starDensity = this._starDensity ?? 1) {
    const density = isFiniteNumber(starDensity) && starDensity > 0 ? starDensity : 1;
    this._starDensity = density;
    const layerSpecs = [
      {
        count: Math.round(84 * density),
        size: [0.7, 1.3],
        alpha: [0.08, 0.22],
        parallax: 0.025,
        color: this.palette.textLow,
        altColor: this.palette.secondaryMuted,
        glow: 3,
      },
      {
        count: Math.round(54 * density),
        size: [1.1, 1.9],
        alpha: [0.18, 0.52],
        parallax: 0.06,
        color: this.palette.textHigh,
        altColor: this.palette.primaryCyan,
        glow: 5,
      },
      {
        count: Math.round(30 * density),
        size: [1.8, 3],
        alpha: [0.45, 0.95],
        parallax: 0.12,
        color: this.palette.primaryCyan,
        altColor: this.palette.textHigh,
        glow: 7,
      },
    ];

    return layerSpecs.map((spec) => {
      const stars = Array.from({ length: spec.count }, () => ({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: randomBetween(spec.size[0], spec.size[1]),
        alpha: randomBetween(spec.alpha[0], spec.alpha[1]),
        color: Math.random() > 0.72 ? spec.altColor : spec.color,
      }));

      return {
        ...spec,
        stars,
        buffer: this.renderStarLayerBuffer(stars),
      };
    });
  }

  renderStarLayerBuffer(stars = []) {
    try {
      const buffer = createBufferCanvas(this.width, this.height);
      const bufferCtx = buffer?.getContext?.("2d") ?? null;
      if (!buffer || !bufferCtx) {
        return null;
      }

      for (const star of stars) {
        const x = star?.x ?? 0;
        const y = star?.y ?? 0;
        const size = Math.max(0.6, star?.size ?? 1);
        const color = star?.color ?? this.palette.textHigh;
        const alpha = clamp(star?.alpha ?? 0.2, 0, 1);

        bufferCtx.fillStyle = withAlpha(color, alpha * 0.18);
        bufferCtx.beginPath();
        bufferCtx.arc(x, y, size * 2, 0, TAU);
        bufferCtx.fill();

        bufferCtx.fillStyle = withAlpha(color, alpha);
        bufferCtx.beginPath();
        bufferCtx.arc(x, y, size, 0, TAU);
        bufferCtx.fill();
      }

      return buffer;
    } catch (error) {
      this.logDrawError("star layer buffer", error);
      return null;
    }
  }

  ensureGridCache() {
    const columns = Math.ceil(this.width / GRID_SPACING) + 2;
    const rows = Math.ceil(this.height / GRID_SPACING) + 2;
    const pointCount = columns * rows;

    if (
      this._gridBaseX &&
      this._gridBaseY &&
      this._gridCurrentX &&
      this._gridCurrentY &&
      this._gridColumns === columns &&
      this._gridRows === rows &&
      this._gridPointCount === pointCount
    ) {
      return;
    }

    this._gridColumns = columns;
    this._gridRows = rows;
    this._gridPointCount = pointCount;
    this._gridBaseX = new Float64Array(pointCount);
    this._gridBaseY = new Float64Array(pointCount);
    this._gridCurrentX = new Float64Array(pointCount);
    this._gridCurrentY = new Float64Array(pointCount);

    let index = 0;
    for (let row = 0; row < rows; row += 1) {
      const baseY = row * GRID_SPACING - GRID_SPACING;
      for (let column = 0; column < columns; column += 1) {
        this._gridBaseX[index] = column * GRID_SPACING - GRID_SPACING;
        this._gridBaseY[index] = baseY;
        index += 1;
      }
    }

    this._gridCurrentX.set(this._gridBaseX);
    this._gridCurrentY.set(this._gridBaseY);
  }

  collectGridEntities(gameState = {}) {
    const entities = [];

    if (gameState?.ship?.active !== false && isFiniteNumber(gameState?.ship?.x) && isFiniteNumber(gameState?.ship?.y)) {
      entities.push(gameState.ship);
    }

    if (!Array.isArray(gameState?.asteroids)) {
      return entities;
    }

    for (const asteroid of gameState.asteroids) {
      if (!asteroid || asteroid.active === false) {
        continue;
      }

      if (!isFiniteNumber(asteroid.x) || !isFiniteNumber(asteroid.y)) {
        continue;
      }

      entities.push(asteroid);
    }

    return entities;
  }

  applyEntityGridOffsets(entities = []) {
    const baseX = this._gridBaseX;
    const baseY = this._gridBaseY;
    const currentX = this._gridCurrentX;
    const currentY = this._gridCurrentY;
    const columns = this._gridColumns;
    const rows = this._gridRows;

    if (!baseX || !baseY || !currentX || !currentY || columns <= 0 || rows <= 0) {
      return;
    }

    for (const entity of entities) {
      const entityX = entity?.x;
      const entityY = entity?.y;
      if (!isFiniteNumber(entityX) || !isFiniteNumber(entityY)) {
        continue;
      }

      const minColumn = clamp(
        Math.floor((entityX - GRID_PULL_RADIUS + GRID_SPACING) / GRID_SPACING),
        0,
        columns - 1
      );
      const maxColumn = clamp(
        Math.ceil((entityX + GRID_PULL_RADIUS + GRID_SPACING) / GRID_SPACING),
        0,
        columns - 1
      );
      const minRow = clamp(
        Math.floor((entityY - GRID_PULL_RADIUS + GRID_SPACING) / GRID_SPACING),
        0,
        rows - 1
      );
      const maxRow = clamp(
        Math.ceil((entityY + GRID_PULL_RADIUS + GRID_SPACING) / GRID_SPACING),
        0,
        rows - 1
      );

      for (let row = minRow; row <= maxRow; row += 1) {
        const rowOffset = row * columns;

        for (let column = minColumn; column <= maxColumn; column += 1) {
          const index = rowOffset + column;
          const dx = entityX - baseX[index];
          const dy = entityY - baseY[index];
          const distance = Math.hypot(dx, dy);
          if (!distance || distance > GRID_PULL_RADIUS) {
            continue;
          }

          const pull = (1 - distance / GRID_PULL_RADIUS) * GRID_MAX_DISPLACEMENT;
          currentX[index] += (dx / distance) * pull;
          currentY[index] += (dy / distance) * pull;
        }
      }
    }
  }

  applyRippleGridOffsets() {
    if (!Array.isArray(this._gridRipples) || this._gridRipples.length === 0) {
      return;
    }

    const baseX = this._gridBaseX;
    const baseY = this._gridBaseY;
    const currentX = this._gridCurrentX;
    const currentY = this._gridCurrentY;
    if (!baseX || !baseY || !currentX || !currentY) {
      return;
    }

    for (const ripple of this._gridRipples) {
      const rippleX = ripple?.x;
      const rippleY = ripple?.y;
      if (!isFiniteNumber(rippleX) || !isFiniteNumber(rippleY)) {
        continue;
      }

      const age = ripple.age ?? 0;
      const duration = ripple.duration ?? GRID_RIPPLE_DURATION;
      const amplitude = ripple.amplitude ?? GRID_RIPPLE_AMPLITUDE;
      const frequency = ripple.frequency ?? GRID_RIPPLE_FREQUENCY;
      const decay = 1 - clamp(age / duration, 0, 1);

      for (let index = 0; index < this._gridPointCount; index += 1) {
        const dx = baseX[index] - rippleX;
        const dy = baseY[index] - rippleY;
        const distance = Math.hypot(dx, dy) || 1;
        const wave = Math.sin(distance * frequency - age * 16);
        const displacement = amplitude * wave * decay;

        currentX[index] += (dx / distance) * displacement;
        currentY[index] += (dy / distance) * displacement;
      }
    }
  }

  clampGridOffsets() {
    const baseX = this._gridBaseX;
    const baseY = this._gridBaseY;
    const currentX = this._gridCurrentX;
    const currentY = this._gridCurrentY;
    if (!baseX || !baseY || !currentX || !currentY) {
      return;
    }

    const maxOffset = GRID_MAX_DISPLACEMENT + GRID_RIPPLE_AMPLITUDE;
    for (let index = 0; index < this._gridPointCount; index += 1) {
      const dx = currentX[index] - baseX[index];
      const dy = currentY[index] - baseY[index];
      const distance = Math.hypot(dx, dy);
      if (distance <= maxOffset || distance === 0) {
        continue;
      }

      const scale = maxOffset / distance;
      currentX[index] = baseX[index] + dx * scale;
      currentY[index] = baseY[index] + dy * scale;
    }
  }

  draw(gameState = {}, dt = 1 / 60) {
    this._currentFps = window.__debug?.fps ?? 60;
    const frameDt = isFiniteNumber(dt) && dt > 0 ? dt : 1 / 60;
    this.time += frameDt;
    this.updateShake(frameDt);
    const state = this.normalizeState(gameState);
    this.updateTransientEffects(frameDt, state);

    const { ctx } = this;
    if (!ctx) {
      return;
    }

    ctx.save();
    try {
      ctx.translate(this.shakeX, this.shakeY);
      this.safeDraw("background", () => this.drawBackground(state));
      this.safeDraw("particles", () => this.drawParticles(state.particles, state.combo));
      this.safeDraw("asteroids", () => this.drawAsteroids(state.asteroids));
      this.safeDraw("threat indicators", () =>
        this.drawThreatIndicators(state.asteroids, state.screenWidth, state.screenHeight)
      );
      this.safeDraw("crystals", () => this.drawCrystals(state.crystals));
      this.safeDraw("bullets", () => this.drawBullets(state.bullets));
      this.safeDraw("ship", () => this.drawShip(state.ship, state));
    } catch (error) {
      this.logDrawError("frame", error);
    } finally {
      ctx.restore();
    }

    this.safeDraw("low health vignette", () => this.drawLowHealthVignette(state));
    if (state.bannerText) {
      this.safeDraw("banner", () => this.drawBanner(state.bannerText));
    }
    this.safeDraw("hull integrity", () => this.drawHullIntegrity(state));
    this.safeDraw("damage flash", () => this.drawDamageFlash());
    this.safeDraw("kill flash", () => this.drawKillFlash());
    this.safeDraw("chromatic aberration", () => this.applyChromaticAberration());
    this.safeDraw("scanlines", () => this.drawScanlines());
  }

  normalizeState(gameState) {
    const ship = gameState.ship ?? null;
    const maxShield =
      isFiniteNumber(gameState.maxShield) && gameState.maxShield > 0
        ? gameState.maxShield
        : ship?.stats?.shieldMax ?? 100;
    const shield = isFiniteNumber(gameState.shield) ? gameState.shield : ship?.shield ?? 0;

    return {
      bullets: Array.isArray(gameState.bullets) ? gameState.bullets : [],
      asteroids: Array.isArray(gameState.asteroids) ? gameState.asteroids : [],
      crystals: Array.isArray(gameState.crystals) ? gameState.crystals : [],
      particles: Array.isArray(gameState.particles) ? gameState.particles : [],
      screenWidth: isFiniteNumber(gameState.screenWidth) && gameState.screenWidth > 0 ? gameState.screenWidth : this.width,
      screenHeight: isFiniteNumber(gameState.screenHeight) && gameState.screenHeight > 0 ? gameState.screenHeight : this.height,
      ship,
      bannerText: gameState.bannerText ?? gameState.waveMessage ?? "",
      shield,
      maxShield,
      combo: Math.max(0, gameState.combo ?? 0),
      comboTimer: Math.max(0, gameState.comboTimer ?? 0),
    };
  }

  getHullMetrics(gameState) {
    const maxHull = Math.max(1, gameState.maxShield ?? gameState.ship?.stats?.shieldMax ?? 100);
    const hull = clamp(gameState.shield ?? gameState.ship?.shield ?? 0, 0, maxHull);
    return {
      hull,
      maxHull,
      ratio: clamp(hull / maxHull, 0, 1),
    };
  }

  getHullColorProfile(ratio) {
    if (ratio <= 0.15) {
      return {
        start: mixColors(this.palette.dangerRed, this.palette.textHigh, 0.22),
        end: this.palette.dangerRed,
        glow: this.palette.dangerRed,
      };
    }

    if (ratio <= 0.4) {
      return {
        start: mixColors(this.palette.accentGold, this.palette.textHigh, 0.18),
        end: this.palette.accentGold,
        glow: this.palette.accentGold,
      };
    }

    return {
      start: mixColors(this.palette.primaryCyan, this.palette.textHigh, 0.18),
      end: this.palette.primaryCyan,
      glow: this.palette.primaryCyan,
    };
  }

  drawBackground(gameState) {
    const { ctx } = this;
    const ship = gameState.ship;
    const shipX = ship?.x ?? this.width * 0.5;
    const shipY = ship?.y ?? this.height * 0.5;
    const offsetX = shipX - this.width * 0.5;
    const offsetY = shipY - this.height * 0.5;
    const overscan = Math.ceil(Math.max(Math.abs(this.shakeX), Math.abs(this.shakeY), 24));

    this.ensureBackgroundGradients();

    ctx.fillStyle = this._bgGradient;
    ctx.fillRect(-overscan, -overscan, this.width + overscan * 2, this.height + overscan * 2);

    this.drawNebula(offsetX, offsetY);
    this.drawStarLayers(offsetX, offsetY);
    this.drawReactiveGrid(gameState);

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
    background.addColorStop(0, this.palette.bgVoid);
    background.addColorStop(0.52, this.palette.bgPanel);
    background.addColorStop(1, this.palette.secondaryMuted);
    this._bgGradient = background;

    const vignette = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      Math.min(this.width, this.height) * 0.14,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.74
    );
    vignette.addColorStop(0, withAlpha(this.palette.bgVoid, 0));
    vignette.addColorStop(1, withAlpha(this.palette.bgVoid, 0.62));
    this._vignetteGradient = vignette;
  }

  drawNebula(offsetX, offsetY) {
    const { ctx } = this;
    const nebulae = [
      {
        x: this.width * 0.24 - offsetX * 0.028,
        y: this.height * 0.3 - offsetY * 0.018,
        radius: 220,
        color: withAlpha(this.palette.primaryCyan, 0.08),
      },
      {
        x: this.width * 0.8 - offsetX * 0.036,
        y: this.height * 0.68 - offsetY * 0.024,
        radius: 260,
        color: withAlpha(this.palette.comboMagenta, 0.055),
      },
      {
        x: this.width * 0.58 - offsetX * 0.018,
        y: this.height * 0.18 - offsetY * 0.014,
        radius: 170,
        color: withAlpha(this.palette.accentGold, 0.05),
      },
    ];

    ctx.save();
    try {
      ctx.globalCompositeOperation = "lighter";

      for (const nebula of nebulae) {
        const gradient = ctx.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.radius);
        gradient.addColorStop(0, nebula.color);
        gradient.addColorStop(1, withAlpha(this.palette.bgVoid, 0));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(nebula.x, nebula.y, nebula.radius, 0, TAU);
        ctx.fill();
      }
    } finally {
      ctx.restore();
    }
  }

  drawStarLayers(offsetX, offsetY) {
    const { ctx } = this;
    ctx.save();
    try {
      for (const layer of this.starLayers) {
        const buffer = layer?.buffer;
        const layerWidth = buffer?.width ?? this.width;
        const layerHeight = buffer?.height ?? this.height;
        if (!buffer || layerWidth <= 0 || layerHeight <= 0) {
          continue;
        }

        const drawX = -wrap(offsetX * (layer.parallax ?? 0), layerWidth);
        const drawY = -wrap(offsetY * (layer.parallax ?? 0) * 0.72, layerHeight);

        for (let x = drawX; x < this.width; x += layerWidth) {
          for (let y = drawY; y < this.height; y += layerHeight) {
            ctx.drawImage(buffer, x, y, layerWidth, layerHeight);
          }
        }
      }
    } finally {
      ctx.restore();
    }
  }

  drawReactiveGrid(gameState = {}) {
    const { ctx } = this;
    this.ensureGridCache();

    const columns = this._gridColumns;
    const rows = this._gridRows;
    const pointCount = this._gridPointCount;
    const baseX = this._gridBaseX;
    const baseY = this._gridBaseY;
    const currentX = this._gridCurrentX;
    const currentY = this._gridCurrentY;
    if (!baseX || !baseY || !currentX || !currentY || columns <= 0 || rows <= 0) {
      return;
    }

    currentX.set(baseX);
    currentY.set(baseY);
    this.applyEntityGridOffsets(this.collectGridEntities(gameState));
    this.applyRippleGridOffsets();
    this.clampGridOffsets();

    ctx.save();
    try {
      ctx.strokeStyle = withAlpha("#003333", 0.92);
      ctx.fillStyle = withAlpha("#003333", 0.8);
      ctx.lineWidth = 1;
      ctx.shadowColor = withAlpha("#003333", 0.75);
      ctx.shadowBlur = 6;

      ctx.beginPath();
      for (let row = 0; row < rows; row += 1) {
        const rowOffset = row * columns;
        ctx.moveTo(currentX[rowOffset], currentY[rowOffset]);

        for (let column = 1; column < columns; column += 1) {
          const index = rowOffset + column;
          ctx.lineTo(currentX[index], currentY[index]);
        }
      }

      for (let column = 0; column < columns; column += 1) {
        ctx.moveTo(currentX[column], currentY[column]);

        for (let row = 1; row < rows; row += 1) {
          const index = row * columns + column;
          ctx.lineTo(currentX[index], currentY[index]);
        }
      }
      ctx.stroke();

      ctx.shadowBlur = 0;
      for (let index = 0; index < pointCount; index += 1) {
        ctx.fillRect(currentX[index] - 0.6, currentY[index] - 0.6, 1.2, 1.2);
      }
    } finally {
      ctx.restore();
    }
  }

  getGridPointOffset(baseX, baseY, entities = []) {
    let offsetX = 0;
    let offsetY = 0;

    for (const entity of entities) {
      const entityX = entity?.x;
      const entityY = entity?.y;
      if (!isFiniteNumber(entityX) || !isFiniteNumber(entityY)) {
        continue;
      }

      const dx = entityX - baseX;
      const dy = entityY - baseY;
      const distance = Math.hypot(dx, dy);
      if (!distance || distance > GRID_PULL_RADIUS) {
        continue;
      }

      const pull = (1 - distance / GRID_PULL_RADIUS) * GRID_MAX_DISPLACEMENT;
      offsetX += (dx / distance) * pull;
      offsetY += (dy / distance) * pull;
    }

    if (Array.isArray(this._gridRipples)) {
      for (const ripple of this._gridRipples) {
        const rippleX = ripple?.x;
        const rippleY = ripple?.y;
        if (!isFiniteNumber(rippleX) || !isFiniteNumber(rippleY)) {
          continue;
        }

        const dx = baseX - rippleX;
        const dy = baseY - rippleY;
        const distance = Math.hypot(dx, dy) || 1;
        const decay = 1 - clamp((ripple.age ?? 0) / (ripple.duration ?? GRID_RIPPLE_DURATION), 0, 1);
        const wave = Math.sin(distance * (ripple.frequency ?? GRID_RIPPLE_FREQUENCY) - (ripple.age ?? 0) * 16);
        const displacement = (ripple.amplitude ?? GRID_RIPPLE_AMPLITUDE) * wave * decay;

        offsetX += (dx / distance) * displacement;
        offsetY += (dy / distance) * displacement;
      }
    }

    const maxOffset = GRID_MAX_DISPLACEMENT + GRID_RIPPLE_AMPLITUDE;
    const distance = Math.hypot(offsetX, offsetY);
    if (distance > maxOffset && distance > 0) {
      const scale = maxOffset / distance;
      offsetX *= scale;
      offsetY *= scale;
    }

    return {
      x: offsetX,
      y: offsetY,
    };
  }

  drawLowHealthVignette(gameState) {
    const { ctx } = this;
    const { ratio } = this.getHullMetrics(gameState);
    if (ratio >= 0.25) {
      return;
    }

    const intensity = clamp((0.25 - ratio) / 0.25, 0, 1);
    const pulse = 0.7 + (Math.sin(this.time * 5.5) * 0.5 + 0.5) * 0.6;
    const edgeAlpha = intensity * (0.08 + pulse * 0.08);
    const centerX = this.width * 0.5;
    const centerY = this.height * 0.5;
    const gradient = ctx.createRadialGradient(
      centerX,
      centerY,
      Math.min(this.width, this.height) * 0.34,
      centerX,
      centerY,
      Math.max(this.width, this.height) * 0.82
    );

    gradient.addColorStop(0, withAlpha(this.palette.dangerRed, 0));
    gradient.addColorStop(0.72, withAlpha(this.palette.dangerRed, edgeAlpha * 0.18));
    gradient.addColorStop(1, withAlpha(this.palette.dangerRed, edgeAlpha));

    ctx.save();
    try {
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.strokeStyle = withAlpha(this.palette.dangerRed, edgeAlpha * 0.72);
      ctx.lineWidth = 18;
      ctx.shadowColor = withAlpha(this.palette.dangerRed, edgeAlpha);
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.roundRect(18, 18, this.width - 36, this.height - 36, 28);
      ctx.stroke();
    } finally {
      ctx.restore();
    }
  }

  drawDamageFlash() {
    if (this._damageFlashTimer <= 0) {
      return;
    }

    const { ctx } = this;
    ctx.save();
    try {
      ctx.fillStyle = withAlpha(this.palette.dangerRed, 0.15);
      ctx.fillRect(0, 0, this.width, this.height);
    } finally {
      ctx.restore();
    }
  }

  drawHullIntegrity(gameState) {
    const { ctx } = this;
    const { hull, maxHull, ratio } = this.getHullMetrics(gameState);
    const barWidth = 240;
    const barHeight = 14;
    const x = this.width * 0.5 - barWidth * 0.5;
    const y = this.height - 42;
    const colors = this.getHullColorProfile(ratio);
    const pulse = ratio <= 0.15 ? 0.82 + (Math.sin(this.time * 7) * 0.5 + 0.5) * 0.3 : 1;

    ctx.save();
    try {
      ctx.fillStyle = withAlpha(this.palette.bgPanel, 0.88);
      ctx.strokeStyle = withAlpha(colors.glow, 0.3);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x - 18, y - 22, barWidth + 36, 50, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = withAlpha(this.palette.secondaryMuted, 0.9);
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 8);
      ctx.fill();

      const fillWidth = Math.max(0, barWidth * ratio);
      if (fillWidth > 0) {
        const gradient = ctx.createLinearGradient(x, y, x + fillWidth, y);
        gradient.addColorStop(0, colors.start);
        gradient.addColorStop(1, colors.end);
        ctx.fillStyle = gradient;
        ctx.shadowColor = colors.glow;
        ctx.shadowBlur = 18 * pulse;
        ctx.beginPath();
        ctx.roundRect(x, y, Math.max(6, fillWidth), barHeight, Math.min(8, barHeight * 0.5));
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 12px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
      ctx.fillStyle = withAlpha(this.palette.textLow, 0.96);
      ctx.fillText("HULL INTEGRITY", this.width * 0.5, y - 11);

      ctx.textAlign = "right";
      ctx.fillStyle = colors.end;
      ctx.fillText(`${Math.round((hull / Math.max(1, maxHull)) * 100)}%`, x + barWidth, y - 11);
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
    const shipStroke = damageFlashActive ? this.palette.dangerRed : this.palette.primaryCyan;
    const shipFill = damageFlashActive
      ? withAlpha(this.palette.dangerRed, 0.18)
      : withAlpha(this.palette.primaryCyan, 0.14);
    const cockpitFill = damageFlashActive ? this.palette.textHigh : this.palette.textHigh;
    const shipShadow = damageFlashActive ? this.palette.dangerRed : this.palette.primaryCyan;

    ctx.save();
    try {
      ctx.translate(ship.x ?? this.width * 0.5, ship.y ?? this.height * 0.5);
      ctx.rotate(normalizeRotation(ship.rotation));
      ctx.globalAlpha = blinkAlpha;

      if (thrustIntensity > 0) {
        const flameLength = radius * (1.2 + 0.45 * Math.sin(this.time * 34)) * thrustIntensity;
        ctx.fillStyle = withAlpha(this.palette.accentGold, 0.88);
        ctx.shadowColor = mixColors(this.palette.accentGold, this.palette.dangerRed, 0.18);
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(-radius * 1.05, 0);
        ctx.lineTo(-radius * 0.35, radius * 0.4);
        ctx.lineTo(-radius - flameLength, 0);
        ctx.lineTo(-radius * 0.35, -radius * 0.4);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = withAlpha(this.palette.textHigh, 0.92);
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
        ctx.strokeStyle = withAlpha(this.palette.primaryCyan, 0.08 + shieldRatio * 0.18);
        ctx.lineWidth = 2.4;
        ctx.shadowColor = this.palette.primaryCyan;
        ctx.shadowBlur = 24;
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
        ctx.fillStyle = withAlpha(this.palette.asteroidFill, 0.32);
        ctx.strokeStyle = this.palette.asteroid;
        ctx.lineWidth = asteroid.size === "small" ? 1.5 : 2.2;
        ctx.shadowColor = withAlpha(this.palette.textLow, 0.24);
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
          ctx.strokeStyle = withAlpha(this.palette.textHigh, 0.12);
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
        ctx.shadowColor = this.palette.accentGold;
        ctx.shadowBlur = profile.glow;
        ctx.fillStyle = withAlpha(this.palette.accentGold, value >= 3 ? 0.42 : 0.32);
        ctx.strokeStyle = this.palette.accentGold;
        ctx.lineWidth = value >= 3 ? 2.2 : 1.8;
        drawDiamond(ctx, size);
        ctx.fill();
        ctx.stroke();

        if (value >= 3) {
          ctx.globalAlpha = fadeAlpha * 0.55;
          ctx.strokeStyle = withAlpha(this.palette.textHigh, 0.9);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, size * 1.55 + Math.sin(this.time * 5 + (crystal.y ?? 0) * 0.015) * 1.4, 0, TAU);
          ctx.stroke();
        }

        const sparkleCycle = (((this.time + (crystal.x ?? 0) * 0.01 + (crystal.y ?? 0) * 0.013) % 1.5) + 1.5) % 1.5;
        const sparkleRatio = sparkleCycle / 1.5;
        const sparklePulse = Math.pow(Math.max(0, 1 - Math.abs(sparkleRatio - 0.5) / 0.22), 1.7);
        if (sparklePulse > 0.01) {
          const flareLength = size * (1.1 + sparklePulse * 0.9);
          ctx.save();
          ctx.rotate(sparkleRatio * TAU);
          ctx.globalAlpha = fadeAlpha * sparklePulse * 0.92;
          ctx.strokeStyle = this.palette.textHigh;
          ctx.lineWidth = value >= 3 ? 1.6 : 1.2;
          ctx.shadowColor = this.palette.textHigh;
          ctx.shadowBlur = profile.glow * 0.7;
          ctx.beginPath();
          ctx.moveTo(-flareLength, 0);
          ctx.lineTo(flareLength, 0);
          ctx.moveTo(0, -flareLength);
          ctx.lineTo(0, flareLength);
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = this.palette.textHigh;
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

    if (!Array.isArray(bullets) || bullets.length === 0) {
      return;
    }

    const heads = [];
    let hasTrails = false;

    ctx.save();
    try {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = withAlpha(this.palette.primaryCyan, 0.52);
      ctx.beginPath();

      for (const bullet of bullets) {
        try {
          if (!bullet || bullet.active === false) {
            continue;
          }

          const x = isFiniteNumber(bullet.x) ? bullet.x : 0;
          const y = isFiniteNumber(bullet.y) ? bullet.y : 0;
          const radius = bullet.radius ?? 2.8;
          if (!Array.isArray(bullet._trail)) {
            bullet._trail = [];
          }

          const lastPoint = bullet._trail[bullet._trail.length - 1];
          if (!lastPoint || lastPoint.x !== x || lastPoint.y !== y) {
            bullet._trail.push({ x, y });
            while (bullet._trail.length > 6) {
              bullet._trail.shift();
            }
          }

          if (bullet._trail.length > 1) {
            const startIndex = Math.max(0, bullet._trail.length - 4);
            const startPoint = bullet._trail[startIndex];
            ctx.moveTo(startPoint?.x ?? x, startPoint?.y ?? y);
            for (let index = startIndex + 1; index < bullet._trail.length; index += 1) {
              const point = bullet._trail[index];
              ctx.lineTo(point?.x ?? x, point?.y ?? y);
            }
            hasTrails = true;
          } else {
            const vx = bullet.vx ?? 0;
            const vy = bullet.vy ?? 0;
            const speed = Math.hypot(vx, vy);
            if (speed > 0.01) {
              const tailLength = Math.max(radius * 2.2, Math.min(14, speed * 0.02));
              ctx.moveTo(x - (vx / speed) * tailLength, y - (vy / speed) * tailLength);
              ctx.lineTo(x, y);
              hasTrails = true;
            }
          }

          heads.push({ x, y, radius });
        } catch (error) {
          this.logDrawError("bullet batch item", error);
        }
      }

      if (hasTrails) {
        ctx.globalCompositeOperation = "lighter";
        ctx.stroke();
      }

      if (heads.length > 0) {
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = withAlpha(this.palette.primaryCyan, 0.22);
        ctx.beginPath();
        for (const head of heads) {
          ctx.moveTo(head.x + head.radius * 2.2, head.y);
          ctx.arc(head.x, head.y, head.radius * 2.2, 0, TAU);
        }
        ctx.fill();

        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = this.palette.textHigh;
        ctx.beginPath();
        for (const head of heads) {
          ctx.moveTo(head.x + head.radius * 1.2, head.y);
          ctx.arc(head.x, head.y, head.radius * 1.2, 0, TAU);
        }
        ctx.fill();
      }
    } finally {
      ctx.restore();
    }
  }

  drawParticles(particles, combo = 0) {
    const { ctx } = this;
    const comboActive = combo >= 3;
    const batches = {
      streak: [],
      ring: [],
      diamond: [],
      glow: [],
    };

    for (const particle of particles) {
      try {
        if (!particle || particle.active === false) {
          continue;
        }

        const maxLife = Math.max(0.0001, particle.maxLife ?? particle.life ?? 1);
        const lifeRatio = clamp((particle.life ?? maxLife) / maxLife, 0, 1);
        const alpha = clamp((particle.alpha ?? 1) * lifeRatio, 0, 1);
        if (alpha <= 0) {
          continue;
        }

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

        const shape =
          particle.shape === "streak" || particle.shape === "ring" || particle.shape === "diamond"
            ? particle.shape
            : "glow";

        batches[shape].push({
          x: particle.x ?? 0,
          y: particle.y ?? 0,
          alpha,
          size,
          fillColor,
          glowColor,
          rotation: normalizeRotation(particle.rotation),
          lineWidth: particle.lineWidth ?? 1.2,
          length: particle.length ?? Math.max(4, size * 2.8),
          angle: normalizeRotation(particle.rotation) + Math.atan2(particle.vy ?? 0, particle.vx ?? 0),
        });
      } catch (error) {
        this.logDrawError("particle batch item", error);
      }
    }

    ctx.save();
    try {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      for (const shape of ["streak", "ring", "diamond", "glow"]) {
        for (const particle of batches[shape]) {
          ctx.globalAlpha = particle.alpha;

          if (shape === "streak") {
            ctx.strokeStyle = particle.fillColor;
            ctx.lineWidth = particle.lineWidth;
            ctx.beginPath();
            ctx.moveTo(
              particle.x - Math.cos(particle.angle) * particle.length,
              particle.y - Math.sin(particle.angle) * particle.length
            );
            ctx.lineTo(particle.x, particle.y);
            ctx.stroke();
          } else if (shape === "ring") {
            ctx.strokeStyle = particle.fillColor;
            ctx.lineWidth = particle.lineWidth;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size * 1.5, 0, TAU);
            ctx.stroke();
          } else if (shape === "diamond") {
            ctx.fillStyle = particle.fillColor;
            traceDiamondPath(ctx, particle.x, particle.y, particle.size, particle.rotation);
            ctx.fill();
          } else {
            ctx.fillStyle = particle.fillColor;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size, 0, TAU);
            ctx.fill();
          }
        }
      }

      ctx.globalCompositeOperation = "lighter";
      for (const shape of ["streak", "ring", "diamond", "glow"]) {
        for (const particle of batches[shape]) {
          ctx.globalAlpha = particle.alpha * 0.2;

          if (shape === "streak") {
            ctx.strokeStyle = particle.glowColor;
            ctx.lineWidth = particle.lineWidth * 1.6;
            ctx.beginPath();
            ctx.moveTo(
              particle.x - Math.cos(particle.angle) * particle.length * 2,
              particle.y - Math.sin(particle.angle) * particle.length * 2
            );
            ctx.lineTo(particle.x, particle.y);
            ctx.stroke();
          } else if (shape === "ring") {
            ctx.strokeStyle = particle.glowColor;
            ctx.lineWidth = Math.max(1, particle.lineWidth * 1.6);
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size * 3, 0, TAU);
            ctx.stroke();
          } else if (shape === "diamond") {
            ctx.fillStyle = particle.glowColor;
            traceDiamondPath(ctx, particle.x, particle.y, particle.size * 2, particle.rotation);
            ctx.fill();
          } else {
            ctx.fillStyle = particle.glowColor;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size * 2, 0, TAU);
            ctx.fill();
          }
        }
      }
    } finally {
      ctx.restore();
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
      ctx.fillStyle = withAlpha(this.palette.dangerRed, 0.72);
      ctx.shadowColor = withAlpha(this.palette.dangerRed, 0.45);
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
      ctx.fillStyle = withAlpha(this.palette.bgPanel, 0.86);
      ctx.strokeStyle = withAlpha(this.palette.primaryCyan, 0.5);
      ctx.lineWidth = 2;
      ctx.shadowColor = this.palette.primaryCyan;
      ctx.shadowBlur = 18;
      const width = 260;
      const height = 56;
      ctx.beginPath();
      ctx.roundRect(-width / 2, -height / 2, width, height, 16);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = this.palette.textHigh;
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
