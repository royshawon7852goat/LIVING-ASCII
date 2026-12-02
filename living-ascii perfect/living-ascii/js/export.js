/**
 * LIVING ASCII — Export Engine (PNG, High-Res PNG, Screenshot, TXT, Animated GIF)
 * Preserves all active rendering parameters, character ramps, spacing, typography,
 * and colour palettes with zero external dependencies.
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function sanitizeBaseName(label) {
    return (label || 'living-ascii')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'living-ascii';
  }

  /**
   * Pure-JS GIF89a LZW Encoder for crisp, zero-dependency animated ASCII GIF exports.
   */
  class GifEncoder {
    constructor(width, height, paletteRgb, delayCs = 7) {
      this.width = width;
      this.height = height;
      this.paletteRgb = paletteRgb; // Uint8Array of 256*3 bytes
      this.delayCs = delayCs;
      this.bytes = [];
      this.writeHeader();
    }

    writeByte(b) {
      this.bytes.push(b & 0xff);
    }

    writeShort(v) {
      this.bytes.push(v & 0xff, (v >> 8) & 0xff);
    }

    writeStr(s) {
      for (let i = 0; i < s.length; i++) {
        this.bytes.push(s.charCodeAt(i) & 0xff);
      }
    }

    writeHeader() {
      this.writeStr('GIF89a');
      this.writeShort(this.width);
      this.writeShort(this.height);
      this.writeByte(0xf7); // Global color table flag + 8-bit color (256 colors)
      this.writeByte(0); // Background index
      this.writeByte(0); // Pixel aspect ratio
      for (let i = 0; i < 256 * 3; i++) {
        this.writeByte(this.paletteRgb[i] || 0);
      }
      // Netscape 2.0 Infinite Loop Application Extension
      this.writeByte(0x21);
      this.writeByte(0xff);
      this.writeByte(11);
      this.writeStr('NETSCAPE2.0');
      this.writeByte(3);
      this.writeByte(1);
      this.writeShort(0);
      this.writeByte(0);
    }

    addFrame(indexedPixels, delayCs = this.delayCs) {
      // Graphic Control Extension
      this.writeByte(0x21);
      this.writeByte(0xf9);
      this.writeByte(4);
      this.writeByte(0x04); // disposal 1
      this.writeShort(delayCs);
      this.writeByte(0);
      this.writeByte(0);

      // Image Descriptor
      this.writeByte(0x2c);
      this.writeShort(0);
      this.writeShort(0);
      this.writeShort(this.width);
      this.writeShort(this.height);
      this.writeByte(0); // No local color table

      this.encodeLzw(indexedPixels, 8);
    }

    encodeLzw(pixels, minCodeSize) {
      this.writeByte(minCodeSize);
      const clearCode = 1 << minCodeSize;
      const eoiCode = clearCode + 1;

      const subBlock = new Uint8Array(256);
      let subLen = 0;
      let bitBuf = 0;
      let bitCount = 0;

      const flushSubBlock = () => {
        if (subLen > 0) {
          this.writeByte(subLen);
          for (let i = 0; i < subLen; i++) this.writeByte(subBlock[i]);
          subLen = 0;
        }
      };

      const emitCode = (code, size) => {
        bitBuf |= code << bitCount;
        bitCount += size;
        while (bitCount >= 8) {
          subBlock[subLen++] = bitBuf & 0xff;
          bitBuf >>= 8;
          bitCount -= 8;
          if (subLen === 255) flushSubBlock();
        }
      };

      // Open-addressing hash table for (prefix << 8 | k) -> code
      const hashSize = 5003;
      const hashKeys = new Int32Array(hashSize);
      const hashVals = new Int16Array(hashSize);

      const resetTable = () => {
        hashKeys.fill(-1);
      };

      let codeSize = minCodeSize + 1;
      let maxCode = 1 << codeSize;
      let nextCode = eoiCode + 1;

      resetTable();
      emitCode(clearCode, codeSize);

      let ent = pixels[0];
      for (let i = 1; i < pixels.length; i++) {
        const k = pixels[i];
        const key = (ent << 8) | k;
        let slot = ((ent << 4) ^ k) % hashSize;
        if (slot < 0) slot += hashSize;

        let found = false;
        while (hashKeys[slot] !== -1) {
          if (hashKeys[slot] === key) {
            ent = hashVals[slot];
            found = true;
            break;
          }
          slot = (slot + 1) % hashSize;
        }

        if (!found) {
          emitCode(ent, codeSize);
          if (nextCode < 4096) {
            hashKeys[slot] = key;
            hashVals[slot] = nextCode++;
            if (nextCode > maxCode && codeSize < 12) {
              codeSize++;
              maxCode = 1 << codeSize;
            }
          } else {
            emitCode(clearCode, codeSize);
            resetTable();
            codeSize = minCodeSize + 1;
            maxCode = 1 << codeSize;
            nextCode = eoiCode + 1;
          }
          ent = k;
        }
      }

      emitCode(ent, codeSize);
      emitCode(eoiCode, codeSize);
      if (bitCount > 0) {
        subBlock[subLen++] = bitBuf & 0xff;
      }
      flushSubBlock();
      this.writeByte(0); // Block terminator
    }

    finish() {
      this.writeByte(0x3b);
      return new Uint8Array(this.bytes);
    }
  }

  /**
   * Build an optimized 256-entry RGB palette for crisp ASCII text encoding.
   */
  function buildGifPalette(config) {
    const palette = new Uint8Array(256 * 3);
    const { COLOUR_MODES, hexToRgb } = LivingASCII.Data;
    const bgRgb = hexToRgb(config.backgroundColour || '#000000');
    const mode = COLOUR_MODES[config.colourModeId] || COLOUR_MODES.white;

    if (mode.type === 'photo') {
      // 6x7x6 uniform color cube (252 entries) + 4 neutral background/white slots
      let idx = 0;
      for (let r = 0; r < 6; r++) {
        for (let g = 0; g < 7; g++) {
          for (let b = 0; b < 6; b++) {
            palette[idx * 3] = Math.round((r * 255) / 5);
            palette[idx * 3 + 1] = Math.round((g * 255) / 6);
            palette[idx * 3 + 2] = Math.round((b * 255) / 5);
            idx++;
          }
        }
      }
      palette[252 * 3] = bgRgb[0];
      palette[252 * 3 + 1] = bgRgb[1];
      palette[252 * 3 + 2] = bgRgb[2];
      palette[253 * 3] = 64;
      palette[253 * 3 + 1] = 64;
      palette[253 * 3 + 2] = 64;
      palette[254 * 3] = 160;
      palette[254 * 3 + 1] = 160;
      palette[254 * 3 + 2] = 160;
      palette[255 * 3] = 255;
      palette[255 * 3 + 1] = 255;
      palette[255 * 3 + 2] = 255;
      return { palette, isPhoto: true, bgRgb };
    }

    // Smooth 256-step gradient from background colour -> active monochrome/Matrix highlight
    const fgRgb = mode.id === 'custom' ? hexToRgb(config.customColour) : mode.baseRgb;
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      if (mode.id === 'matrix') {
        const r = t > 0.8 ? bgRgb[0] + (t - 0.8) * 5 * 200 : bgRgb[0] + t * 24;
        const g = Math.min(255, bgRgb[1] + t * (255 - bgRgb[1]));
        const b = t > 0.8 ? bgRgb[2] + (t - 0.8) * 5 * 205 : bgRgb[2] + t * 105;
        palette[i * 3] = Math.min(255, Math.round(r));
        palette[i * 3 + 1] = Math.min(255, Math.round(g));
        palette[i * 3 + 2] = Math.min(255, Math.round(b));
      } else {
        palette[i * 3] = Math.round(bgRgb[0] + (fgRgb[0] - bgRgb[0]) * t);
        palette[i * 3 + 1] = Math.round(bgRgb[1] + (fgRgb[1] - bgRgb[1]) * t);
        palette[i * 3 + 2] = Math.round(bgRgb[2] + (fgRgb[2] - bgRgb[2]) * t);
      }
    }
    return { palette, isPhoto: false, bgRgb, fgRgb, modeId: mode.id };
  }

  /**
   * Quantize RGBA ImageData directly to 256 palette indices.
   */
  function quantizeRgbaToPalette(rgba, palInfo) {
    const count = rgba.length >> 2;
    const out = new Uint8Array(count);

    if (palInfo.isPhoto) {
      const [br, bg, bb] = palInfo.bgRgb;
      for (let i = 0, p = 0; i < count; i++, p += 4) {
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        if (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb) < 10) {
          out[i] = 252;
        } else {
          const ri = Math.round((r * 5) / 255);
          const gi = Math.round((g * 6) / 255);
          const bi = Math.round((b * 5) / 255);
          out[i] = ri * 42 + gi * 6 + bi;
        }
      }
      return out;
    }

    const [br, bg, bb] = palInfo.bgRgb;
    const [fr, fg, fb] = palInfo.fgRgb;
    const dr = fr - br;
    const dg = fg - bg;
    const db = fb - bb;
    const denom = dr * dr + dg * dg + db * db || 1;

    for (let i = 0, p = 0; i < count; i++, p += 4) {
      if (palInfo.modeId === 'matrix') {
        const t = Math.max(0, Math.min(1, (rgba[p + 1] - bg) / Math.max(1, 255 - bg)));
        out[i] = Math.round(t * 255);
      } else {
        const proj = ((rgba[p] - br) * dr + (rgba[p + 1] - bg) * dg + (rgba[p + 2] - bb) * db) / denom;
        const t = Math.max(0, Math.min(1, proj));
        out[i] = Math.round(t * 255);
      }
    }
    return out;
  }

  class ExportManager {
    constructor(app) {
      this.app = app;
      this.isExportingGif = false;
      this.cancelRequested = false;
    }

    getBaseFileName() {
      return sanitizeBaseName(this.app.activeSourceLabel);
    }

    /**
     * Capture the current live viewport canvas immediately as a PNG screenshot.
     */
    async exportScreenshot() {
      const canvas = this.app.canvas;
      if (!canvas || !canvas.width || !canvas.height) {
        throw new Error('Nothing to capture on the stage yet.');
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        throw new Error('Browser could not encode viewport screenshot.');
      }
      triggerDownload(blob, `${this.getBaseFileName()}-screenshot.png`);
    }

    /**
     * Render clean artwork at target max dimension (e.g., 1920px HD or 3840px 4K)
     * preserving all current character, spacing, font, tone, and colour settings.
     */
    async exportPng(maxLongEdge = 1920) {
      const { gridData, processor, renderer, animation, config } = this.app;
      if (!gridData) {
        throw new Error('No image or media loaded to export.');
      }

      const metrics = renderer.measureCellMetrics({
        fontPresets: LivingASCII.Data.FONT_PRESETS,
        fontId: config.fontId,
        fontSize: config.fontSize,
        charSpacing: config.charSpacing,
        lineHeightRatio: config.lineHeightRatio
      });

      const gridW = gridData.cols * metrics.cellWidth;
      const gridH = gridData.rows * metrics.cellHeight;
      const aspect = gridW / Math.max(1, gridH);

      let outW;
      let outH;
      if (aspect >= 1) {
        outW = maxLongEdge;
        outH = Math.max(100, Math.round(maxLongEdge / aspect));
      } else {
        outH = maxLongEdge;
        outW = Math.max(100, Math.round(maxLongEdge * aspect));
      }

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const ctx = exportCanvas.getContext('2d', { alpha: false });
      const toneLUT = processor.buildToneLUT(config.brightness, config.contrast, config.invert);

      try {
        renderer.render(gridData, animation, null, config, toneLUT, {
          ctx,
          width: outW,
          height: outH,
          dpr: 1,
          fitToTarget: true,
          disablePointer: true,
          staticSnapshot: true
        });

        const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('PNG encoding returned empty data.');
        const suffix = maxLongEdge >= 3000 ? '4k' : 'hd';
        triggerDownload(blob, `${this.getBaseFileName()}-${suffix}.png`);
      } finally {
        exportCanvas.width = 0;
        exportCanvas.height = 0;
      }
    }

    /**
     * Generate & return plain text representation of current ASCII grid.
     */
    getPlainText() {
      const { gridData, processor, renderer, config } = this.app;
      if (!gridData) {
        throw new Error('No artwork loaded for text export.');
      }
      const toneLUT = processor.buildToneLUT(config.brightness, config.contrast, config.invert);
      return renderer.generatePlainText(gridData, config, toneLUT);
    }

    /**
     * Download plain-text .txt file.
     */
    exportTxt() {
      const text = this.getPlainText();
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      triggerDownload(blob, `${this.getBaseFileName()}.txt`);
      return text;
    }

    /**
     * Encode an animated GIF loop preserving current rendering settings.
     * Supports 'living' motion loop, 'reveal' cascade, or active 'gif'/'video' playback.
     */
    async exportAnimatedGif({ style = 'living', onProgress } = {}) {
      if (this.isExportingGif) {
        throw new Error('A GIF export is already in progress.');
      }

      const { gridData, processor, renderer, config, mediaState } = this.app;
      if (!gridData) {
        throw new Error('No artwork loaded for GIF export.');
      }

      this.isExportingGif = true;
      this.cancelRequested = false;

      const metrics = renderer.measureCellMetrics({
        fontPresets: LivingASCII.Data.FONT_PRESETS,
        fontId: config.fontId,
        fontSize: config.fontSize,
        charSpacing: config.charSpacing,
        lineHeightRatio: config.lineHeightRatio
      });

      const gridW = gridData.cols * metrics.cellWidth;
      const gridH = gridData.rows * metrics.cellHeight;
      const aspect = gridW / Math.max(1, gridH);

      const maxEdge = 680;
      const width = aspect >= 1 ? maxEdge : Math.max(160, Math.round(maxEdge * aspect));
      const height = aspect >= 1 ? Math.max(160, Math.round(maxEdge / aspect)) : maxEdge;

      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = width;
      frameCanvas.height = height;
      const ctx = frameCanvas.getContext('2d', { alpha: false, willReadFrequently: true });

      const toneLUT = processor.buildToneLUT(config.brightness, config.contrast, config.invert);
      const palInfo = buildGifPalette(config);

      // Build isolated animation engine snapshot so user's live stage isn't disrupted
      const tempAnim = new LivingASCII.AnimationEngine();
      tempAnim.prepareGrid(gridData.cols, gridData.rows);
      const tempConfig = Object.assign({}, config, { animationEnabled: true });

      try {
        const isSourceGif = config.sourceType === 'gif' && mediaState.gifFrames.length > 1;
        const totalFrames = isSourceGif
          ? Math.min(40, mediaState.gifFrames.length)
          : style === 'reveal'
            ? 28
            : 22;

        const delayCs = style === 'reveal' ? 9 : 7;
        const encoder = new GifEncoder(width, height, palInfo.palette, delayCs);

        for (let f = 0; f < totalFrames; f++) {
          if (this.cancelRequested) {
            throw new Error('GIF export cancelled.');
          }

          let activeGrid = gridData;

          if (isSourceGif) {
            const srcFrame = mediaState.gifFrames[f % mediaState.gifFrames.length];
            activeGrid = processor.processGrid(
              config.density,
              metrics.cellWidth,
              metrics.cellHeight,
              srcFrame.canvas
            );
            tempAnim.completeRevealImmediately();
            tempAnim.phaseTimeSec = f * 0.08 * (config.animationSpeed || 1);
          } else if (style === 'reveal') {
            const revealDur = Math.max(0.8, Number(config.revealDuration) || 3.5);
            const tSec = (f / (totalFrames - 1)) * (revealDur + 0.35);
            tempAnim.revealStartMs = 0;
            tempAnim.isRevealing = tSec < revealDur;
            tempAnim.revealComplete = !tempAnim.isRevealing;
            tempAnim.phaseTimeSec = tSec * (config.animationSpeed || 1);
            tempAnim.currentTimeSec = tSec;
          } else {
            tempAnim.completeRevealImmediately();
            // Seamless periodic phase angle over 2*PI so living loop flows continuously
            tempAnim.phaseTimeSec = (f / totalFrames) * Math.PI * 2;
            tempAnim.currentTimeSec = tempAnim.phaseTimeSec;
          }

          renderer.render(activeGrid, tempAnim, null, tempConfig, toneLUT, {
            ctx,
            width,
            height,
            dpr: 1,
            fitToTarget: true,
            disablePointer: true,
            staticSnapshot: false,
            timeSec: tempAnim.currentTimeSec
          });

          const rgba = ctx.getImageData(0, 0, width, height).data;
          const indexed = quantizeRgbaToPalette(rgba, palInfo);
          const frameDelayCs = isSourceGif
            ? Math.max(3, Math.round((mediaState.gifFrames[f].delayMs || 80) / 10))
            : delayCs;
          encoder.addFrame(indexed, frameDelayCs);

          if (onProgress) {
            onProgress(f + 1, totalFrames);
          }

          // Yield to main thread between frames so UI stays responsive
          await new Promise((r) => setTimeout(r, 0));
        }

        const gifBytes = encoder.finish();
        const blob = new Blob([gifBytes], { type: 'image/gif' });
        triggerDownload(blob, `${this.getBaseFileName()}-living.gif`);
      } finally {
        this.isExportingGif = false;
        this.cancelRequested = false;
        frameCanvas.width = 0;
        frameCanvas.height = 0;
        if (['webcam', 'video', 'gif'].includes(config.sourceType)) {
          this.app.reprocessLiveFrame();
        } else {
          this.app.reprocessGrid();
        }
      }
    }

    cancelGifExport() {
      this.cancelRequested = true;
    }
  }

  LivingASCII.ExportManager = ExportManager;
})(window);
