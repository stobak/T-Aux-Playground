# Asteroid Miner: Visual Redesign Specification (v1.0)
**Code Name:** "Project Void-Neon"
**Lead Designer:** Gemini Design Lab

---

## 1. Color System
A high-contrast, industrial palette designed for OLED clarity and "glow-on-black" depth.

| Name | Hex Value | Usage |
| :--- | :--- | :--- |
| **Primary (Cyan)** | `#00F0FF` | Ship, Bullets, Primary UI borders, Active states. |
| **Secondary (Muted)** | `#1A2B3C` | Background UI panels, divider lines. |
| **Accent (Gold)** | `#FFD700` | Crystals, Rewards, High-score highlights. |
| **Danger (Red)** | `#FF3E3E` | Hull breach, Low health, Critical alerts. |
| **Combo (Magenta)**| `#FF00FF` | x3+ Multipliers, high-intensity particle FX. |
| **BG Void** | `#020408` | Deepest canvas background. |
| **BG Panel** | `#0B121B` | Overlay backgrounds (85% opacity). |
| **Text High** | `#F0F9FF` | Primary labels, numbers. |
| **Text Low** | `#6B8BA4` | Muted labels, metadata. |

---

## 2. Typography
A mix of technical "readout" fonts and clean UI sans-serifs.

- **Display/Headers:** `Rajdhani`, sans-serif (700 weight). If unavailable, use `Avenir Next Condensed`.
- **UI/Body:** `Inter`, sans-serif. If unavailable, use `system-ui`.
- **Scale:**
  - `Header 1 (Title)`: 72px / Bold / 4px Letter-spacing.
  - `Header 2 (Panel)`: 24px / Semi-bold / 2px Letter-spacing.
  - `Body`: 16px / Regular.
  - `Stat/Mono`: 14px / Medium (for coordinates/readouts).

---

## 3. Title Screen
- **Visuals:** 
  - 3-layer parallax starfield (Far: 0.1px/s, Mid: 0.3px/s, Near: 0.8px/s).
  - Ship silhouette in center (filled with `#00F0FF` at 10% opacity, pulse glow).
- **Interactive:**
  - **Launch Button:** `#00F0FF` background, black text. On hover: Grow 5%, Shadow Blur 30px.
- **Timing:** 
  - Fade-in elements: 800ms staggered (Title -> Subtitle -> Button).
  - Background loop: Continuous.

---

## 4. HUD Redesign
- **Layout:**
  - **Top-Left (Wealth):** `â—Š [Crystals Held]` (Accent Gold). Below it, `SCORE: [Value]` (Muted).
  - **Top-Right (Wave):** `SECTOR [Wave #]` (Styled like a flight deck readout).
  - **Bottom-Center (Vitals):** "HULL INTEGRITY" bar. 240px width.
    - Gradient: `#00F0FF` (100-40%) -> `#FFD700` (40-15%) -> `#FF3E3E` (below 15%).
- **Animation:** 
  - Numbers "roll" up to new values over 200ms.
  - Combo multiplier (x2, x3) appears at center-right, scales from 2.0x to 1.0x with a heavy bounce.

---

## 5. Upgrade Screen
- **Structure:** 3 vertical "Industrial Cards".
- **Visuals:**
  - Header: Large Unicode icon (e.g., âš¡ for Speed, â—Ž for Shield).
  - Cost: Centered, large Gold font.
- **Interactions:**
  - **Hover:** Card border glows Primary Cyan.
  - **Afford State:** If `crystals < cost`, card is 40% desaturated with a "CREDITS INSUFFICIENT" diagonal red sash.
  - **Selection:** On click/press, card flashes white for 100ms then scales to 0.

---

## 6. Game Over Screen
- **Sequence:**
  - 1. Background dims to 95% black.
  - 2. **"CONTRACT TERMINATED"** appears in Danger Red (Glitch effect).
  - 3. Stats cascade (Total Mined, Waves Survived, Final Score) with 150ms delay per line.
  - 4. **"RE-INITIALIZE"** CTA (Pulsing Cyan button).
- **Celebration:** If High Score, trigger `spawnExplosion` with Gold/Cyan particles at center.

---

## 7. Screen Transitions
- **Timing:** All state swaps (Title -> Game, Wave -> Upgrade) use **400ms**.
- **Easing:** `cubic-bezier(0.4, 0, 0.2, 1)` (Standard "Sharp" transition).
- **Visual:** A 100% width black "shutter" slide from left-to-right or a simple fade-to-black.

---

## 8. Juice & Feedback
- **Damage Flash:** Screen flashes `#FF3E3E` at 15% opacity for 100ms when hit.
- **Vignette:** A soft inner shadow that turns red and pulses when Hull < 25%.
- **Combo Escalation:** Each combo level increases screen shake intensity by 2px (max 10px).
- **Crystal Sparkle:** Crystals have a rotating white cross (+) flare every 1.5s.

---

## 9. Visual Hierarchy
- **Primary Focus:** The ship and nearest 200px of asteroids (highest contrast).
- **Secondary Focus:** HUD bars (semi-transparent until values change).
- **Background:** Starfield and distant asteroids (lowest contrast, desaturated).

---

## 10. CSS vs. Canvas Split
- **Canvas:**
  - Gameplay entities (Ship, Asteroids, Particles).
  - Damage numbers / Score popups (attached to entities).
  - Combat feedback (Screen shake, Vignette).
- **CSS (DOM Overlay):**
  - Title Screen menus.
  - Static HUD containers (Borders/Layout).
  - Upgrade Screen cards.
  - Game Over summary.
  - *Reason:* Accessibility, easier layout scaling, and crisp typography.

---
**END SPEC**
