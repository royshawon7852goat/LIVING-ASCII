/**
 * LIVING ASCII — Organic Reveal & Living Motion Engine
 * Stage 1: Deterministic multi-layered 2D noise top-to-bottom sand reveal.
 * Stage 2: Continuous sinusoidal brightness waves, micro-flickering,
 *          subtle character density shifts, horizontal breathing, and shimmer.
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  function hash2D(x, y, seed = 1337) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function valueNoise2D(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smoothstep(x - xi);
    const yf = smoothstep(y - yi);

    const v00 = hash2D(xi, yi, seed);
    const v10 = hash2D(xi + 1, yi, seed);
    const v01 = hash2D(xi, yi + 1, seed);
    const v11 = hash2D(xi + 1, yi + 1, seed);

    const top = v00 + (v10 - v00) * xf;
    const bot = v01 + (v11 - v01) * xf;
    return top + (bot - top) * yf;
  }

  class AnimationEngine {
    constructor() {
      this.cols = 0;
      this.rows = 0;
      this.revealThresholds = null;
      this.cellSeeds = null;

      this.revealStartMs = performance.now();
      this.currentTimeSec = 0;
      this.phaseTimeSec = 0;
      this.lastUpdateMs = performance.now();
      this.isRevealing = true;
      this.revealComplete = false;
      this.seed = 4219;

      this._cellState = {
        hidden: false,
        revealAlpha: 1,
        edgeBoost: 0,
        scrambleOffset: 0,
        livingDelta: 0,
        breathDx: 0
      };
    }

    /**
     * Precompute deterministic multi-octave reveal thresholds for the current grid size.
     */
    prepareGrid(cols, rows) {
      if (this.cols === cols && this.rows === rows && this.revealThresholds) {
        return;
      }
      this.cols = cols;
      this.rows = rows;
      const count = cols * rows;
      this.revealThresholds = new Float32Array(count);
      this.cellSeeds = new Float32Array(count);

      const invRows = 1 / Math.max(1, rows - 1);
      const invCols = 1 / Math.max(1, cols - 1);

      for (let r = 0; r < rows; r++) {
        const yNorm = r * invRows;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const xNorm = c * invCols;

          const n1 = valueNoise2D(c * 0.085, r * 0.11, this.seed);
          const n2 = valueNoise2D(c * 0.23, r * 0.27, this.seed + 97);
          const grain = hash2D(c, r, this.seed + 313);
          const radialArch = Math.abs(xNorm - 0.5) * 0.14;

          const noiseSum = n1 * 0.52 + n2 * 0.30 + grain * 0.18;
          const raw = yNorm * 0.72 + noiseSum * 0.24 + radialArch;
          this.revealThresholds[idx] = Math.max(0.0, Math.min(0.92, raw * 0.94));
          this.cellSeeds[idx] = grain;
        }
      }
    }

    /**
     * Restart the cinematic top-to-bottom sand reveal.
     */
    replayReveal(nowMs = performance.now()) {
      this.seed = ((this.seed + 7919) % 99991) + 1;
      this.revealThresholds = null;
      if (this.cols && this.rows) {
        this.prepareGrid(this.cols, this.rows);
      }
      this.revealStartMs = nowMs;
      this.isRevealing = true;
      this.revealComplete = false;
    }

    /**
     * Skip reveal immediately (when animations are disabled or reduced-motion active).
     */
    completeRevealImmediately() {
      this.isRevealing = false;
      this.revealComplete = true;
    }

    /**
     * Advance animation phase clock scaled smoothly by animationSpeed.
     */
    update(nowMs, config) {
      const dtSec = Math.min(0.1, Math.max(0, (nowMs - this.lastUpdateMs) * 0.001));
      this.lastUpdateMs = nowMs;
      this.currentTimeSec = nowMs * 0.001;

      if (!config.animationEnabled) {
        this.isRevealing = false;
        this.revealComplete = true;
        return;
      }

      const speed = Math.max(0.1, Number(config.animationSpeed) || 1.0);
      this.phaseTimeSec += dtSec * speed;

      const durationMs = Math.max(300, (Number(config.revealDuration) || 3.5) * 1000);
      const elapsed = nowMs - this.revealStartMs;
      if (elapsed >= durationMs) {
        this.isRevealing = false;
        this.revealComplete = true;
      } else {
        this.isRevealing = true;
        this.revealComplete = false;
      }
    }

    /**
     * Evaluate reveal & living animation deltas for a single grid cell (zero allocations).
     */
    evaluateCell(idx, col, row, baseLum, timeSec, config) {
      const out = this._cellState;
      out.hidden = false;
      out.revealAlpha = 1;
      out.edgeBoost = 0;
      out.scrambleOffset = 0;
      out.livingDelta = 0;
      out.breathDx = 0;

      if (!config.animationEnabled) {
        return out;
      }

      let livingWeight = 1;

      if (this.isRevealing && this.revealThresholds) {
        const durationSec = Math.max(0.3, Number(config.revealDuration) || 3.5);
        const elapsedSec = Math.max(0, timeSec - this.revealStartMs * 0.001);
        const progress = Math.min(1, elapsedSec / durationSec);
        const threshold = this.revealThresholds[idx];
        const bandWidth = 0.13;
        const delta = progress - threshold;

        if (delta <= 0) {
          out.hidden = true;
          return out;
        }

        if (delta < bandWidth) {
          const t = delta / bandWidth;
          const eased = t * t * (3 - 2 * t);
          out.revealAlpha = eased;
          out.edgeBoost = Math.sin(t * Math.PI) * 0.38;
          livingWeight = t;

          if (t < 0.82) {
            const step = Math.floor(elapsedSec * 18 + this.cellSeeds[idx] * 29);
            const jitter = ((step % 9) - 4) * (1 - t);
            out.scrambleOffset = Math.round(jitter);
          }
        }
      }

      // Skip continuous living modulation on deep pitch-black background cells
      if (baseLum < 6) {
        return out;
      }

      const t = this.phaseTimeSec;
      const shimmer = Math.max(0, Math.min(1, Number(config.shimmerIntensity) || 0));
      const breathing = Math.max(0, Math.min(1, Number(config.breathingIntensity) || 0));
      const cellSeed = this.cellSeeds ? this.cellSeeds[idx] : 0.5;

      // 1. Sinusoidal travelling brightness wave (subtle, preserves facial contours)
      const wave1 = Math.sin(col * 0.068 + row * 0.042 - t * 1.35);
      const wave2 = Math.cos(col * 0.032 - row * 0.075 + t * 0.88);
      const waveDelta = (wave1 * 0.65 + wave2 * 0.35) * 0.042 * (0.35 + 0.65 * shimmer);

      // 2. Smooth micro-flicker (temporally smooth cosine per cell, zero harsh flashing)
      const flicker = Math.sin(t * (2.8 + cellSeed * 3.4) + cellSeed * 31.4) * 0.028 * shimmer;

      // 3. Soft highlight shimmer concentrated on luminous facial planes (eyes, cheekbones, highlights)
      const normLum = baseLum / 255;
      const highlightMask = normLum > 0.55 ? (normLum - 0.55) * 2.22 : 0;
      const highlightShimmer =
        highlightMask > 0
          ? Math.pow(Math.max(0, Math.sin(col * 0.14 - row * 0.11 + t * 2.25 + cellSeed * 2.1)), 3) *
            0.095 *
            shimmer *
            highlightMask
          : 0;

      // 4. Gentle horizontal breathing sway tapering at outer edges
      const xCenterDist = 1 - Math.min(1, Math.abs(col / Math.max(1, this.cols - 1) - 0.5) * 1.8);
      const breathSway =
        Math.sin(t * 1.15 + row * 0.055) * 1.35 * breathing * (0.35 + 0.65 * xCenterDist);

      // 5. Subtle character density drift on midtones
      const densityJitter =
        normLum > 0.12 && normLum < 0.88
          ? Math.round(Math.sin(t * 1.8 + cellSeed * 19.3) * 0.85 * shimmer)
          : 0;

      out.livingDelta = (waveDelta + flicker + highlightShimmer) * livingWeight;
      out.breathDx = breathSway * livingWeight;
      out.scrambleOffset += Math.round(densityJitter * livingWeight);

      return out;
    }
  }

  LivingASCII.AnimationEngine = AnimationEngine;
})(window);
