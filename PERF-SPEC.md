# PERF-SPEC.md — Ruthless Performance Optimization

## Problem
Game plays like a bullet hell (good!) but slows down hard during heavy action.
Root causes: GC pressure from constant object creation/destruction, O(n*m) collision detection, excessive canvas state changes, per-frame array allocations.

## Agent Assignments

### Agent 1: Object Pooling (engine.js, src/ship.js)
Goal: Zero allocations during gameplay.

1. BULLET POOL: Pre-allocate 200 bullet objects at init. fireBullet() grabs from pool (set active=true, reset properties), not new Bullet(). When bullet dies, set active=false — stays in array, skipped in update/render. Never splice/filter the bullet array during gameplay.

2. ENTITY CLEANUP (lines 980-984): REMOVE the .filter() calls that create new arrays every frame. Use in-place compaction with swap-and-pop. Run compaction only every 60 frames (once per second), not every frame.

3. BULLET TRAIL: Fixed-size ring buffer. Pre-allocate Float64Array(12) for 6 positions x 2 (x,y). Use index pointer, no array growth. No push().

4. SPREAD REMOVAL: Replace state.bullets.push(...spawnedBullets) with a for loop. Replace all ...fragments spreads the same way. Each spread creates a temporary array.

5. KILL TIMESTAMPS: Fixed-size ring buffer (size 20) instead of filter().

6. GEOM/CRYSTAL POOLS: Same pattern as bullets — pre-allocate 50 crystal objects, 100 geom objects. Grab from pool on spawn, return on death.

7. setState(): Remove { ...this.state, ...partialState } spread. Use Object.assign(this.state, partialState) to mutate in-place.

### Agent 2: Particle Pool (src/particles.js)
Goal: Zero particle allocations after init.

1. PRE-ALLOCATE POOL: 350 particle objects at init (matching maxParticles). Each is a plain object with all fields pre-set to defaults (x,y,vx,vy,rotation,spin,size,grow,life,maxLife,drag,color,glowColor,glow,shape,length,lineWidth,active,alpha,comboAccent).

2. POOL GRAB: addParticle() finds first active===false particle in pool, resets its fields, sets active=true. If pool exhausted, recycle oldest (lowest life value). Use a freeList index to avoid scanning.

3. REMOVE nextParticles ARRAY: The update loop must NOT create a new array. Iterate the pool in-place, update active particles, skip inactive ones. Remove the line: const nextParticles = []; and the line: this.particles = nextParticles;

4. spawnExplosion: Loop through count, call pool grab for each. No intermediate arrays. No .push() into temporary arrays.

5. PARTICLE SHAPE ENUM: Use numeric constants for shape (0=glow, 1=streak, 2=ring, 3=diamond) instead of string comparisons in the hot render loop. Define: const SHAPE_GLOW=0, SHAPE_STREAK=1, SHAPE_RING=2, SHAPE_DIAMOND=3; and export them.

### Agent 3: Collision & Render (src/renderer.js, index.html)
Goal: O(n) collisions, fewer draw calls.

1. SPATIAL HASH FOR COLLISIONS: Add a simple spatial hash to engine.js (inline, no new file). Divide play area into 128x128px cells. Each frame, bucket all asteroids by cell. For bullet-asteroid collision, only check asteroids in same + adjacent cells. Hash: cellX = (x/128)|0; cellY = (y/128)|0; key = cellY * cols + cellX. Use a flat pre-allocated array, not a Map.

2. BATCH BULLET RENDERING: Instead of save/translate/rotate/restore per bullet (expensive state changes), compute world-space line endpoints and draw ALL bullets in ONE ctx.beginPath() ... ctx.stroke() call. One save/restore for the whole batch.

3. BATCH PARTICLE RENDERING: Group particles by shape type. Draw all streaks in one pass, all glows in one pass. Minimize ctx.save()/ctx.restore() calls.

4. GRID OPTIMIZATION: Pre-compute undisplaced grid positions once (Float64Array). On each frame, only recalculate points that are within GRID_PULL_RADIUS of any entity. Copy from pre-computed positions for far-away points.

5. REMOVE ALL shadowBlur FROM PARTICLES: Replace with fake glow: draw shape once at normal size, then draw again 2x larger at 20% opacity. Two flat draws are 10x cheaper than one shadowBlur draw.

6. OFFSCREEN CANVAS FOR STARFIELD: Stars never change position. Render the starfield once to an OffscreenCanvas at init, then drawImage() each frame. Saves hundreds of arc() calls.

## Critical Rules
- All changes must be backwards-compatible with existing game events and rendering
- Do NOT change gameplay mechanics, timing, or feel — only performance
- All code must use try-catch in critical paths (game must not crash)
- Maintain window.__debug telemetry and window.__errors array
- Commit when done with a descriptive message
- Reply ANNOUNCE_SKIP when complete — do not write a summary for chat
