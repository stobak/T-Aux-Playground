# Asteroid Miner — Architecture

## Overview
Browser-based asteroid mining game. Single HTML file (`index.html`) that loads ES module scripts. Canvas rendering, keyboard controls, no external dependencies.

## Game Concept
- Fly a ship in 2D space with wrap-around edges
- Mine asteroids by shooting them (they break into smaller pieces + drop resources)
- Collect resources (crystals) by flying through them
- Dodge debris and asteroid fragments
- Between waves: spend crystals on upgrades (speed, fire rate, shield, cargo capacity)
- Survive as many waves as possible, score = total crystals mined

## File Ownership (STRICT — only edit your assigned files)

### Agent 1: Physics & Ship (files: `src/engine.js`, `src/ship.js`, `src/input.js`)
- Game loop (requestAnimationFrame, fixed timestep, delta time)
- Entity system (base class with position, velocity, size, active flag)
- Collision detection (circle-circle)
- Ship class (movement, rotation, thrust, wrapping at screen edges)
- Bullet class (spawned by ship, short lifespan)
- Input handler (keyboard state tracking: ArrowUp/Down/Left/Right + Space to shoot)
- Exports: `GameEngine`, `Ship`, `Bullet`, `InputHandler`, `Entity`

### Agent 2: Mining & Waves (files: `src/asteroids.js`, `src/resources.js`, `src/waves.js`, `src/upgrades.js`)
- Asteroid class (extends Entity): 3 sizes (large/medium/small), health, splits on death
- Resource/Crystal class (extends Entity): dropped by asteroids, floats with slight drift, collected on contact
- Wave manager: spawns asteroids in waves (wave 1: 3 large, wave 2: 5 large + 2 medium, etc.)
- Wave transition: brief pause between waves, show "Wave X" text
- Upgrade system: between waves, offer 3 random upgrades, apply stat modifiers
- Upgrade definitions: speed+, fire_rate+, shield+, cargo+, multi_shot, magnet (resource pull range)
- Exports: `Asteroid`, `Crystal`, `WaveManager`, `UpgradeSystem`

### Agent 3: Rendering & UI (files: `src/renderer.js`, `src/hud.js`, `src/particles.js`, `src/audio.js`, `index.html`)
- Canvas renderer: draws all entities each frame, starfield background (parallax dots)
- Ship rendering: triangle ship with thrust flame animation
- Asteroid rendering: irregular polygon shapes (procedural, not sprites), different sizes/colors
- Crystal rendering: small glowing diamonds with pulse animation
- Particle system: thrust particles, explosion particles (on asteroid break), collection sparkle
- HUD: score (top-left), wave number (top-right), crystals count, shield bar, upgrade screen overlay
- Audio: Web Audio API — thrust hum, laser pew, explosion boom, crystal ding, upgrade chime (all synthesized, no files)
- index.html: canvas element, loads all modules, initializes game
- Exports: `Renderer`, `HUD`, `ParticleSystem`, `AudioManager`

## Shared Interfaces

### Entity (base class in engine.js)
```javascript
class Entity {
  constructor(x, y, radius) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = radius;
    this.active = true;
    this.rotation = 0;
  }
  update(dt) { /* override */ }
}
```

### Game State (passed to renderer each frame)
```javascript
const gameState = {
  ship: Ship,
  bullets: Bullet[],
  asteroids: Asteroid[],
  crystals: Crystal[],
  particles: Particle[],
  score: number,
  wave: number,
  crystalsHeld: number,
  shield: number,
  maxShield: number,
  gameOver: boolean,
  upgradePhase: boolean,
  upgrades: UpgradeOption[],
  screenWidth: number,
  screenHeight: number
};
```

### Asteroid Properties
```javascript
class Asteroid extends Entity {
  size: 'large' | 'medium' | 'small'  // radius: 40, 25, 12
  health: number                       // hits to break: 3, 2, 1
  crystalValue: number                 // crystals dropped: 3, 2, 1
}
```

### Upgrade Option
```javascript
{
  id: string,
  name: string,
  description: string,
  cost: number,
  apply: (shipStats) => void
}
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
  multiShot: 1
};
```

### Communication Pattern
- engine.js runs the game loop, calls update(dt) on all entities, runs collision checks
- engine.js calls renderer.draw(gameState) each frame
- engine.js calls hud.update(gameState) each frame
- engine.js calls waveManager.check(gameState) each frame
- engine.js calls audioManager.play(eventName) on events
- Collisions emit events: asteroidHit, crystalCollected, shipHit, waveComplete

## Canvas Setup
- Width: 1024, Height: 768
- Background: black (#0a0a1a) with star particles
- Coordinate system: top-left origin, y increases downward

## Visual Style
- Dark space theme
- Neon accent colors: cyan (#00ffff) for ship/UI, gold (#ffd700) for crystals, orange (#ff6633) for explosions
- Glow effects on crystals and bullets (use shadowBlur)
- Retro-modern feel — geometric shapes, no sprites

## Controls
- Arrow keys: rotate left/right, thrust forward/backward
- Space: shoot
- During upgrade phase: 1/2/3 keys to pick upgrade, Enter to skip
