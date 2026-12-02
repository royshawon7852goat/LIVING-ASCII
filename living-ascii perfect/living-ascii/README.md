# LIVING ASCII

> **Where Pixels Become Art.**

An interactive, gallery-grade HTML5/CSS3/Vanilla JavaScript ASCII art installation that transforms photographs, animated GIFs, video files, and live webcam streams into living typographic artwork.

## Features

- **High-Precision ASCII Rendering Engine**: Perceptual Rec. 709 luminance mapping, aspect-ratio compensation for monospace glyph metrics (preserving exact facial proportions), `OffscreenCanvas` acceleration where supported, and live tone lookup tables.
- **Built-in Studio Portraits**: Opens immediately with four curated high-contrast chiaroscuro portraits (`Chiaroscuro I`, `Marble Bust`, `Silver Rim`, `Split Light`)—no upload required.
- **Cinematic Organic Reveal & Living Motion**: Multi-layered 2D procedural noise drives a ~3.5-second sand-like top-to-bottom reveal with edge luminescence, transitioning seamlessly into sinusoidal brightness waves, subtle micro-flicker, horizontal breathing, and highlight shimmer.
- **Interactive Physics & Viewport Navigation**: Smooth cursor proximity illumination, subtle character repulsion around the cursor, cursor-centered mouse-wheel zoom, click-and-drag panning, double-click reset, and mobile pinch-to-zoom / touch panning.
- **6 Character Presets**: Standard ASCII (70-step classic ramp), Minimal ASCII, Dense ASCII, Binary (`0` and `1`), Matrix Characters, and live-editable Custom Characters.
- **5 Colour Modes**: Pure White, Soft Grey, True Photo Colour, Green Matrix, and Custom Colour—switchable instantly without reprocessing pixels.
- **Create, Experience & Export Modes**:
  - **Create**: Upload or drag-and-drop photos, switch built-in portraits, tune typography, density, tone, and palettes.
  - **Experience**: Living Portraits, explicit-permission Webcam-to-ASCII, Video-to-ASCII (`.mp4`, `.webm`, `.mov`, `.ogv`), and Animated GIF-to-ASCII.
  - **Export**: HD PNG (`1920px`), High-Res 4K PNG (`3840px`), live Viewport Screenshot, Plain Text (`.txt` & clipboard copy), and pure-JS Animated GIF export (`Living Loop` or `Reveal Cascade`).

## Quick Start

1. **Direct Launch**: Extract the archive and open `index.html` directly in any modern browser (Chrome, Edge, Firefox, Safari).
2. **Local Server (Recommended for Webcam Mode)**: Browsers require `localhost` or `https://` for `navigator.mediaDevices.getUserMedia` camera access. From the `living-ascii` folder, run:
   ```bash
   python -m http.server 8080
   ```
   Then visit `http://localhost:8080`.

## Keyboard Shortcuts

- `Space` — Replay organic reveal animation
- `C` — Cycle colour modes
- `S` — Toggle Settings drawer
- `1` — Create Mode
- `2` — Experience Mode
- `3` / `E` — Open Export Suite
- `F` — Toggle Fullscreen
- `R` — Reset zoom & pan
- `Esc` — Close open panels

## Architecture

```
living-ascii/
├── index.html
├── README.md
├── assets/
│   ├── fonts/fonts.css
│   ├── icons/icons.svg
│   └── portraits/          # Studio portraits + file://-safe manifest
├── css/
│   ├── style.css
│   ├── animations.css
│   └── responsive.css
├── data/
│   └── characterSets.js    # Character ramps, colour modes, fonts, defaults
└── js/
    ├── imageProcessor.js   # Validation, OffscreenCanvas resampling, GIF decoder, tone LUT
    ├── renderer.js         # High-DPI Canvas ASCII engine & colour LUT caching
    ├── animation.js        # Procedural noise reveal & living motion
    ├── interactions.js     # Mouse & touch zoom/pan, cursor illumination physics
    ├── export.js           # PNG, 4K PNG, Screenshot, TXT, pure-JS GIF89a encoder
    ├── controls.js         # Floating toolbar, colour popover, settings drawer, export modal
    └── app.js              # Orchestration, rAF loop, media lifecycle management
```
