/**
 * LIVING ASCII — UI Controls, Colour Popover & Settings Drawer Manager
 * Stage 2: Colour mode popover & live palette switching.
 * Stage 3: Collapsible settings drawer, built-in portraits, character presets, fullscreen, reset.
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  class ControlsManager {
    constructor(app) {
      this.app = app;

      // Toolbar & Popovers
      this.btnColour = document.getElementById('btn-colour');
      this.btnSettings = document.getElementById('btn-settings');
      this.btnCreate = document.getElementById('btn-create');
      this.btnExperience = document.getElementById('btn-experience');
      this.btnExport = document.getElementById('btn-export');
      this.btnFullscreen = document.getElementById('btn-fullscreen');
      this.colourPopover = document.getElementById('colour-popover');
      this.popoverColourList = document.getElementById('popover-colour-list');
      this.toolbarColourDot = document.getElementById('toolbar-colour-dot');

      // Export Modal
      this.exportModal = document.getElementById('export-modal');
      this.btnCloseExport = document.getElementById('btn-close-export');
      this.expPngHd = document.getElementById('exp-png-hd');
      this.expPng4k = document.getElementById('exp-png-4k');
      this.expScreenshot = document.getElementById('exp-screenshot');
      this.expTxt = document.getElementById('exp-txt');
      this.expCopyTxt = document.getElementById('exp-copy-txt');
      this.expGifStyle = document.getElementById('exp-gif-style');
      this.expGifBtn = document.getElementById('exp-gif-btn');
      this.gifProgressWrap = document.getElementById('gif-progress-wrap');
      this.gifProgressFill = document.getElementById('gif-progress-fill');
      this.gifProgressText = document.getElementById('gif-progress-text');
      this.expGifCancel = document.getElementById('exp-gif-cancel');

      // Experience / Media Controls
      this.btnSourcePortrait = document.getElementById('btn-source-portrait');
      this.btnSourceWebcam = document.getElementById('btn-source-webcam');
      this.btnSourceVideo = document.getElementById('btn-source-video');
      this.btnSourceGif = document.getElementById('btn-source-gif');
      this.panelWebcam = document.getElementById('panel-webcam');
      this.panelPlayback = document.getElementById('panel-playback');
      this.btnWebcamToggle = document.getElementById('btn-webcam-toggle');
      this.btnWebcamMirror = document.getElementById('btn-webcam-mirror');
      this.btnMediaPlay = document.getElementById('btn-media-play');
      this.ctrlMediaSeek = document.getElementById('ctrl-media-seek');
      this.valMediaTime = document.getElementById('val-media-time');
      this.ctrlMediaRate = document.getElementById('ctrl-media-rate');
      this.valMediaRate = document.getElementById('val-media-rate');

      // Settings Drawer
      this.settingsDrawer = document.getElementById('settings-drawer');
      this.btnCloseSettings = document.getElementById('btn-close-settings');
      this.drawerModeLabel = document.getElementById('drawer-mode-label');
      this.statusModeEl = document.getElementById('status-mode');
      this.portraitGallery = document.getElementById('portrait-gallery');
      this.drawerUploadBtn = document.getElementById('drawer-upload-btn');
      this.drawerResetViewBtn = document.getElementById('drawer-reset-view-btn');
      this.btnResetDefaults = document.getElementById('btn-reset-defaults');

      // Controls
      this.el = {
        fontSize: document.getElementById('ctrl-font-size'),
        charSpacing: document.getElementById('ctrl-char-spacing'),
        density: document.getElementById('ctrl-density'),
        brightness: document.getElementById('ctrl-brightness'),
        contrast: document.getElementById('ctrl-contrast'),
        invert: document.getElementById('ctrl-invert'),
        animEnabled: document.getElementById('ctrl-anim-enabled'),
        revealDuration: document.getElementById('ctrl-reveal-duration'),
        animSpeed: document.getElementById('ctrl-anim-speed'),
        shimmer: document.getElementById('ctrl-shimmer'),
        breathing: document.getElementById('ctrl-breathing'),
        charset: document.getElementById('ctrl-charset'),
        customCharsetRow: document.getElementById('custom-charset-row'),
        customChars: document.getElementById('ctrl-custom-chars'),
        colourMode: document.getElementById('ctrl-colour-mode'),
        customColourRow: document.getElementById('custom-colour-row'),
        customColour: document.getElementById('ctrl-custom-colour'),
        bgSwatches: document.getElementById('bg-swatches'),
        bgColour: document.getElementById('ctrl-bg-colour'),
        font: document.getElementById('ctrl-font'),
        mouseToggle: document.getElementById('ctrl-mouse-toggle'),
        cursorIntensity: document.getElementById('ctrl-cursor-intensity'),
        zoomSensitivity: document.getElementById('ctrl-zoom-sensitivity')
      };

      this.val = {
        fontSize: document.getElementById('val-font-size'),
        charSpacing: document.getElementById('val-char-spacing'),
        density: document.getElementById('val-density'),
        brightness: document.getElementById('val-brightness'),
        contrast: document.getElementById('val-contrast'),
        revealDuration: document.getElementById('val-reveal-duration'),
        animSpeed: document.getElementById('val-anim-speed'),
        shimmer: document.getElementById('val-shimmer'),
        breathing: document.getElementById('val-breathing'),
        cursorIntensity: document.getElementById('val-cursor-intensity'),
        zoomSensitivity: document.getElementById('val-zoom-sensitivity')
      };

      this.buildColourOptions();
      this.buildPortraitGallery();
      this.buildSelectOptions();
      this.buildBgSwatches();
      this.bindEvents();
      this.syncUI();
    }

    buildColourOptions() {
      if (!this.popoverColourList) return;
      const { COLOUR_MODES } = LivingASCII.Data;
      this.popoverColourList.innerHTML = '';

      Object.values(COLOUR_MODES).forEach((mode) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'colour-option';
        row.dataset.colourId = mode.id;

        const left = document.createElement('span');
        left.className = 'colour-option-left';

        const swatch = document.createElement('span');
        swatch.className = 'colour-swatch';
        swatch.style.background = mode.id === 'custom' ? this.app.config.customColour : mode.swatch;

        const label = document.createElement('span');
        label.textContent = mode.name;

        left.append(swatch, label);
        row.appendChild(left);

        if (mode.id === 'custom') {
          const picker = document.createElement('input');
          picker.type = 'color';
          picker.className = 'colour-picker-inline';
          picker.value = this.app.config.customColour;
          picker.setAttribute('aria-label', 'Pick custom ASCII colour');
          picker.addEventListener('click', (e) => e.stopPropagation());
          picker.addEventListener('input', (e) => {
            this.app.config.customColour = e.target.value;
            this.setColourMode('custom');
          });
          row.appendChild(picker);
        }

        row.addEventListener('click', () => {
          this.setColourMode(mode.id);
        });

        this.popoverColourList.appendChild(row);
      });
    }

    buildPortraitGallery() {
      if (!this.portraitGallery) return;
      const portraits = LivingASCII.BuiltInPortraits || [];
      this.portraitGallery.innerHTML = '';

      portraits.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'portrait-card';
        btn.dataset.portraitId = p.id;
        btn.setAttribute('role', 'listitem');

        const img = document.createElement('img');
        img.className = 'portrait-thumb';
        img.src = p.dataUri || p.file;
        img.alt = p.name;
        img.loading = 'lazy';

        const text = document.createElement('span');
        text.className = 'portrait-card-text';

        const name = document.createElement('span');
        name.className = 'portrait-card-name';
        name.textContent = p.name;

        const sub = document.createElement('span');
        sub.className = 'portrait-card-sub';
        sub.textContent = p.subtitle;

        text.append(name, sub);
        btn.append(img, text);

        btn.addEventListener('click', () => {
          this.app.loadBuiltInPortrait(p.id, true);
        });

        this.portraitGallery.appendChild(btn);
      });
    }

    buildSelectOptions() {
      const { CHARACTER_SETS, COLOUR_MODES, FONT_PRESETS } = LivingASCII.Data;

      if (this.el.charset) {
        this.el.charset.innerHTML = '';
        Object.values(CHARACTER_SETS).forEach((preset) => {
          const opt = document.createElement('option');
          opt.value = preset.id;
          opt.textContent = preset.name;
          this.el.charset.appendChild(opt);
        });
      }

      if (this.el.colourMode) {
        this.el.colourMode.innerHTML = '';
        Object.values(COLOUR_MODES).forEach((mode) => {
          const opt = document.createElement('option');
          opt.value = mode.id;
          opt.textContent = mode.name;
          this.el.colourMode.appendChild(opt);
        });
      }

      if (this.el.font) {
        this.el.font.innerHTML = '';
        FONT_PRESETS.forEach((font) => {
          const opt = document.createElement('option');
          opt.value = font.id;
          opt.textContent = font.name;
          this.el.font.appendChild(opt);
        });
      }
    }

    buildBgSwatches() {
      if (!this.el.bgSwatches) return;
      const { BACKGROUND_PRESETS } = LivingASCII.Data;
      this.el.bgSwatches.innerHTML = '';

      BACKGROUND_PRESETS.forEach((bg) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bg-swatch-btn';
        btn.dataset.bgValue = bg.value;
        btn.title = bg.name;
        btn.setAttribute('aria-label', `${bg.name} background`);
        btn.style.background = bg.value;
        btn.addEventListener('click', () => {
          this.setBackgroundColour(bg.value);
        });
        this.el.bgSwatches.appendChild(btn);
      });
    }

    setColourMode(colourModeId) {
      const { COLOUR_MODES } = LivingASCII.Data;
      if (!COLOUR_MODES[colourModeId]) return;
      this.app.config.colourModeId = colourModeId;
      this.syncUI();
      this.app.pokeUI();
    }

    setBackgroundColour(hex) {
      this.app.config.backgroundColour = hex;
      document.documentElement.style.setProperty('--bg-void', hex);
      document.body.style.backgroundColor = hex;
      this.syncUI();
      this.app.pokeUI();
    }

    cycleColourMode() {
      const keys = Object.keys(LivingASCII.Data.COLOUR_MODES);
      const currentIdx = keys.indexOf(this.app.config.colourModeId);
      const nextId = keys[(currentIdx + 1) % keys.length];
      this.setColourMode(nextId);
      this.app.showToast(`Colour: ${LivingASCII.Data.COLOUR_MODES[nextId].name}`, 'info', 1600);
    }

    setMode(mode) {
      this.app.config.mode = mode;
      if (mode === 'create') {
        this.toggleExportModal(false);
        this.toggleSettingsDrawer(true);
        const portraitsGroup = document.getElementById('group-portraits');
        if (portraitsGroup) portraitsGroup.open = true;
      } else if (mode === 'experience') {
        this.toggleExportModal(false);
        this.toggleSettingsDrawer(true);
        const expGroup = document.getElementById('group-experience');
        if (expGroup) expGroup.open = true;
      } else if (mode === 'export') {
        this.toggleExportModal(true);
      }
      this.syncUI();
      this.app.pokeUI();
    }

    toggleExportModal(forceState) {
      if (!this.exportModal) return;
      const open = forceState !== undefined ? forceState : this.exportModal.hidden;
      if (open) {
        this.toggleColourPopover(false);
      }
      this.exportModal.hidden = !open;
      if (this.btnExport) {
        this.btnExport.classList.toggle('is-active', open);
      }
      this.app.pokeUI();
    }

    toggleColourPopover(forceState) {
      if (!this.colourPopover || !this.btnColour) return;
      const open = forceState !== undefined ? forceState : this.colourPopover.hidden;
      if (open && this.settingsDrawer && !this.settingsDrawer.hidden && global.innerWidth < 768) {
        this.toggleSettingsDrawer(false);
      }
      this.colourPopover.hidden = !open;
      this.btnColour.classList.toggle('is-active', open);
      this.btnColour.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    toggleSettingsDrawer(forceState) {
      if (!this.settingsDrawer || !this.btnSettings) return;
      const open = forceState !== undefined ? forceState : this.settingsDrawer.hidden;
      if (open) {
        this.toggleColourPopover(false);
      }
      this.settingsDrawer.hidden = !open;
      this.btnSettings.classList.toggle('is-active', open);
      this.btnSettings.setAttribute('aria-expanded', open ? 'true' : 'false');
      this.app.pokeUI();
    }

    async toggleFullscreen() {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch (err) {
        this.app.showToast('Fullscreen is restricted in this browser view.', 'info', 2500);
      }
    }

    hasOpenOverlay() {
      const colourOpen = Boolean(this.colourPopover && !this.colourPopover.hidden);
      const drawerOpen = Boolean(this.settingsDrawer && !this.settingsDrawer.hidden);
      const exportOpen = Boolean(this.exportModal && !this.exportModal.hidden);
      return colourOpen || drawerOpen || exportOpen;
    }

    syncUI() {
      const cfg = this.app.config;
      const { COLOUR_MODES } = LivingASCII.Data;
      const activeMode = COLOUR_MODES[cfg.colourModeId] || COLOUR_MODES.white;

      if (this.toolbarColourDot) {
        this.toolbarColourDot.style.background =
          activeMode.id === 'custom' ? cfg.customColour : activeMode.swatch;
      }

      if (this.statusModeEl) {
        this.statusModeEl.textContent = cfg.mode.toUpperCase();
      }
      if (this.drawerModeLabel) {
        this.drawerModeLabel.textContent =
          cfg.mode === 'create' ? 'Create Studio' : cfg.mode === 'export' ? 'Export Suite' : 'Experience';
      }
      if (this.btnCreate) {
        this.btnCreate.classList.toggle('is-active', cfg.mode === 'create');
      }
      if (this.btnExperience) {
        this.btnExperience.classList.toggle('is-active', cfg.mode === 'experience');
      }

      // Sync Experience media chips & subpanels
      const src = cfg.sourceType;
      if (this.btnSourcePortrait) {
        this.btnSourcePortrait.classList.toggle('is-active', src === 'portrait' || src === 'image');
      }
      if (this.btnSourceWebcam) this.btnSourceWebcam.classList.toggle('is-active', src === 'webcam');
      if (this.btnSourceVideo) this.btnSourceVideo.classList.toggle('is-active', src === 'video');
      if (this.btnSourceGif) this.btnSourceGif.classList.toggle('is-active', src === 'gif');

      if (this.panelWebcam) {
        this.panelWebcam.hidden = src !== 'webcam';
      }
      if (this.panelPlayback) {
        this.panelPlayback.hidden = src !== 'video' && src !== 'gif';
      }

      if (this.app.mediaState) {
        const ms = this.app.mediaState;
        if (this.btnWebcamToggle) {
          this.btnWebcamToggle.textContent = ms.stream ? 'Stop Camera' : 'Start Camera';
        }
        if (this.btnWebcamMirror) {
          this.btnWebcamMirror.textContent = ms.mirrorWebcam ? 'Mirror: On' : 'Mirror: Off';
        }
        if (this.btnMediaPlay) {
          this.btnMediaPlay.textContent = ms.mediaPlaying ? 'Pause' : 'Play';
        }
        if (this.ctrlMediaRate) {
          this.ctrlMediaRate.value = ms.mediaRate;
        }
        if (this.valMediaRate) {
          this.valMediaRate.textContent = `${Number(ms.mediaRate).toFixed(2).replace(/\.00$/, '.0')}×`;
        }
      }

      if (this.popoverColourList) {
        this.popoverColourList.querySelectorAll('.colour-option').forEach((btn) => {
          const isMatch = btn.dataset.colourId === activeMode.id;
          btn.classList.toggle('is-active', isMatch);
          if (btn.dataset.colourId === 'custom') {
            const swatch = btn.querySelector('.colour-swatch');
            const picker = btn.querySelector('.colour-picker-inline');
            if (swatch) swatch.style.background = cfg.customColour;
            if (picker && picker.value !== cfg.customColour) {
              picker.value = cfg.customColour;
            }
          }
        });
      }

      if (this.portraitGallery) {
        this.portraitGallery.querySelectorAll('.portrait-card').forEach((card) => {
          const active = cfg.sourceType === 'portrait' && card.dataset.portraitId === cfg.portraitId;
          card.classList.toggle('is-active', active);
        });
      }

      // Sync numeric controls & labels
      const setRange = (input, valEl, value, formatted) => {
        if (input && Number(input.value) !== Number(value)) input.value = value;
        if (valEl) valEl.textContent = formatted;
      };

      setRange(this.el.fontSize, this.val.fontSize, cfg.fontSize, `${cfg.fontSize}px`);
      setRange(this.el.charSpacing, this.val.charSpacing, cfg.charSpacing, `${cfg.charSpacing}px`);
      setRange(this.el.density, this.val.density, cfg.density, `${cfg.density} cols`);
      setRange(
        this.el.brightness,
        this.val.brightness,
        cfg.brightness,
        cfg.brightness > 0 ? `+${cfg.brightness}` : `${cfg.brightness}`
      );
      setRange(
        this.el.contrast,
        this.val.contrast,
        cfg.contrast,
        cfg.contrast > 0 ? `+${cfg.contrast}` : `${cfg.contrast}`
      );
      setRange(this.el.revealDuration, this.val.revealDuration, cfg.revealDuration, `${Number(cfg.revealDuration).toFixed(1)}s`);
      setRange(this.el.animSpeed, this.val.animSpeed, cfg.animationSpeed, `${Number(cfg.animationSpeed).toFixed(1)}×`);
      setRange(this.el.shimmer, this.val.shimmer, cfg.shimmerIntensity, `${Math.round(cfg.shimmerIntensity * 100)}%`);
      setRange(this.el.breathing, this.val.breathing, cfg.breathingIntensity, `${Math.round(cfg.breathingIntensity * 100)}%`);
      setRange(this.el.cursorIntensity, this.val.cursorIntensity, cfg.cursorIntensity, `${Math.round(cfg.cursorIntensity * 100)}%`);
      setRange(this.el.zoomSensitivity, this.val.zoomSensitivity, cfg.zoomSensitivity, `${Number(cfg.zoomSensitivity).toFixed(1)}×`);

      if (this.el.invert) this.el.invert.checked = Boolean(cfg.invert);
      if (this.el.animEnabled) this.el.animEnabled.checked = Boolean(cfg.animationEnabled);
      if (this.el.mouseToggle) this.el.mouseToggle.checked = Boolean(cfg.mouseInteractionEnabled);

      if (this.el.charset) this.el.charset.value = cfg.characterSetId;
      if (this.el.customCharsetRow) this.el.customCharsetRow.hidden = cfg.characterSetId !== 'custom';
      if (this.el.customChars && this.el.customChars.value !== cfg.customCharacters) {
        this.el.customChars.value = cfg.customCharacters;
      }

      if (this.el.colourMode) this.el.colourMode.value = cfg.colourModeId;
      if (this.el.customColourRow) this.el.customColourRow.hidden = cfg.colourModeId !== 'custom';
      if (this.el.customColour) this.el.customColour.value = cfg.customColour;
      if (this.el.bgColour) this.el.bgColour.value = cfg.backgroundColour;
      if (this.el.font) this.el.font.value = cfg.fontId;

      if (this.el.bgSwatches) {
        this.el.bgSwatches.querySelectorAll('.bg-swatch-btn').forEach((btn) => {
          btn.classList.toggle('is-active', btn.dataset.bgValue.toLowerCase() === cfg.backgroundColour.toLowerCase());
        });
      }
    }

    bindEvents() {
      if (this.btnColour) {
        this.btnColour.addEventListener('click', (e) => {
          e.stopPropagation();
          this.app.pokeUI();
          this.toggleColourPopover();
        });
      }

      if (this.btnSettings) {
        this.btnSettings.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleSettingsDrawer();
        });
      }

      if (this.btnCreate) {
        this.btnCreate.addEventListener('click', (e) => {
          e.stopPropagation();
          this.setMode('create');
        });
      }

      if (this.btnExperience) {
        this.btnExperience.addEventListener('click', (e) => {
          e.stopPropagation();
          this.setMode('experience');
        });
      }

      if (this.btnExport) {
        this.btnExport.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleExportModal();
        });
      }

      if (this.btnCloseExport) {
        this.btnCloseExport.addEventListener('click', () => {
          this.toggleExportModal(false);
        });
      }

      if (this.exportModal) {
        this.exportModal.addEventListener('click', (e) => {
          if (e.target === this.exportModal) {
            this.toggleExportModal(false);
          }
        });
      }

      const runExport = async (fn, successMsg) => {
        try {
          await fn();
          this.app.showToast(successMsg, 'success', 2400);
        } catch (err) {
          this.app.showToast(err.message || 'Export failed.', 'error', 4200);
        }
      };

      if (this.expPngHd) {
        this.expPngHd.addEventListener('click', () =>
          runExport(() => this.app.exporter.exportPng(1920), 'Exported HD PNG artwork')
        );
      }
      if (this.expPng4k) {
        this.expPng4k.addEventListener('click', () =>
          runExport(() => this.app.exporter.exportPng(3840), 'Exported High-Res 4K PNG artwork')
        );
      }
      if (this.expScreenshot) {
        this.expScreenshot.addEventListener('click', () =>
          runExport(() => this.app.exporter.exportScreenshot(), 'Viewport screenshot saved')
        );
      }
      if (this.expTxt) {
        this.expTxt.addEventListener('click', () =>
          runExport(() => this.app.exporter.exportTxt(), 'Exported ASCII .txt file')
        );
      }
      if (this.expCopyTxt) {
        this.expCopyTxt.addEventListener('click', () =>
          runExport(async () => {
            const text = this.app.exporter.getPlainText();
            if (!navigator.clipboard || !navigator.clipboard.writeText) {
              throw new Error('Clipboard write unavailable in this context. Use Plain Text (.txt) download.');
            }
            await navigator.clipboard.writeText(text);
          }, 'Copied ASCII text to clipboard')
        );
      }

      if (this.expGifBtn) {
        this.expGifBtn.addEventListener('click', async () => {
          if (this.app.exporter.isExportingGif) return;
          const style = this.expGifStyle ? this.expGifStyle.value : 'living';
          this.expGifBtn.disabled = true;
          if (this.gifProgressWrap) this.gifProgressWrap.hidden = false;
          if (this.gifProgressFill) this.gifProgressFill.style.width = '4%';
          if (this.gifProgressText) this.gifProgressText.textContent = 'Starting encoder…';

          try {
            await this.app.exporter.exportAnimatedGif({
              style,
              onProgress: (cur, total) => {
                const pct = Math.round((cur / total) * 100);
                if (this.gifProgressFill) this.gifProgressFill.style.width = `${pct}%`;
                if (this.gifProgressText) this.gifProgressText.textContent = `Encoding frame ${cur} / ${total}`;
              }
            });
            this.app.showToast('Animated GIF exported', 'success', 2800);
          } catch (err) {
            this.app.showToast(err.message || 'GIF export failed.', 'error', 4000);
          } finally {
            this.expGifBtn.disabled = false;
            if (this.gifProgressWrap) this.gifProgressWrap.hidden = true;
          }
        });
      }

      if (this.expGifCancel) {
        this.expGifCancel.addEventListener('click', () => {
          this.app.exporter.cancelGifExport();
        });
      }

      if (this.btnSourcePortrait) {
        this.btnSourcePortrait.addEventListener('click', () => {
          this.app.loadBuiltInPortrait(this.app.config.portraitId, true);
        });
      }

      if (this.btnSourceWebcam) {
        this.btnSourceWebcam.addEventListener('click', () => {
          if (this.app.config.sourceType === 'webcam' && this.app.mediaState.stream) {
            this.app.stopActiveMedia();
            this.app.loadBuiltInPortrait(this.app.config.portraitId, true);
          } else {
            this.app.startWebcam();
          }
        });
      }

      if (this.btnSourceVideo) {
        this.btnSourceVideo.addEventListener('click', () => {
          this.app.videoInput.click();
        });
      }

      if (this.btnSourceGif) {
        this.btnSourceGif.addEventListener('click', () => {
          this.app.gifInput.click();
        });
      }

      if (this.btnWebcamToggle) {
        this.btnWebcamToggle.addEventListener('click', () => {
          if (this.app.mediaState.stream) {
            this.app.stopActiveMedia();
            this.app.loadBuiltInPortrait(this.app.config.portraitId, true);
          } else {
            this.app.startWebcam();
          }
        });
      }

      if (this.btnWebcamMirror) {
        this.btnWebcamMirror.addEventListener('click', () => {
          this.app.mediaState.mirrorWebcam = !this.app.mediaState.mirrorWebcam;
          this.syncUI();
        });
      }

      if (this.btnMediaPlay) {
        this.btnMediaPlay.addEventListener('click', () => {
          this.app.toggleMediaPlayback();
        });
      }

      if (this.ctrlMediaSeek) {
        this.ctrlMediaSeek.addEventListener('input', (e) => {
          this.app.seekMedia(Number(e.target.value));
        });
      }

      if (this.ctrlMediaRate) {
        this.ctrlMediaRate.addEventListener('input', (e) => {
          this.app.setMediaRate(Number(e.target.value));
        });
      }

      if (this.btnCloseSettings) {
        this.btnCloseSettings.addEventListener('click', () => {
          this.toggleSettingsDrawer(false);
        });
      }

      if (this.btnFullscreen) {
        this.btnFullscreen.addEventListener('click', () => {
          this.toggleFullscreen();
        });
      }

      document.addEventListener('fullscreenchange', () => {
        if (this.btnFullscreen) {
          const active = Boolean(document.fullscreenElement);
          this.btnFullscreen.classList.toggle('is-active', active);
          this.btnFullscreen.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
      });

      if (this.drawerUploadBtn) {
        this.drawerUploadBtn.addEventListener('click', () => {
          this.app.fileInput.click();
        });
      }

      if (this.drawerResetViewBtn) {
        this.drawerResetViewBtn.addEventListener('click', () => {
          this.app.resetViewport();
          this.app.showToast('View reset to fit screen', 'info', 1500);
        });
      }

      if (this.btnResetDefaults) {
        this.btnResetDefaults.addEventListener('click', () => {
          this.app.resetToDefaultSettings();
        });
      }

      // Close Colour popover on outside click
      document.addEventListener('click', (e) => {
        if (
          this.colourPopover &&
          !this.colourPopover.hidden &&
          !this.colourPopover.contains(e.target) &&
          e.target !== this.btnColour &&
          !this.btnColour.contains(e.target)
        ) {
          this.toggleColourPopover(false);
        }
      });

      // Bind live parameter sliders & toggles
      const bindRange = (input, key, needsReprocess = false, parseFn = Number) => {
        if (!input) return;
        input.addEventListener('input', (e) => {
          this.app.config[key] = parseFn(e.target.value);
          if (needsReprocess) {
            this.app.reprocessGrid();
          }
          this.syncUI();
          this.app.pokeUI();
        });
      };

      bindRange(this.el.fontSize, 'fontSize', true);
      bindRange(this.el.charSpacing, 'charSpacing', true);
      bindRange(this.el.density, 'density', true);
      bindRange(this.el.brightness, 'brightness', false);
      bindRange(this.el.contrast, 'contrast', false);
      bindRange(this.el.revealDuration, 'revealDuration', false);
      bindRange(this.el.animSpeed, 'animationSpeed', false);
      bindRange(this.el.shimmer, 'shimmerIntensity', false);
      bindRange(this.el.breathing, 'breathingIntensity', false);
      bindRange(this.el.cursorIntensity, 'cursorIntensity', false);
      bindRange(this.el.zoomSensitivity, 'zoomSensitivity', false);

      if (this.el.invert) {
        this.el.invert.addEventListener('change', (e) => {
          this.app.config.invert = e.target.checked;
          this.syncUI();
        });
      }

      if (this.el.animEnabled) {
        this.el.animEnabled.addEventListener('change', (e) => {
          this.app.config.animationEnabled = e.target.checked;
          if (!e.target.checked) {
            this.app.animation.completeRevealImmediately();
          }
          this.syncUI();
        });
      }

      if (this.el.mouseToggle) {
        this.el.mouseToggle.addEventListener('change', (e) => {
          this.app.config.mouseInteractionEnabled = e.target.checked;
          this.syncUI();
        });
      }

      if (this.el.charset) {
        this.el.charset.addEventListener('change', (e) => {
          this.app.config.characterSetId = e.target.value;
          this.syncUI();
        });
      }

      if (this.el.customChars) {
        this.el.customChars.addEventListener('input', (e) => {
          this.app.config.customCharacters = e.target.value;
        });
      }

      if (this.el.colourMode) {
        this.el.colourMode.addEventListener('change', (e) => {
          this.setColourMode(e.target.value);
        });
      }

      if (this.el.customColour) {
        this.el.customColour.addEventListener('input', (e) => {
          this.app.config.customColour = e.target.value;
          this.setColourMode('custom');
        });
      }

      if (this.el.bgColour) {
        this.el.bgColour.addEventListener('input', (e) => {
          this.setBackgroundColour(e.target.value);
        });
      }

      if (this.el.font) {
        this.el.font.addEventListener('change', (e) => {
          this.app.config.fontId = e.target.value;
          this.app.reprocessGrid();
          this.syncUI();
        });
      }
    }
  }

  LivingASCII.ControlsManager = ControlsManager;
})(window);
