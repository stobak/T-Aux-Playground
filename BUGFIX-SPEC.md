# Asteroid Miner — Bug Fix & Polish Spec

## Critical Bugs

### BUG-1: `state` ReferenceError in handleCollisions (engine.js:249) — CRASH
```js
// BROKEN — `state` is not in scope, only `this.state` and destructured `asteroids`
state.asteroids.push(...result.fragments);
// FIX:
asteroids.push(...result.fragments);
```
This crashes on the first asteroid kill. The destructured local is `asteroids`, not `state`.

### BUG-2: No invincibility frames after ship hit (engine.js + ship.js)
Ship takes damage every frame while overlapping asteroids. Need ~1.5s invincibility after damage.
- Add `ship.invincibleTimer` (starts at 0, set to 1.5 on hit)
- `ship.update()` decrements timer each frame
- `engine.handleCollisions()` skips ship-asteroid damage if `ship.invincibleTimer > 0`
- Expose `ship.isInvincible` getter for renderer to flash the ship

### BUG-3: Shield upgrade doesn't refill shield (upgrades.js)
`shield_plus` does `stats.shield = stats.shieldMax` but `shield` lives on `ship` not `ship.stats`. Fix: after upgrade in index.html gameKeyHandler, sync `ship.shield = ship.stats.shieldMax` if the upgrade was `shield_plus`.

### BUG-4: Intermission auto-advances during upgrade phase (waves.js)
`WaveManager.check()` advances when timer expires regardless of upgradePhase. Fix: don't advance while `gameState.upgradePhase === true`.

### BUG-5: Game over text is placeholder (hud.js)
`"Press Enter to relaunch once the engine wires restart handling."` → `"Press Enter to restart"`

### BUG-6: No score for destroying asteroids (engine.js)
Only crystal collection gives score. Add on asteroid destroyed: Small +25, Medium +50, Large +100.

### BUG-7: Cargo Racks upgrade is useless (upgrades.js)
No cargo limit exists. Replace with **"Hull Plating"**: reduces incoming damage by 15% (stacking, cap 0.6).

## Visual Polish

### VFX-1: Screen shake on big hits
Renderer gets `shake(amplitude, duration)`. Ship hit: 8px/0.3s. Large asteroid kill: 4px/0.15s.
Apply via `ctx.translate(shakeX, shakeY)` at start of `draw()`.

### VFX-2: Ship damage blink
When `ship.isInvincible`, alternate alpha 1.0/0.3 every 0.1s. Red tint for first 0.2s.

### VFX-3: Crystal fade near death
When < 3s remaining, opacity fades linearly to 0.

### VFX-4: Use asteroid's actual vertices for rendering
`getAsteroidShape()` ignores `asteroid.vertices`. Use `asteroid.vertices` if present.

### VFX-5: Cache background gradients (renderer.js)
`drawBackground()` creates gradients every frame. Cache on first call.

## UX

### UX-1: Pause (P key)
P toggles pause. Show "PAUSED" text on canvas. Skip engine.update when paused.

### UX-2: Score popup on asteroid kill
Brief floating "+100" at death position, fades up over 0.8s.

## File Ownership

### Agent 1 — Core Gameplay: engine.js, ship.js, waves.js, upgrades.js
- BUG-1, BUG-2, BUG-4, BUG-6, BUG-7
- Ship invincibility + damageReduction from stats

### Agent 2 — Visual Polish: renderer.js, hud.js, particles.js
- VFX-1 through VFX-5, BUG-5, UX-2

### Agent 3 — Integration & UX: index.html, audio.js
- BUG-3, UX-1, wire shake/popups from events, pause sound

## Shared Interfaces

Ship additions: `invincibleTimer`, `isInvincible` (getter), `damageFlashTimer`
Renderer additions: `shake(amplitude, duration)`, internal `shakeOffset`
HUD additions: `addScorePopup(x, y, text, color)`
State additions: `state.paused` (boolean)
