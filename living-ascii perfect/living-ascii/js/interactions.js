/**
 * LIVING ASCII — Mouse & Touch Interaction Controller
 * Implements cursor proximity illumination + subtle repulsion displacement,
 * cursor-centered wheel zoom, click-and-drag panning, double-click reset,
 * and mobile pinch-to-zoom + touch panning.
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  const MIN_ZOOM = 0.35;
  const MAX_ZOOM = 5.5;

  class InteractionManager {
    constructor(canvas, app) {
      this.canvas = canvas;
      this.app = app;

      this.activePointers = new Map();
      this.isDragging = false;
      this.lastPanClient = { x: 0, y: 0 };
      this.lastPinchDist = 0;
      this.lastPinchMid = { x: 0, y: 0 };

      // Smoothed pointer state in canvas CSS pixels
      this.pointerPx = { x: 0, y: 0, targetActive: false, strength: 0 };
      this.bindEvents();
    }

    bindEvents() {
      const c = this.canvas;

      c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
      c.addEventListener('pointerdown', (e) => this.onPointerDown(e));
      c.addEventListener('pointermove', (e) => this.onPointerMove(e));
      c.addEventListener('pointerup', (e) => this.onPointerUp(e));
      c.addEventListener('pointercancel', (e) => this.onPointerUp(e));
      c.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse' && !this.isDragging) {
          this.pointerPx.targetActive = false;
        }
      });
      c.addEventListener('dblclick', () => {
        this.app.resetViewport();
        this.app.showToast('View reset to fit screen', 'info', 1600);
      });
    }

    onWheel(e) {
      e.preventDefault();
      this.app.pokeUI();

      const rect = this.canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;

      const sensitivity = Math.max(0.25, Math.min(2.5, Number(this.app.config.zoomSensitivity) || 1));
      const factor = Math.exp(-e.deltaY * 0.0011 * sensitivity);
      this.zoomAroundPoint(cx, cy, factor);
    }

    zoomAroundPoint(canvasX, canvasY, factor) {
      const vp = this.app.viewport;
      const oldZoom = vp.zoom;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZoom * factor));
      if (Math.abs(nextZoom - oldZoom) < 1e-5) return;

      const ratio = nextZoom / oldZoom;
      const centerX = this.app.renderer.viewportWidth * 0.5;
      const centerY = this.app.renderer.viewportHeight * 0.5;

      // Preserve visual point under cursor/pinch center
      vp.panX = (canvasX - centerX) * (1 - ratio) + vp.panX * ratio;
      vp.panY = (canvasY - centerY) * (1 - ratio) + vp.panY * ratio;
      vp.zoom = nextZoom;
    }

    onPointerDown(e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this.app.pokeUI();

      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {
        // Ignore if pointer capture unsupported
      }

      const rect = this.canvas.getBoundingClientRect();
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.activePointers.set(e.pointerId, pt);

      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.lastPanClient = pt;
        this.canvas.classList.add('is-grabbing');
      } else if (this.activePointers.size === 2) {
        this.isDragging = false;
        this.canvas.classList.remove('is-grabbing');
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchMid = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5
        };
      }
    }

    onPointerMove(e) {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (e.pointerType === 'mouse') {
        this.pointerPx.x = x;
        this.pointerPx.y = y;
        this.pointerPx.targetActive = true;
      }

      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x, y });

      if (this.activePointers.size === 1 && this.isDragging) {
        const dx = x - this.lastPanClient.x;
        const dy = y - this.lastPanClient.y;
        this.app.viewport.panX += dx;
        this.app.viewport.panY += dy;
        this.lastPanClient = { x, y };
      } else if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5
        };

        this.app.viewport.panX += mid.x - this.lastPinchMid.x;
        this.app.viewport.panY += mid.y - this.lastPinchMid.y;

        if (this.lastPinchDist > 4 && dist > 4) {
          this.zoomAroundPoint(mid.x, mid.y, dist / this.lastPinchDist);
        }

        this.lastPinchDist = dist;
        this.lastPinchMid = mid;
      }
    }

    onPointerUp(e) {
      this.activePointers.delete(e.pointerId);
      try {
        if (this.canvas.hasPointerCapture(e.pointerId)) {
          this.canvas.releasePointerCapture(e.pointerId);
        }
      } catch (_) {}

      if (this.activePointers.size === 1) {
        const remaining = Array.from(this.activePointers.values())[0];
        this.isDragging = true;
        this.lastPanClient = { x: remaining.x, y: remaining.y };
        this.canvas.classList.add('is-grabbing');
      } else if (this.activePointers.size === 0) {
        this.isDragging = false;
        this.canvas.classList.remove('is-grabbing');
      }
    }

    /**
     * Smoothly map active canvas pointer into ASCII grid coordinates each frame.
     */
    updateFrame(gridData) {
      const vp = this.app.viewport;
      const target = this.pointerPx.targetActive && !this.isDragging && this.app.config.mouseInteractionEnabled ? 1 : 0;
      this.pointerPx.strength += (target - this.pointerPx.strength) * 0.18;

      if (!gridData || this.pointerPx.strength < 0.015) {
        vp.pointerGrid.active = false;
        vp.pointerGrid.strength = 0;
        return;
      }

      const renderer = this.app.renderer;
      const metrics = renderer.measureCellMetrics({
        fontPresets: LivingASCII.Data.FONT_PRESETS,
        fontId: this.app.config.fontId,
        fontSize: this.app.config.fontSize,
        charSpacing: this.app.config.charSpacing,
        lineHeightRatio: this.app.config.lineHeightRatio
      });

      const tf = renderer.computeFitTransform(
        gridData.cols,
        gridData.rows,
        metrics.cellWidth,
        metrics.cellHeight,
        vp
      );

      const gridX = (this.pointerPx.x - tf.originX) / (metrics.cellWidth * tf.scale);
      const gridY = (this.pointerPx.y - tf.originY) / (metrics.cellHeight * tf.scale);

      vp.pointerGrid.active = true;
      vp.pointerGrid.col = gridX;
      vp.pointerGrid.row = gridY;
      vp.pointerGrid.strength = this.pointerPx.strength;
    }
  }

  LivingASCII.InteractionManager = InteractionManager;
})(window);
