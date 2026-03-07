# Asteroid Miner — Improvement Spec v2

## Lesson Learned: Robustness First
Every agent MUST add try-catch error boundaries around any code that runs
in the animation frame loop. Errors must be logged, not silently swallowed.
The game loop must NEVER die from an uncaught exception.

## Agent 1 — Game Feel & Mechanics
**Files: engine.js, ship.js, waves.js, upgrades.js**

### MECH-1: Ship velocity drag
Ship drifts forever at max speed with no friction. Add velocity decay:
- In `ship.update()`, AFTER `super.update(dt)`, when NOT thrusting:
  `this.vx *= 0.985; this.vy *= 0.985;`
- When thrusting, no drag (thrust fights it naturally via clampVelocity)
- Below speed 5, snap to 0: `if (Math.hypot(this.vx, this.vy) < 5) { this.vx = 0; this.vy = 0; }`

### MECH-2: Progressive wave difficulty
Asteroids get faster each wave. In waves.js `createWaveAsteroids()`:
- Speed multiplier: `1 + (waveNumber - 1) * 0.08` (8% faster per wave, caps at 2.0x)
- Pass multiplier as `speedMultiplier` option to Asteroid constructor
- In asteroids.js constructor, multiply vx/vy by `options.speedMultiplier ?? 1`

### MECH-3: Combo system
Track rapid kills. In engine.js:
- Add to state: `combo: 0, comboTimer: 0, maxCombo: 0`
- On asteroid destroyed: `state.combo += 1; state.comboTimer = 2.0; state.maxCombo = Math.max(state.maxCombo, state.combo);`
- In update(): `state.comboTimer -= dt; if (state.comboTimer <= 0) { state.combo = 0; state.comboTimer = 0; }`
- Score multiplier: `const multiplier = Math.min(4, 1 + Math.floor(state.combo / 3));`
- Apply multiplier to asteroid score: `this.state.score += (ASTEROID_SCORE_VALUES[asteroid.size] ?? 0) * multiplier;`

### MECH-4: High score in state
- Add `highScore: 0` to initial state
- On gameOver: `state.highScore = Math.max(state.highScore, state.score);`
- On game restart: preserve highScore from previous state

### MECH-5: Ship death event
- When ship dies (shield <= 0, active = false), emit "shipDeath" event with ship position
- This is separate from "shipHit" — shipDeath is the final death

## Agent 2 — Visual & Audio Polish
**Files: renderer.js, hud.js, particles.js, audio.js**

### VFX-6: Ship death explosion
- In particles.js: add `spawnShipDeath(x, y)` — massive burst (60 particles),
  mix of cyan (ship color) + orange + white, large radius, long lifetime (1.2s),
  plus an expanding ring particle

### VFX-7: Combo display in HUD
- When `state.combo >= 3`, show "x2 COMBO" (or x3, x4) in center-left of screen
- Multiplier: `Math.min(4, 1 + Math.floor(combo / 3))`
- Pulsing animation, color escalates: x2=cyan, x3=gold, x4=red
- Fades when combo timer < 0.5s

### VFX-8: Edge threat indicators
- In renderer.js: for each active asteroid OFF-SCREEN, draw a small red triangle
  on the nearest screen edge pointing toward the asteroid
- Only show if asteroid is within 200px of screen edge
- Size: 8px, color: rgba(255,100,80,0.6)

### VFX-9: High score on game over
- In hud.js drawGameOver(): show "HIGH SCORE: XXXXXX" below the score
- If current score IS the high score, show "NEW HIGH SCORE!" in gold with glow

### VFX-10: Ship death sound
- In audio.js: add `playShipDeath()` — layered: big explosion (longer, deeper than
  regular explosion) + descending tone (400Hz→60Hz over 0.8s) + noise burst

### VFX-11: Crystal value visual scaling
- In renderer.js drawCrystals(): scale crystal size and glow intensity by value
  - value 1: normal (radius 8, glow 16)
  - value 2: 1.3x size, glow 22
  - value 3: 1.6x size, glow 30, add subtle outer ring

## Agent 3 — Robustness & Integration
**Files: index.html (ONLY index.html)**

### ROBUST-1: Error boundary in game loop
- Wrap the `stepIntegratedGame(dt)` call inside `frame()` in try-catch:
```js
try {
  stepIntegratedGame(dt);
} catch (err) {
  console.error('[AsteroidMiner] Game loop error:', err);
  window.__errors = window.__errors || [];
  window.__errors.push({ time: Date.now(), error: err.message, stack: err.stack });
  // Don't re-throw — keep the loop alive
}
```

### ROBUST-2: Debug telemetry
- At top of frame(), increment `window.__frameCount = (window.__frameCount || 0) + 1;`
- Expose `window.__debug` object updated each frame:
  `{ frameCount, fps: 1/dt, shipX, shipY, asteroids, bullets, score, wave, errors: window.__errors?.length ?? 0 }`
- This lets diagnostic scripts detect freezes (frameCount stops) and read state

### ROBUST-3: Wire ship death
- In onGameEvent, on "shipDeath": call `particles.spawnShipDeath(ship.x, ship.y)`,
  call `renderer.shake(12, 0.5)`, call `audio.playShipDeath()`

### ROBUST-4: Wire combo display
- No extra wiring needed — combo state is in engine.state, HUD reads it directly
- Just verify state.combo and state.comboTimer are accessible

### ROBUST-5: High score localStorage
- On game start, load: `const saved = parseInt(localStorage.getItem('asteroid-miner-high-score')) || 0;`
- Pass to engine: `engine.setState({ highScore: saved });`
- In onGameEvent for gameOver (or in gameKeyHandler restart), save:
  `localStorage.setItem('asteroid-miner-high-score', String(state.highScore));`
- Actually: add a check in stepIntegratedGame — if state.gameOver and not yet saved,
  save once: `if (state.gameOver && !state._highScoreSaved) { localStorage.setItem(...); state._highScoreSaved = true; }`

### ROBUST-6: Wire crystal value visuals
- In onGameEvent asteroidDestroyed, pass crystal value to Crystal constructor (already done)
- No extra wiring needed — renderer reads crystal.value directly

## File Ownership (STRICT)
- Agent 1: engine.js, ship.js, waves.js, upgrades.js, asteroids.js
- Agent 2: renderer.js, hud.js, particles.js, audio.js
- Agent 3: index.html ONLY
