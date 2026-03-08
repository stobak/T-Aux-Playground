import { generateAsteroidMeshes } from "./asteroid-meshes.js";

const TAU = Math.PI * 2;

const VOID_NEON_PALETTE = Object.freeze({
  primaryCyan: "#00F0FF",
  accentGold: "#FFD700",
  dangerRed: "#FF3E3E",
  comboMagenta: "#FF00FF",
  bgVoid: "#020408",
  bgPanel: "#0B121B",
  secondaryMuted: "#1A2B3C",
  textHigh: "#F0F9FF",
  textLow: "#6B8BA4",
});

const INSTANCE_LIMITS = Object.freeze({
  bullets: 500,
  asteroids: 100,
  crystals: 50,
  particles: 800,
  ship: 1,
});

const GRID_SPACING = 64;
const GRID_PULL_RADIUS = 160;
const GRID_MAX_ENTITIES = 64;
const GRID_MAX_RIPPLES = 16;
const GRID_RIPPLE_AMPLITUDE = 120;
const GRID_RIPPLE_DURATION = 1.4;
const GRID_RIPPLE_FREQUENCY = 0.08;

const STAR_COUNT = 220;
const NEBULA_COUNT = 18;

const SPRITE_SHAPE_CIRCLE = 0;
const SPRITE_SHAPE_SHIP = 1;
const SPRITE_SHAPE_ASTEROID = 2;
const SPRITE_SHAPE_DIAMOND = 3;

const PARTICLE_SHAPE_GLOW = 0;
const PARTICLE_SHAPE_STREAK = 1;
const PARTICLE_SHAPE_RING = 2;
const PARTICLE_SHAPE_DIAMOND = 3;

const SPRITE_INSTANCE_STRIDE = 9;
const PARTICLE_INSTANCE_STRIDE = 12;
const ASTEROID_3D_INSTANCE_STRIDE = 12; // pos2 + size1 + tumble3 + color4 + healthRatio1 + entityType1
const ASTEROID_MESH_VARIANTS = 5;

const DEFAULT_DAMAGE_FLASH_DURATION = 0.1;
const DEFAULT_SHIELD_PULSE_DURATION = 0.2;
const DEFAULT_CHROMATIC_DURATION = 0.15;

const ASTEROID_COLOR_MAP = Object.freeze({
  large: "#FF00FF",
  medium: "#FFD700",
  small: "#00F0FF",
  mine: "#FF3E3E",
  boss: "#F0F9FF",
});

const IDENTITY_RIPPLE = Object.freeze([0, 0, 0, 0]);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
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

function getHost() {
  return typeof window !== "undefined" ? window : globalThis;
}

function pushRendererError(label, error, extra = null) {
  const host = getHost();
  host.__errors = Array.isArray(host.__errors) ? host.__errors : [];
  host.__errors.push({
    time: Date.now(),
    source: "Renderer",
    label,
    error: error?.message ?? String(error),
    stack: error?.stack ?? null,
    extra,
  });
}

function ensureDebugChannel() {
  const host = getHost();
  host.__debug = typeof host.__debug === "object" && host.__debug !== null ? host.__debug : {};
  return host.__debug;
}

function expandHex(hex) {
  if (hex.length === 3) {
    return hex.split("").map((value) => value + value).join("");
  }

  if (hex.length === 4) {
    return hex.split("").map((value) => value + value).join("");
  }

  return hex;
}

function parseColorToArray(color, fallback = [1, 1, 1, 1]) {
  if (Array.isArray(color)) {
    return [
      clamp(Number(color[0]) || 0, 0, 1),
      clamp(Number(color[1]) || 0, 0, 1),
      clamp(Number(color[2]) || 0, 0, 1),
      clamp(Number(color[3] ?? 1), 0, 1),
    ];
  }

  if (typeof color !== "string") {
    return fallback.slice();
  }

  const normalized = color.trim();
  if (!normalized) {
    return fallback.slice();
  }

  if (normalized.startsWith("#")) {
    const expanded = expandHex(normalized.slice(1));
    if (expanded.length !== 6 && expanded.length !== 8) {
      return fallback.slice();
    }

    const value = Number.parseInt(expanded, 16);
    if (!Number.isFinite(value)) {
      return fallback.slice();
    }

    if (expanded.length === 8) {
      return [
        ((value >> 24) & 255) / 255,
        ((value >> 16) & 255) / 255,
        ((value >> 8) & 255) / 255,
        (value & 255) / 255,
      ];
    }

    return [
      ((value >> 16) & 255) / 255,
      ((value >> 8) & 255) / 255,
      (value & 255) / 255,
      1,
    ];
  }

  const rgbaMatch = normalized.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*(?:,\s*(\d+(?:\.\d+)?)\s*)?\)$/i
  );
  if (!rgbaMatch) {
    return fallback.slice();
  }

  return [
    clamp(Number.parseFloat(rgbaMatch[1]) / 255, 0, 1),
    clamp(Number.parseFloat(rgbaMatch[2]) / 255, 0, 1),
    clamp(Number.parseFloat(rgbaMatch[3]) / 255, 0, 1),
    clamp(Number.parseFloat(rgbaMatch[4] ?? "1"), 0, 1),
  ];
}

function normalizePalette(overrides = {}) {
  const merged = {
    ...VOID_NEON_PALETTE,
    ...overrides,
  };

  if (typeof overrides.background === "string") {
    merged.bgVoid = overrides.background;
  }

  if (typeof overrides.backgroundAccent === "string") {
    merged.bgPanel = overrides.backgroundAccent;
  }

  if (typeof overrides.cyan === "string") {
    merged.primaryCyan = overrides.cyan;
  }

  if (typeof overrides.gold === "string") {
    merged.accentGold = overrides.gold;
  }

  if (typeof overrides.explosion === "string") {
    merged.dangerRed = overrides.explosion;
  }

  return merged;
}

function createProjectionMatrix(width, height, tx = 0, ty = 0) {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  return new Float32Array([
    2 / safeWidth, 0, 0,
    0, -2 / safeHeight, 0,
    -1 + ((tx * 2) / safeWidth), 1 - ((ty * 2) / safeHeight), 1,
  ]);
}

function pickAsteroidColor(asteroid, fallback) {
  const key = String(asteroid?.size ?? asteroid?.entityType ?? "").toLowerCase();
  return ASTEROID_COLOR_MAP[key] ?? fallback;
}

function getThrustIntensity(ship) {
  if (!ship) {
    return 0;
  }

  if (ship.thrusting || ship.isThrusting || ship.accelerating || ship.engineOn) {
    return 1;
  }

  if (isFiniteNumber(ship.thrust) && ship.thrust > 0) {
    return clamp(ship.thrust, 0, 1);
  }

  if (isFiniteNumber(ship.throttle) && ship.throttle > 0) {
    return clamp(ship.throttle, 0, 1);
  }

  const speed = Math.hypot(ship.vx ?? 0, ship.vy ?? 0);
  return clamp(speed / 320, 0, 1);
}

function wrapValue(value, span) {
  if (!isFiniteNumber(span) || span <= 0) {
    return value;
  }

  const wrapped = value % span;
  return wrapped < 0 ? wrapped + span : wrapped;
}

function sortByInfluence(candidates) {
  candidates.sort((left, right) => {
    const leftScore = (left.radius ?? 0) * (left.intensity ?? 0);
    const rightScore = (right.radius ?? 0) * (right.intensity ?? 0);
    return rightScore - leftScore;
  });
  return candidates;
}

class Renderer {
  constructor(canvas, options = {}) {
    if (!canvas) {
      throw new Error("Renderer requires a canvas element.");
    }

    this.canvas = canvas;
    this.options = options;
    this.palette = normalizePalette(options.palette ?? {});
    this.paletteFloat = {};
    for (const [key, value] of Object.entries(this.palette)) {
      this.paletteFloat[key] = parseColorToArray(value);
    }

    this.width = options.width ?? canvas.width ?? 1024;
    this.height = options.height ?? canvas.height ?? 768;
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    this.gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });

    this.ctx = null;
    this.time = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this._shakeAmplitude = 0;
    this._shakeDuration = 0;
    this._shakeTimer = 0;
    this._damageFlashTimer = 0;
    this._damageFlashDuration = DEFAULT_DAMAGE_FLASH_DURATION;
    this._shieldPulseTimer = 0;
    this._shieldPulseDuration = DEFAULT_SHIELD_PULSE_DURATION;
    this._chromaticAberrationTimer = 0;
    this._chromaticAberrationDuration = DEFAULT_CHROMATIC_DURATION;
    this._killFlashTimer = 0;
    this._killFlashDuration = 0.12;
    this._killFlashIntensity = 0.25;
    this._lastShipDamageFlashTimer = 0;
    this._gridRipples = [];
    this._trackedAsteroids = new Map();
    this._projectionMatrix = createProjectionMatrix(this.width, this.height);
    this._backgroundOffset = new Float32Array([0, 0]);
    this._gridEntityData = new Float32Array(GRID_MAX_ENTITIES * 4);
    this._gridRippleData = new Float32Array(GRID_MAX_RIPPLES * 4);
    this._particleFallbackBuffer = new Float32Array(INSTANCE_LIMITS.particles * PARTICLE_INSTANCE_STRIDE);
    this._quadVertices = null;
    this._fullScreenVertices = null;
    this._drawCalls = 0;
    this._glErrors = 0;
    this._currentBlendMode = "alpha";
    this._currentViewportWidth = this.width;
    this._currentViewportHeight = this.height;
    this.particles = options.particles ?? null;

    // Keep the active draw implementation on the instance so particles.js prototype patching
    // does not replace the WebGL path before Agent 2 lands its rewrite.
    this.drawParticles = this._drawParticles.bind(this);

    this._spritePrograms = null;
    this._backgroundProgram = null;
    this._particleProgram = null;
    this._bloomProgram = null;
    this._postProgram = null;
    this._gridProgram = null;
    this._asteroid3dProgram = null;
    this._asteroid3dMeshes = null;
    this._asteroid3dInstanceBuffer = null;
    this._asteroid3dInstanceData = new Float32Array(INSTANCE_LIMITS.asteroids * ASTEROID_3D_INSTANCE_STRIDE);

    this.gridTuning = {
      warpStrength: 0.06,
      rippleStrength: 1.8,
      gridAlpha: 0.115,
      haloStrength: 0.49,
      lineWidth: 1,
      dotScale: 2,
      stressGlow: 8,
      rippleDecay: 3.5,
      rippleDuration: 2.0,
    };
    this._fullScreenVao = null;
    this._fullScreenVbo = null;
    this._starVao = null;
    this._starVbo = null;
    this._starCount = 0;
    this._nebulaVao = null;
    this._nebulaVbo = null;
    this._nebulaCount = 0;
    this._spriteQuadVao = null;
    this._spriteQuadVbo = null;
    this._spriteBatches = {};
    this._particleBatch = null;
    this._framebuffers = {
      scene: null,
      bright: null,
      blur: null,
      composite: null,
    };
    this._bloomFailed = false;
    this._pointSizeRange = [1, 64];

    if (!this.gl) {
      const error = new Error("WebGL 2 not supported, renderer inactive.");
      console.warn("[Renderer] WebGL 2 not supported, renderer inactive.");
      this.logError("init", error);
      return;
    }

    this._pointSizeRange = this.safeGL("point size range", () => this.gl.getParameter(this.gl.ALIASED_POINT_SIZE_RANGE)) ?? [1, 64];
    this.safeGL("init", () => {
      this.initGLState();
      this.createPrograms();
      this.createFullScreenGeometry();
      this.createSpriteGeometry();
      this.createStarfieldGeometry();
      this.createInstanceBuffers();
      this.createAsteroid3dGeometry();
      this.resize(this.width, this.height);
    });
  }

  getContext() {
    return this.gl;
  }

  logError(label, error, extra = null) {
    pushRendererError(label, error, extra);
    if (typeof console !== "undefined" && typeof console.error === "function") {
      console.error(`[Renderer] ${label} failed:`, error, extra ?? "");
    }
  }

  safeGL(label, callback, fallback = null) {
    try {
      const result = callback();
      this.flushGLErrors(label);
      return result;
    } catch (error) {
      this.logError(label, error);
      return fallback;
    }
  }

  flushGLErrors(label) {
    if (!this.gl) {
      return;
    }

    let errorCode = this.gl.getError();
    while (errorCode !== this.gl.NO_ERROR) {
      this._glErrors += 1;
      this.logError(label, new Error(`WebGL error 0x${errorCode.toString(16)}`));
      errorCode = this.gl.getError();
    }
  }

  initGLState() {
    const { gl } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.DITHER);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(
      this.paletteFloat.bgVoid[0],
      this.paletteFloat.bgVoid[1],
      this.paletteFloat.bgVoid[2],
      1
    );
  }

  createPrograms() {
    this._spriteProgram = this.createProgram(
      "sprite",
      `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aQuad;
      layout(location = 1) in vec2 iPosition;
      layout(location = 2) in float iSize;
      layout(location = 3) in float iRotation;
      layout(location = 4) in vec4 iColor;
      layout(location = 5) in float iShape;

      uniform mat3 uProjection;
      uniform float uShieldPulse;

      out vec2 vLocal;
      out vec4 vColor;
      flat out int vShape;

      void main() {
        float size = iSize;
        if (int(iShape + 0.5) == 1) {
          size *= 1.0 + (uShieldPulse * 0.14);
        }

        float c = cos(iRotation);
        float s = sin(iRotation);
        vec2 local = aQuad * size;
        vec2 rotated = vec2(
          local.x * c - local.y * s,
          local.x * s + local.y * c
        );

        vec2 world = iPosition + rotated;
        vec3 clip = uProjection * vec3(world, 1.0);

        gl_Position = vec4(clip.xy, 0.0, 1.0);
        vLocal = aQuad;
        vColor = iColor;
        vShape = int(iShape + 0.5);
      }
      `,
      `#version 300 es
      precision highp float;

      in vec2 vLocal;
      in vec4 vColor;
      flat in int vShape;

      uniform float uTime;
      uniform float uShieldPulse;

      out vec4 outColor;

      float lineMask(float dist, float target, float thickness) {
        return 1.0 - smoothstep(target - thickness, target + thickness, dist);
      }

      float diamondSdf(vec2 p) {
        return abs(p.x) + abs(p.y);
      }

      bool pointInTriangle(vec2 p, vec2 a, vec2 b, vec2 c) {
        vec2 v0 = c - a;
        vec2 v1 = b - a;
        vec2 v2 = p - a;
        float dot00 = dot(v0, v0);
        float dot01 = dot(v0, v1);
        float dot02 = dot(v0, v2);
        float dot11 = dot(v1, v1);
        float dot12 = dot(v1, v2);
        float invDenom = 1.0 / max(dot00 * dot11 - dot01 * dot01, 0.0001);
        float u = (dot11 * dot02 - dot01 * dot12) * invDenom;
        float v = (dot00 * dot12 - dot01 * dot02) * invDenom;
        return u >= 0.0 && v >= 0.0 && (u + v) <= 1.0;
      }

      float shipMask(vec2 p) {
        vec2 nose = vec2(0.95, 0.0);
        vec2 top = vec2(-0.72, 0.62);
        vec2 bottom = vec2(-0.72, -0.62);
        float hull = pointInTriangle(p, nose, top, bottom) ? 1.0 : 0.0;
        vec2 engine = p - vec2(-0.62, 0.0);
        float engineCut = smoothstep(0.34, 0.28, length(engine));
        return clamp(hull - (engineCut * 0.9), 0.0, 1.0);
      }

      float asteroidRing(vec2 p) {
        float angle = atan(p.y, p.x);
        float radius = length(p);
        float contour = 0.78
          + sin(angle * 5.0 + 0.8) * 0.11
          + sin(angle * 7.0 - 1.7) * 0.07
          + sin(angle * 11.0 + 0.35) * 0.03;
        float edge = abs(radius - contour);
        float ring = 1.0 - smoothstep(0.02, 0.12, edge);
        float fill = 1.0 - smoothstep(contour, contour + 0.08, radius);
        return max(ring, fill * 0.25);
      }

      void main() {
        vec2 p = vLocal;
        float alpha = 0.0;

        if (vShape == 0) {
          float dist = length(p);
          float core = 1.0 - smoothstep(0.72, 1.0, dist);
          float rim = lineMask(dist, 0.82, 0.08);
          alpha = max(core, rim * 0.65);
        } else if (vShape == 1) {
          float hull = shipMask(p);
          float engineGlow = (1.0 - smoothstep(0.0, 1.0, length((p + vec2(0.55, 0.0)) * vec2(2.2, 1.3))))
            * (0.18 + uShieldPulse * 0.32);
          alpha = max(hull, engineGlow);
        } else if (vShape == 2) {
          alpha = asteroidRing(p);
        } else {
          float dist = diamondSdf(p);
          float core = 1.0 - smoothstep(0.9, 1.12, dist);
          float shimmer = 0.82 + sin((p.x + p.y + uTime * 2.8) * 6.0) * 0.08;
          alpha = core * shimmer;
        }

        if (alpha <= 0.01) {
          discard;
        }

        vec3 color = vColor.rgb;
        if (vShape == 1) {
          color += vec3(0.08, 0.14, 0.22) * uShieldPulse;
        }

        outColor = vec4(color * alpha, alpha * vColor.a);
      }
      `
    );

    this._backgroundProgram = this.createProgram(
      "background",
      `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aPosition;
      layout(location = 1) in float aSize;
      layout(location = 2) in float aBrightness;
      layout(location = 3) in float aParallax;

      uniform int uMode;
      uniform mat3 uProjection;
      uniform vec2 uResolution;
      uniform vec2 uBackgroundOffset;
      uniform float uTime;

      out float vAlpha;
      out float vBrightness;
      flat out int vMode;

      float wrapValue(float value, float span) {
        float wrapped = mod(value, span);
        return wrapped < 0.0 ? wrapped + span : wrapped;
      }

      vec2 wrapPosition(vec2 position, vec2 span) {
        return mod(position + span, span);
      }

      void main() {
        vMode = uMode;
        vAlpha = 0.0;
        vBrightness = aBrightness;
        vec2 world = aPosition;

        vec2 span = uResolution + vec2(160.0);
        vec2 offset = vec2(
          wrapValue(uBackgroundOffset.x * aParallax, span.x),
          wrapValue(uBackgroundOffset.y * aParallax, span.y)
        );
        world = wrapPosition(aPosition + offset, span) - vec2(80.0);
        vec3 clip = uProjection * vec3(world, 1.0);
        gl_Position = vec4(clip.xy, 0.0, 1.0);
        gl_PointSize = aSize;
        vAlpha = aBrightness;
      }

      `,
      `#version 300 es
      precision highp float;

      in float vAlpha;
      in float vBrightness;
      flat in int vMode;

      uniform vec4 uColorA;
      uniform vec4 uColorB;
      uniform vec4 uNebulaA;
      uniform vec4 uNebulaB;

      out vec4 outColor;

      void main() {
        vec2 local = gl_PointCoord * 2.0 - 1.0;
        float dist = length(local);

        if (vMode == 1) {
          float nebula = pow(max(0.0, 1.0 - dist), 2.4) * vAlpha * 0.42;
          vec3 color = mix(uNebulaA.rgb, uNebulaB.rgb, fract(vBrightness * 1.73));
          if (nebula <= 0.001) {
            discard;
          }
          outColor = vec4(color * nebula, nebula);
          return;
        }

        float core = 1.0 - smoothstep(0.2, 1.0, dist);
        float sparkle = 1.0 + sin(vBrightness * 18.0) * 0.1;
        float alpha = core * vAlpha * sparkle;
        vec3 color = mix(uColorA.rgb, uColorB.rgb, clamp(vBrightness, 0.0, 1.0));

        if (alpha <= 0.001) {
          discard;
        }

        outColor = vec4(color * alpha, alpha);
      }
      `
    );

    this._particleProgram = this.createProgram(
      "particle",
      `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 iPosition;
      layout(location = 1) in vec2 iVelocity;
      layout(location = 2) in float iSize;
      layout(location = 3) in vec4 iColor;
      layout(location = 4) in float iLife;
      layout(location = 5) in float iMaxLife;
      layout(location = 6) in float iShape;

      uniform mat3 uProjection;
      uniform float uMaxPointSize;

      out vec4 vColor;
      out vec2 vVelocity;
      out float vLifeRatio;
      flat out int vShape;

      void main() {
        vec3 clip = uProjection * vec3(iPosition, 1.0);
        gl_Position = vec4(clip.xy, 0.0, 1.0);
        float lifeRatio = clamp(iLife / max(iMaxLife, 0.0001), 0.0, 1.0);
        float brightness = max(max(iColor.r, iColor.g), iColor.b);
        float haloScale = 1.0 + clamp(brightness - 1.0, 0.0, 4.0) * 0.5;
        gl_PointSize = min(uMaxPointSize, max(1.0, iSize * (0.75 + (1.0 - lifeRatio) * 0.8) * haloScale));
        vColor = iColor;
        vVelocity = iVelocity;
        vLifeRatio = lifeRatio;
        vShape = int(iShape + 0.5);
      }
      `,
      `#version 300 es
      precision highp float;

      in vec4 vColor;
      in vec2 vVelocity;
      in float vLifeRatio;
      flat in int vShape;

      out vec4 outColor;

      mat2 rotation(float angle) {
        float c = cos(angle);
        float s = sin(angle);
        return mat2(c, -s, s, c);
      }

      float diamondSdf(vec2 p) {
        return abs(p.x) + abs(p.y);
      }

      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float alpha = 0.0;

        if (vShape == 0) {
          float dist = length(p);
          alpha = pow(max(0.0, 1.0 - dist), 2.0);
        } else if (vShape == 1) {
          float angle = atan(vVelocity.y, vVelocity.x);
          vec2 rp = rotation(-angle) * p;
          float dist = length(vec2(rp.x * 0.45, rp.y * 1.7));
          alpha = 1.0 - smoothstep(0.25, 1.0, dist);
        } else if (vShape == 2) {
          float ring = abs(length(p) - 0.62);
          alpha = 1.0 - smoothstep(0.02, 0.18, ring);
        } else if (vShape == 3) {
          float dist = diamondSdf(p);
          alpha = 1.0 - smoothstep(0.3, 1.05, dist);
        } else if (vShape == 4) {
          // CHUNK: triangular debris fragment
          float angle = atan(vVelocity.y, vVelocity.x);
          vec2 rp = rotation(-angle) * p;
          float tri = max(abs(rp.x) * 0.866 + rp.y * 0.5, -rp.y) - 0.45;
          alpha = 1.0 - smoothstep(-0.02, 0.1, tri);
        } else if (vShape == 5) {
          // SPARK: thin bright line
          float angle = atan(vVelocity.y, vVelocity.x);
          vec2 rp = rotation(-angle) * p;
          float line = abs(rp.y) * 3.0;
          float cap = abs(rp.x);
          alpha = (1.0 - smoothstep(0.0, 0.15, line)) * (1.0 - smoothstep(0.6, 1.0, cap));
        }

        alpha *= clamp(vLifeRatio, 0.0, 1.0) * vColor.a;

        // Soft radial glow halo — intensity driven by color brightness
        float dist = length(p);
        float brightness = max(max(vColor.r, vColor.g), vColor.b);
        float glowIntensity = clamp((brightness - 1.0) * 0.35, 0.0, 1.5);
        float halo = exp(-dist * dist * 2.5) * glowIntensity;

        float totalAlpha = max(alpha, halo);
        if (totalAlpha <= 0.001) {
          discard;
        }

        // Core shape at full color + soft halo glow underneath
        vec3 coreColor = vColor.rgb * alpha;
        vec3 haloColor = vColor.rgb * halo * 0.6;
        outColor = vec4(coreColor + haloColor, totalAlpha);
      }
      `
    );

    this._bloomProgram = this.createProgram(
      "bloom",
      `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aPosition;
      layout(location = 1) in vec2 aUv;

      out vec2 vUv;

      void main() {
        gl_Position = vec4(aPosition, 0.0, 1.0);
        vUv = aUv;
      }
      `,
      `#version 300 es
      precision highp float;

      in vec2 vUv;

      uniform int uMode;
      uniform sampler2D uScene;
      uniform sampler2D uBloom;
      uniform vec2 uTexel;
      uniform vec2 uBlurDirection;
      uniform float uThreshold;

      out vec4 outColor;

      float luminance(vec3 color) {
        return dot(color, vec3(0.2126, 0.7152, 0.0722));
      }

      vec3 sampleBlur(sampler2D source, vec2 uv, vec2 direction) {
        vec3 color = texture(source, uv).rgb * 0.227027;
        color += texture(source, uv + direction * uTexel * 1.384615).rgb * 0.316216;
        color += texture(source, uv - direction * uTexel * 1.384615).rgb * 0.316216;
        color += texture(source, uv + direction * uTexel * 3.230769).rgb * 0.070270;
        color += texture(source, uv - direction * uTexel * 3.230769).rgb * 0.070270;
        return color;
      }

      void main() {
        if (uMode == 0) {
          vec3 color = texture(uScene, vUv).rgb;
          float light = luminance(color);
          float mask = smoothstep(uThreshold, 1.0, light);
          outColor = vec4(color * mask, 1.0);
          return;
        }

        if (uMode == 1) {
          vec3 blurred = sampleBlur(uScene, vUv, uBlurDirection);
          outColor = vec4(blurred, 1.0);
          return;
        }

        vec3 sceneColor = texture(uScene, vUv).rgb;
        vec3 bloomColor = texture(uBloom, vUv).rgb;
        outColor = vec4(sceneColor + bloomColor, 1.0);
      }
      `
    );

    this._postProgram = this.createProgram(
      "post",
      `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aPosition;
      layout(location = 1) in vec2 aUv;

      out vec2 vUv;

      void main() {
        gl_Position = vec4(aPosition, 0.0, 1.0);
        vUv = aUv;
      }
      `,
      `#version 300 es
      precision highp float;

      in vec2 vUv;

      uniform sampler2D uScene;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform float uChromatic;
      uniform float uDamageFlash;
      uniform float uKillFlash;

      out vec4 outColor;

      void main() {
        vec2 centered = vUv - 0.5;
        vec2 radial = centered;
        float radialLength = length(radial);
        if (radialLength > 0.0001) {
          radial /= radialLength;
        } else {
          radial = vec2(0.0);
        }

        vec2 offset = radial * uChromatic * 0.012;
        float red = texture(uScene, clamp(vUv + offset, 0.0, 1.0)).r;
        float green = texture(uScene, vUv).g;
        float blue = texture(uScene, clamp(vUv - offset, 0.0, 1.0)).b;
        vec3 color = vec3(red, green, blue);

        float scanline = mod(gl_FragCoord.y, 3.0) < 1.0 ? 0.92 : 1.0;
        color *= scanline;

        float aspect = uResolution.x / max(uResolution.y, 1.0);
        float dist = length(vec2(centered.x * aspect, centered.y));
        float vignette = 1.0 - smoothstep(0.22, 0.88, dist) * 0.52;
        color *= vignette;

        color = mix(color, vec3(1.0, 0.24, 0.24), clamp(uDamageFlash, 0.0, 1.0) * 0.35);
        color = mix(color, vec3(1.0), clamp(uKillFlash, 0.0, 1.0) * 0.55);

        outColor = vec4(color, 1.0);
      }
      `
    );

    this._gridProgram = this.createProgram(
      "grid",
      `#version 300 es
      precision highp float;

      layout(location = 0) in vec2 aPosition;
      layout(location = 1) in vec2 aUv;

      out vec2 vUv;

      void main() {
        gl_Position = vec4(aPosition, 0.0, 1.0);
        vUv = aUv;
      }
      `,
      `#version 300 es
      precision highp float;

      in vec2 vUv;

      uniform vec2 uResolution;
      uniform float uTime;
      uniform float uGridSpacing;
      uniform int uEntityCount;
      uniform vec4 uEntityData[64];
      uniform int uRippleCount;
      uniform vec4 uRippleData[16];
      uniform vec4 uGridAccent;

      // Tunable parameters (driven by debug panel)
      uniform float uWarpStrength;     // entity displacement multiplier
      uniform float uRippleStrength;   // ripple displacement multiplier
      uniform float uGridAlpha;        // base grid opacity
      uniform float uHaloStrength;     // entity center fade strength
      uniform float uLineWidth;        // base line thickness
      uniform float uDotScale;         // intersection dot size
      uniform float uStressGlow;       // how much lines brighten under stress
      uniform float uRippleDecay;      // exponential decay rate for ripple easing

      out vec4 outColor;

      void main() {
        // Flip Y: UV has Y=0 at bottom (OpenGL), game world has Y=0 at top
        vec2 world = vec2(vUv.x, 1.0 - vUv.y) * uResolution;
        float influence = 0.0;
        vec2 displacement = vec2(0.0);
        float proximity = 0.0;

        // --- Entity displacement (gravity wells) ---
        for (int i = 0; i < 64; i++) {
          if (i >= uEntityCount) break;
          vec4 entity = uEntityData[i];
          vec2 delta = world - entity.xy;
          float dist = length(delta);
          float radius = max(entity.z, 1.0);
          if (dist < radius) {
            float t = dist / radius;
            // Steep cubic falloff — GW3-style heavy pull near center
            float falloff = (1.0 - t) * (1.0 - t) * (1.0 + 2.0 * t);
            vec2 dir = dist > 0.001 ? normalize(delta) : vec2(0.0, -1.0);
            // Displacement proportional to entity size, intensity, and warp strength
            displacement += dir * falloff * entity.w * radius * uWarpStrength;
            influence = max(influence, falloff * entity.w);
            // Track proximity to entity centers for halo (wide, strong fade)
            float closeness = 1.0 - t;
            proximity = max(proximity, closeness * closeness * closeness * entity.w);
          }
        }

        // --- Ripple displacement (shockwaves — GW3 tearing effect) ---
        for (int i = 0; i < 16; i++) {
          if (i >= uRippleCount) break;
          vec4 ripple = uRippleData[i];
          vec2 delta = world - ripple.xy;
          float dist = length(delta);
          float progress = ripple.w;

          // Expanding ring — single violent wavefront
          float waveSpeed = 500.0;
          float waveRadius = progress * waveSpeed;
          float ringWidth = 60.0 + progress * 40.0;
          float ringDist = abs(dist - waveRadius);
          float ring = exp(-ringDist * ringDist / (ringWidth * ringWidth));

          // Exponential decay — smooth natural easing, no hard cutoff
          float envelope = exp(-progress * uRippleDecay) * 1.5;
          float wave = ring * envelope;

          // Push outward along the ring
          vec2 dir = dist > 0.001 ? normalize(delta) : vec2(1.0, 0.0);
          displacement += dir * wave * ripple.z * uRippleStrength;
          influence = max(influence, wave * 0.9);
        }

        // --- Apply displacement ---
        vec2 displaced = world + displacement;

        // --- Procedural grid ---
        float spacing = uGridSpacing;
        vec2 cell = displaced / spacing;
        vec2 f = fract(cell);

        // Distance to nearest grid line (in pixels)
        float dx = min(f.x, 1.0 - f.x) * spacing;
        float dy = min(f.y, 1.0 - f.y) * spacing;

        // Line width: thicker at rest for visibility, even thicker under stress
        float lineW = uLineWidth + influence * (uLineWidth * 2.0);

        // Anti-aliased grid lines
        float aaWidth = 1.2;
        float lineX = 1.0 - smoothstep(lineW - aaWidth, lineW + aaWidth, dx);
        float lineY = 1.0 - smoothstep(lineW - aaWidth, lineW + aaWidth, dy);
        float grid = max(lineX, lineY);

        // --- Intersection dots (GW3 signature — bright nodes) ---
        float dotRadius = uDotScale + influence * (uDotScale * 1.3);
        float dotDist = length(vec2(dx, dy));
        float dot = 1.0 - smoothstep(dotRadius - 1.2, dotRadius + 1.2, dotDist);
        grid = max(grid, dot * 1.2);

        if (grid < 0.005) discard;

        // --- Stress coloring ---
        float stressT = clamp(influence * uStressGlow, 0.0, 1.0);
        vec3 dimColor = uGridAccent.rgb * 0.4;
        vec3 hotColor = mix(uGridAccent.rgb, vec3(1.0), stressT * 0.4);
        vec3 color = mix(dimColor, hotColor, stressT);

        // --- Alpha: driven by uGridAlpha uniform ---
        float alpha = grid * (uGridAlpha + influence * uGridAlpha * 4.0);
        alpha = clamp(alpha, 0.0, 0.85);

        // --- Halo: fade near entity centers ---
        float halo = 1.0 - proximity * uHaloStrength;
        alpha *= halo;

        // Premultiplied alpha output
        outColor = vec4(color * alpha, alpha);
      }
      `
    );

    // ── Asteroid 3D program ──────────────────────────────────────────────
    this._asteroid3dProgram = this.createProgram(
      "asteroid3d",
      `#version 300 es
      precision highp float;

      // Per-vertex (mesh geometry)
      layout(location = 0) in vec3 aPosition;
      layout(location = 1) in vec3 aNormal;
      layout(location = 2) in vec3 aBarycentric;

      // Per-instance
      layout(location = 3) in vec2 iPosition;
      layout(location = 4) in float iSize;
      layout(location = 5) in vec3 iTumble;
      layout(location = 6) in vec4 iColor;
      layout(location = 7) in float iHealthRatio;
      layout(location = 8) in float iEntityType;

      uniform mat3 uProjection;
      uniform float uTime;

      out vec3 vNormal;
      out vec3 vBarycentric;
      out vec4 vColor;
      out float vHealthRatio;
      out float vDepth;
      flat out int vEntityType;

      mat3 rotationMatrix(vec3 e) {
        float cx = cos(e.x), sx = sin(e.x);
        float cy = cos(e.y), sy = sin(e.y);
        float cz = cos(e.z), sz = sin(e.z);
        return mat3(
          cy*cz, sx*sy*cz - cx*sz, cx*sy*cz + sx*sz,
          cy*sz, sx*sy*sz + cx*cz, cx*sy*sz - sx*cz,
          -sy,   sx*cy,            cx*cy
        );
      }

      void main() {
        mat3 rot = rotationMatrix(iTumble);
        vec3 rotatedPos = rot * aPosition;
        vec3 rotatedNormal = rot * aNormal;

        vec2 world = iPosition + rotatedPos.xy * iSize;
        vec3 clip = uProjection * vec3(world, 1.0);

        gl_Position = vec4(clip.xy, 0.0, 1.0);
        vNormal = rotatedNormal;
        vBarycentric = aBarycentric;
        vColor = iColor;
        vHealthRatio = iHealthRatio;
        vDepth = rotatedPos.z;
        vEntityType = int(iEntityType + 0.5);
      }
      `,
      `#version 300 es
      precision highp float;

      in vec3 vNormal;
      in vec3 vBarycentric;
      in vec4 vColor;
      in float vHealthRatio;
      in float vDepth;
      flat in int vEntityType;

      uniform float uTime;

      out vec4 outColor;

      const vec3 LIGHT_DIR = normalize(vec3(-0.3, -0.5, 1.0));
      const float AMBIENT = 0.15;
      const float WIREFRAME_WIDTH = 1.8;
      const float WIREFRAME_BRIGHTNESS = 2.5;

      float edgeFactor() {
        vec3 d = fwidth(vBarycentric);
        vec3 f = smoothstep(vec3(0.0), d * WIREFRAME_WIDTH, vBarycentric);
        return 1.0 - min(min(f.x, f.y), f.z);
      }

      void main() {
        vec3 N = normalize(vNormal);
        float NdotL = max(dot(N, LIGHT_DIR), 0.0);
        float diffuse = AMBIENT + NdotL * 0.85;

        // Depth-based darkening
        float depthShade = 0.7 + 0.3 * clamp((vDepth + 1.0) * 0.5, 0.0, 1.0);

        // Dark faceted face color
        vec3 faceColor = vColor.rgb * diffuse * depthShade * 0.45;

        // Wireframe edges — bright neon, drives bloom
        float edge = edgeFactor();
        vec3 wireColor = vColor.rgb * WIREFRAME_BRIGHTNESS;

        // Damage pulse
        float damagePulse = (1.0 - vHealthRatio) * (0.5 + 0.5 * sin(uTime * 8.0));
        vec3 damageEmit = vec3(1.0, 0.2, 0.1) * damagePulse * 0.4;

        // Combine: dark body + bright wireframe
        vec3 color = mix(faceColor + damageEmit, wireColor, edge);

        // Rim glow at silhouette edges
        float rimFactor = 1.0 - abs(N.z);
        rimFactor = pow(rimFactor, 3.0) * 0.3;
        color += vColor.rgb * rimFactor;

        float alpha = max(0.7, edge * 0.3 + 0.7) * vColor.a;
        if (alpha <= 0.01) discard;

        outColor = vec4(color * alpha, alpha);
      }
      `
    );
  }

  createProgram(label, vertexSource, fragmentSource) {
    const { gl } = this;
    const program = gl.createProgram();
    const vertexShader = this.compileShader(`${label}:vertex`, gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = this.compileShader(`${label}:fragment`, gl.FRAGMENT_SHADER, fragmentSource);

    if (!program || !vertexShader || !fragmentShader) {
      throw new Error(`Failed to create ${label} program.`);
    }

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) ?? `Unknown program link failure (${label})`;
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      gl.deleteProgram(program);
      throw new Error(message);
    }

    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    return {
      program,
      uniforms: this.collectUniformLocations(program),
    };
  }

  compileShader(label, type, source) {
    const { gl } = this;
    const shader = gl.createShader(type);
    if (!shader) {
      throw new Error(`Failed to create shader: ${label}`);
    }

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) ?? `Unknown shader compile failure (${label})`;
      gl.deleteShader(shader);
      throw new Error(message);
    }

    return shader;
  }

  collectUniformLocations(program) {
    const { gl } = this;
    const uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    const locations = {};

    for (let index = 0; index < uniformCount; index += 1) {
      const active = gl.getActiveUniform(program, index);
      if (!active) {
        continue;
      }

      const normalizedName = active.name.replace(/\[0\]$/, "");
      locations[normalizedName] = gl.getUniformLocation(program, normalizedName);
    }

    return locations;
  }

  createFullScreenGeometry() {
    const { gl } = this;
    this._fullScreenVertices = new Float32Array([
      -1, -1, 0, 0,
      1, -1, 1, 0,
      -1, 1, 0, 1,
      -1, 1, 0, 1,
      1, -1, 1, 0,
      1, 1, 1, 1,
    ]);

    this._fullScreenVao = gl.createVertexArray();
    this._fullScreenVbo = gl.createBuffer();

    gl.bindVertexArray(this._fullScreenVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._fullScreenVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._fullScreenVertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);
  }

  createSpriteGeometry() {
    const { gl } = this;
    this._quadVertices = new Float32Array([
      -1, -1,
      1, -1,
      -1, 1,
      -1, 1,
      1, -1,
      1, 1,
    ]);

    this._spriteQuadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this._spriteQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._quadVertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }


  createStarfieldGeometry() {
    if (!this.gl) {
      return;
    }

    const { gl } = this;
    const maxPointSize = Number(this._pointSizeRange?.[1] ?? 64);
    const starData = new Float32Array(STAR_COUNT * 5);
    const nebulaData = new Float32Array(NEBULA_COUNT * 5);

    for (let index = 0; index < STAR_COUNT; index += 1) {
      const offset = index * 5;
      starData[offset] = randomBetween(-80, this.width + 80);
      starData[offset + 1] = randomBetween(-80, this.height + 80);
      starData[offset + 2] = clamp(randomBetween(1.2, 3.2), 1, maxPointSize);
      starData[offset + 3] = randomBetween(0.2, 1.0);
      starData[offset + 4] = randomBetween(0.03, 0.18);
    }

    for (let index = 0; index < NEBULA_COUNT; index += 1) {
      const offset = index * 5;
      nebulaData[offset] = randomBetween(-80, this.width + 80);
      nebulaData[offset + 1] = randomBetween(-80, this.height + 80);
      nebulaData[offset + 2] = clamp(randomBetween(90, 180), 1, maxPointSize);
      nebulaData[offset + 3] = randomBetween(0.3, 0.9);
      nebulaData[offset + 4] = randomBetween(0.012, 0.05);
    }

    this._starCount = STAR_COUNT;
    this._nebulaCount = NEBULA_COUNT;

    if (!this._starVao) {
      this._starVao = gl.createVertexArray();
      this._starVbo = gl.createBuffer();
    }

    if (!this._nebulaVao) {
      this._nebulaVao = gl.createVertexArray();
      this._nebulaVbo = gl.createBuffer();
    }

    this.bindPointField(this._starVao, this._starVbo, starData);
    this.bindPointField(this._nebulaVao, this._nebulaVbo, nebulaData);
  }

  bindPointField(vao, vbo, data) {
    const { gl } = this;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 12);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 20, 16);
    gl.bindVertexArray(null);
  }

  createInstanceBuffers() {
    this._spriteBatches.bullets = this.createSpriteBatch(INSTANCE_LIMITS.bullets);
    this._spriteBatches.asteroids = this.createSpriteBatch(INSTANCE_LIMITS.asteroids);
    this._spriteBatches.crystals = this.createSpriteBatch(INSTANCE_LIMITS.crystals);
    this._spriteBatches.ship = this.createSpriteBatch(INSTANCE_LIMITS.ship);
    this._particleBatch = this.createParticleBatch(INSTANCE_LIMITS.particles);
  }

  createSpriteBatch(maxInstances) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const instanceBuffer = gl.createBuffer();
    const cpuBuffer = new Float32Array(maxInstances * SPRITE_INSTANCE_STRIDE);

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._spriteQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, cpuBuffer.byteLength, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, SPRITE_INSTANCE_STRIDE * 4, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, SPRITE_INSTANCE_STRIDE * 4, 8);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, SPRITE_INSTANCE_STRIDE * 4, 12);
    gl.vertexAttribDivisor(3, 1);

    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, SPRITE_INSTANCE_STRIDE * 4, 16);
    gl.vertexAttribDivisor(4, 1);

    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, SPRITE_INSTANCE_STRIDE * 4, 32);
    gl.vertexAttribDivisor(5, 1);

    gl.bindVertexArray(null);

    return {
      vao,
      instanceBuffer,
      data: cpuBuffer,
      count: 0,
      maxInstances,
    };
  }

  createParticleBatch(maxInstances) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const instanceBuffer = gl.createBuffer();
    const cpuBuffer = new Float32Array(maxInstances * PARTICLE_INSTANCE_STRIDE);

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, cpuBuffer.byteLength, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 0);
    gl.vertexAttribDivisor(0, 1);

    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 8);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 20);
    gl.vertexAttribDivisor(3, 1);

    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 36);
    gl.vertexAttribDivisor(4, 1);

    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 40);
    gl.vertexAttribDivisor(5, 1);

    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 1, gl.FLOAT, false, PARTICLE_INSTANCE_STRIDE * 4, 44);
    gl.vertexAttribDivisor(6, 1);

    gl.bindVertexArray(null);

    return {
      vao,
      instanceBuffer,
      data: cpuBuffer,
      count: 0,
      maxInstances,
    };
  }

  createAsteroid3dGeometry() {
    const { gl } = this;
    const { meshes, vertexCount } = generateAsteroidMeshes(ASTEROID_MESH_VARIANTS, 0.25);

    this._asteroid3dInstanceBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this._asteroid3dInstanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this._asteroid3dInstanceData.byteLength, gl.DYNAMIC_DRAW);

    this._asteroid3dMeshes = meshes.map((meshData) => {
      const vao = gl.createVertexArray();
      const meshVbo = gl.createBuffer();
      gl.bindVertexArray(vao);

      // Mesh geometry (per-vertex, non-instanced)
      gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
      gl.bufferData(gl.ARRAY_BUFFER, meshData, gl.STATIC_DRAW);
      const meshStride = 9 * 4; // 9 floats * 4 bytes
      // aPosition (loc 0): vec3
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, meshStride, 0);
      // aNormal (loc 1): vec3
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, meshStride, 12);
      // aBarycentric (loc 2): vec3
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, meshStride, 24);

      // Instance data (per-instance, divisor=1)
      gl.bindBuffer(gl.ARRAY_BUFFER, this._asteroid3dInstanceBuffer);
      const stride = ASTEROID_3D_INSTANCE_STRIDE * 4;
      // iPosition (loc 3): vec2
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 0);
      gl.vertexAttribDivisor(3, 1);
      // iSize (loc 4): float
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 8);
      gl.vertexAttribDivisor(4, 1);
      // iTumble (loc 5): vec3
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 3, gl.FLOAT, false, stride, 12);
      gl.vertexAttribDivisor(5, 1);
      // iColor (loc 6): vec4
      gl.enableVertexAttribArray(6);
      gl.vertexAttribPointer(6, 4, gl.FLOAT, false, stride, 24);
      gl.vertexAttribDivisor(6, 1);
      // iHealthRatio (loc 7): float
      gl.enableVertexAttribArray(7);
      gl.vertexAttribPointer(7, 1, gl.FLOAT, false, stride, 40);
      gl.vertexAttribDivisor(7, 1);
      // iEntityType (loc 8): float
      gl.enableVertexAttribArray(8);
      gl.vertexAttribPointer(8, 1, gl.FLOAT, false, stride, 44);
      gl.vertexAttribDivisor(8, 1);

      gl.bindVertexArray(null);
      return { vao, vertexCount, meshVbo };
    });
  }

  resize(width = this.canvas.width, height = this.canvas.height) {
    this.width = Math.max(1, Math.floor(width ?? this.width));
    this.height = Math.max(1, Math.floor(height ?? this.height));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this._projectionMatrix = createProjectionMatrix(this.width, this.height, this.shakeX, this.shakeY);

    if (!this.gl) {
      return;
    }

    this.safeGL("resize", () => {
      this.gl.viewport(0, 0, this.width, this.height);
      this._currentViewportWidth = this.width;
      this._currentViewportHeight = this.height;
      this.createStarfieldGeometry();
      this.recreateFramebuffers();
    });
  }

  recreateFramebuffers() {
    this.destroyFramebufferTarget(this._framebuffers.scene);
    this.destroyFramebufferTarget(this._framebuffers.bright);
    this.destroyFramebufferTarget(this._framebuffers.blur);
    this.destroyFramebufferTarget(this._framebuffers.composite);

    const halfWidth = Math.max(1, Math.floor(this.width * 0.5));
    const halfHeight = Math.max(1, Math.floor(this.height * 0.5));

    this._framebuffers.scene = this.createFramebufferTarget(this.width, this.height);
    this._framebuffers.bright = this.createFramebufferTarget(halfWidth, halfHeight);
    this._framebuffers.blur = this.createFramebufferTarget(halfWidth, halfHeight);
    this._framebuffers.composite = this.createFramebufferTarget(this.width, this.height);
  }

  createFramebufferTarget(width, height) {
    const { gl } = this;
    const framebuffer = gl.createFramebuffer();
    const texture = gl.createTexture();

    if (!framebuffer || !texture) {
      throw new Error("Failed to allocate framebuffer target.");
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    return {
      framebuffer,
      texture,
      width,
      height,
    };
  }

  destroyFramebufferTarget(target) {
    if (!this.gl || !target) {
      return;
    }

    if (target.texture) {
      this.gl.deleteTexture(target.texture);
    }

    if (target.framebuffer) {
      this.gl.deleteFramebuffer(target.framebuffer);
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
      this._projectionMatrix = createProjectionMatrix(this.width, this.height, 0, 0);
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

    this._projectionMatrix = createProjectionMatrix(this.width, this.height, this.shakeX, this.shakeY);
  }

  flashKill(intensity = 0.25, duration = 0.12) {
    this._killFlashTimer = Math.max(0, duration);
    this._killFlashDuration = Math.max(0.001, duration);
    this._killFlashIntensity = Math.max(0, intensity);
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
    this._killFlashTimer = Math.max(0, this._killFlashTimer - dt);

    const shipDamageFlashTimer = Math.max(0, ship?.damageFlashTimer ?? 0);
    if (shipDamageFlashTimer > 0 && shipDamageFlashTimer > this._lastShipDamageFlashTimer + 0.0001) {
      this.flashDamage();
      this.triggerShieldPulse();
    }
    this._lastShipDamageFlashTimer = shipDamageFlashTimer;
  }

  triggerChromaticAberration(duration = this._chromaticAberrationDuration) {
    const nextDuration = isFiniteNumber(duration) ? Math.max(0, duration) : this._chromaticAberrationDuration;
    if (nextDuration <= 0) {
      return;
    }

    this._chromaticAberrationDuration = nextDuration;
    this._chromaticAberrationTimer = Math.max(this._chromaticAberrationTimer, nextDuration);
  }

  updateChromaticAberration(dt) {
    this._chromaticAberrationTimer = Math.max(0, this._chromaticAberrationTimer - dt);
  }

  triggerShieldPulse(duration = this._shieldPulseDuration) {
    const nextDuration = isFiniteNumber(duration) ? Math.max(0, duration) : this._shieldPulseDuration;
    if (nextDuration <= 0) {
      return;
    }

    this._shieldPulseDuration = nextDuration;
    this._shieldPulseTimer = Math.max(this._shieldPulseTimer, nextDuration);
  }

  addGridRipple(x = 0, y = 0, amplitude = GRID_RIPPLE_AMPLITUDE) {
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
      return;
    }

    const duration = this.gridTuning?.rippleDuration ?? GRID_RIPPLE_DURATION;
    this._gridRipples.push({
      x,
      y,
      amplitude: Math.max(0, amplitude || GRID_RIPPLE_AMPLITUDE),
      age: 0,
      duration,
      frequency: GRID_RIPPLE_FREQUENCY,
    });

    if (this._gridRipples.length > GRID_MAX_RIPPLES) {
      this._gridRipples.splice(0, this._gridRipples.length - GRID_MAX_RIPPLES);
    }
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

  updateTransientEffects(dt, state) {
    this.updateDamageFlash(dt, state?.ship);
    this.updateGridRipples(dt);
    this.updateChromaticAberration(dt);
    this._shieldPulseTimer = Math.max(0, this._shieldPulseTimer - dt);
    this.trackAsteroidRipples(state?.asteroids);
  }

  normalizeState(gameState) {
    return {
      bullets: Array.isArray(gameState?.bullets) ? gameState.bullets : [],
      asteroids: Array.isArray(gameState?.asteroids) ? gameState.asteroids : [],
      crystals: Array.isArray(gameState?.crystals) ? gameState.crystals : [],
      particles: Array.isArray(gameState?.particles) ? gameState.particles : [],
      bombEffects: Array.isArray(gameState?.bombEffects) ? gameState.bombEffects : [],
      ship: gameState?.ship ?? null,
      screenWidth:
        isFiniteNumber(gameState?.screenWidth) && gameState.screenWidth > 0
          ? gameState.screenWidth
          : this.width,
      screenHeight:
        isFiniteNumber(gameState?.screenHeight) && gameState.screenHeight > 0
          ? gameState.screenHeight
          : this.height,
      combo: Math.max(0, gameState?.combo ?? 0),
      comboTimer: Math.max(0, gameState?.comboTimer ?? 0),
      shield: isFiniteNumber(gameState?.shield) ? gameState.shield : gameState?.ship?.shield ?? 0,
      maxShield: isFiniteNumber(gameState?.maxShield) ? gameState.maxShield : gameState?.ship?.stats?.shieldMax ?? 100,
    };
  }

  draw(gameState = {}, dt = 1 / 60) {
    const frameDt = isFiniteNumber(dt) && dt > 0 ? dt : 1 / 60;
    this.time += frameDt;
    this.updateShake(frameDt);
    const state = this.normalizeState(gameState);
    this.updateTransientEffects(frameDt, state);

    if (!this.gl) {
      return;
    }

    if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
      this.resize(this.canvas.width, this.canvas.height);
    }

    const debug = ensureDebugChannel();
    this._drawCalls = 0;
    debug.drawCalls = 0;
    debug.glErrors = this._glErrors;

    this.renderScenePass(state);

    if (this._bloomFailed) {
      this._blitSceneToComposite();
    } else {
      this.renderBloomPass();
    }

    this.renderPostPass();

    debug.drawCalls = this._drawCalls;
    debug.glErrors = this._glErrors;
  }

  renderScenePass(state) {
    const { gl } = this;
    const scene = this._framebuffers.scene;
    if (!scene) {
      return;
    }

    const ship = state.ship;
    const shipX = ship?.x ?? this.width * 0.5;
    const shipY = ship?.y ?? this.height * 0.5;
    this._backgroundOffset[0] = (this.width * 0.5) - shipX;
    this._backgroundOffset[1] = (this.height * 0.5) - shipY;

    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer);
    this.setViewport(scene.width, scene.height);
    gl.clearColor(
      this.paletteFloat.bgVoid[0],
      this.paletteFloat.bgVoid[1],
      this.paletteFloat.bgVoid[2],
      1
    );
    gl.clear(gl.COLOR_BUFFER_BIT);

    this.drawStarfield();
    this.drawGrid(state);
    this.drawSpriteBatches(state);
    this.drawAsteroid3dBatches(state);
    this.drawParticles(state);
  }

  renderBloomPass() {
    const { gl } = this;
    const scene = this._framebuffers.scene;
    const bright = this._framebuffers.bright;
    const blur = this._framebuffers.blur;
    const composite = this._framebuffers.composite;

    if (!scene || !bright || !blur || !composite) {
      return;
    }

    this.useProgram(this._bloomProgram);
    gl.bindVertexArray(this._fullScreenVao);
    gl.disable(gl.BLEND);
    this._currentBlendMode = "";

    // Unbind TEXTURE1 to prevent feedback loops — Step 4 of the previous
    // frame left bright.texture bound on unit 1, which would conflict when
    // Steps 1/3 draw to the bright FBO.
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Step 1: Bright extract from scene → half-res bright FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, bright.framebuffer);
    this.setViewport(bright.width, bright.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.texture);
    gl.uniform1i(this._bloomProgram.uniforms.uScene, 0);
    gl.uniform1f(this._bloomProgram.uniforms.uThreshold, 0.35);
    gl.uniform1i(this._bloomProgram.uniforms.uMode, 0);
    gl.uniform2f(this._bloomProgram.uniforms.uTexel, 1 / bright.width, 1 / bright.height);
    gl.uniform2f(this._bloomProgram.uniforms.uBlurDirection, 1, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.trackDrawCall();

    // Step 2: Horizontal blur  bright → blur FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, blur.framebuffer);
    this.setViewport(blur.width, blur.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bright.texture);
    gl.uniform1i(this._bloomProgram.uniforms.uScene, 0);
    gl.uniform1i(this._bloomProgram.uniforms.uMode, 1);
    gl.uniform2f(this._bloomProgram.uniforms.uTexel, 1 / bright.width, 1 / bright.height);
    gl.uniform2f(this._bloomProgram.uniforms.uBlurDirection, 1, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.trackDrawCall();

    // Step 3: Vertical blur  blur → bright FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, bright.framebuffer);
    this.setViewport(bright.width, bright.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, blur.texture);
    gl.uniform1i(this._bloomProgram.uniforms.uScene, 0);
    gl.uniform1i(this._bloomProgram.uniforms.uMode, 1);
    gl.uniform2f(this._bloomProgram.uniforms.uTexel, 1 / bright.width, 1 / bright.height);
    gl.uniform2f(this._bloomProgram.uniforms.uBlurDirection, 0, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.trackDrawCall();

    // Step 4: Composite scene + bloom → composite FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, composite.framebuffer);
    this.setViewport(composite.width, composite.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.texture);
    gl.uniform1i(this._bloomProgram.uniforms.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bright.texture);
    gl.uniform1i(this._bloomProgram.uniforms.uBloom, 1);
    gl.uniform1i(this._bloomProgram.uniforms.uMode, 2);
    gl.uniform2f(this._bloomProgram.uniforms.uTexel, 1 / composite.width, 1 / composite.height);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.trackDrawCall();

    // Check for GL errors — fall back to direct blit if bloom fails
    const bloomError = gl.getError();
    if (bloomError !== gl.NO_ERROR) {
      this._bloomFailed = true;
      this.logError("bloom-pass", new Error(`GL 0x${bloomError.toString(16)}, disabling bloom`));
    }

    gl.enable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  _blitSceneToComposite() {
    const { gl } = this;
    const scene = this._framebuffers.scene;
    const composite = this._framebuffers.composite;
    if (!scene || !composite) return;

    // WebGL 2 blit: direct GPU copy, no shaders needed
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, composite.framebuffer);
    gl.blitFramebuffer(
      0, 0, scene.width, scene.height,
      0, 0, composite.width, composite.height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  renderPostPass() {
    const { gl } = this;
    const composite = this._framebuffers.composite;
    if (!composite) {
      return;
    }

    const chromatic =
      this._chromaticAberrationDuration > 0
        ? clamp(this._chromaticAberrationTimer / this._chromaticAberrationDuration, 0, 1)
        : 0;
    const damageFlash =
      this._damageFlashDuration > 0
        ? clamp(this._damageFlashTimer / this._damageFlashDuration, 0, 1)
        : 0;
    const killFlash =
      this._killFlashDuration > 0
        ? clamp((this._killFlashTimer / this._killFlashDuration) * this._killFlashIntensity, 0, 1)
        : 0;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.setViewport(this.width, this.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    this._currentBlendMode = "";

    this.useProgram(this._postProgram);
    gl.bindVertexArray(this._fullScreenVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, composite.texture);
    gl.uniform1i(this._postProgram.uniforms.uScene, 0);
    gl.uniform2f(this._postProgram.uniforms.uResolution, this.width, this.height);
    gl.uniform1f(this._postProgram.uniforms.uTime, this.time);
    gl.uniform1f(this._postProgram.uniforms.uChromatic, chromatic);
    gl.uniform1f(this._postProgram.uniforms.uDamageFlash, damageFlash);
    gl.uniform1f(this._postProgram.uniforms.uKillFlash, killFlash);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.trackDrawCall();
    gl.bindVertexArray(null);
  }

  drawStarfield() {
    const { gl } = this;
    this.useProgram(this._backgroundProgram);
    this.setAlphaBlend();
    gl.uniformMatrix3fv(this._backgroundProgram.uniforms.uProjection, false, this._projectionMatrix);
    gl.uniform2f(this._backgroundProgram.uniforms.uResolution, this.width, this.height);
    gl.uniform2fv(this._backgroundProgram.uniforms.uBackgroundOffset, this._backgroundOffset);
    gl.uniform1f(this._backgroundProgram.uniforms.uTime, this.time);
    gl.uniform4fv(this._backgroundProgram.uniforms.uColorA, this.paletteFloat.textLow);
    gl.uniform4fv(this._backgroundProgram.uniforms.uColorB, this.paletteFloat.textHigh);
    gl.uniform4fv(this._backgroundProgram.uniforms.uNebulaA, this.paletteFloat.bgPanel);
    gl.uniform4fv(this._backgroundProgram.uniforms.uNebulaB, this.paletteFloat.primaryCyan);

    gl.uniform1i(this._backgroundProgram.uniforms.uMode, 1);
    gl.bindVertexArray(this._nebulaVao);
    gl.drawArrays(gl.POINTS, 0, this._nebulaCount);
    this.trackDrawCall();

    gl.uniform1i(this._backgroundProgram.uniforms.uMode, 0);
    gl.bindVertexArray(this._starVao);
    gl.drawArrays(gl.POINTS, 0, this._starCount);
    this.trackDrawCall();
  }

  drawGrid(state) {
    const { gl } = this;
    const entityCount = this.packGridEntities(state);
    const rippleCount = this.packGridRipples();

    this.useProgram(this._gridProgram);
    this.setAlphaBlend();

    gl.uniform2f(this._gridProgram.uniforms.uResolution, this.width, this.height);
    gl.uniform1f(this._gridProgram.uniforms.uTime, this.time);
    gl.uniform1f(this._gridProgram.uniforms.uGridSpacing, GRID_SPACING);
    gl.uniform1i(this._gridProgram.uniforms.uEntityCount, entityCount);
    gl.uniform4fv(this._gridProgram.uniforms.uEntityData, this._gridEntityData);
    gl.uniform1i(this._gridProgram.uniforms.uRippleCount, rippleCount);
    gl.uniform4fv(this._gridProgram.uniforms.uRippleData, this._gridRippleData);
    gl.uniform4fv(this._gridProgram.uniforms.uGridAccent, this.paletteFloat.primaryCyan);

    const gt = this.gridTuning;
    gl.uniform1f(this._gridProgram.uniforms.uWarpStrength, gt.warpStrength);
    gl.uniform1f(this._gridProgram.uniforms.uRippleStrength, gt.rippleStrength);
    gl.uniform1f(this._gridProgram.uniforms.uGridAlpha, gt.gridAlpha);
    gl.uniform1f(this._gridProgram.uniforms.uHaloStrength, gt.haloStrength);
    gl.uniform1f(this._gridProgram.uniforms.uLineWidth, gt.lineWidth);
    gl.uniform1f(this._gridProgram.uniforms.uDotScale, gt.dotScale);
    gl.uniform1f(this._gridProgram.uniforms.uStressGlow, gt.stressGlow);
    gl.uniform1f(this._gridProgram.uniforms.uRippleDecay, gt.rippleDecay);

    gl.bindVertexArray(this._fullScreenVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.trackDrawCall();
    gl.bindVertexArray(null);
  }

  packGridEntities(state) {
    this._gridEntityData.fill(0);
    const candidates = [];
    const ship = state.ship;

    if (ship?.active !== false && isFiniteNumber(ship?.x) && isFiniteNumber(ship?.y)) {
      candidates.push({
        x: ship.x,
        y: ship.y,
        radius: Math.max(GRID_PULL_RADIUS * 1.5, (ship.radius ?? 16) * 14),
        intensity: 1.0,
      });
    }

    for (const asteroid of state.asteroids) {
      if (!asteroid || asteroid.active === false) {
        continue;
      }

      const radius = asteroid.radius ?? 18;
      const isLarge = asteroid.size === "large" || asteroid.entityType === "boss";
      const isMedium = asteroid.size === "medium";
      candidates.push({
        x: asteroid.x ?? 0,
        y: asteroid.y ?? 0,
        radius: isLarge ? clamp(radius * 8, 200, 400)
              : isMedium ? clamp(radius * 5, 120, 250)
              : clamp(radius * 3, 60, 140),
        intensity: isLarge ? 1.0 : isMedium ? 0.6 : 0.25,
      });
    }

    for (const crystal of state.crystals) {
      if (!crystal || crystal.active === false) {
        continue;
      }

      candidates.push({
        x: crystal.x ?? 0,
        y: crystal.y ?? 0,
        radius: 50,
        intensity: 0.12,
      });
    }

    for (const effect of state.bombEffects) {
      if (!effect?.active) {
        continue;
      }

      candidates.push({
        x: effect.x ?? 0,
        y: effect.y ?? 0,
        radius: Math.max(100, effect.radius ?? 0),
        intensity: 1.2,
      });
    }

    sortByInfluence(candidates);

    const count = Math.min(GRID_MAX_ENTITIES, candidates.length);
    for (let index = 0; index < count; index += 1) {
      const offset = index * 4;
      const candidate = candidates[index];
      this._gridEntityData[offset] = candidate.x ?? 0;
      this._gridEntityData[offset + 1] = candidate.y ?? 0;
      this._gridEntityData[offset + 2] = candidate.radius ?? GRID_PULL_RADIUS;
      this._gridEntityData[offset + 3] = candidate.intensity ?? 0.5;
    }

    return count;
  }

  packGridRipples() {
    this._gridRippleData.fill(0);
    const count = Math.min(GRID_MAX_RIPPLES, this._gridRipples.length);

    for (let index = 0; index < count; index += 1) {
      const ripple = this._gridRipples[index];
      const offset = index * 4;
      const progress = clamp((ripple?.age ?? 0) / Math.max(0.001, ripple?.duration ?? GRID_RIPPLE_DURATION), 0, 1);
      this._gridRippleData[offset] = ripple?.x ?? 0;
      this._gridRippleData[offset + 1] = ripple?.y ?? 0;
      this._gridRippleData[offset + 2] = ripple?.amplitude ?? GRID_RIPPLE_AMPLITUDE;
      this._gridRippleData[offset + 3] = progress;
    }

    for (let index = count; index < GRID_MAX_RIPPLES; index += 1) {
      const offset = index * 4;
      this._gridRippleData.set(IDENTITY_RIPPLE, offset);
    }

    return count;
  }

  drawSpriteBatches(state) {
    const bulletCount = this.packBulletInstances(state.bullets);
    const crystalCount = this.packCrystalInstances(state.crystals);
    const shipCount = this.packShipInstance(state.ship);

    this.drawSpriteBatch(this._spriteBatches.bullets, bulletCount, 0);
    this.drawSpriteBatch(this._spriteBatches.crystals, crystalCount, 0);
    this.drawSpriteBatch(
      this._spriteBatches.ship,
      shipCount,
      this._shieldPulseDuration > 0
        ? clamp(this._shieldPulseTimer / this._shieldPulseDuration, 0, 1)
        : 0
    );
  }

  packBulletInstances(bullets) {
    const batch = this._spriteBatches.bullets;
    let count = 0;

    if (!Array.isArray(bullets)) {
      batch.count = 0;
      return 0;
    }

    for (const bullet of bullets) {
      if (!bullet || bullet.active === false || count >= batch.maxInstances) {
        continue;
      }

      const offset = count * SPRITE_INSTANCE_STRIDE;
      const color = parseColorToArray(
        bullet.color ?? (bullet.isEnemy ? this.palette.textHigh : this.palette.primaryCyan),
        bullet.isEnemy ? this.paletteFloat.textHigh : this.paletteFloat.primaryCyan
      );
      const size = Math.max(2.5, (bullet.radius ?? 3) * (bullet.isEnemy ? 1.45 : 1.2));
      const rotation = Math.atan2(bullet.vy ?? 0, bullet.vx ?? 0);

      batch.data[offset] = bullet.x ?? 0;
      batch.data[offset + 1] = bullet.y ?? 0;
      batch.data[offset + 2] = size;
      batch.data[offset + 3] = rotation;
      batch.data[offset + 4] = color[0];
      batch.data[offset + 5] = color[1];
      batch.data[offset + 6] = color[2];
      batch.data[offset + 7] = bullet.isEnemy ? 0.95 : 0.9;
      batch.data[offset + 8] = SPRITE_SHAPE_CIRCLE;
      count += 1;
    }

    batch.count = count;
    return count;
  }

  packAsteroidInstances(asteroids) {
    const batch = this._spriteBatches.asteroids;
    let count = 0;

    if (!Array.isArray(asteroids)) {
      batch.count = 0;
      return 0;
    }

    for (const asteroid of asteroids) {
      if (!asteroid || asteroid.active === false || count >= batch.maxInstances) {
        continue;
      }

      const offset = count * SPRITE_INSTANCE_STRIDE;
      const color = parseColorToArray(
        asteroid.color ?? pickAsteroidColor(asteroid, this.palette.comboMagenta),
        this.paletteFloat.comboMagenta
      );
      const size = Math.max(10, (asteroid.radius ?? 12) * (asteroid.entityType === "boss" ? 1.18 : 1.1));

      batch.data[offset] = asteroid.x ?? 0;
      batch.data[offset + 1] = asteroid.y ?? 0;
      batch.data[offset + 2] = size;
      batch.data[offset + 3] = normalizeRotation(asteroid.rotation ?? asteroid.spin ?? 0);
      batch.data[offset + 4] = color[0];
      batch.data[offset + 5] = color[1];
      batch.data[offset + 6] = color[2];
      batch.data[offset + 7] = asteroid.entityType === "mine" ? 0.88 : 0.82;
      batch.data[offset + 8] = SPRITE_SHAPE_ASTEROID;
      count += 1;
    }

    batch.count = count;
    return count;
  }

  packCrystalInstances(crystals) {
    const batch = this._spriteBatches.crystals;
    let count = 0;

    if (!Array.isArray(crystals)) {
      batch.count = 0;
      return 0;
    }

    for (const crystal of crystals) {
      if (!crystal || crystal.active === false || count >= batch.maxInstances) {
        continue;
      }

      const offset = count * SPRITE_INSTANCE_STRIDE;
      const color = parseColorToArray(crystal.color ?? this.palette.accentGold, this.paletteFloat.accentGold);
      const pulse = 0.92 + Math.sin(this.time * 6 + (crystal.pulseOffset ?? 0)) * 0.12;
      const size = Math.max(6, (crystal.radius ?? 6) * 2.1 * pulse);

      batch.data[offset] = crystal.x ?? 0;
      batch.data[offset + 1] = crystal.y ?? 0;
      batch.data[offset + 2] = size;
      batch.data[offset + 3] = normalizeRotation(crystal.rotation ?? 0);
      batch.data[offset + 4] = color[0];
      batch.data[offset + 5] = color[1];
      batch.data[offset + 6] = color[2];
      batch.data[offset + 7] = 0.9;
      batch.data[offset + 8] = SPRITE_SHAPE_DIAMOND;
      count += 1;
    }

    batch.count = count;
    return count;
  }

  packShipInstance(ship) {
    const batch = this._spriteBatches.ship;
    if (!ship || ship.active === false) {
      batch.count = 0;
      return 0;
    }

    const offset = 0;
    const damageFlashActive = (ship.damageFlashTimer ?? 0) > 0;
    const invincible = Boolean(ship.isInvincible) || (ship.invincibleTimer ?? 0) > 0;
    const thrust = getThrustIntensity(ship);
    const color = damageFlashActive
      ? this.paletteFloat.dangerRed
      : invincible
        ? this.paletteFloat.textHigh
        : this.paletteFloat.primaryCyan;

    batch.data[offset] = ship.x ?? this.width * 0.5;
    batch.data[offset + 1] = ship.y ?? this.height * 0.5;
    batch.data[offset + 2] = Math.max(14, (ship.radius ?? 18) * (1.26 + thrust * 0.08));
    batch.data[offset + 3] = normalizeRotation(ship.rotation);
    batch.data[offset + 4] = color[0];
    batch.data[offset + 5] = color[1];
    batch.data[offset + 6] = color[2];
    batch.data[offset + 7] = 0.95;
    batch.data[offset + 8] = SPRITE_SHAPE_SHIP;
    batch.count = 1;
    return 1;
  }

  drawSpriteBatch(batch, count, shieldPulse = 0) {
    if (!batch || count <= 0) {
      return;
    }

    const { gl } = this;
    this.useProgram(this._spriteProgram);
    this.setAdditiveBlend();

    gl.uniformMatrix3fv(this._spriteProgram.uniforms.uProjection, false, this._projectionMatrix);
    gl.uniform1f(this._spriteProgram.uniforms.uTime, this.time);
    gl.uniform1f(this._spriteProgram.uniforms.uShieldPulse, shieldPulse);

    gl.bindVertexArray(batch.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data.subarray(0, count * SPRITE_INSTANCE_STRIDE));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    this.trackDrawCall();
  }

  packAsteroid3dInstances(asteroids) {
    if (!Array.isArray(asteroids) || !this._asteroid3dMeshes) return 0;

    // Bin asteroids by mesh variant
    const bins = new Array(ASTEROID_MESH_VARIANTS);
    for (let i = 0; i < ASTEROID_MESH_VARIANTS; i++) bins[i] = [];

    for (const asteroid of asteroids) {
      if (!asteroid || asteroid.active === false) continue;
      const variant = Math.min(ASTEROID_MESH_VARIANTS - 1, Math.max(0, asteroid.meshVariant ?? 0));
      bins[variant].push(asteroid);
    }

    // Pack sorted by variant into contiguous instance buffer
    let total = 0;
    this._asteroid3dBinOffsets = [];
    for (let v = 0; v < ASTEROID_MESH_VARIANTS; v++) {
      const list = bins[v];
      this._asteroid3dBinOffsets.push({ offset: total, count: list.length });
      for (const asteroid of list) {
        if (total >= INSTANCE_LIMITS.asteroids) break;
        const idx = total * ASTEROID_3D_INSTANCE_STRIDE;
        const color = parseColorToArray(
          asteroid.color ?? pickAsteroidColor(asteroid, this.palette.comboMagenta),
          this.paletteFloat.comboMagenta
        );
        const size = Math.max(10, (asteroid.radius ?? 12) * (asteroid.entityType === "boss" ? 1.18 : 1.1));
        const healthRatio = (asteroid.maxHealth ?? 1) > 0
          ? clamp((asteroid.health ?? 1) / (asteroid.maxHealth ?? 1), 0, 1) : 1;
        const entityType = asteroid.entityType === "mine" ? 1 : asteroid.entityType === "boss" ? 2 : 0;

        this._asteroid3dInstanceData[idx + 0] = asteroid.x ?? 0;
        this._asteroid3dInstanceData[idx + 1] = asteroid.y ?? 0;
        this._asteroid3dInstanceData[idx + 2] = size;
        this._asteroid3dInstanceData[idx + 3] = asteroid.tumbleX ?? asteroid.rotation ?? 0;
        this._asteroid3dInstanceData[idx + 4] = asteroid.tumbleY ?? 0;
        this._asteroid3dInstanceData[idx + 5] = asteroid.tumbleZ ?? asteroid.rotation ?? 0;
        this._asteroid3dInstanceData[idx + 6] = color[0];
        this._asteroid3dInstanceData[idx + 7] = color[1];
        this._asteroid3dInstanceData[idx + 8] = color[2];
        this._asteroid3dInstanceData[idx + 9] = asteroid.entityType === "mine" ? 0.88 : 0.82;
        this._asteroid3dInstanceData[idx + 10] = healthRatio;
        this._asteroid3dInstanceData[idx + 11] = entityType;
        total++;
      }
    }
    return total;
  }

  drawAsteroid3dBatches(state) {
    const totalCount = this.packAsteroid3dInstances(state.asteroids);
    if (totalCount <= 0 || !this._asteroid3dMeshes) return;

    const { gl } = this;
    this.useProgram(this._asteroid3dProgram);
    this.setAdditiveBlend();
    gl.uniformMatrix3fv(this._asteroid3dProgram.uniforms.uProjection, false, this._projectionMatrix);
    gl.uniform1f(this._asteroid3dProgram.uniforms.uTime, this.time);

    // Upload all instance data to shared buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, this._asteroid3dInstanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0,
      this._asteroid3dInstanceData.subarray(0, totalCount * ASTEROID_3D_INSTANCE_STRIDE));

    // Draw each mesh variant bin
    for (let v = 0; v < ASTEROID_MESH_VARIANTS; v++) {
      const bin = this._asteroid3dBinOffsets[v];
      if (bin.count <= 0) continue;

      const mesh = this._asteroid3dMeshes[v];
      gl.bindVertexArray(mesh.vao);

      // Re-bind instance attribs with byte offset for this bin
      gl.bindBuffer(gl.ARRAY_BUFFER, this._asteroid3dInstanceBuffer);
      const byteOffset = bin.offset * ASTEROID_3D_INSTANCE_STRIDE * 4;
      const stride = ASTEROID_3D_INSTANCE_STRIDE * 4;
      gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, byteOffset);
      gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, byteOffset + 8);
      gl.vertexAttribPointer(5, 3, gl.FLOAT, false, stride, byteOffset + 12);
      gl.vertexAttribPointer(6, 4, gl.FLOAT, false, stride, byteOffset + 24);
      gl.vertexAttribPointer(7, 1, gl.FLOAT, false, stride, byteOffset + 40);
      gl.vertexAttribPointer(8, 1, gl.FLOAT, false, stride, byteOffset + 44);

      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.vertexCount, bin.count);
      this.trackDrawCall();
    }
    gl.bindVertexArray(null);
  }

  _drawParticles(state) {
    const source = this.resolveParticleSource(state);
    if (!source || !source.buffer || source.count <= 0) {
      return;
    }

    const { gl } = this;
    const batch = this._particleBatch;
    const count = Math.min(batch.maxInstances, source.count);
    batch.data.set(source.buffer.subarray(0, count * PARTICLE_INSTANCE_STRIDE), 0);

    this.useProgram(this._particleProgram);
    this.setAdditiveBlend();
    gl.uniformMatrix3fv(this._particleProgram.uniforms.uProjection, false, this._projectionMatrix);
    gl.uniform1f(this._particleProgram.uniforms.uMaxPointSize, Number(this._pointSizeRange?.[1] ?? 64));
    gl.bindVertexArray(batch.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data.subarray(0, count * PARTICLE_INSTANCE_STRIDE));
    gl.drawArraysInstanced(gl.POINTS, 0, 1, count);
    this.trackDrawCall();
  }

  resolveParticleSource(state) {
    if (this.particles && typeof this.particles.getInstanceData === "function") {
      try {
        const instanceData = this.particles.getInstanceData();
        if (instanceData?.buffer && isFiniteNumber(instanceData.count)) {
          return {
            buffer: instanceData.buffer,
            count: instanceData.count,
          };
        }
      } catch (error) {
        this.logError("particles.getInstanceData", error);
      }
    }

    if (Array.isArray(this.particles?.particles)) {
      return this.packParticleFallback(this.particles.particles);
    }

    return this.packParticleFallback(state?.particles ?? []);
  }

  packParticleFallback(particles) {
    let count = 0;
    if (!Array.isArray(particles)) {
      return {
        buffer: this._particleFallbackBuffer,
        count: 0,
      };
    }

    for (const particle of particles) {
      if (!particle || particle.active === false || count >= INSTANCE_LIMITS.particles) {
        continue;
      }

      const offset = count * PARTICLE_INSTANCE_STRIDE;
      const color = parseColorToArray(particle.color ?? this.palette.textHigh, this.paletteFloat.textHigh);
      const alpha = clamp((particle.alpha ?? 1) * color[3], 0, 1);

      this._particleFallbackBuffer[offset] = particle.x ?? 0;
      this._particleFallbackBuffer[offset + 1] = particle.y ?? 0;
      this._particleFallbackBuffer[offset + 2] = particle.vx ?? 0;
      this._particleFallbackBuffer[offset + 3] = particle.vy ?? 0;
      this._particleFallbackBuffer[offset + 4] = clamp(particle.size ?? 2.5, 0.2, 128);
      this._particleFallbackBuffer[offset + 5] = color[0];
      this._particleFallbackBuffer[offset + 6] = color[1];
      this._particleFallbackBuffer[offset + 7] = color[2];
      this._particleFallbackBuffer[offset + 8] = alpha;
      this._particleFallbackBuffer[offset + 9] = particle.life ?? particle.maxLife ?? 0.1;
      this._particleFallbackBuffer[offset + 10] = particle.maxLife ?? particle.life ?? 0.1;
      this._particleFallbackBuffer[offset + 11] = particle.shape ?? PARTICLE_SHAPE_GLOW;
      count += 1;
    }

    return {
      buffer: this._particleFallbackBuffer,
      count,
    };
  }

  useProgram(programBundle) {
    this.gl.useProgram(programBundle.program);
  }

  setViewport(width, height) {
    if (width === this._currentViewportWidth && height === this._currentViewportHeight) {
      return;
    }

    this.gl.viewport(0, 0, width, height);
    this._currentViewportWidth = width;
    this._currentViewportHeight = height;
  }

  setAdditiveBlend() {
    if (this._currentBlendMode === "additive") {
      return;
    }

    this.gl.enable(this.gl.BLEND);
    this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE);
    this._currentBlendMode = "additive";
  }

  setAlphaBlend() {
    if (this._currentBlendMode === "alpha") {
      return;
    }

    this.gl.enable(this.gl.BLEND);
    this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE_MINUS_SRC_ALPHA);
    this._currentBlendMode = "alpha";
  }

  trackDrawCall() {
    this._drawCalls += 1;
  }
}

export { Renderer };
export default Renderer;
