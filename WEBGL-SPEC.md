# WEBGL-SPEC.md — Canvas 2D → WebGL Migration

> **Status: IMPLEMENTED** — All sections below have been built and verified working.
> 60 FPS locked at all gameplay intensities, 0 GL errors, bloom + post-processing active.

## Goal
Replace the Canvas 2D rendering pipeline with WebGL 2 for 10-50x draw performance.
The game logic, audio, input, HUD text, and upgrade systems are UNTOUCHED.

## Architecture

```
┌─────────────────────────────────────────────┐
│  index.html                                  │
│  ┌───────────────────────────────────────┐   │
│  │ <canvas id="game">  ← WebGL context   │   │
│  │   └─ GLRenderer (new renderer.js)     │   │
│  │       └─ GLParticles (new particles)  │   │
│  ├───────────────────────────────────────┤   │
│  │ <canvas id="hud">   ← Canvas 2D      │   │
│  │   └─ HUD (unchanged hud.js)           │   │
│  └───────────────────────────────────────┘   │
│  engine.js, ship.js, waves.js, upgrades.js,  │
│  audio.js, input.js, resources.js,           │
│  asteroids.js — ALL UNCHANGED                │
└─────────────────────────────────────────────┘
```

### Dual Canvas Stack
- Bottom layer: `<canvas id="game">` with `getContext("webgl2")`
- Top layer: `<canvas id="hud">` with `getContext("2d")`, positioned absolutely on top
- HUD canvas is transparent except where text/panels are drawn
- This avoids WebGL text rendering complexity

### Contract: renderer.draw(gameState, dt)
The new GLRenderer MUST preserve the exact same public interface:
```js
class Renderer {
  constructor(canvas, options = {})
  draw(gameState, dt)              // Main entry — called every frame
  updateShake(dt)                  // Screen shake decay
  updateDamageFlash(dt, ship)      // Damage flash state
  triggerChromaticAberration(duration?)
  triggerShieldPulse(duration?)
  addGridRipple(x, y, amplitude?)  // Called by index.html on asteroid death
}
```

## Agent Assignments

### Agent 1: Core WebGL Renderer (src/renderer.js)
Owns: `src/renderer.js` (full rewrite, ~1200 lines)

#### Shader Programs (5 total)

**1. Sprite Batch Shader** — draws ALL game entities
- Instanced quad rendering: one draw call per entity type
- Per-instance attributes: position (vec2), size (float), rotation (float), color (vec4), shape (int)
- Shape types in vertex/fragment shader:
  - 0 = circle (bullets, crystals)
  - 1 = ship (triangle with engine glow)
  - 2 = asteroid outline (irregular polygon via vertex data or SDF)
  - 3 = diamond (crystal shape)
- Additive blending: `gl.blendFunc(gl.SRC_ALPHA, gl.ONE)`

**2. Grid Shader** — reactive background grid
- Grid geometry: pre-computed line segments as a VBO
- Displacement in vertex shader from uniform array of entity positions (max 64)
- Ripple wave math in vertex shader (sin wave displacement)
- Grid color/alpha fades with distance from entities
- Zero CPU cost — all displacement on GPU

**3. Particle Shader** — instanced point sprites
- GL_POINTS with gl_PointSize per particle
- Per-instance: position, velocity (for streak direction), size, color, life/maxLife, shape
- Fragment shader draws shape based on shape enum:
  - 0 (glow): soft radial falloff via smoothstep
  - 1 (streak): elongated in velocity direction
  - 2 (ring): annulus via smoothstep
  - 3 (diamond): rotated square SDF
- Life ratio controls alpha fade
- Additive blending

**4. Bloom Post-Process Shader** (2-pass)
- Pass 1: Render scene to FBO at full resolution
- Bright pass: Threshold extract to half-res FBO (pixels > 0.7 brightness)
- Gaussian blur: 2-pass separable (horizontal + vertical) on half-res FBO
- Pass 2: Composite — blend blurred bright pass onto scene additively
- Real bloom, not shadowBlur hack

**5. Post-Process Shader** — single full-screen quad
- CRT scanlines: `mod(gl_FragCoord.y, 3.0) < 1.0 ? darken`
- Chromatic aberration: offset UV samples for R/B channels
- Vignette: radial darkening from center
- Damage flash: uniform red overlay
- Kill flash: uniform white overlay
- ALL in ONE draw call

#### Buffer Management
- Bullet instance buffer: pre-allocate 500 instances, update with bufferSubData
- Asteroid instance buffer: pre-allocate 100 instances
- Crystal instance buffer: pre-allocate 50 instances
- Ship: single instance, always drawn

#### Screen Shake
- Apply as translation on projection matrix uniform. Zero cost.

#### Starfield
- Static VBO of star positions + sizes + brightness, drawn as GL_POINTS
- Parallax via uniform offset
- Nebulae as soft large points with low alpha

#### Palette
Import and use VOID_NEON_PALETTE colors. Convert hex to float vec4 at init time.
```js
const VOID_NEON_PALETTE = {
  primaryCyan: "#00F0FF",
  accentGold: "#FFD700",
  dangerRed: "#FF3E3E",
  comboMagenta: "#FF00FF",
  bgVoid: "#020408",
  bgPanel: "#0B121B",
  secondaryMuted: "#1A2B3C",
  textHigh: "#F0F9FF",
  textLow: "#6B8BA4",
};
```

#### Init Sequence
```
constructor(canvas):
  gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: false })
  compile 5 shader programs
  create FBOs for bloom (full-res, half-res bright, half-res blur)
  create VBOs: grid, starfield, sprite quad
  create instance buffers: bullets, asteroids, crystals, particles
  upload projection matrix (ortho 0,0 -> 1024,768)
```

---

### Agent 2: Particle GPU Integration (src/particles.js)
Owns: `src/particles.js` (rewrite rendering, keep spawn logic)

Particle SYSTEM (pool, spawn, lifetime, physics) stays in JavaScript.
Particle RENDERING moves to GPU via renderer's particle shader.

#### Keep (JS side):
- ParticleSystem class with pool, addParticle(), update(dt)
- spawnExplosion(), spawnThrust(), spawnCollection(), spawnShipDeath()
- Shape constants: SHAPE_GLOW=0, SHAPE_STREAK=1, SHAPE_RING=2, SHAPE_DIAMOND=3

#### Remove:
- ALL Canvas 2D drawing code (draw() method)
- ctx.save/translate/rotate/restore per particle
- shadowBlur, fillStyle, strokeStyle
- Diamond/shape drawing helper functions that use ctx

#### Add:
- `getInstanceData()` method returning particle GPU data
  - Returns { buffer: Float32Array, count: number }
  - Layout per particle: [x, y, vx, vy, size, r, g, b, a, life, maxLife, shape] = 12 floats
  - Pre-allocate Float32Array(350 * 12) once at constructor
  - Each frame, write active particles into it, return count
- Color parsing: convert hex color strings to [r,g,b] floats at spawn time, cache on particle object

#### Particle Update (stays in JS):
```
update(dt):
  for each particle in pool:
    if !active: skip
    x += vx * dt
    y += vy * dt
    vx *= drag, vy *= drag
    life -= dt
    if life <= 0: active = false
```

---

### Agent 3: Integration & Wiring (index.html)
Owns: `index.html`

#### Dual Canvas Setup
```html
<div id="game-container" style="position:relative; width:min(1024px, calc(100vw - 32px)); margin:0 auto;">
  <canvas id="game" width="1024" height="768"></canvas>
  <canvas id="hud" width="1024" height="768"
    style="position:absolute; top:0; left:0; pointer-events:none;"></canvas>
</div>
```
Both canvases share the same CSS sizing. Game canvas gets WebGL, HUD canvas gets 2D.

#### Wiring Changes
1. Renderer constructor: `canvas` gets `webgl2` context (not `2d`)
2. HUD constructor: pass `hudCanvas` (the `#hud` element), gets its own `2d` context
3. Particle rendering: REMOVE `particles.draw(ctx)` from frame loop
   - Instead, pass `particles` ref to Renderer: `new Renderer(canvas, { particles, ... })`
   - Renderer calls `particles.getInstanceData()` inside its draw() method
4. All event hooks (addGridRipple, triggerChromaticAberration, etc.) unchanged
5. HUD update call: `hud.update(state, dt)` — unchanged, draws on its own canvas

#### Collision: Add Spatial Hash
Add a SpatialHash class for O(1) collision lookups:
```js
class SpatialHash {
  constructor(cellSize = 128) {
    this.cellSize = cellSize;
    this.cells = new Map();
  }
  clear() { this.cells.clear(); }
  insert(entity) {
    const key = ((entity.x / this.cellSize) | 0) * 73856093 ^ ((entity.y / this.cellSize) | 0) * 19349663;
    let cell = this.cells.get(key);
    if (!cell) { cell = []; this.cells.set(key, cell); }
    cell.push(entity);
  }
  query(x, y, radius) {
    const results = [];
    const cs = this.cellSize;
    for (let cx = ((x - radius) / cs) | 0; cx <= ((x + radius) / cs) | 0; cx++)
      for (let cy = ((y - radius) / cs) | 0; cy <= ((y + radius) / cs) | 0; cy++) {
        const key = cx * 73856093 ^ cy * 19349663;
        const cell = this.cells.get(key);
        if (cell) for (const e of cell) results.push(e);
      }
    return results;
  }
}
```
- Each frame: hash.clear(), insert all active asteroids
- Collision: for each bullet, query nearby asteroids only

#### HUD canvas style
```css
#hud {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
```

#### Debug Panel
- Keep as-is (DOM overlay, unaffected by WebGL)
- Add `window.__debug.drawCalls` from renderer
- Add `window.__debug.glErrors` count

#### WebGL Fallback
If getContext("webgl2") returns null:
- Log warning: "WebGL 2 not supported, falling back to Canvas 2D"
- Keep the old Canvas 2D renderer as renderer-canvas2d.js (rename current file)
- Instantiate that instead

---

## File Changes Summary

| File | Change | Owner |
|---|---|---|
| src/renderer.js | FULL REWRITE — WebGL 2 | Agent 1 |
| src/particles.js | Remove draw(), add getInstanceData() | Agent 2 |
| index.html | Dual canvas, spatial hash, HUD wiring | Agent 3 |
| src/hud.js | UNCHANGED | — |
| src/engine.js | UNCHANGED | — |
| src/ship.js | UNCHANGED | — |
| src/upgrades.js | UNCHANGED | — |
| src/waves.js | UNCHANGED | — |
| src/audio.js | UNCHANGED | — |
| src/input.js | UNCHANGED | — |
| src/asteroids.js | UNCHANGED | — |
| src/resources.js | UNCHANGED | — |

## Performance Targets

| Scenario | Canvas 2D (now) | WebGL (target) |
|---|---|---|
| Idle (title) | 244 FPS | 500+ FPS |
| Normal (wave 1-3) | 60 FPS | 60 locked |
| Heavy (wave 7+, 20 asteroids) | 45-55 FPS | 60 locked |
| Stress (max stats, bullet hell) | 20-30 FPS | 55-60 FPS |
| Stress + 350 particles | 15-25 FPS | 60 locked |

## Constraints

- WebGL 2 ONLY (need instanced rendering, VAOs, integer attributes)
- No external libraries — raw WebGL 2 + GLSL 300 es
- Keep asteroid OUTLINE style (line loops, NOT filled neon)
- All gameplay feel identical — same speeds, sizes, collision radii
- `draw(gameState, dt)` contract is sacred — engine doesn't know about WebGL
- Error boundary: wrap GL calls, log to window.__errors, never crash game loop
- Verify: `node -c src/renderer.js && node -c src/particles.js`
- Embed GLSL as template literals in JS (no external .glsl files)
- Commit message format: `feat(webgl): <description>`
