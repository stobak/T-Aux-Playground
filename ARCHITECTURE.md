# Asteroid Miner — Architecture

## Overview
Browser-based asteroid mining game. Single HTML file (`index.html`) loads ES module scripts. WebGL 2 rendering with a Canvas 2D HUD overlay, keyboard controls, synthesized audio — zero external dependencies.

## Game Concept
- Fly a ship in 2D space with wrap-around edges
- Mine asteroids by shooting them (they break into smaller pieces + drop crystals)
- Collect crystals by flying through them (magnet upgrade pulls nearby)
- Dodge debris and asteroid fragments
- Between waves: spend crystals on upgrades (speed, fire rate, shield, multi-shot, magnet)
- Survive as many sectors as possible; score = crystals mined x geometry multiplier

## Rendering Architecture

### Dual Canvas Stack
```
index.html
  #game-container (position: relative)
    <canvas id="game">   WebGL 2 context   (bottom layer)
      GLRenderer (src/renderer.js)
        5 shader programs, instanced rendering, FBO bloom pipeline
    <canvas id="hud">    Canvas 2D context  (top layer, transparent)
      HUD (src/hud.js)
        Score, shield bar, wave info, upgrade screen, popups
```

Both canvases share the same CSS sizing (1024x768 logical). The HUD canvas is positioned absolutely on top with `pointer-events: none` and `background: transparent`. The HUD clears to transparent each frame so the WebGL game canvas shows through.

### WebGL 2 Renderer Pipeline
```
Scene FBO (full-res)
  draw starfield (GL_POINTS, parallax)
  draw grid (GL_LINES, entity-reactive displacement)
  draw sprite batches (instanced quads: ship, asteroids, bullets, crystals)
  draw particles (instanced GL_POINTS, GPU-driven shapes)
      |
      v
Bloom Pass (half-res FBOs)
  bright extract (threshold > 0.7)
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

### Shader Programs (5 total)
1. **Sprite Batch** — Instanced quad rendering for all game entities. Shape types: circle (bullets), ship triangle, asteroid outline (irregular polygon SDF), diamond (crystals). Additive blending.
2. **Background** — Shared program for starfield (GL_POINTS with parallax), nebulae (soft large points), and reactive grid (GL_LINES with entity displacement + ripple waves).
3. **Particle** — Instanced GL_POINTS. Shapes: glow (radial falloff), streak (velocity-elongated), ring (annulus), diamond. Life ratio controls alpha fade.
4. **Bloom** — 2-pass separable Gaussian blur + bright extract + additive composite. Operates on half-res FBOs.
5. **Post-Process** — Single full-screen quad. CRT scanlines, chromatic aberration, vignette, damage/kill flash overlays.

## File Structure

| File | Purpose |
|---|---|
| `index.html` | Entry point, game loop, collision (spatial hash), event wiring, CSS, DOM overlays |
| `src/renderer.js` | WebGL 2 renderer — shaders, FBOs, instanced draw, post-processing |
| `src/hud.js` | Canvas 2D HUD — score, shield bar, wave info, upgrade screen, popups |
| `src/particles.js` | Particle system — pool, spawn, physics (JS), GPU data export via `getInstanceData()` |
| `src/engine.js` | Entity base class, game loop timing |
| `src/ship.js` | Ship + Bullet classes — movement, shooting, damage, stats |
| `src/asteroids.js` | Asteroid class — sizes, health, splitting, crystal drops |
| `src/resources.js` | Crystal class — collection, magnet behavior |
| `src/waves.js` | Wave manager — progressive difficulty, sector transitions |
| `src/upgrades.js` | Upgrade system — definitions, costs, stat modifiers |
| `src/audio.js` | Web Audio API — synthesized sounds (thrust, laser, explosion, crystal, upgrade) |
| `src/input.js` | Keyboard input handler — movement state tracking |

## Shared Interfaces

### Entity (base class in engine.js)
```javascript
class Entity {
  constructor(x, y, radius)   // position + collision radius
  update(dt)                   // override for physics
  // Fields: x, y, vx, vy, radius, active, rotation
}
```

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
}
```

### Game State (passed to renderer and HUD each frame)
```javascript
const gameState = {
  ship: Ship,
  bullets: Bullet[],
  asteroids: Asteroid[],
  crystals: Crystal[],
  particles: ParticleSystem,
  score: number,
  wave: number,
  crystalsHeld: number,
  geometryMultiplier: number,
  comboTimer: number,
  comboCount: number,
  gameOver: boolean,
  upgradePhase: boolean,
  upgrades: UpgradeOption[],
  screenWidth: 1024,
  screenHeight: 768
};
```

### Ship Stats (mutable, modified by upgrades)
```javascript
ship.stats = {
  speed: 300,
  rotationSpeed: 4,
  fireRate: 0.25,
  bulletSpeed: 500,
  shieldMax: 100,
  magnetRange: 0,
  multiShot: 1,
  damageReduction: 0
};
```

## Collision System
- **Spatial Hash** (cell size 128px) for O(1) asteroid lookups
- Circle-circle collision between bullets/ship and asteroids
- Each frame: clear hash, insert all active asteroids, query per bullet

## Visual Style
- **Palette**: Void Neon — cyan (#00F0FF) ship/UI, gold (#FFD700) crystals, magenta (#FF00FF) combos, red (#FF3E3E) danger, deep void (#020408) background
- **Asteroids**: Irregular polygon outlines (not filled) — line-art style
- **Bloom**: Real GPU bloom on bright elements (ship, bullets, crystals)
- **Post-processing**: CRT scanlines, vignette, chromatic aberration on impacts
- **Typography**: Rajdhani (headings), Inter (body) via Google Fonts

## Controls
- **W/Arrow Up**: Thrust forward
- **S/Arrow Down**: Thrust backward
- **A/Arrow Left**: Rotate left
- **D/Arrow Right**: Rotate right
- **Space**: Shoot
- **During upgrades**: 1/2/3 to pick upgrade, Enter to skip

## Performance
- WebGL 2 instanced rendering — one draw call per entity type
- Pre-allocated instance buffers (500 bullets, 100 asteroids, 50 crystals, 350 particles)
- GPU-driven grid displacement and particle shapes (zero CPU cost)
- Half-resolution bloom FBOs
- Spatial hash collision — O(n) instead of O(n^2)
- Target: 60 FPS locked at all gameplay intensities
