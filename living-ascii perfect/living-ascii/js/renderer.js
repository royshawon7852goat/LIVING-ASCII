/**
 * LIVING ASCII — High-DPI Canvas ASCII Renderer
 * Measures monospace metrics, preserves facial proportions, caches colour LUTs,
 * and renders static or animated ASCII grids cleanly at 60fps.
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  const SHADE_STEPS = 64;

  class AsciiRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.viewportWidth = 0;
      this.viewportHeight = 0;

      this.metricFontKey = '';
      this.cellWidth = 7;
      this.cellHeight = 12;
      this.activeFontString = '';

      this.monoPaletteKey = '';
      this.monoPaletteLUT = new Array(SHADE_STEPS + 1);

      this.resize();
    }

    /**
     * Resize backing store to match viewport dimensions & devicePixelRatio.
     */
    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || global.innerWidth));
      const height = Math.max(1, Math.round(rect.height || global.innerHeight));
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.viewportWidth = width;
      this.viewportHeight = height;

      const targetW = Math.round(width * this.dpr);
      const targetH = Math.round(height * this.dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
    }

    /**
     * Measure crisp monospace glyph advance & cell height for current typography settings.
     */
    measureCellMetrics(config) {
      const { fontPresets, fontId, fontSize, charSpacing, lineHeightRatio } = config;
      const preset = fontPresets.find((f) => f.id === fontId) || fontPresets[0];
      const size = Math.max(6, Math.min(28, Number(fontSize) || 11));
      const spacing = Number(charSpacing) || 0;
      const lineRatio = Number(lineHeightRatio) || 1.05;
      const key = `${preset.id}|${size}|${spacing}|${lineRatio}`;

      if (key === this.metricFontKey) {
        return {
          cellWidth: this.cellWidth,
          cellHeight: this.cellHeight,
          fontString: this.activeFontString
        };
      }

      this.metricFontKey = key;
      this.activeFontString = `500 ${size}px ${preset.family}`;
      this.ctx.font = this.activeFontString;
      const measuredW = this.ctx.measureText('M').width || size * 0.6;
      this.cellWidth = Math.max(3, measuredW + spacing);
      this.cellHeight = Math.max(5, size * lineRatio);

      return {
        cellWidth: this.cellWidth,
        cellHeight: this.cellHeight,
        fontString: this.activeFontString
      };
    }

    /**
     * Prebuild 65-step CSS colour strings for monochrome/matrix/custom modes to avoid per-cell allocations.
     */
    ensureMonoPalette(colourMode, customColour) {
      const { hexToRgb } = LivingASCII.Data;
      let rgb = colourMode.baseRgb;
      if (colourMode.id === 'custom') {
        rgb = hexToRgb(customColour);
      }

      const key = `${colourMode.id}|${rgb[0]},${rgb[1]},${rgb[2]}`;
      if (key === this.monoPaletteKey) return;
      this.monoPaletteKey = key;

      for (let i = 0; i <= SHADE_STEPS; i++) {
        const t = i / SHADE_STEPS;
        if (colourMode.id === 'matrix') {
          // Deep emerald midtones climbing to crisp phosphor-white highlights
          const r = Math.round(t > 0.82 ? (t - 0.82) * 5.2 * 185 : t * 20);
          const g = Math.round(Math.min(255, 22 + t * 233));
          const b = Math.round(t > 0.82 ? (t - 0.82) * 5.2 * 195 : 14 + t * 96);
          this.monoPaletteLUT[i] = `rgb(${r},${g},${b})`;
        } else {
          // Modulate intensity smoothly with perceptual lift so midtones stay legible
          const gain = 0.22 + 0.78 * Math.pow(t, 0.68);
          const r = Math.round(rgb[0] * gain);
          const g = Math.round(rgb[1] * gain);
          const b = Math.round(rgb[2] * gain);
          this.monoPaletteLUT[i] = `rgb(${r},${g},${b})`;
        }
      }
    }

    /**
     * Compute fit scale so artwork dominates the screen while preserving proportions on any viewport.
     */
    computeFitTransform(cols, rows, cellWidth, cellHeight, viewport) {
      const gridW = cols * cellWidth;
      const gridH = rows * cellHeight;
      const padW = this.viewportWidth < 640 ? 0.94 : 0.88;
      const padH = this.viewportWidth < 640 ? 0.84 : 0.88;
      const fitScale = Math.min(
        (this.viewportWidth * padW) / Math.max(1, gridW),
        (this.viewportHeight * padH) / Math.max(1, gridH)
      );
      const userZoom = viewport ? viewport.zoom : 1;
      const panX = viewport ? viewport.panX : 0;
      const panY = viewport ? viewport.panY : 0;
      const scale = fitScale * userZoom;

      return {
        gridW,
        gridH,
        fitScale,
        scale,
        originX: this.viewportWidth * 0.5 + panX - (gridW * scale) * 0.5,
        originY: this.viewportHeight * 0.5 + panY - (gridH * scale) * 0.5
      };
    }

    /**
     * Render a single frame onto the target canvas context (supports main viewport or export canvas).
     */
    render(gridData, animEngine, viewportState, config, toneLUT, options = {}) {
      if (!gridData || !gridData.cols || !gridData.rows) return;

      const targetCtx = options.ctx || this.ctx;
      const width = options.width || this.viewportWidth;
      const height = options.height || this.viewportHeight;
      const dpr = options.dpr !== undefined ? options.dpr : this.dpr;
      const ramp = options.ramp || LivingASCII.Data.resolveCharacterRamp(config.characterSetId, config.customCharacters);
      const rampLen = ramp.length;
      const rampMax = rampLen - 1;

      const metrics = this.measureCellMetrics({
        fontPresets: LivingASCII.Data.FONT_PRESETS,
        fontId: config.fontId,
        fontSize: config.fontSize,
        charSpacing: config.charSpacing,
        lineHeightRatio: config.lineHeightRatio
      });

      const colourMode = LivingASCII.Data.COLOUR_MODES[config.colourModeId] || LivingASCII.Data.COLOUR_MODES.white;
      const isPhotoColour = colourMode.type === 'photo';
      if (!isPhotoColour) {
        this.ensureMonoPalette(colourMode, config.customColour);
      }

      targetCtx.save();
      targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targetCtx.fillStyle = config.backgroundColour || '#000000';
      targetCtx.fillRect(0, 0, width, height);

      const { cols, rows, luminance, rgb } = gridData;
      const cellW = metrics.cellWidth;
      const cellH = metrics.cellHeight;
      const gridW = cols * cellW;
      const gridH = rows * cellH;

      let scale;
      let originX;
      let originY;

      if (options.fitToTarget) {
        const fitScale = Math.min((width * 0.94) / gridW, (height * 0.94) / gridH);
        scale = fitScale;
        originX = (width - gridW * scale) * 0.5;
        originY = (height - gridH * scale) * 0.5;
      } else {
        const tf = this.computeFitTransform(cols, rows, cellW, cellH, viewportState);
        scale = tf.scale;
        originX = tf.originX;
        originY = tf.originY;
      }

      // Compute visible cell bounds so offscreen regions when zoomed are skipped cleanly
      const startCol = Math.max(0, Math.floor(-originX / (cellW * scale)) - 1);
      const endCol = Math.min(cols - 1, Math.ceil((width - originX) / (cellW * scale)) + 1);
      const startRow = Math.max(0, Math.floor(-originY / (cellH * scale)) - 1);
      const endRow = Math.min(rows - 1, Math.ceil((height - originY) / (cellH * scale)) + 1);

      if (startCol > endCol || startRow > endRow) {
        targetCtx.restore();
        return;
      }

      targetCtx.translate(originX, originY);
      targetCtx.scale(scale, scale);
      targetCtx.font = metrics.fontString;
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';

      const pointer = viewportState && viewportState.pointerGrid ? viewportState.pointerGrid : null;
      const pointerStrength = pointer && pointer.strength !== undefined ? pointer.strength : 1;
      const pointerActive =
        !options.disablePointer &&
        config.mouseInteractionEnabled &&
        pointer &&
        pointer.active &&
        pointerStrength > 0.01 &&
        config.cursorIntensity > 0;

      const cursorRadiusCols = Math.max(9, cols * 0.14);
      const cursorStrength = config.cursorIntensity * pointerStrength;

      const animActive = animEngine && !options.staticSnapshot;
      const timeSec = options.timeSec !== undefined ? options.timeSec : animEngine ? animEngine.currentTimeSec : 0;

      let lastFillStyle = '';
      let lastRgbPacked = -1;

      for (let row = startRow; row <= endRow; row++) {
        const baseY = row * cellH + cellH * 0.5;
        const rowOffset = row * cols;

        for (let col = startCol; col <= endCol; col++) {
          const idx = rowOffset + col;
          const rawLum = luminance[idx];
          const baseLum = toneLUT[rawLum];

          // Fast path: skip true pitch black background when no reveal edge or cursor glow can light it
          let revealMultiplier = 1;
          let revealEdgeBoost = 0;
          let scrambleOffset = 0;
          let livingDelta = 0;
          let breathDx = 0;

          if (animActive) {
            const state = animEngine.evaluateCell(idx, col, row, baseLum, timeSec, config);
            if (state.hidden) continue;
            revealMultiplier = state.revealAlpha;
            revealEdgeBoost = state.edgeBoost;
            scrambleOffset = state.scrambleOffset;
            livingDelta = state.livingDelta;
            breathDx = state.breathDx;
          }

          let dx = breathDx;
          let dy = 0;
          let cursorBoost = 0;

          if (pointerActive) {
            const pdx = col - pointer.col;
            const pdy = (row - pointer.row) * (cellH / cellW);
            const distSq = pdx * pdx + pdy * pdy;
            const maxR = cursorRadiusCols;
            if (distSq < maxR * maxR) {
              const dist = Math.sqrt(distSq);
              const falloff = 1 - dist / maxR;
              const smooth = falloff * falloff * (3 - 2 * falloff);
              cursorBoost = smooth * 0.36 * cursorStrength;
              if (dist > 0.001) {
                const push = smooth * 3.4 * cursorStrength;
                dx += (pdx / dist) * push;
                dy += (pdy / dist) * push;
              }
            }
          }

          const baseNorm = baseLum / 255;
          // Preserve pure black studio backdrops while letting portrait edges catch reveal/cursor glow
          const contourMask = baseNorm > 0.042 ? Math.min(1, 0.35 + baseNorm * 0.95) : 0;
          const maskedEdge = revealEdgeBoost * contourMask;
          const maskedCursor = cursorBoost * (baseNorm > 0.03 ? 1 : 0.12);

          const effectiveNorm = Math.max(
            0,
            Math.min(1, baseNorm * revealMultiplier + livingDelta * contourMask + maskedEdge + maskedCursor)
          );

          // Skip near-empty background cells for crisp contrast & speed
          if (effectiveNorm < 0.042) continue;

          let charIndex = Math.round(effectiveNorm * rampMax) + scrambleOffset;
          if (charIndex < 0) charIndex = 0;
          else if (charIndex > rampMax) charIndex = rampMax;

          const ch = ramp[charIndex];
          if (ch === ' ') continue;

          if (isPhotoColour) {
            const cIdx = idx * 3;
            const lumScale = Math.max(
              0.24,
              Math.min(1.65, 1.22 * revealMultiplier * (1 + livingDelta * 1.4 + revealEdgeBoost * 1.8 + cursorBoost * 1.6))
            );
            const r = Math.min(255, Math.round(rgb[cIdx] * lumScale));
            const g = Math.min(255, Math.round(rgb[cIdx + 1] * lumScale));
            const b = Math.min(255, Math.round(rgb[cIdx + 2] * lumScale));
            const packed = (r << 16) | (g << 8) | b;
            if (packed !== lastRgbPacked) {
              lastRgbPacked = packed;
              targetCtx.fillStyle = `rgb(${r},${g},${b})`;
            }
          } else {
            const bucket = Math.max(0, Math.min(SHADE_STEPS, Math.round(effectiveNorm * SHADE_STEPS)));
            const fill = this.monoPaletteLUT[bucket];
            if (fill !== lastFillStyle) {
              targetCtx.fillStyle = fill;
              lastFillStyle = fill;
            }
          }

          const drawX = col * cellW + cellW * 0.5 + dx;
          const drawY = baseY + dy;
          targetCtx.fillText(ch, drawX, drawY);
        }
      }

      targetCtx.restore();
    }

    /**
     * Build a plain-text ASCII representation matching current grid, tone LUT, and ramp.
     */
    generatePlainText(gridData, config, toneLUT) {
      if (!gridData) return '';
      const ramp = LivingASCII.Data.resolveCharacterRamp(config.characterSetId, config.customCharacters);
      const rampMax = ramp.length - 1;
      const { cols, rows, luminance } = gridData;
      const lines = new Array(rows);

      for (let row = 0; row < rows; row++) {
        let line = '';
        const rowOffset = row * cols;
        for (let col = 0; col < cols; col++) {
          const lum = toneLUT[luminance[rowOffset + col]];
          const idx = Math.round((lum / 255) * rampMax);
          line += ramp[idx];
        }
        lines[row] = line;
      }
      return lines.join('\n');
    }
  }

  LivingASCII.AsciiRenderer = AsciiRenderer;
})(window);
