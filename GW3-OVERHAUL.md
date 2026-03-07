# GW3-OVERHAUL: Visual & Audio Specification
**Inspiration:** Geometry Wars 3: Dimensions Evolved
**Target:** Neon-drenched arcade intensity with high-contrast feedback.

---

## 1. Background Warping Grid
The static starfield is replaced/augmented by a reactive 2D grid.
- **Color:** Dim Cyan (`#003333`).
- **Structure:** 50px x 50px cells across the entire 1024x768 canvas.
- **Reactive Logic:** Entities (Ship, Asteroids, Bullets) exert a "pull" or "push" on grid intersections.
  - **Distortion Radius:** 100px.
  - **Max Displacement:** 20px (z-axis simulation).
  - **Explosion Impact:** Large asteroids breaking create a radial ripple (sine wave) through the grid: `amplitude: 30px`, `frequency: 0.05`, `decay: 500ms`.

## 2. Bloom & Glow (Additive Blending)
Global rendering style shift to achieve "Neon" saturation.
- **Implementation:** Use `globalCompositeOperation = 'lighter'` for all entities and particles.
- **Glow Profile:** 
  - **Core:** Solid 2px stroke (Entity color).
  - **Outer Glow:** `shadowBlur: 15px`, `shadowColor: [Entity Color]`.
- **Brightness:** Overlap of particles/bullets should "white out" the core (Values > 255 in RGB).

## 3. Bullet Trails
Bullets are no longer static points; they are high-velocity streaks.
- **History:** Buffer of 6 previous `(x, y)` positions.
- **Geometry:** Tapered line from 4px width (head) to 0px (tail).
- **Opacity:** Linear fade from `alpha: 1.0` (head) to `alpha: 0.0` (tail).
- **Duration:** 150ms total trail life.

## 4. Massive Particle Explosions
Asteroid destruction must feel violent and rewarding.
- **Count:** 40-80 particles per large asteroid break.
- **Physics:** Initial velocity `200-500px/s` with a `0.95` friction coefficient.
- **Life:** 500ms (min) to 1000ms (max).
- **Style:** "Starburst" — particles are 1x10px lines pointing away from the explosion center.
- **Colors:** Cycle from White (`#FFFFFF`) core -> Entity Primary Color -> Black (`#000000`).

## 5. Neon-Filled Asteroids
Asteroids are high-contrast geometric outlines with internal glow.
- **Large:** Magenta (`#FF00FF`), 40px radius, 5-8 vertices.
- **Medium:** Orange (`#FF8C00`), 25px radius, 4-6 vertices.
- **Small:** Green (`#00FF00`), 12px radius, 3-5 vertices.
- **Visuals:** 5px thick edge glow; internal "fracture" lines at 20% opacity.

## 6. Ship Effects
- **Engine Glow:** A flickering cyan trail (`#00FFFF`). Length `30px`, width `6px` at base. Flicker frequency: `60Hz` (randomized +/- 5px length per frame).
- **Shield Pulse:** On hit or recharge, a thin cyan ring (`#00FFFF`) expands from ship radius to `1.5x` size.
  - **Duration:** 200ms.
  - **Ease:** `out-expo`.

## 7. Screen Effects (Post-Processing)
- **CRT Scanlines:** Overlay of 1px black horizontal lines every 3px. `globalAlpha: 0.05`.
- **Chromatic Aberration:** Triggered on ship damage. 
  - **Offset:** Red channel +4px, Blue channel -4px.
  - **Duration:** 150ms (decaying to 0).
- **Death Sequence:** On `gameOver`, `timeScale` lerps from `1.0` to `0.1` over 1000ms (Slo-mo).

## 8. Procedural Synthwave Soundtrack
Web Audio API nodes (no external assets).
- **Tempo:** Start at 125BPM. Increase by `2BPM` per wave.
- **Instruments:**
  - **Kick:** Sine oscillator (55Hz -> 30Hz drop), 100ms decay.
  - **Bass:** Sawtooth (E2 / 82Hz), 4-pole Lowpass Filter at `400Hz`.
  - **Arp:** Square wave (440Hz/880Hz), 16th notes, 50ms decay, slight reverb.
  - **Hi-hat:** White noise, Highpass Filter at `8000Hz`, 30ms "snappy" decay.
- **Intensity:** Add 1 additional Arp layer (octave up) every 3 waves.

## 9. Temporal Distortion (Kill-Time)
- **Trigger:** Destroying a Large Asteroid or a chain of 5 enemies in < 500ms.
- **Effect:** `engine.timeScale` drops to `0.6` (60% speed) for `300ms`.
- **Audio:** Pitch shift all oscillators down by 0.5 octaves during distortion.

## 10. Difficulty Layers (Visual Progression)
- **Waves 1-3:** "Clean" mode (Starfield only, no grid).
- **Waves 4-6:** "Grid Active" (Grid appears and begins warping).
- **Waves 7-9:** "Chaos" (Mines appear: Red pulsing circles `#FF0000`, size 15px, oscillate at 2Hz).
- **Wave 10+:** "Dimensions Evolved" (Full bloom, chromatic aberration on big hits, Boss every 5 waves).
  - **Boss:** White pulsing octagon (`#FFFFFF`), 80px radius, fires 8-way spread.

## 11. Geom Multiplier
Replaces the standard combo timer with a physical resource.
- **Geoms:** Small yellow spinning squares (`#FFFF00`) dropped by destroyed asteroids.
- **Logic:** Collecting 1 Geom = `+0.1x` to Score Multiplier.
- **Penalty:** Multiplier resets to `1.0x` instantly if the ship takes hull damage.

## 12. Screen Clear Bomb
The "Panic" button.
- **Keybind:** `B` Key.
- **Visual:** A solid white ring (`#FFFFFF`) expanding from ship.
  - **Radius:** `0px` -> `1500px`.
  - **Duration:** 600ms.
- **Effect:** Instantly destroys all asteroids and bullets within the ring's current radius.
- **Grid Impact:** Forces a massive "push" displacement to the canvas edges.
