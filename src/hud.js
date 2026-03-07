const HEADER_FONT_FAMILY = '"Rajdhani", "Avenir Next Condensed", sans-serif';
const BODY_FONT_FAMILY = '"Inter", system-ui, sans-serif';

const COLORS = Object.freeze({
  primary: "#00F0FF",
  secondary: "#1A2B3C",
  accent: "#FFD700",
  danger: "#FF3E3E",
  combo: "#FF00FF",
  bgVoid: "#020408",
  bgPanel: "rgba(11, 18, 27, 0.85)",
  textHigh: "#F0F9FF",
  textLow: "#6B8BA4",
});

const COUNTER_DURATION = 0.2;
const COMBO_BOUNCE_DURATION = 0.3;
const WAVE_BANNER_DURATION = 2.0;
const UPGRADE_FLASH_DURATION = 0.1;
const UPGRADE_SHRINK_DURATION = 0.22;

const UPGRADE_ICONS = Object.freeze({
  speed_plus: "⚡",
  shield_plus: "◎",
  hull_plating: "⬡",
  fire_rate_plus: "⚔",
  multi_shot: "✦",
  magnet: "◈",
  bomb_restock: "⬡",
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(start, end, t) {
  return start + (end - start) * t;
}

function easeOutCubic(t) {
  return 1 - ((1 - t) ** 3);
}

function easeInCubic(t) {
  return t ** 3;
}

function easeOutBounce(t) {
  const n1 = 7.5625;
  const d1 = 2.75;

  if (t < 1 / d1) {
    return n1 * t * t;
  }

  if (t < 2 / d1) {
    const shifted = t - (1.5 / d1);
    return (n1 * shifted * shifted) + 0.75;
  }

  if (t < 2.5 / d1) {
    const shifted = t - (2.25 / d1);
    return (n1 * shifted * shifted) + 0.9375;
  }

  const shifted = t - (2.625 / d1);
  return (n1 * shifted * shifted) + 0.984375;
}

function formatNumber(value) {
  return Math.max(0, Math.floor(value ?? 0)).toLocaleString("en-US");
}

function formatWave(value) {
  return String(Math.max(0, Math.floor(value ?? 0))).padStart(2, "0");
}

function formatGeomMultiplier(value) {
  return Math.min(99.9, Math.max(1, Number(value) || 1)).toFixed(1);
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function drawPanel(ctx, x, y, width, height, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function hexToRgb(hexColor) {
  const hex = String(hexColor ?? "").replace("#", "");

  if (hex.length !== 6) {
    return { r: 255, g: 255, b: 255 };
  }

  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

function mixHexColor(from, to, amount) {
  const t = clamp(amount, 0, 1);
  const start = hexToRgb(from);
  const end = hexToRgb(to);

  return `rgb(${Math.round(lerp(start.r, end.r, t))}, ${Math.round(lerp(start.g, end.g, t))}, ${Math.round(lerp(start.b, end.b, t))})`;
}

function rgba(hexColor, alpha) {
  const { r, g, b } = hexToRgb(hexColor);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function measureSpacedText(ctx, text, spacing = 0) {
  const value = String(text ?? "");

  if (!value) {
    return 0;
  }

  return ctx.measureText(value).width + Math.max(0, value.length - 1) * spacing;
}

function drawSpacedText(ctx, text, x, y, spacing = 0) {
  const value = String(text ?? "");
  const align = ctx.textAlign ?? "left";
  const width = measureSpacedText(ctx, value, spacing);
  let cursorX = x;

  if (align === "center") {
    cursorX -= width * 0.5;
  } else if (align === "right" || align === "end") {
    cursorX -= width;
  }

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    ctx.fillText(character, cursorX, y);
    cursorX += ctx.measureText(character).width + spacing;
  }
}

function getUpgradeIcon(upgradeId) {
  return UPGRADE_ICONS[upgradeId] ?? "✦";
}

function getComboColor(multiplier) {
  if (multiplier >= 4) {
    return COLORS.combo;
  }

  if (multiplier === 3) {
    return COLORS.accent;
  }

  return COLORS.primary;
}

function getHullGradientStops(ratio) {
  if (ratio > 0.4) {
    return ["#00F0FF", mixHexColor("#00F0FF", "#A6FCFF", 0.24)];
  }

  if (ratio > 0.15) {
    const amount = clamp((0.4 - ratio) / 0.25, 0, 1);
    return [mixHexColor("#00F0FF", "#FFD700", amount * 0.4), mixHexColor("#00F0FF", "#FFD700", amount)];
  }

  const amount = clamp((0.15 - ratio) / 0.15, 0, 1);
  return [mixHexColor("#FFD700", "#FF3E3E", amount * 0.5), mixHexColor("#FFD700", "#FF3E3E", amount)];
}

function formatMaxCombo(comboCount) {
  const chain = Math.max(0, Math.floor(comboCount ?? 0));
  const multiplier = chain <= 0 ? 1 : Math.min(4, 1 + Math.floor(chain / 3));

  if (chain <= 0) {
    return "x1 / 0 chain";
  }

  return `x${multiplier} / ${chain} chain`;
}

function getWaveDisplayLabel(wave) {
  const currentWave = Math.max(0, Math.floor(wave ?? 0));

  if (currentWave >= 10) {
    return "DIMENSIONS";
  }

  if (currentWave >= 7) {
    return "CHAOS ZONE";
  }

  if (currentWave >= 4) {
    return "GRID ACTIVE";
  }

  return `SECTOR ${Math.max(1, currentWave)}`;
}

function getGeomMultiplier(gameState = {}) {
  const candidates = [
    gameState.geomMultiplier,
    gameState.scoreMultiplier,
    gameState.multiplier,
    gameState.ship?.stats?.geomMultiplier,
    gameState.ship?.stats?.scoreMultiplier,
    gameState.ship?.stats?.multiplier,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return clamp(candidate, 1, 99.9);
    }
  }

  const combo = Math.max(0, Math.floor(gameState.combo ?? 0));
  return clamp(combo < 3 ? 1 : Math.min(4, 1 + Math.floor(combo / 3)), 1, 99.9);
}

function getBombCount(gameState = {}) {
  const rawValue = gameState.bombs ?? gameState.ship?.stats?.bombs ?? 0;
  return Math.max(0, Math.floor(rawValue));
}

function createTween(initialValue = 0) {
  return {
    from: initialValue,
    to: initialValue,
    value: initialValue,
    elapsed: COUNTER_DURATION,
    duration: COUNTER_DURATION,
  };
}

export class HUD {
  constructor(target, options = {}) {
    if (!target) {
      throw new Error("HUD requires a canvas or 2D context.");
    }

    this.ctx = typeof target.getContext === "function" ? target.getContext("2d") : target;
    this.canvas = this.ctx.canvas;
    this.width = options.width ?? this.canvas.width ?? 1024;
    this.height = options.height ?? this.canvas.height ?? 768;
    this.lastFrame = 0;
    this.frameDt = 1 / 60;
    this.time = 0;
    this.state = {};
    this.scorePopups = [];

    this.previousScore = 0;
    this.previousCrystals = 0;
    this.scoreTween = createTween(0);
    this.crystalTween = createTween(0);

    this.lastWave = null;
    this.bannerText = "";
    this.bannerTimer = 0;

    this.comboState = {
      multiplier: 1,
      introElapsed: COMBO_BOUNCE_DURATION,
    };

    this.previousGameOver = false;
    this.previousRecordedHighScore = 0;
    this.gameOverElapsed = 0;
    this.gameOverSnapshot = null;

    this.lastRawCrystals = 0;
    this.totalMined = 0;

    this.upgradePhaseActive = false;
    this.previousUpgradePhase = false;
    this.lastUpgradeOptions = [];
    this.lastUpgradeCrystals = 0;
    this.pendingUpgradeSelectionIndex = null;
    this.pendingUpgradeSkip = false;
    this.upgradeExitAnimation = null;

    this.boundInterfaceKey = this.handleInterfaceKey.bind(this);
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("keydown", this.boundInterfaceKey);
    }
  }

  resize(width = this.canvas.width, height = this.canvas.height) {
    this.width = width;
    this.height = height;
  }

  destroy() {
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("keydown", this.boundInterfaceKey);
    }
  }

  handleInterfaceKey(event) {
    if (!this.upgradePhaseActive || event.repeat) {
      return;
    }

    if (event.key === "Enter") {
      this.pendingUpgradeSelectionIndex = null;
      this.pendingUpgradeSkip = true;
      return;
    }

    const numericKey = Number.parseInt(event.key, 10);
    if (Number.isInteger(numericKey) && numericKey >= 1 && numericKey <= 3) {
      this.pendingUpgradeSelectionIndex = numericKey - 1;
      this.pendingUpgradeSkip = false;
    }
  }

  update(gameState = {}, dt) {
    const now = typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
    const measuredDt = this.lastFrame > 0 ? Math.min((now - this.lastFrame) / 1000, 0.1) : 1 / 60;
    const frameDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 && dt < 0.25 ? dt : measuredDt;

    this.lastFrame = now;
    this.frameDt = frameDt;
    this.time += frameDt;
    this.state = { ...gameState };
    this.upgradePhaseActive = Boolean(gameState.upgradePhase);

    this.updateGameOverState(gameState, frameDt);
    this.updateCounterTween(this.scoreTween, Math.max(0, Math.floor(gameState.score ?? 0)), "score", frameDt);
    this.updateCounterTween(this.crystalTween, Math.max(0, Math.floor(gameState.crystalsHeld ?? 0)), "crystals", frameDt);
    this.updateCrystalTotals(gameState);
    this.updateWaveBanner(gameState, frameDt);
    this.updateComboState(gameState, frameDt);
    this.updateUpgradeState(gameState, frameDt);

    this.draw(this.state);
    return this.state;
  }

  updateCounterTween(tween, targetValue, label, dt) {
    if (targetValue !== tween.to) {
      if (label === "score") {
        this.previousScore = tween.to;
      } else if (label === "crystals") {
        this.previousCrystals = tween.to;
      }

      tween.from = tween.value;
      tween.to = targetValue;
      tween.elapsed = 0;
    }

    tween.elapsed = Math.min(tween.duration, tween.elapsed + dt);
    const progress = tween.duration > 0 ? clamp(tween.elapsed / tween.duration, 0, 1) : 1;
    tween.value = progress >= 1 ? tween.to : lerp(tween.from, tween.to, easeOutCubic(progress));
  }

  updateCrystalTotals(gameState) {
    const rawCrystals = Math.max(0, Math.floor(gameState.crystalsHeld ?? 0));

    if (!gameState.gameOver && rawCrystals > this.lastRawCrystals) {
      this.totalMined += rawCrystals - this.lastRawCrystals;
    }

    this.lastRawCrystals = rawCrystals;
  }

  updateWaveBanner(gameState, dt) {
    const wave = Math.max(0, Math.floor(gameState.wave ?? 0));

    if (wave === 0) {
      this.lastWave = 0;
    } else if (wave !== this.lastWave) {
      this.lastWave = wave;
      this.bannerText = getWaveDisplayLabel(wave);
      this.bannerTimer = WAVE_BANNER_DURATION;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    }
  }

  updateComboState(gameState, dt) {
    const combo = Math.max(0, Math.floor(gameState.combo ?? 0));
    const multiplier = combo < 3 ? 1 : Math.min(4, 1 + Math.floor(combo / 3));

    if (multiplier >= 2) {
      if (multiplier !== this.comboState.multiplier) {
        this.comboState.multiplier = multiplier;
        this.comboState.introElapsed = 0;
      } else if (this.comboState.introElapsed < COMBO_BOUNCE_DURATION) {
        this.comboState.introElapsed = Math.min(COMBO_BOUNCE_DURATION, this.comboState.introElapsed + dt);
      }
      return;
    }

    this.comboState.multiplier = 1;
    this.comboState.introElapsed = COMBO_BOUNCE_DURATION;
  }

  updateGameOverState(gameState, dt) {
    const isGameOver = Boolean(gameState.gameOver);

    if (!isGameOver && this.previousGameOver) {
      this.totalMined = 0;
      this.gameOverElapsed = 0;
      this.gameOverSnapshot = null;
    }

    if (isGameOver && !this.previousGameOver) {
      const score = Math.max(0, Math.floor(gameState.score ?? 0));
      const highScore = Math.max(0, Math.floor(gameState.highScore ?? 0));

      this.gameOverElapsed = 0;
      this.gameOverSnapshot = {
        totalMined: this.totalMined,
        wavesSurvived: Math.max(0, Math.floor((gameState.wave ?? 1) - 1)),
        maxCombo: formatMaxCombo(gameState.maxCombo ?? 0),
        finalScore: formatNumber(score),
        highScore: formatNumber(highScore),
        isNewHighScore: score > this.previousRecordedHighScore,
      };
    } else if (isGameOver) {
      this.gameOverElapsed += dt;
    } else {
      this.previousRecordedHighScore = Math.max(0, Math.floor(gameState.highScore ?? 0));
    }

    this.previousGameOver = isGameOver;
  }

  updateUpgradeState(gameState, dt) {
    const isUpgradePhase = Boolean(gameState.upgradePhase);
    const upgrades = Array.isArray(gameState.upgrades) ? gameState.upgrades : [];

    if (isUpgradePhase) {
      if (!this.previousUpgradePhase) {
        this.pendingUpgradeSelectionIndex = null;
        this.pendingUpgradeSkip = false;
      }

      this.lastUpgradeOptions = upgrades.slice();
      this.lastUpgradeCrystals = Math.max(0, Math.floor(gameState.crystalsHeld ?? 0));
    } else if (this.previousUpgradePhase) {
      const selectedIndex = this.pendingUpgradeSkip ? null : this.pendingUpgradeSelectionIndex;
      const selectedUpgrade = selectedIndex !== null ? this.lastUpgradeOptions[selectedIndex] : null;
      const spent = Math.max(0, this.lastUpgradeCrystals - Math.max(0, Math.floor(gameState.crystalsHeld ?? 0)));
      const confirmedSelection = Boolean(selectedUpgrade) && spent >= Math.max(0, Math.floor(selectedUpgrade.cost ?? 0));

      if (confirmedSelection) {
        this.upgradeExitAnimation = {
          cards: this.lastUpgradeOptions.slice(),
          selectedIndex,
          elapsed: 0,
          totalDuration: UPGRADE_FLASH_DURATION + UPGRADE_SHRINK_DURATION,
          crystalsHeld: Math.max(0, Math.floor(gameState.crystalsHeld ?? 0)),
        };
      }

      this.pendingUpgradeSelectionIndex = null;
      this.pendingUpgradeSkip = false;
    }

    if (this.upgradeExitAnimation) {
      this.upgradeExitAnimation.elapsed += dt;
      if (this.upgradeExitAnimation.elapsed >= this.upgradeExitAnimation.totalDuration) {
        this.upgradeExitAnimation = null;
      }
    }

    this.previousUpgradePhase = isUpgradePhase;
  }

  draw(gameState = this.state) {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    // Clear entire HUD canvas to transparent so the WebGL game canvas shows through
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    try {
      this.safeDraw("top stats", () => this.drawTopStats(gameState));
      this.safeDraw("bomb counter", () => this.drawBombCounter(gameState));
      this.safeDraw("hull bar", () => this.drawHullBar(gameState));
      this.safeDraw("combo", () => this.drawComboDisplay(gameState));
      this.safeDraw("score popups", () => this.drawScorePopups());

      if (this.bannerTimer > 0 && !gameState.gameOver && !gameState.upgradePhase) {
        this.safeDraw("wave banner", () => this.drawWaveBanner());
      }

      if (gameState.upgradePhase || this.upgradeExitAnimation) {
        this.safeDraw("upgrade screen", () => this.drawUpgradeScreen(gameState));
      }

      if (gameState.gameOver) {
        this.safeDraw("game over", () => this.drawGameOver(gameState));
      }

      if (gameState.audioMuted) {
        this.safeDraw("muted badge", () => this.drawMutedBadge());
      }

      this.safeDraw("fps counter", () => this.drawFpsCounter());
    } catch (error) {
      this.logDrawError("frame", error);
    } finally {
      ctx.restore();
    }
  }

  drawFpsCounter() {
    const ctx = this.ctx;
    if (!ctx) return;
    const fps = window.__debug?.fps;
    if (fps == null) return;
    const fpsVal = Math.round(fps);
    const x = (ctx.canvas?.width ?? 1024) - 18;
    const y = 20;
    ctx.save();
    ctx.font = "bold 14px monospace";
    ctx.textAlign = "right";
    ctx.globalAlpha = 0.5;
    const color = fpsVal >= 55 ? "#00ff88" : fpsVal >= 40 ? "#ffcc00" : "#ff3333";
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 4;
    ctx.fillText(fpsVal + " FPS", x, y);
    ctx.restore();
  }

  logDrawError(label, error) {
    console.error(`[HUD] ${label} failed:`, error);
  }

  safeDraw(label, drawCallback) {
    try {
      drawCallback();
    } catch (error) {
      this.logDrawError(label, error);
    }
  }

  addScorePopup(x, y, text, color = COLORS.accent) {
    this.scorePopups.push({
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      text: String(text ?? ""),
      color,
      timer: 0.8,
    });
  }

  drawTopStats(gameState) {
    const ctx = this.ctx;
    const crystalsHeld = formatNumber(this.crystalTween.value);
    const score = formatNumber(this.scoreTween.value);
    const geomMultiplier = getGeomMultiplier(gameState);
    const geomMultiplierText = `x${formatGeomMultiplier(geomMultiplier)}`;
    const geomPulse = geomMultiplier > 2
      ? 1 + (((Math.sin(this.time * 6.8) + 1) * 0.5) * 0.1)
      : 1;
    const geomColor = geomMultiplier > 2 ? COLORS.combo : COLORS.accent;
    const wave = Math.max(1, Math.floor(gameState.wave ?? 1));
    const waveLabel = getWaveDisplayLabel(wave);
    const waveFontSize = waveLabel.length > 10 ? 20 : 24;
    const waveSpacing = waveLabel.length > 10 ? 1.1 : 1.6;
    const leftX = 24;
    const topY = 18;
    const leftWidth = 328;
    const leftHeight = 94;
    const rightWidth = 252;
    const rightHeight = 74;
    const rightX = this.width - rightWidth - 24;

    ctx.save();
    try {
      ctx.fillStyle = COLORS.bgPanel;
      ctx.strokeStyle = rgba(COLORS.primary, 0.26);
      ctx.lineWidth = 1.2;
      drawPanel(ctx, leftX, topY, leftWidth, leftHeight, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = rgba(COLORS.accent, 0.16);
      ctx.fillRect(leftX + 14, topY + 15, 2, leftHeight - 30);

      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillStyle = COLORS.accent;
      ctx.font = `700 32px ${HEADER_FONT_FAMILY}`;
      ctx.fillText("◊", leftX + 24, topY + 18);
      ctx.font = `700 28px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(crystalsHeld, leftX + 54, topY + 19);

      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 14px ${BODY_FONT_FAMILY}`;
      ctx.fillText("SCORE", leftX + 24, topY + 54);
      ctx.font = `500 18px ${BODY_FONT_FAMILY}`;
      ctx.fillText(score, leftX + 24, topY + 68);

      ctx.textAlign = "right";
      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 12px ${BODY_FONT_FAMILY}`;
      ctx.fillText("GEOM", leftX + leftWidth - 24, topY + 55);

      ctx.save();
      ctx.translate(leftX + leftWidth - 24, topY + 73);
      ctx.scale(geomPulse, geomPulse);
      ctx.fillStyle = geomColor;
      ctx.shadowColor = geomColor;
      ctx.shadowBlur = geomMultiplier > 2 ? 20 : 12;
      ctx.font = `700 24px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(geomMultiplierText, 0, 0);
      ctx.restore();

      ctx.fillStyle = COLORS.bgPanel;
      ctx.strokeStyle = rgba(COLORS.primary, 0.3);
      drawPanel(ctx, rightX, topY, rightWidth, rightHeight, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 14px ${BODY_FONT_FAMILY}`;
      ctx.textAlign = "right";
      drawSpacedText(ctx, "FLIGHT DECK", rightX + rightWidth - 22, topY + 14, 0.9);

      ctx.fillStyle = COLORS.textHigh;
      ctx.font = `700 ${waveFontSize}px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, waveLabel, rightX + rightWidth - 22, topY + 38, waveSpacing);

      ctx.strokeStyle = rgba(COLORS.primary, 0.4);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rightX + 22, topY + rightHeight - 16);
      ctx.lineTo(rightX + rightWidth - 22, topY + rightHeight - 16);
      ctx.stroke();
    } finally {
      ctx.restore();
    }
  }

  drawBombCounter(gameState) {
    const ctx = this.ctx;
    const bombs = getBombCount(gameState);
    const panelWidth = 136;
    const panelHeight = 58;
    const x = 24;
    const y = this.height - panelHeight - 24;
    const iconColor = bombs > 0 ? COLORS.textHigh : COLORS.textLow;
    const countColor = bombs > 0 ? COLORS.accent : COLORS.textLow;

    ctx.save();
    try {
      ctx.fillStyle = COLORS.bgPanel;
      ctx.strokeStyle = rgba(COLORS.primary, 0.22);
      ctx.lineWidth = 1.2;
      drawPanel(ctx, x, y, panelWidth, panelHeight, 18);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 12px ${BODY_FONT_FAMILY}`;
      drawSpacedText(ctx, "BOMB", x + 18, y + 10, 0.8);

      ctx.fillStyle = iconColor;
      ctx.font = `700 28px ${HEADER_FONT_FAMILY}`;
      ctx.fillText("⬡", x + 18, y + 24);

      ctx.fillStyle = countColor;
      ctx.font = `700 24px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(`x ${bombs}`, x + 54, y + 26);
    } finally {
      ctx.restore();
    }
  }

  drawHullBar(gameState) {
    const ctx = this.ctx;
    const maxShield = Math.max(1, Math.floor(gameState.maxShield ?? 100));
    const shield = clamp(Math.floor(gameState.shield ?? 0), 0, maxShield);
    const ratio = shield / maxShield;
    const width = 240;
    const height = 16;
    const panelWidth = width + 40;
    const panelHeight = 62;
    const x = this.width * 0.5 - width * 0.5;
    const panelX = this.width * 0.5 - panelWidth * 0.5;
    const y = this.height - 56;
    const panelY = y - 26;
    const fillWidth = Math.max(0, width * ratio);
    const [startColor, endColor] = getHullGradientStops(ratio);

    ctx.save();
    try {
      ctx.fillStyle = COLORS.bgPanel;
      ctx.strokeStyle = rgba(COLORS.primary, 0.22);
      ctx.lineWidth = 1.2;
      drawPanel(ctx, panelX, panelY, panelWidth, panelHeight, 18);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.textLow;
      ctx.font = `700 14px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, "HULL INTEGRITY", this.width * 0.5, panelY + 12, 1.2);

      ctx.fillStyle = rgba(COLORS.textHigh, 0.1);
      drawPanel(ctx, x, y, width, height, 9);
      ctx.fill();

      if (fillWidth > 0) {
        const gradient = ctx.createLinearGradient(x, y, x + fillWidth, y);
        gradient.addColorStop(0, startColor);
        gradient.addColorStop(1, endColor);
        ctx.fillStyle = gradient;
        ctx.shadowColor = endColor;
        ctx.shadowBlur = 18;
        drawPanel(ctx, x, y, fillWidth, height, 9);
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(COLORS.textHigh, 0.12);
      ctx.lineWidth = 1;
      drawPanel(ctx, x, y, width, height, 9);
      ctx.stroke();

      ctx.fillStyle = ratio < 0.15 ? COLORS.danger : COLORS.textHigh;
      ctx.font = `500 13px ${BODY_FONT_FAMILY}`;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`${Math.round(ratio * 100)}%`, this.width * 0.5, panelY + panelHeight - 10);
    } finally {
      ctx.restore();
    }
  }

  drawComboDisplay(gameState) {
    const ctx = this.ctx;
    const comboTimer = Math.max(0, gameState.comboTimer ?? 0);
    const multiplier = this.comboState.multiplier;

    if (multiplier < 2 || comboTimer <= 0) {
      return;
    }

    const introT = clamp(this.comboState.introElapsed / COMBO_BOUNCE_DURATION, 0, 1);
    const bounce = easeOutBounce(introT);
    const scale = 1 + (1 - bounce);
    const alpha = comboTimer < 0.35 ? clamp(comboTimer / 0.35, 0, 1) : 1;
    const color = getComboColor(multiplier);
    const x = this.width * 0.78;
    const y = this.height * 0.46;

    ctx.save();
    try {
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";

      ctx.fillStyle = COLORS.textLow;
      ctx.font = `600 14px ${BODY_FONT_FAMILY}`;
      drawSpacedText(ctx, "CHAIN MULTIPLIER", 0, -18, 0.8);

      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 24;
      ctx.font = `700 52px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(`x${multiplier}`, 0, 20);
    } finally {
      ctx.restore();
    }
  }

  drawWaveBanner() {
    const ctx = this.ctx;
    const elapsed = WAVE_BANNER_DURATION - this.bannerTimer;
    const fadeIn = clamp(elapsed / 0.2, 0, 1);
    const fadeOut = this.bannerTimer < 0.4 ? clamp(this.bannerTimer / 0.4, 0, 1) : 1;
    const alpha = Math.min(fadeIn, fadeOut);
    const width = 420;
    const height = 96;
    const x = this.width * 0.5 - width * 0.5;
    const y = this.height * 0.5 - height * 0.5;
    const rise = (1 - easeOutCubic(clamp(elapsed / 0.28, 0, 1))) * 18;

    ctx.save();
    try {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(2, 4, 8, 0.9)";
      ctx.strokeStyle = rgba(COLORS.primary, 0.42);
      ctx.lineWidth = 1.4;
      ctx.shadowColor = COLORS.primary;
      ctx.shadowBlur = 22;
      drawPanel(ctx, x, y + rise, width, height, 20);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 14px ${BODY_FONT_FAMILY}`;
      drawSpacedText(ctx, "FLIGHT CORRIDOR CLEARED", this.width * 0.5, y + 18 + rise, 1);

      ctx.fillStyle = COLORS.textHigh;
      ctx.font = `700 44px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, this.bannerText, this.width * 0.5, y + 36 + rise, 2.2);
    } finally {
      ctx.restore();
    }
  }

  drawScorePopups() {
    const ctx = this.ctx;
    const dt = this.frameDt > 0 ? this.frameDt : 1 / 60;

    for (let index = this.scorePopups.length - 1; index >= 0; index -= 1) {
      const popup = this.scorePopups[index];
      popup.timer = Math.max(0, popup.timer - dt);
      popup.y -= 44 * dt;

      if (popup.timer <= 0) {
        this.scorePopups.splice(index, 1);
        continue;
      }

      ctx.save();
      try {
        ctx.globalAlpha = clamp(popup.timer / 0.8, 0, 1);
        ctx.fillStyle = popup.color ?? COLORS.accent;
        ctx.font = `700 24px ${HEADER_FONT_FAMILY}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = popup.color ?? COLORS.accent;
        ctx.shadowBlur = 16;
        ctx.fillText(popup.text, popup.x, popup.y);
      } finally {
        ctx.restore();
      }
    }
  }

  drawUpgradeScreen(gameState) {
    const ctx = this.ctx;
    const animation = this.upgradeExitAnimation;
    const upgrades = animation?.cards ?? (Array.isArray(gameState.upgrades) ? gameState.upgrades : []);
    const crystalsHeld = animation?.crystalsHeld ?? Math.max(0, Math.floor(gameState.crystalsHeld ?? 0));
    const cardWidth = 232;
    const cardHeight = 312;
    const gap = 28;
    const totalWidth = upgrades.length * cardWidth + Math.max(0, upgrades.length - 1) * gap;
    const startX = this.width * 0.5 - totalWidth * 0.5;
    const y = 176;

    ctx.save();
    try {
      ctx.fillStyle = "rgba(2, 4, 8, 0.88)";
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.textHigh;
      ctx.font = `700 28px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, "INDUSTRIAL RETROFIT", this.width * 0.5, 66, 2);

      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 16px ${BODY_FONT_FAMILY}`;
      ctx.fillText("Press 1, 2, or 3 to retrofit. Press Enter to continue without changes.", this.width * 0.5, 106);

      upgrades.forEach((upgrade, index) => {
        const affordable = crystalsHeld >= Math.max(0, Math.floor(upgrade.cost ?? 0));
        const isSelected = Boolean(animation) && index === animation.selectedIndex;
        this.drawUpgradeCard({
          x: startX + index * (cardWidth + gap),
          y,
          width: cardWidth,
          height: cardHeight,
          upgrade,
          index,
          affordable,
          isSelected,
          animation,
        });
      });

      ctx.fillStyle = COLORS.accent;
      ctx.font = `700 20px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(`BANKED ◊ ${formatNumber(crystalsHeld)}`, this.width * 0.5, this.height - 84);
    } finally {
      ctx.restore();
    }
  }

  drawUpgradeCard({ x, y, width, height, upgrade, index, affordable, isSelected, animation }) {
    const ctx = this.ctx;
    const icon = getUpgradeIcon(upgrade.id);
    const flashProgress = animation && isSelected
      ? clamp(animation.elapsed / UPGRADE_FLASH_DURATION, 0, 1)
      : 1;
    const shrinkProgress = animation && isSelected
      ? clamp((animation.elapsed - UPGRADE_FLASH_DURATION) / UPGRADE_SHRINK_DURATION, 0, 1)
      : 0;
    const scale = animation && isSelected
      ? (animation.elapsed <= UPGRADE_FLASH_DURATION ? 1 : Math.max(0, 1 - easeInCubic(shrinkProgress)))
      : 1;

    ctx.save();
    try {
      ctx.translate(x + width * 0.5, y + height * 0.5);
      ctx.scale(scale, scale);
      ctx.translate(-(x + width * 0.5), -(y + height * 0.5));

      if (!affordable && "filter" in ctx) {
        ctx.filter = "saturate(0.4)";
      }

      ctx.globalAlpha = affordable ? 1 : 0.82;
      ctx.fillStyle = affordable ? "rgba(12, 20, 30, 0.96)" : "rgba(20, 16, 16, 0.9)";
      ctx.strokeStyle = affordable ? rgba(COLORS.primary, 0.42) : rgba(COLORS.textLow, 0.34);
      ctx.lineWidth = 1.6;
      ctx.shadowColor = affordable ? rgba(COLORS.primary, 0.28) : rgba(COLORS.danger, 0.12);
      ctx.shadowBlur = affordable ? 22 : 12;
      drawPanel(ctx, x, y, width, height, 22);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = rgba(COLORS.primary, 0.16);
      ctx.fillRect(x + 18, y + 72, width - 36, 1);

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = affordable ? COLORS.textHigh : rgba(COLORS.textHigh, 0.9);
      ctx.font = `700 54px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(icon, x + width * 0.5, y + 28);

      ctx.font = `700 22px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, upgrade.name ?? "UPGRADE", x + width * 0.5, y + 92, 1.2);

      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 15px ${BODY_FONT_FAMILY}`;
      ctx.textAlign = "left";
      this.drawWrappedText(upgrade.description ?? "", x + 26, y + 134, width - 52, 22);

      ctx.textAlign = "center";
      ctx.fillStyle = COLORS.accent;
      ctx.font = `700 34px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(`${Math.max(0, Math.floor(upgrade.cost ?? 0))}`, x + width * 0.5, y + height - 94);
      ctx.font = `600 13px ${BODY_FONT_FAMILY}`;
      ctx.fillText("CRYSTALS", x + width * 0.5, y + height - 56);

      ctx.fillStyle = rgba(COLORS.textHigh, 0.14);
      drawPanel(ctx, x + width * 0.5 - 26, y + height - 42, 52, 24, 12);
      ctx.fill();

      ctx.fillStyle = COLORS.textHigh;
      ctx.font = `700 14px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(`${index + 1}`, x + width * 0.5, y + height - 39);

      if (!affordable) {
        this.drawDiagonalSash(x, y, width, height, "CREDITS INSUFFICIENT");
      }

      if (animation && isSelected && flashProgress < 1) {
        ctx.globalAlpha = 1 - flashProgress;
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        drawPanel(ctx, x, y, width, height, 22);
        ctx.fill();
      }
    } finally {
      ctx.restore();
    }
  }

  drawDiagonalSash(x, y, width, height, text) {
    const ctx = this.ctx;

    ctx.save();
    try {
      ctx.translate(x + width * 0.5, y + height * 0.5);
      ctx.rotate(toRadians(-27));
      ctx.fillStyle = rgba(COLORS.danger, 0.92);
      ctx.fillRect(-(width * 0.5) - 12, -14, width + 24, 28);
      ctx.fillStyle = COLORS.textHigh;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 14px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, text, 0, 1, 0.8);
    } finally {
      ctx.restore();
    }
  }

  drawWrappedText(text, x, y, maxWidth, lineHeight) {
    const ctx = this.ctx;
    const words = String(text ?? "").split(/\s+/).filter(Boolean);
    let line = "";
    let lineIndex = 0;

    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        ctx.fillText(line, x, y + lineIndex * lineHeight);
        line = word;
        lineIndex += 1;
      } else {
        line = testLine;
      }
    }

    if (line) {
      ctx.fillText(line, x, y + lineIndex * lineHeight);
    }
  }

  drawGameOver(gameState) {
    const ctx = this.ctx;
    const snapshot = this.gameOverSnapshot ?? {
      totalMined: this.totalMined,
      wavesSurvived: Math.max(0, Math.floor((gameState.wave ?? 1) - 1)),
      maxCombo: formatMaxCombo(gameState.maxCombo ?? 0),
      finalScore: formatNumber(gameState.score ?? 0),
      highScore: formatNumber(gameState.highScore ?? 0),
      isNewHighScore: false,
    };
    const titleAlpha = easeOutCubic(clamp(this.gameOverElapsed / 0.2, 0, 1));
    const lines = [
      { label: "TOTAL MINED", value: `${formatNumber(snapshot.totalMined)} ◊` },
      { label: "WAVES SURVIVED", value: `${snapshot.wavesSurvived}` },
      { label: "MAX COMBO", value: snapshot.maxCombo },
      { label: "FINAL SCORE", value: snapshot.finalScore },
    ];

    ctx.save();
    try {
      ctx.fillStyle = "rgba(0, 0, 0, 0.95)";
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.strokeStyle = rgba(COLORS.danger, 0.14);
      ctx.lineWidth = 1;
      drawPanel(ctx, this.width * 0.5 - 260, 120, 520, 468, 28);
      ctx.stroke();

      this.drawGlitchTitle("CONTRACT TERMINATED", this.width * 0.5, 174, titleAlpha);

      lines.forEach((line, index) => {
        this.drawGameOverStatLine(line.label, line.value, this.width * 0.5, 264 + index * 72, index * 0.15);
      });

      if (snapshot.isNewHighScore) {
        const highScoreDelay = lines.length * 0.15 + 0.08;
        const highScoreElapsed = this.gameOverElapsed - highScoreDelay;
        if (highScoreElapsed > 0) {
          const alpha = clamp(highScoreElapsed / 0.2, 0, 1);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = COLORS.accent;
          ctx.shadowColor = COLORS.accent;
          ctx.shadowBlur = 22;
          ctx.font = `700 26px ${HEADER_FONT_FAMILY}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          drawSpacedText(ctx, "NEW CONTRACT RECORD", this.width * 0.5, 566, 1.8);
          ctx.shadowBlur = 0;
        }
      }

      const ctaPulse = 0.55 + ((Math.sin(this.time * 5.4) + 1) * 0.225);
      const ctaWidth = 260;
      const ctaHeight = 56;
      const ctaX = this.width * 0.5 - ctaWidth * 0.5;
      const ctaY = this.height - 124;
      ctx.fillStyle = rgba(COLORS.primary, 0.12 + ctaPulse * 0.12);
      ctx.strokeStyle = rgba(COLORS.primary, 0.56 + ctaPulse * 0.2);
      ctx.lineWidth = 1.4;
      ctx.shadowColor = COLORS.primary;
      ctx.shadowBlur = 20 * ctaPulse;
      drawPanel(ctx, ctaX, ctaY, ctaWidth, ctaHeight, 18);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = COLORS.textHigh;
      ctx.font = `700 24px ${HEADER_FONT_FAMILY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      drawSpacedText(ctx, "RE-INITIALIZE", this.width * 0.5, ctaY + ctaHeight * 0.5 + 1, 1.6);
    } finally {
      ctx.restore();
    }
  }

  drawGlitchTitle(text, x, y, alpha) {
    const ctx = this.ctx;
    const glitch = Math.sin(this.time * 18) * 2;

    ctx.save();
    try {
      ctx.globalAlpha = alpha * 0.26;
      ctx.fillStyle = COLORS.primary;
      ctx.font = `700 72px ${HEADER_FONT_FAMILY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      drawSpacedText(ctx, text, x + glitch + 2, y + 2, 2.6);

      ctx.globalAlpha = alpha * 0.18;
      ctx.fillStyle = rgba(COLORS.textHigh, 0.8);
      drawSpacedText(ctx, text, x - glitch - 2, y - 1, 2.6);

      ctx.globalAlpha = alpha;
      ctx.fillStyle = COLORS.danger;
      ctx.shadowColor = COLORS.danger;
      ctx.shadowBlur = 18;
      drawSpacedText(ctx, text, x, y, 2.6);
    } finally {
      ctx.restore();
    }
  }

  drawGameOverStatLine(label, value, x, y, delay) {
    const ctx = this.ctx;
    const elapsed = this.gameOverElapsed - delay;

    if (elapsed <= 0) {
      return;
    }

    const progress = clamp(elapsed / 0.22, 0, 1);
    const eased = easeOutCubic(progress);
    const yOffset = (1 - eased) * 18;

    ctx.save();
    try {
      ctx.globalAlpha = eased;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.textLow;
      ctx.font = `500 14px ${BODY_FONT_FAMILY}`;
      drawSpacedText(ctx, label, x, y + yOffset, 1.2);

      ctx.fillStyle = COLORS.textHigh;
      ctx.font = `700 28px ${HEADER_FONT_FAMILY}`;
      ctx.fillText(value, x, y + 18 + yOffset);
    } finally {
      ctx.restore();
    }
  }

  drawMutedBadge() {
    const ctx = this.ctx;
    const width = 122;
    const height = 34;
    const x = this.width - width - 24;
    const y = this.height - height - 22;

    ctx.save();
    try {
      ctx.fillStyle = "rgba(2, 4, 8, 0.84)";
      ctx.strokeStyle = rgba(COLORS.accent, 0.28);
      ctx.lineWidth = 1.2;
      drawPanel(ctx, x, y, width, height, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = COLORS.accent;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 14px ${HEADER_FONT_FAMILY}`;
      drawSpacedText(ctx, "MUTED [M]", x + width * 0.5, y + height * 0.5 + 1, 0.8);
    } finally {
      ctx.restore();
    }
  }
}

export default HUD;
