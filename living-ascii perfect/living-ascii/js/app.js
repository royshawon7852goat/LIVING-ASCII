/**
 * LIVING ASCII — Main Application Controller
 * Orchestrates rendering, animation, interactions, settings controls,
 * and Stage 4 live media modes (Portrait, Image, Video, Animated GIF, Webcam).
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  function formatDuration(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  class LivingAsciiApp {
    constructor() {
      const { DEFAULT_CONFIG } = LivingASCII.Data;
      this.config = Object.assign({}, DEFAULT_CONFIG);

      this.shell = document.getElementById('app');
      this.canvas = document.getElementById('ascii-canvas');
      this.introOverlay = document.getElementById('intro-overlay');
      this.dropOverlay = document.getElementById('drop-overlay');
      this.toastContainer = document.getElementById('toast-container');
      this.fileInput = document.getElementById('file-input');
      this.videoInput = document.getElementById('video-input');
      this.gifInput = document.getElementById('gif-input');
      this.statusSourceEl = document.getElementById('status-source');
      this.statusGridEl = document.getElementById('status-grid');

      this.mediaState = {
        stream: null,
        videoEl: null,
        videoUrl: null,
        gifFrames: [],
        gifIndex: 0,
        gifAccumulatorMs: 0,
        mediaPlaying: true,
        mediaRate: 1.0,
        mirrorWebcam: true,
        dirtyFrame: false,
        lastFrameMs: performance.now(),
        lastUiClockSyncMs: 0
      };

      this.processor = new LivingASCII.ImageProcessor();
      this.renderer = new LivingASCII.AsciiRenderer(this.canvas);
      this.animation = new LivingASCII.AnimationEngine();
      this.interactions = new LivingASCII.InteractionManager(this.canvas, this);
      this.exporter = new LivingASCII.ExportManager(this);
      this.controls = new LivingASCII.ControlsManager(this);

      this.viewport = {
        zoom: 1,
        panX: 0,
        panY: 0,
        pointerGrid: { active: false, col: 0, row: 0, strength: 0 }
      };

      this.gridData = null;
      this.rafId = 0;
      this.idleTimer = null;
      this.dragDepth = 0;
      this.activeSourceLabel = 'Chiaroscuro I';

      this.bindEvents();
      this.init();
    }

    async init() {
      const prefersReducedMotion =
        global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion) {
        this.config.animationEnabled = false;
      }

      try {
        await this.loadBuiltInPortrait(this.config.portraitId, true);
      } catch (err) {
        this.showToast(err.message || 'Unable to load default portrait.', 'error');
      }

      setTimeout(() => {
        if (this.introOverlay) {
          this.introOverlay.classList.add('is-hidden');
        }
      }, 1150);

      this.pokeUI();
      this.startLoop();
    }

    /**
     * Release all webcam streams, video elements, object URLs, and decoded GIF buffers.
     */
    stopActiveMedia() {
      const ms = this.mediaState;
      if (ms.stream) {
        ms.stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (_) {}
        });
        ms.stream = null;
      }

      if (ms.videoEl) {
        try {
          ms.videoEl.pause();
          ms.videoEl.srcObject = null;
          ms.videoEl.removeAttribute('src');
          ms.videoEl.load();
        } catch (_) {}
        ms.videoEl = null;
      }

      if (ms.videoUrl) {
        URL.revokeObjectURL(ms.videoUrl);
        ms.videoUrl = null;
      }

      ms.gifFrames = [];
      ms.gifIndex = 0;
      ms.gifAccumulatorMs = 0;
      ms.dirtyFrame = false;
    }

    async loadBuiltInPortrait(portraitId, withReveal = true) {
      this.stopActiveMedia();
      const portraits = LivingASCII.BuiltInPortraits || [];
      const entry = portraits.find((p) => p.id === portraitId) || portraits[0];
      if (!entry) {
        throw new Error('No built-in portraits available.');
      }

      const img = await this.processor.loadImageFromSource(entry.file, entry.dataUri);
      this.config.portraitId = entry.id;
      this.config.sourceType = 'portrait';
      this.activeSourceLabel = entry.name;
      this.processor.setStaticSource(img);
      this.reprocessGrid();
      this.resetViewport();

      if (withReveal && this.config.animationEnabled) {
        this.animation.replayReveal(performance.now());
      } else {
        this.animation.completeRevealImmediately();
      }
      this.updateStatusBar();
      if (this.controls) this.controls.syncUI();
    }

    async loadUploadedFile(file) {
      if (!file) return;
      const check = this.processor.classifyFile(file);
      if (check.kind === 'invalid') {
        this.showToast(check.error, 'error');
        return;
      }
      if (check.kind === 'video') {
        await this.loadVideoFile(file);
        return;
      }
      if (check.kind === 'gif') {
        await this.loadGifFile(file);
        return;
      }

      try {
        this.stopActiveMedia();
        const img = await this.processor.loadImageFromFile(file);
        this.config.sourceType = 'image';
        this.activeSourceLabel = this.truncateName(file.name || 'Uploaded Image');
        this.processor.setStaticSource(img);
        this.reprocessGrid();
        this.resetViewport();
        if (this.config.animationEnabled) {
          this.animation.replayReveal(performance.now());
        }
        this.updateStatusBar();
        if (this.controls) this.controls.syncUI();
        this.showToast(`Loaded ${this.activeSourceLabel}`, 'success');
      } catch (err) {
        this.showToast(err.message || 'Failed to load uploaded file.', 'error');
      }
    }

    /**
     * Request camera permission explicitly and stream webcam frames into ASCII.
     */
    async startWebcam() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.showToast(
          'Webcam access requires a modern browser on localhost or HTTPS.',
          'error',
          5500
        );
        return;
      }

      try {
        this.stopActiveMedia();
        this.showToast('Requesting camera permission…', 'info', 2000);

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });

        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        video.srcObject = stream;
        await video.play();

        this.mediaState.stream = stream;
        this.mediaState.videoEl = video;
        this.mediaState.mediaPlaying = true;
        this.config.sourceType = 'webcam';
        this.config.mode = 'experience';
        this.activeSourceLabel = 'Live Webcam';

        this.resetViewport();
        this.reprocessLiveFrame();
        if (this.config.animationEnabled) {
          this.animation.replayReveal(performance.now());
        }
        this.updateStatusBar();
        if (this.controls) this.controls.syncUI();
        this.showToast('Webcam active', 'success', 2200);
      } catch (err) {
        this.stopActiveMedia();
        let message = 'Unable to access camera.';
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          message = 'Camera permission denied. Allow camera access in browser settings to use Webcam mode.';
        } else if (err && (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError')) {
          message = 'No camera device detected on this system.';
        } else if (err && err.name === 'NotReadableError') {
          message = 'Camera is currently in use by another application.';
        } else if (err && err.name === 'SecurityError') {
          message = 'Camera access blocked by browser security context (use HTTPS or localhost).';
        }
        this.showToast(message, 'error', 5500);
        if (this.controls) this.controls.syncUI();
      }
    }

    /**
     * Load a browser-supported video file into live ASCII playback.
     */
    async loadVideoFile(file) {
      const check = this.processor.classifyFile(file);
      if (check.kind !== 'video') {
        this.showToast(check.error || 'Please choose a supported video (MP4, WebM, MOV, OGG).', 'error');
        return;
      }

      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';

      try {
        await new Promise((resolve, reject) => {
          const onReady = () => {
            cleanup();
            if (!video.videoWidth || !video.videoHeight) {
              reject(new Error('Video has zero frame dimensions.'));
              return;
            }
            resolve();
          };
          const onError = () => {
            cleanup();
            reject(new Error('Unsupported video codec or corrupted video file.'));
          };
          const cleanup = () => {
            video.removeEventListener('loadeddata', onReady);
            video.removeEventListener('error', onError);
          };
          video.addEventListener('loadeddata', onReady);
          video.addEventListener('error', onError);
          video.src = url;
          video.load();
        });

        this.stopActiveMedia();
        this.mediaState.videoEl = video;
        this.mediaState.videoUrl = url;
        this.mediaState.mediaPlaying = true;
        this.mediaState.mediaRate = 1.0;
        video.playbackRate = 1.0;
        await video.play().catch(() => {});

        this.config.sourceType = 'video';
        this.config.mode = 'experience';
        this.activeSourceLabel = this.truncateName(file.name || 'Video');

        this.resetViewport();
        this.reprocessLiveFrame();
        if (this.config.animationEnabled) {
          this.animation.replayReveal(performance.now());
        }
        this.updateStatusBar();
        if (this.controls) this.controls.syncUI();
        this.showToast(`Playing ${this.activeSourceLabel}`, 'success', 2500);
      } catch (err) {
        URL.revokeObjectURL(url);
        this.showToast(err.message || 'Unable to play this video format.', 'error', 5000);
      }
    }

    /**
     * Load an animated GIF file via pure-JS frame decoder and play frame-by-frame.
     */
    async loadGifFile(file) {
      const check = this.processor.classifyFile(file);
      if (check.kind !== 'gif') {
        this.showToast(check.error || 'Please choose a valid .gif file.', 'error');
        return;
      }

      try {
        const parsed = await this.processor.loadGifFramesFromFile(file);
        this.stopActiveMedia();

        if (parsed.frames.length === 1) {
          // Single-frame GIF: treat as static artwork
          this.config.sourceType = 'image';
          this.activeSourceLabel = this.truncateName(file.name || 'GIF Image');
          this.processor.setStaticSource(parsed.frames[0].canvas);
          this.reprocessGrid();
        } else {
          this.mediaState.gifFrames = parsed.frames;
          this.mediaState.gifIndex = 0;
          this.mediaState.gifAccumulatorMs = 0;
          this.mediaState.mediaPlaying = true;
          this.mediaState.mediaRate = 1.0;
          this.config.sourceType = 'gif';
          this.config.mode = 'experience';
          this.activeSourceLabel = this.truncateName(file.name || 'Animated GIF');
          this.reprocessLiveFrame();
        }

        this.resetViewport();
        if (this.config.animationEnabled) {
          this.animation.replayReveal(performance.now());
        }
        this.updateStatusBar();
        if (this.controls) this.controls.syncUI();
        this.showToast(
          parsed.frames.length > 1
            ? `GIF loaded (${parsed.frames.length} frames)`
            : `Loaded ${this.activeSourceLabel}`,
          'success',
          2400
        );
      } catch (err) {
        this.showToast(err.message || 'Failed to decode GIF.', 'error', 4500);
      }
    }

    toggleMediaPlayback() {
      const ms = this.mediaState;
      if (this.config.sourceType === 'video' && ms.videoEl) {
        if (ms.videoEl.paused) {
          ms.videoEl.play().catch(() => {});
          ms.mediaPlaying = true;
        } else {
          ms.videoEl.pause();
          ms.mediaPlaying = false;
        }
      } else if (this.config.sourceType === 'gif' && ms.gifFrames.length) {
        ms.mediaPlaying = !ms.mediaPlaying;
      }
      if (this.controls) this.controls.syncUI();
    }

    seekMedia(percent) {
      const pct = Math.max(0, Math.min(100, percent)) / 100;
      const ms = this.mediaState;
      if (this.config.sourceType === 'video' && ms.videoEl && Number.isFinite(ms.videoEl.duration)) {
        ms.videoEl.currentTime = ms.videoEl.duration * pct;
        ms.dirtyFrame = true;
      } else if (this.config.sourceType === 'gif' && ms.gifFrames.length) {
        ms.gifIndex = Math.min(ms.gifFrames.length - 1, Math.floor(pct * ms.gifFrames.length));
        ms.dirtyFrame = true;
      }
    }

    setMediaRate(rate) {
      const clamped = Math.max(0.25, Math.min(2.0, rate));
      this.mediaState.mediaRate = clamped;
      if (this.mediaState.videoEl) {
        this.mediaState.videoEl.playbackRate = clamped;
      }
      if (this.controls) this.controls.syncUI();
    }

    resetToDefaultSettings() {
      const { DEFAULT_CONFIG } = LivingASCII.Data;
      const keepMode = this.config.mode;
      const keepSourceType = this.config.sourceType;
      const keepPortraitId = this.config.portraitId;
      Object.assign(this.config, DEFAULT_CONFIG, {
        mode: keepMode,
        sourceType: keepSourceType,
        portraitId: keepPortraitId
      });
      document.documentElement.style.setProperty('--bg-void', this.config.backgroundColour);
      document.body.style.backgroundColor = this.config.backgroundColour;
      this.reprocessGrid();
      this.resetViewport();
      if (this.controls) this.controls.syncUI();
      this.showToast('Parameters reset to default', 'info', 2000);
    }

    reprocessGrid() {
      if (['webcam', 'video', 'gif'].includes(this.config.sourceType)) {
        this.reprocessLiveFrame();
        return;
      }
      const metrics = this.renderer.measureCellMetrics({
        fontPresets: LivingASCII.Data.FONT_PRESETS,
        fontId: this.config.fontId,
        fontSize: this.config.fontSize,
        charSpacing: this.config.charSpacing,
        lineHeightRatio: this.config.lineHeightRatio
      });

      const grid = this.processor.processGrid(
        this.config.density,
        metrics.cellWidth,
        metrics.cellHeight
      );
      if (grid) {
        this.gridData = grid;
        this.animation.prepareGrid(grid.cols, grid.rows);
        this.updateStatusBar();
      }
    }

    reprocessLiveFrame() {
      const metrics = this.renderer.measureCellMetrics({
        fontPresets: LivingASCII.Data.FONT_PRESETS,
        fontId: this.config.fontId,
        fontSize: this.config.fontSize,
        charSpacing: this.config.charSpacing,
        lineHeightRatio: this.config.lineHeightRatio
      });

      const ms = this.mediaState;
      let liveEl = null;
      let mirror = false;

      if (this.config.sourceType === 'webcam' && ms.videoEl && ms.videoEl.readyState >= 2) {
        liveEl = ms.videoEl;
        mirror = ms.mirrorWebcam;
      } else if (this.config.sourceType === 'video' && ms.videoEl && ms.videoEl.readyState >= 2) {
        liveEl = ms.videoEl;
      } else if (this.config.sourceType === 'gif' && ms.gifFrames.length) {
        const frame = ms.gifFrames[ms.gifIndex] || ms.gifFrames[0];
        liveEl = frame.canvas;
      }

      if (!liveEl) return;
      const grid = this.processor.processGrid(
        this.config.density,
        metrics.cellWidth,
        metrics.cellHeight,
        liveEl,
        mirror
      );
      if (grid) {
        this.gridData = grid;
        this.animation.prepareGrid(grid.cols, grid.rows);
        this.updateStatusBar();
      }
    }

    resetViewport() {
      this.viewport.zoom = 1;
      this.viewport.panX = 0;
      this.viewport.panY = 0;
    }

    updateStatusBar() {
      if (this.statusSourceEl) {
        this.statusSourceEl.textContent = this.activeSourceLabel;
      }
      if (this.statusGridEl && this.gridData) {
        this.statusGridEl.textContent = `${this.gridData.cols}×${this.gridData.rows}`;
      }
    }

    truncateName(name, maxLen = 24) {
      if (name.length <= maxLen) return name;
      return name.slice(0, maxLen - 1) + '…';
    }

    showToast(message, type = 'info', duration = 4000) {
      if (!this.toastContainer) return;
      const toast = document.createElement('div');
      toast.className = `toast toast-${type}`;

      const text = document.createElement('span');
      text.textContent = message;

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'toast-close';
      close.setAttribute('aria-label', 'Dismiss message');
      close.textContent = '×';
      close.addEventListener('click', () => toast.remove());

      toast.append(text, close);
      this.toastContainer.appendChild(toast);

      if (duration > 0) {
        setTimeout(() => {
          if (toast.isConnected) toast.remove();
        }, duration);
      }
    }

    pokeUI() {
      this.shell.classList.remove('ui-idle');
      if (this.idleTimer) clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (this.controls && this.controls.hasOpenOverlay()) {
          this.pokeUI();
          return;
        }
        this.shell.classList.add('ui-idle');
      }, 2800);
    }

    bindEvents() {
      const btnUpload = document.getElementById('btn-upload');
      const btnReplay = document.getElementById('btn-replay');

      if (btnUpload) {
        btnUpload.addEventListener('click', () => {
          this.pokeUI();
          this.fileInput.click();
        });
      }

      if (btnReplay) {
        btnReplay.addEventListener('click', () => {
          this.pokeUI();
          if (this.config.animationEnabled) {
            this.animation.replayReveal(performance.now());
          }
        });
      }

      this.fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this.loadUploadedFile(file);
        e.target.value = '';
      });

      if (this.videoInput) {
        this.videoInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (file) this.loadVideoFile(file);
          e.target.value = '';
        });
      }

      if (this.gifInput) {
        this.gifInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (file) this.loadGifFile(file);
          e.target.value = '';
        });
      }

      // Global Drag-and-Drop
      window.addEventListener('dragenter', (e) => {
        if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        this.dragDepth++;
        this.dropOverlay.hidden = false;
      });

      window.addEventListener('dragover', (e) => {
        if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });

      window.addEventListener('dragleave', () => {
        this.dragDepth = Math.max(0, this.dragDepth - 1);
        if (this.dragDepth === 0) {
          this.dropOverlay.hidden = true;
        }
      });

      window.addEventListener('drop', (e) => {
        e.preventDefault();
        this.dragDepth = 0;
        this.dropOverlay.hidden = true;
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) this.loadUploadedFile(file);
      });

      // Activity detection for auto-hiding toolbar
      ['mousemove', 'pointerdown', 'touchstart', 'keydown'].forEach((evt) => {
        window.addEventListener(evt, () => this.pokeUI(), { passive: true });
      });

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        if (e.code === 'Space') {
          e.preventDefault();
          if (this.config.animationEnabled) {
            this.animation.replayReveal(performance.now());
          }
        } else if (e.key === 'c' || e.key === 'C') {
          this.controls.cycleColourMode();
        } else if (e.key === 's' || e.key === 'S') {
          this.controls.toggleSettingsDrawer();
        } else if (e.key === 'f' || e.key === 'F') {
          this.controls.toggleFullscreen();
        } else if (e.key === '1') {
          this.controls.setMode('create');
        } else if (e.key === '2') {
          this.controls.setMode('experience');
        } else if (e.key === '3' || e.key === 'e' || e.key === 'E') {
          this.controls.toggleExportModal();
        } else if (e.key === 'r' || e.key === 'R') {
          this.resetViewport();
          this.showToast('View reset', 'info', 1500);
        } else if (e.key === 'Escape') {
          this.controls.toggleColourPopover(false);
          this.controls.toggleSettingsDrawer(false);
          this.controls.toggleExportModal(false);
        }
      });

      window.addEventListener('resize', () => {
        this.renderer.resize();
      });

      window.addEventListener('beforeunload', () => {
        this.stopActiveMedia();
        this.processor.dispose();
      });
    }

    syncPlaybackControls(nowMs) {
      if (nowMs - this.mediaState.lastUiClockSyncMs < 140) return;
      this.mediaState.lastUiClockSyncMs = nowMs;

      if (!this.controls || !this.controls.panelPlayback || this.controls.panelPlayback.hidden) return;
      const ms = this.mediaState;

      if (this.config.sourceType === 'video' && ms.videoEl && Number.isFinite(ms.videoEl.duration)) {
        const dur = ms.videoEl.duration || 1;
        const cur = ms.videoEl.currentTime || 0;
        if (this.controls.ctrlMediaSeek) {
          this.controls.ctrlMediaSeek.value = ((cur / dur) * 100).toFixed(1);
        }
        if (this.controls.valMediaTime) {
          this.controls.valMediaTime.textContent = `${formatDuration(cur)} / ${formatDuration(dur)}`;
        }
      } else if (this.config.sourceType === 'gif' && ms.gifFrames.length) {
        if (this.controls.ctrlMediaSeek) {
          this.controls.ctrlMediaSeek.value = ((ms.gifIndex / Math.max(1, ms.gifFrames.length - 1)) * 100).toFixed(1);
        }
        if (this.controls.valMediaTime) {
          this.controls.valMediaTime.textContent = `Frame ${ms.gifIndex + 1} / ${ms.gifFrames.length}`;
        }
      }
    }

    startLoop() {
      const tick = (nowMs) => {
        const ms = this.mediaState;
        const dtMs = Math.min(100, Math.max(0, nowMs - ms.lastFrameMs));
        ms.lastFrameMs = nowMs;

        if (this.config.sourceType === 'webcam' && ms.videoEl && ms.videoEl.readyState >= 2) {
          this.reprocessLiveFrame();
        } else if (this.config.sourceType === 'video' && ms.videoEl && ms.videoEl.readyState >= 2) {
          if (!ms.videoEl.paused || ms.dirtyFrame) {
            ms.dirtyFrame = false;
            this.reprocessLiveFrame();
          }
          this.syncPlaybackControls(nowMs);
        } else if (this.config.sourceType === 'gif' && ms.gifFrames.length) {
          if (ms.mediaPlaying) {
            ms.gifAccumulatorMs += dtMs * ms.mediaRate;
            const currentDelay = ms.gifFrames[ms.gifIndex].delayMs || 100;
            if (ms.gifAccumulatorMs >= currentDelay) {
              ms.gifAccumulatorMs %= currentDelay;
              ms.gifIndex = (ms.gifIndex + 1) % ms.gifFrames.length;
              ms.dirtyFrame = true;
            }
          }
          if (ms.dirtyFrame) {
            ms.dirtyFrame = false;
            this.reprocessLiveFrame();
          }
          this.syncPlaybackControls(nowMs);
        }

        this.animation.update(nowMs, this.config);
        this.interactions.updateFrame(this.gridData);

        if (this.gridData) {
          const toneLUT = this.processor.buildToneLUT(
            this.config.brightness,
            this.config.contrast,
            this.config.invert
          );
          this.renderer.render(
            this.gridData,
            this.animation,
            this.viewport,
            this.config,
            toneLUT
          );
        }

        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    LivingASCII.instance = new LivingAsciiApp();
  });
})(window);
