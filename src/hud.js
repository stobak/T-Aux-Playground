function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatScore(score) {
  return Math.floor(score ?? 0)
    .toString()
    .padStart(6, "0");
}

function drawPanel(ctx, x, y, width, height, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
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
    this.lastWave = null;
    this.bannerTimer = 0;
    this.bannerText = "";
    this.lastFrame = 0;
    this.state = {};
  }

  resize(width = this.canvas.width, height = this.canvas.height) {
    this.width = width;
    this.height = height;
  }

  update(gameState = {}, dt) {
    const now = performance.now();
    const frameDt =
      typeof dt === "number" && Number.isFinite(dt) && dt > 0
        ? dt
        : this.lastFrame
          ? Math.min((now - this.lastFrame) / 1000, 0.1)
          : 1 / 60;

    this.lastFrame = now;
    this.state = { ...gameState };

    if (gameState.wave !== undefined && gameState.wave !== this.lastWave) {
      this.lastWave = gameState.wave;
      this.bannerText = `Wave ${gameState.wave}`;
      this.bannerTimer = 1.6;
    }

    this.bannerTimer = Math.max(0, this.bannerTimer - frameDt);
    this.draw(this.state);
    return this.state;
  }

  draw(gameState = this.state) {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    ctx.save();
    this.drawTopStats(gameState);
    this.drawShield(gameState);

    if (this.bannerTimer > 0 && !gameState.gameOver && !gameState.upgradePhase) {
      this.drawWaveBanner(this.bannerText, this.bannerTimer);
    }

    if (gameState.upgradePhase) {
      this.drawUpgradeScreen(gameState);
    }

    if (gameState.gameOver) {
      this.drawGameOver(gameState);
    }

    if (gameState.audioMuted) {
      this.drawMutedBadge();
    }

    ctx.restore();
  }

  drawTopStats(gameState) {
    const ctx = this.ctx;
    const score = formatScore(gameState.score);
    const crystalsHeld = gameState.crystalsHeld ?? 0;
    const wave = gameState.wave ?? 1;

    ctx.save();
    ctx.font = '700 14px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(9, 15, 30, 0.8)";
    ctx.strokeStyle = "rgba(0, 255, 255, 0.2)";
    ctx.lineWidth = 1.5;

    drawPanel(ctx, 24, 20, 212, 88, 16);
    ctx.fill();
    ctx.stroke();

    drawPanel(ctx, this.width - 212 - 24, 20, 212, 88, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(155, 204, 255, 0.82)";
    ctx.fillText("SCORE", 40, 34);
    ctx.fillText("CRYSTALS", 40, 72);
    ctx.textAlign = "right";
    ctx.fillText("WAVE", this.width - 40, 34);
    ctx.fillText("HULL STATUS", this.width - 40, 72);

    ctx.fillStyle = "#d8ffff";
    ctx.font = '700 26px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(score, 40, 48);
    ctx.fillStyle = "#ffe08a";
    ctx.fillText(`${crystalsHeld}`, 40, 86);

    ctx.textAlign = "right";
    ctx.fillStyle = "#d8ffff";
    ctx.fillText(`${wave}`, this.width - 40, 48);

    const shield = gameState.shield ?? 0;
    const maxShield = gameState.maxShield ?? 100;
    const status = shield <= 0 ? "BREACHED" : shield / Math.max(1, maxShield) < 0.3 ? "CRITICAL" : "STABLE";
    ctx.fillStyle = shield <= 0 ? "#ff8f7a" : shield / Math.max(1, maxShield) < 0.3 ? "#ffd166" : "#9ef9ff";
    ctx.fillText(status, this.width - 40, 86);
    ctx.restore();
  }

  drawShield(gameState) {
    const ctx = this.ctx;
    const maxShield = Math.max(1, gameState.maxShield ?? 100);
    const shield = clamp(gameState.shield ?? 0, 0, maxShield);
    const ratio = shield / maxShield;
    const width = 320;
    const height = 18;
    const x = this.width * 0.5 - width * 0.5;
    const y = 34;

    ctx.save();
    ctx.fillStyle = "rgba(9, 15, 30, 0.86)";
    ctx.strokeStyle = "rgba(0, 255, 255, 0.22)";
    ctx.lineWidth = 1.6;
    drawPanel(ctx, x - 18, y - 18, width + 36, 52, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    drawPanel(ctx, x, y, width, height, 9);
    ctx.fill();

    const fillWidth = Math.max(0, width * ratio);
    if (fillWidth > 0) {
      const gradient = ctx.createLinearGradient(x, y, x + width, y);
      gradient.addColorStop(0, "#3cf7ff");
      gradient.addColorStop(1, ratio < 0.35 ? "#ffd166" : "#00ffff");
      ctx.fillStyle = gradient;
      ctx.shadowColor = ratio < 0.35 ? "#ffd166" : "#00ffff";
      ctx.shadowBlur = 18;
      drawPanel(ctx, x, y, fillWidth, height, 9);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.font = '700 13px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.fillStyle = "rgba(155, 204, 255, 0.8)";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(`SHIELD ${Math.round(shield)} / ${Math.round(maxShield)}`, this.width * 0.5, y - 6);
    ctx.restore();
  }

  drawWaveBanner(text, timer) {
    const ctx = this.ctx;
    const alpha = clamp(timer / 1.6, 0, 1);
    const width = 240;
    const height = 52;
    const x = this.width * 0.5 - width * 0.5;
    const y = 106;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(5, 12, 24, 0.84)";
    ctx.strokeStyle = "rgba(0, 255, 255, 0.32)";
    ctx.lineWidth = 1.8;
    ctx.shadowColor = "#00ffff";
    ctx.shadowBlur = 18;
    drawPanel(ctx, x, y, width, height, 16);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#d8ffff";
    ctx.font = '700 24px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, this.width * 0.5, y + height * 0.5 + 1);
    ctx.restore();
  }

  drawUpgradeScreen(gameState) {
    const ctx = this.ctx;
    const upgrades = Array.isArray(gameState.upgrades) ? gameState.upgrades : [];

    ctx.save();
    ctx.fillStyle = "rgba(3, 8, 18, 0.82)";
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.textAlign = "center";
    ctx.fillStyle = "#d8ffff";
    ctx.font = '700 42px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.fillText("Upgrade Hangar", this.width * 0.5, 118);

    ctx.fillStyle = "rgba(180, 219, 255, 0.86)";
    ctx.font = '600 18px "Avenir Next", "Trebuchet MS", sans-serif';
    ctx.fillText(
      "Spend crystals between waves. Press 1, 2, or 3 to buy, or Enter to skip.",
      this.width * 0.5,
      152
    );

    const cardWidth = 280;
    const cardHeight = 260;
    const gap = 22;
    const totalWidth = cardWidth * Math.max(1, upgrades.length) + gap * Math.max(0, upgrades.length - 1);
    const startX = this.width * 0.5 - totalWidth * 0.5;
    const y = 220;

    upgrades.forEach((upgrade, index) => {
      const x = startX + index * (cardWidth + gap);
      const affordable = (gameState.crystalsHeld ?? 0) >= (upgrade.cost ?? 0);
      ctx.fillStyle = affordable ? "rgba(7, 22, 42, 0.92)" : "rgba(22, 18, 14, 0.92)";
      ctx.strokeStyle = affordable ? "rgba(0, 255, 255, 0.42)" : "rgba(255, 196, 117, 0.24)";
      ctx.lineWidth = 2;
      ctx.shadowColor = affordable ? "rgba(0, 255, 255, 0.22)" : "rgba(255, 209, 102, 0.12)";
      ctx.shadowBlur = 24;
      drawPanel(ctx, x, y, cardWidth, cardHeight, 24);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = affordable ? "#9ef9ff" : "#ffd7a1";
      ctx.font = '700 18px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(`${index + 1}. ${upgrade.name ?? "Upgrade"}`, x + 22, y + 28);

      ctx.fillStyle = "#d8ffff";
      ctx.font = '700 30px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
      ctx.fillText(`${upgrade.cost ?? 0} crystals`, x + 22, y + 72);

      ctx.fillStyle = "rgba(210, 230, 255, 0.86)";
      ctx.font = '500 17px "Avenir Next", "Trebuchet MS", sans-serif';
      this.drawWrappedText(upgrade.description ?? "No description provided.", x + 22, y + 114, cardWidth - 44, 26);
    });

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe08a";
    ctx.font = '700 20px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.fillText(`Banked crystals: ${gameState.crystalsHeld ?? 0}`, this.width * 0.5, this.height - 82);
    ctx.restore();
  }

  drawWrappedText(text, x, y, maxWidth, lineHeight) {
    const ctx = this.ctx;
    const words = String(text).split(/\s+/);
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
    ctx.save();
    ctx.fillStyle = "rgba(4, 7, 12, 0.82)";
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ff9c88";
    ctx.font = '700 56px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.fillText("Hull Breach", this.width * 0.5, this.height * 0.38);

    ctx.fillStyle = "#d8ffff";
    ctx.font = '700 24px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.fillText(`Final score: ${formatScore(gameState.score)}`, this.width * 0.5, this.height * 0.47);
    ctx.fillText(`Crystals mined: ${gameState.crystalsHeld ?? 0}`, this.width * 0.5, this.height * 0.52);

    ctx.fillStyle = "rgba(180, 219, 255, 0.84)";
    ctx.font = '500 18px "Avenir Next", "Trebuchet MS", sans-serif';
    ctx.fillText("Press Enter to relaunch once the engine wires restart handling.", this.width * 0.5, this.height * 0.6);
    ctx.restore();
  }

  drawMutedBadge() {
    const ctx = this.ctx;
    const width = 110;
    const height = 36;
    const x = this.width - width - 24;
    const y = this.height - height - 24;

    ctx.save();
    ctx.fillStyle = "rgba(10, 15, 26, 0.84)";
    ctx.strokeStyle = "rgba(255, 215, 0, 0.35)";
    ctx.lineWidth = 1.4;
    drawPanel(ctx, x, y, width, height, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffe08a";
    ctx.font = '700 14px "Avenir Next Condensed", "Trebuchet MS", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MUTED [M]", x + width * 0.5, y + height * 0.5 + 1);
    ctx.restore();
  }
}

export default HUD;
