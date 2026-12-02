/**
 * LIVING ASCII — Image, Video & Animated GIF Processing Engine
 * Handles media validation, OffscreenCanvas resampling, pure-JS GIF89a decoding,
 * aspect-correct grid sizing, perceptual luminance extraction, caching, and tone LUTs.
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  const MAX_SOURCE_SIDE = 1440;
  const MAX_GIF_FRAMES = 240;

  const SUPPORTED_IMAGE_MIME = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/bmp',
    'image/avif',
    'image/svg+xml'
  ]);
  const SUPPORTED_IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i;

  const SUPPORTED_VIDEO_MIME = new Set([
    'video/mp4',
    'video/webm',
    'video/ogg',
    'video/quicktime'
  ]);
  const SUPPORTED_VIDEO_EXT = /\.(mp4|webm|ogv|ogg|mov)$/i;

  /**
   * Create a 2D surface backed by OffscreenCanvas where supported,
   * falling back seamlessly to an HTMLCanvasElement.
   */
  function createProcessingSurface(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') {
      try {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) return { canvas, ctx, isOffscreen: true };
      } catch (_) {}
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return { canvas, ctx, isOffscreen: false };
  }

  /**
   * Pure-JS LZW decoder for GIF89a/87a image streams (zero dependencies).
   */
  function decodeGifLzw(minCodeSize, data, pixelCount) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let codeMask = (1 << codeSize) - 1;
    let nextCode = eoiCode + 1;

    const prefix = new Int32Array(4096);
    const suffix = new Uint8Array(4096);
    const stack = new Uint8Array(4096);
    const output = new Uint8Array(pixelCount);

    const resetTable = () => {
      codeSize = minCodeSize + 1;
      codeMask = (1 << codeSize) - 1;
      nextCode = eoiCode + 1;
      for (let i = 0; i < clearCode; i++) {
        prefix[i] = -1;
        suffix[i] = i;
      }
    };

    resetTable();

    let bitBuf = 0;
    let bitCount = 0;
    let bytePos = 0;
    let outPos = 0;
    let prevCode = -1;
    let firstChar = 0;

    const readCode = () => {
      while (bitCount < codeSize && bytePos < data.length) {
        bitBuf |= data[bytePos++] << bitCount;
        bitCount += 8;
      }
      if (bitCount < codeSize) return -1;
      const code = bitBuf & codeMask;
      bitBuf >>= codeSize;
      bitCount -= codeSize;
      return code;
    };

    while (outPos < pixelCount) {
      const code = readCode();
      if (code < 0 || code === eoiCode) break;

      if (code === clearCode) {
        resetTable();
        prevCode = -1;
        continue;
      }

      let cur = code;
      let stackTop = 0;

      if (cur >= nextCode) {
        if (prevCode < 0) break;
        stack[stackTop++] = firstChar;
        cur = prevCode;
      }

      while (cur >= clearCode) {
        if (stackTop >= 4096) break;
        stack[stackTop++] = suffix[cur];
        cur = prefix[cur];
      }

      firstChar = suffix[cur];
      stack[stackTop++] = firstChar;

      while (stackTop > 0 && outPos < pixelCount) {
        output[outPos++] = stack[--stackTop];
      }

      if (prevCode >= 0 && nextCode < 4096) {
        prefix[nextCode] = prevCode;
        suffix[nextCode] = firstChar;
        nextCode++;
        if (nextCode === (1 << codeSize) && codeSize < 12) {
          codeSize++;
          codeMask = (1 << codeSize) - 1;
        }
      }

      prevCode = code;
    }

    return output;
  }

  /**
   * Pure-JS GIF89a/87a binary frame parser returning composited canvas frames + delays.
   */
  function parseGifBinary(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < 14) throw new Error('Invalid or truncated GIF file.');
    const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]);
    if (sig !== 'GIF87a' && sig !== 'GIF89a') {
      throw new Error('File does not contain a valid GIF header.');
    }

    let pos = 6;
    const width = bytes[pos] | (bytes[pos + 1] << 8);
    const height = bytes[pos + 2] | (bytes[pos + 3] << 8);
    const packed = bytes[pos + 4];
    pos += 7; // width(2), height(2), packed(1), bgIndex(1), aspect(1)

    if (!width || !height) throw new Error('GIF has zero dimensions.');

    let globalPalette = null;
    if (packed & 0x80) {
      const gctSize = 1 << ((packed & 0x07) + 1);
      globalPalette = bytes.subarray(pos, pos + gctSize * 3);
      pos += gctSize * 3;
    }

    const readSubBlocks = () => {
      const chunks = [];
      let total = 0;
      while (pos < bytes.length) {
        const len = bytes[pos++];
        if (len === 0) break;
        const end = Math.min(bytes.length, pos + len);
        chunks.push(bytes.subarray(pos, end));
        total += end - pos;
        pos = end;
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const ch of chunks) {
        merged.set(ch, offset);
        offset += ch.length;
      }
      return merged;
    };

    const compCanvas = document.createElement('canvas');
    compCanvas.width = width;
    compCanvas.height = height;
    const compCtx = compCanvas.getContext('2d', { willReadFrequently: true });

    let prevRestoreImageData = null;
    let gce = { disposal: 0, delayMs: 100, transparentIndex: -1 };
    const frames = [];

    while (pos < bytes.length && frames.length < MAX_GIF_FRAMES) {
      const blockId = bytes[pos++];
      if (blockId === 0x3b) break; // Trailer

      if (blockId === 0x21) {
        // Extension
        const label = bytes[pos++];
        if (label === 0xf9 && bytes[pos] === 4) {
          pos++; // size 4
          const gPacked = bytes[pos];
          const delayCs = bytes[pos + 1] | (bytes[pos + 2] << 8);
          const transIdx = bytes[pos + 3];
          pos += 4;
          if (bytes[pos] === 0) pos++;
          gce = {
            disposal: (gPacked >> 2) & 0x07,
            delayMs: Math.max(20, (delayCs <= 1 ? 10 : delayCs) * 10),
            transparentIndex: (gPacked & 0x01) ? transIdx : -1
          };
        } else {
          readSubBlocks();
        }
      } else if (blockId === 0x2c) {
        // Image Descriptor
        const left = bytes[pos] | (bytes[pos + 1] << 8);
        const top = bytes[pos + 2] | (bytes[pos + 3] << 8);
        const w = bytes[pos + 4] | (bytes[pos + 5] << 8);
        const h = bytes[pos + 6] | (bytes[pos + 7] << 8);
        const iPacked = bytes[pos + 8];
        pos += 9;

        let palette = globalPalette;
        if (iPacked & 0x80) {
          const lctSize = 1 << ((iPacked & 0x07) + 1);
          palette = bytes.subarray(pos, pos + lctSize * 3);
          pos += lctSize * 3;
        }

        const minCodeSize = bytes[pos++];
        const compressed = readSubBlocks();
        if (!palette || w <= 0 || h <= 0) continue;

        if (gce.disposal === 3) {
          prevRestoreImageData = compCtx.getImageData(0, 0, width, height);
        }

        const indices = decodeGifLzw(minCodeSize, compressed, w * h);
        const frameImgData = compCtx.getImageData(left, top, w, h);
        const dst = frameImgData.data;

        const interlaced = Boolean(iPacked & 0x40);
        const passStarts = [0, 4, 2, 1];
        const passSteps = [8, 8, 4, 2];

        let srcRow = 0;
        const putRow = (targetY, rowIdx) => {
          const srcBase = rowIdx * w;
          const dstBase = targetY * w * 4;
          for (let x = 0; x < w; x++) {
            const colorIdx = indices[srcBase + x];
            if (colorIdx === gce.transparentIndex) continue;
            const p = colorIdx * 3;
            const d = dstBase + x * 4;
            dst[d] = palette[p];
            dst[d + 1] = palette[p + 1];
            dst[d + 2] = palette[p + 2];
            dst[d + 3] = 255;
          }
        };

        if (interlaced) {
          for (let pass = 0; pass < 4; pass++) {
            for (let y = passStarts[pass]; y < h; y += passSteps[pass]) {
              putRow(y, srcRow++);
            }
          }
        } else {
          for (let y = 0; y < h; y++) {
            putRow(y, y);
          }
        }

        compCtx.putImageData(frameImgData, left, top);

        const snapCanvas = document.createElement('canvas');
        snapCanvas.width = width;
        snapCanvas.height = height;
        snapCanvas.getContext('2d').drawImage(compCanvas, 0, 0);
        frames.push({ canvas: snapCanvas, delayMs: gce.delayMs });

        if (gce.disposal === 2) {
          compCtx.clearRect(left, top, w, h);
        } else if (gce.disposal === 3 && prevRestoreImageData) {
          compCtx.putImageData(prevRestoreImageData, 0, 0);
        }

        gce = { disposal: 0, delayMs: 100, transparentIndex: -1 };
      } else {
        // Unknown byte; abort gracefully if out of sync
        break;
      }
    }

    return { width, height, frames };
  }

  class ImageProcessor {
    constructor() {
      this.sourceSurface = null;
      this.sampleSurface = null;
      this.sourceWidth = 0;
      this.sourceHeight = 0;
      this.cachedGrid = null;
      this.toneLUT = new Uint8Array(256);
      this.lastToneKey = '';
      this.buildToneLUT(0, 0, false);
    }

    /**
     * Classify an uploaded File into 'image', 'gif', 'video', or 'invalid'.
     */
    classifyFile(file) {
      if (!file) return { kind: 'invalid', error: 'No file selected.' };
      if (file.size === 0) return { kind: 'invalid', error: 'The selected file is empty.' };

      const type = (file.type || '').toLowerCase();
      const name = file.name || '';

      if (type === 'image/gif' || /\.gif$/i.test(name)) {
        if (file.size > 60 * 1024 * 1024) {
          return { kind: 'invalid', error: 'GIF exceeds 60 MB limit.' };
        }
        return { kind: 'gif' };
      }

      if (SUPPORTED_VIDEO_MIME.has(type) || SUPPORTED_VIDEO_EXT.test(name)) {
        if (file.size > 500 * 1024 * 1024) {
          return { kind: 'invalid', error: 'Video exceeds 500 MB limit.' };
        }
        return { kind: 'video' };
      }

      if (SUPPORTED_IMAGE_MIME.has(type) || SUPPORTED_IMAGE_EXT.test(name)) {
        if (file.size > 60 * 1024 * 1024) {
          return { kind: 'invalid', error: 'Image exceeds 60 MB limit.' };
        }
        return { kind: 'image' };
      }

      return {
        kind: 'invalid',
        error: `Unsupported file format (${type || name || 'unknown'}). Use PNG, JPG, WebP, GIF, MP4, or WebM.`
      };
    }

    /**
     * Build a 256-entry lookup table for brightness (-100..100) and contrast (-100..100).
     */
    buildToneLUT(brightness, contrast, invert) {
      const key = `${brightness}|${contrast}|${invert ? 1 : 0}`;
      if (key === this.lastToneKey) return this.toneLUT;
      this.lastToneKey = key;

      const b = Math.max(-100, Math.min(100, Number(brightness) || 0)) * 2.55;
      const c = Math.max(-100, Math.min(100, Number(contrast) || 0)) * 2.55;
      const factor = (259 * (c + 255)) / (255 * (259 - c));

      for (let i = 0; i < 256; i++) {
        let val = factor * (i - 128) + 128 + b;
        if (val < 0) val = 0;
        else if (val > 255) val = 255;
        val = val | 0;
        this.toneLUT[i] = invert ? 255 - val : val;
      }
      return this.toneLUT;
    }

    /**
     * Decode an image File safely via ObjectURL and release URL immediately.
     */
    loadImageFromFile(file) {
      const check = this.classifyFile(file);
      if (check.kind === 'invalid' || check.kind === 'video') {
        return Promise.reject(new Error(check.error || 'Expected an image file.'));
      }
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          if (!img.naturalWidth || !img.naturalHeight) {
            reject(new Error('Image decoded with zero dimensions.'));
            return;
          }
          resolve(img);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error('Could not decode this image file. It may be corrupted or unsupported.'));
        };
        img.src = url;
      });
    }

    /**
     * Decode an animated GIF File into { width, height, frames: [{ canvas, delayMs }] }.
     */
    async loadGifFramesFromFile(file) {
      const buffer = await file.arrayBuffer();
      const parsed = parseGifBinary(buffer);
      if (!parsed.frames.length) {
        throw new Error('Could not extract frames from this GIF.');
      }
      return parsed;
    }

    /**
     * Load a built-in portrait object (prefers embedded dataUri so file:// never taints canvas).
     */
    loadImageFromSource(src, fallbackDataUri) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          if (!img.naturalWidth || !img.naturalHeight) {
            reject(new Error('Portrait failed to decode.'));
            return;
          }
          resolve(img);
        };
        img.onerror = () => {
          if (fallbackDataUri && img.src !== fallbackDataUri) {
            img.src = fallbackDataUri;
          } else {
            reject(new Error('Failed to load portrait asset.'));
          }
        };
        img.src = fallbackDataUri || src;
      });
    }

    /**
     * Cache a bounded-resolution copy of an image/canvas frame for fast grid resampling.
     */
    setStaticSource(source) {
      const rawW = source.naturalWidth || source.videoWidth || source.width;
      const rawH = source.naturalHeight || source.videoHeight || source.height;
      if (!rawW || !rawH) {
        throw new Error('Source media has invalid dimensions.');
      }

      const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(rawW, rawH));
      const targetW = Math.max(1, Math.round(rawW * scale));
      const targetH = Math.max(1, Math.round(rawH * scale));

      if (
        !this.sourceSurface ||
        this.sourceSurface.canvas.width !== targetW ||
        this.sourceSurface.canvas.height !== targetH
      ) {
        this.sourceSurface = createProcessingSurface(targetW, targetH);
      }

      const ctx = this.sourceSurface.ctx;
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(source, 0, 0, targetW, targetH);
      this.sourceWidth = targetW;
      this.sourceHeight = targetH;
      this.cachedGrid = null;
    }

    /**
     * Compute grid dimensions preserving true visual proportions under monospace cell metrics.
     */
    computeGridDimensions(targetCols, cellWidth, cellHeight, srcWidth = this.sourceWidth, srcHeight = this.sourceHeight) {
      if (!srcWidth || !srcHeight) return { cols: 80, rows: 60 };
      const clampedCols = Math.max(24, Math.min(280, Math.round(targetCols)));
      const cellAspect = cellWidth / Math.max(1, cellHeight);
      const imageAspect = srcHeight / srcWidth;
      const rows = Math.max(12, Math.round(clampedCols * imageAspect * cellAspect));
      return { cols: clampedCols, rows };
    }

    /**
     * Sample cached static source (or a live video/canvas element) into luminance + RGB arrays.
     */
    processGrid(targetCols, cellWidth, cellHeight, liveSource = null, mirror = false) {
      const src = liveSource || (this.sourceSurface && this.sourceSurface.canvas);
      if (!src) return null;

      const srcW = liveSource
        ? liveSource.videoWidth || liveSource.naturalWidth || liveSource.width
        : this.sourceWidth;
      const srcH = liveSource
        ? liveSource.videoHeight || liveSource.naturalHeight || liveSource.height
        : this.sourceHeight;
      if (!srcW || !srcH) return null;

      const { cols, rows } = this.computeGridDimensions(targetCols, cellWidth, cellHeight, srcW, srcH);

      if (
        !liveSource &&
        this.cachedGrid &&
        this.cachedGrid.cols === cols &&
        this.cachedGrid.rows === rows &&
        this.cachedGrid.sourceWidth === srcW &&
        this.cachedGrid.sourceHeight === srcH
      ) {
        return this.cachedGrid;
      }

      if (
        !this.sampleSurface ||
        this.sampleSurface.canvas.width !== cols ||
        this.sampleSurface.canvas.height !== rows
      ) {
        this.sampleSurface = createProcessingSurface(cols, rows);
      }

      const ctx = this.sampleSurface.ctx;
      ctx.save();
      ctx.clearRect(0, 0, cols, rows);
      if (mirror) {
        ctx.translate(cols, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(src, 0, 0, cols, rows);
      ctx.restore();

      const imageData = ctx.getImageData(0, 0, cols, rows);
      const pixels = imageData.data;
      const count = cols * rows;

      const luminance =
        liveSource && this.cachedGrid && this.cachedGrid.luminance.length === count
          ? this.cachedGrid.luminance
          : new Uint8Array(count);
      const rgb =
        liveSource && this.cachedGrid && this.cachedGrid.rgb.length === count * 3
          ? this.cachedGrid.rgb
          : new Uint8ClampedArray(count * 3);

      for (let i = 0, p = 0, c = 0; i < count; i++, p += 4, c += 3) {
        const r = pixels[p];
        const g = pixels[p + 1];
        const b = pixels[p + 2];
        const a = pixels[p + 3] / 255;

        const ar = (r * a) | 0;
        const ag = (g * a) | 0;
        const ab = (b * a) | 0;

        rgb[c] = ar;
        rgb[c + 1] = ag;
        rgb[c + 2] = ab;
        luminance[i] = (0.2126 * ar + 0.7152 * ag + 0.0722 * ab + 0.5) | 0;
      }

      const grid = {
        cols,
        rows,
        sourceWidth: srcW,
        sourceHeight: srcH,
        luminance,
        rgb
      };

      this.cachedGrid = grid;
      return grid;
    }

    dispose() {
      this.sourceSurface = null;
      this.sampleSurface = null;
      this.cachedGrid = null;
    }
  }

  LivingASCII.ImageProcessor = ImageProcessor;
  LivingASCII.createProcessingSurface = createProcessingSurface;
})(window);
