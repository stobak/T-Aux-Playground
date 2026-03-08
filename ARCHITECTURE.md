# Asteroid Miner — Architecture

## Overview
Browser-based asteroid mining game. Single HTML file (`index.html`) loads ES module scripts. WebGL 2 rendering with a Canvas 2D HUD overlay, mouse/keyboard controls, synthesized audio — zero external dependencies.

## Game Concept
- Fly a ship in 2D space with wrap-around edges
- Mine asteroids by shooting them (they break into smaller pieces + drop crystals)
- Collect crystals by flying through them (magnet upgrade pulls nearby)
- Dodge debris and asteroid fragments
- Between waves: spend crystals on upgrades (speed, fire rate, shield, multi-shot, magnet, hull plating, bombs)
- Survive as many sectors as possible; score = crystals mined x geometry multiplier

## Rendering Architecture

### Dual Canvas Stack
```
index.html
  #game-container (position: relative)
    <canvas id="game">   WebGL 2 context   (bottom layer)
      GLRenderer (src/renderer.js)
        7 shader programs, instanced rendering, FBO bloom pipeline
    <canvas id="hud">    Canvas 2D context  (top layer, transparent)
      HUD (src/hud.js)
        Score, shield bar, wave info, upgrade screen, popups
```

Both canvases share the same CSS sizing (1024x768 logical). The HUD canvas is positioned absolutely on top with `pointer-events: none` and `background: transparent`. The HUD clears to transparent each frame so the WebGL game canvas shows through.

### WebGL 2 Renderer Pipeline
```
Scene FBO (full-res)
  draw starfield (GL_POINTS, parallax)
  draw grid (procedural shader — entity displacement + ripple shockwaves)
  draw sprite batches (instanced quads: ship, bullets, crystals)
  draw 3D asteroid batches (instanced triangles, barycentric wireframe)
  draw particles (instanced GL_POINTS, GPU-driven shapes + glow halos)
      |
      v
Bloom Pass (half-res FBOs)
  bright extract (threshold > 0.35)
  horizontal gaussian blur
  vertical gaussian blur
  composite (scene + bloom, additive)
      |
      v
Post-Process (full-screen quad -> default framebuffer)
  CRT scanlines
  chromatic aberration (transient effect)
  vignette
  damage flash (red overlay)
  kill flash (white overlay)
```

If the bloom pass encounters a GL error, the renderer falls back to a direct `blitFramebuffer` from scene to composite FBO — the game never crashes.

### Shader Programs (7 total)
1. **Sprite Batch** — Instanced quad rendering for ship, bullets, crystals. Shape types: circle (bullets), ship triangle, diamond (crystals). Additive blending.
2. **Grid** — Procedural reactive grid with entity-driven displacement and ripple shockwaves. Exponential decay easing on ripples. All computation on GPU.
3. **Particle** — Instanced GL_POINTS. 6 shapes: glow (radial falloff), streak (velocity-elongated), ring (annulus), diamond, chunk (triangular debris), spark (thin bright line). Per-particle glow halos driven by brightness. Life ratio controls alpha fade.
4. **3D Asteroid** — Instanced triangle rendering of procedural polygonal meshes. Barycentric coordinate wireframe edges with per-size neon colors (magenta/gold/cyan). Rim glow at silhouette edges.
5. **Starfield** — GL_POINTS with parallax offset and nebula soft glow.
6. **Bloom** — 2-pass separable Gaussian blur + bright extract + additive composite. Operates on half-res FBOs.
7. **Post-Process** — Single full-screen quad. CRT scanlines, chromatic aberration, vignette, damage/kill flash overlays.

## File Structure

| File | Purpose |
|---|---|
| `index.html` | Entry point, game loop, collision (spatial hash), event wiring, CSS, DOM overlays, debug/tuning panels |
| `src/renderer.js` | WebGL 2 renderer — 7 shaders, FBOs, instanced draw, bloom, post-processing, grid tuning |
| `src/hud.js` | Canvas 2D HUD — score, shield bar, wave info, upgrade screen, popups, combo display |
| `src/particles.js` | Particle system — fixed-size pool, spawn functions, physics (JS), GPU data export via `getInstanceData()` |
| `src/asteroid-meshes.js` | Procedural 3D asteroid mesh generation — icosphere tessellation, vertex jitter, barycentric coords |
| `src/engine.js` | Game engine — entity management, game loop timing, collision dispatch |
| `src/ship.js` | Ship + Bullet classes — movement, shooting, damage, stats |
| `src/asteroids.js` | Asteroid class — sizes, health, splitting, crystal drops, 3D mesh integration |
| `src/resources.js` | Crystal class — collection, magnet behavior |
| `src/waves.js` | Wave manager — progressive difficulty, sector transitions |
| `src/upgrades.js` | Upgrade system — definitions, costs, stat modifiers |
| `src/audio.js` | Web Audio API — synthesized sounds (thrust, laser, explosion, crystal, upgrade) |
| `src/input.js` | Keyboard + mouse input handler — movement state tracking, aim direction |

## Shared Interfaces

### Renderer Contract
```javascript
class Renderer {
  constructor(canvas, options = {})
  draw(gameState, dt)                // main entry — called every frame
  updateShake(dt)                    // screen shake decay
  updateDamageFlash(dt, ship)        // damage flash state
  triggerChromaticAberration(duration?)
  triggerShieldPulse(duration?)
  addGridRipple(x, y, amplitude?)    // called on asteroid death
  shake(intensity, duration)         // screen shake
  flashKill(intensity, duration)     // white flash on kill
}
```

### Particle System
```javascript
class ParticleSystem {
  constructor(options = {})          // fixed-size pool (800 particles)
  update(dt)                         // physics update, lifecycle management
  getInstanceData()                  // GPU buffer export: { buffer: Float32Array, count }
  spawnExplosion(x, y, options)      // asteroid death — streaks + glow
  spawnDebris(x, y, options)         // triangular chunk fragments
  spawnImpactSparks(x, y, options)   // bullet hit — thin bright lines
  spawnThrust(x, y, angle, options)  // ship engine exhaust
  spawnCollection(x, y, options)     // crystal pickup
}
```
GPU instance data layout per particle: `[x, y, vx, vy, size, r, g, b, alpha, life, maxLife, shape]` = 12 floats. RGB values are multiplied by glow intensity before packing (glow/10 = brightness multiplier).

### Game State (passed to renderer and HUD each frame)
```javascript
const gameState = {
  ship: Ship,
  bullets: Bullet[],
  asteroids: Asteroid[],
  crystals: Crystal[],
  particles: Particle[],           // reference to ParticleSystem pool
  score: number,
  wave: number,
  crystalsHeld: number,
  geometryMultiplier: number,
  comboTimer: number,
  combo: number,
  maxCombo: number,
  gameOver: boolean,
  upgradePhase: boolean,
  upgrades: UpgradeOption[],
  bombs: number,
  shield: number,
  maxShield: number,
  screenWidth: 1024,
  screenHeight: 768,
};
```

## Collision System
- **Spatial Hash** (cell size 128px) for O(1) asteroid lookups
- Circle-circle collision between bullets/ship and asteroids
- Each frame: clear hash, insert all active asteroids, query per bullet

## 3D Asteroid System
- Procedural icosphere meshes tessellated to depth 2 (162 triangles per asteroid)
- Vertex jitter for irregular rocky shapes (per-seed deterministic)
- Barycentric coordinates for wireframe edge rendering in fragment shader
- Three size classes with distinct wireframe colors: large (magenta), medium (gold), small (cyan)
- Mesh cache: one mesh per seed, shared across instances via instanced rendering
- Rim glow at silhouette edges for depth perception

## Particle Effects
- **Explosions**: 20 streaks/glows per asteroid death, bright glow halos (glow: 152)
- **Debris chunks**: 11 triangular fragments per kill, color-matched to asteroid size
- **Impact sparks**: 10 thin bright lines per bullet hit, hot white/cyan glow (glow: 172)
- **Thrust exhaust**: continuous stream from ship engine
- **Crystal collection**: sparkle burst on pickup
- Per-particle glow halos in fragment shader: soft radial Gaussian driven by color brightness
- Glow multiplier pumps RGB above 1.0 → drives bloom pass for screen-space glow

## Grid System
- Procedural reactive grid rendered entirely in fragment shader
- Entity-driven displacement: nearby ships/asteroids warp the grid
- Ripple shockwaves on asteroid death with exponential decay easing
- Runtime tunable: grid opacity, halo strength, line width, dot size, stress glow, ripple decay, ripple duration

## Debug / Tuning Panels
Toggle with backtick (`` ` ``):
- **Debug Panel** (top-left): Resources, ship stat upgrades, wave skip, god mode, bullet hell, +30 asteroids, kill all, FPS counter
- **Grid Tuning** (bottom-right): 8 sliders for grid visual parameters + ripple easing
- **Particle Tuning** (bottom-left): 15 sliders across 3 categories (explosion, debris, sparks) with copy-to-clipboard

## Visual Style
- **Palette**: Void Neon — cyan (#00F0FF) ship/UI, gold (#FFD700) crystals, magenta (#FF00FF) combos, red (#FF3E3E) danger, deep void (#020408) background
- **Asteroids**: 3D polygonal wireframe meshes with neon edges
- **Bloom**: GPU bloom on bright elements (particles, wireframe edges, ship)
- **Post-processing**: CRT scanlines, vignette, chromatic aberration on impacts
- **Typography**: System UI fonts (system-ui, -apple-system, Segoe UI) for instant rendering

## Controls
- **W/Arrow Up**: Thrust forward
- **S/Arrow Down**: Thrust backward
- **A/Arrow Left**: Rotate left
- **D/Arrow Right**: Rotate right
- **Mouse / Space**: Shoot (aim with mouse)
- **B**: Deploy bomb
- **M**: Toggle music
- **During upgrades**: 1/2/3 to pick upgrade, Enter to skip
- **Backtick**: Toggle debug/tuning panels

## Performance
- WebGL 2 instanced rendering — one draw call per entity type
- Pre-allocated instance buffers (500 bullets, 100 asteroids, 50 crystals, 800 particles)
- GPU-driven grid displacement, particle shapes, and wireframe edges (zero CPU cost)
- Fixed-size particle pool with free list — no allocation during gameplay
- Half-resolution bloom FBOs
- Spatial hash collision — O(n) instead of O(n^2)
- Target: 60 FPS locked at all gameplay intensities (typically 200+ FPS)
