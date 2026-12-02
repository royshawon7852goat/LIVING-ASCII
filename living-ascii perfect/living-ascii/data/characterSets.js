/**
 * LIVING ASCII — Character Sets, Palettes & Font Configurations
 * Ordered from lowest visual density (darkest) to highest visual density (brightest).
 */
(function (global) {
  'use strict';

  const LivingASCII = (global.LivingASCII = global.LivingASCII || {});

  /**
   * Required 70-character standard density ramp from specification.
   */
  const STANDARD_RAMP =
    ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$';

  /**
   * Preset character sets exposed across Create, Experience, Settings, and Export modes.
   */
  const CHARACTER_SETS = {
    standard: {
      id: 'standard',
      name: 'Standard ASCII',
      description: 'Classic 70-step tonal ramp for nuanced facial gradients',
      chars: STANDARD_RAMP,
      editable: false
    },
    minimal: {
      id: 'minimal',
      name: 'Minimal ASCII',
      description: 'Clean 10-step architectural ramp for stark contrast',
      chars: ' .:-=+*#%@',
      editable: false
    },
    dense: {
      id: 'dense',
      name: 'Dense ASCII',
      description: 'High-density tonal spectrum with shaded block terminals',
      chars: STANDARD_RAMP + '░▒▓█',
      editable: false
    },
    binary: {
      id: 'binary',
      name: 'Binary (0 and 1)',
      description: 'Digital bitstream glyph set using zero and one',
      chars: ' 01',
      editable: false
    },
    matrix: {
      id: 'matrix',
      name: 'Matrix Characters',
      description: 'Half-width katakana, numerals, and digital glyphs',
      chars:
        ' .,:;+-=*01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン#$@',
      editable: false
    },
    custom: {
      id: 'custom',
      name: 'Custom Characters',
      description: 'User-defined character ramp (dark to bright)',
      chars: ' .:+*oO#@',
      editable: true
    }
  };

  /**
   * Colour modes supporting instant live switching without reprocessing source pixels.
   */
  const COLOUR_MODES = {
    white: {
      id: 'white',
      name: 'Pure White',
      swatch: '#FFFFFF',
      type: 'mono',
      baseRgb: [255, 255, 255]
    },
    grey: {
      id: 'grey',
      name: 'Soft Grey',
      swatch: '#B8BDC7',
      type: 'mono',
      baseRgb: [192, 198, 208]
    },
    photo: {
      id: 'photo',
      name: 'True Photo Colour',
      swatch: 'linear-gradient(135deg, #38bdf8, #f472b6, #fbbf24)',
      type: 'photo',
      baseRgb: [255, 255, 255]
    },
    matrix: {
      id: 'matrix',
      name: 'Green Matrix',
      swatch: '#18FF6D',
      type: 'matrix',
      baseRgb: [24, 255, 109]
    },
    custom: {
      id: 'custom',
      name: 'Custom Colour',
      swatch: '#E2C799',
      type: 'custom',
      baseRgb: [226, 199, 153]
    }
  };

  /**
   * Available monospace font families.
   */
  const FONT_PRESETS = [
    {
      id: 'jetbrains',
      name: 'JetBrains / Cascadia',
      family: "'JetBrains Mono', 'Cascadia Mono', 'SF Mono', 'Consolas', monospace"
    },
    {
      id: 'consolas',
      name: 'Consolas / Menlo',
      family: "'Consolas', 'Menlo', 'Monaco', 'Liberation Mono', monospace"
    },
    {
      id: 'courier',
      name: 'Courier Prime',
      family: "'Courier Prime', 'Courier New', Courier, monospace"
    },
    {
      id: 'system',
      name: 'System Monospace',
      family: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"
    }
  ];

  /**
   * Background palette presets (pure black default).
   */
  const BACKGROUND_PRESETS = [
    { id: 'black', name: 'Pure Black', value: '#000000' },
    { id: 'obsidian', name: 'Obsidian', value: '#07080A' },
    { id: 'midnight', name: 'Midnight Slate', value: '#080D14' },
    { id: 'matrixDark', name: 'Phosphor Void', value: '#020904' }
  ];

  /**
   * Default configuration values for easy reset and tuning.
   */
  const DEFAULT_CONFIG = {
    appName: 'LIVING ASCII',
    tagline: 'Where Pixels Become Art.',
    mode: 'experience', // 'create' | 'experience' | 'export'
    sourceType: 'portrait', // 'portrait' | 'image' | 'video' | 'gif' | 'webcam'
    portraitId: 'chiaroscuro',
    // Rendering
    fontSize: 11,
    charSpacing: 0, // extra horizontal px per cell (-2 to 6)
    lineHeightRatio: 1.05,
    density: 150, // target columns across image width
    brightness: 0, // -100 to 100
    contrast: 8, // -100 to 100
    invert: false,
    // Animation
    animationEnabled: true,
    revealDuration: 3.5, // seconds
    animationSpeed: 1.0, // 0.2 to 2.5
    shimmerIntensity: 0.45, // 0 to 1
    breathingIntensity: 0.35, // 0 to 1
    // Appearance
    characterSetId: 'standard',
    customCharacters: ' .:+*oO#@',
    colourModeId: 'white',
    customColour: '#E6C79C',
    backgroundColour: '#000000',
    fontId: 'jetbrains',
    // Interactions
    mouseInteractionEnabled: true,
    cursorIntensity: 0.65, // 0 to 1
    zoomSensitivity: 1.0 // 0.3 to 2.0
  };

  /**
   * Sanitize and return the active ramp string (minimum 2 chars so luminance maps cleanly).
   */
  function resolveCharacterRamp(characterSetId, customCharacters) {
    if (characterSetId === 'custom') {
      const cleaned = typeof customCharacters === 'string' ? customCharacters : '';
      if (cleaned.length >= 2) return cleaned;
      if (cleaned.length === 1) return ' ' + cleaned;
      return CHARACTER_SETS.custom.chars;
    }
    const preset = CHARACTER_SETS[characterSetId] || CHARACTER_SETS.standard;
    return preset.chars;
  }

  /**
   * Convert hex colour (#RRGGBB) to [r, g, b].
   */
  function hexToRgb(hex) {
    if (typeof hex !== 'string') return [255, 255, 255];
    const normalized = hex.replace('#', '').trim();
    if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
      return [
        parseInt(normalized.slice(0, 2), 16),
        parseInt(normalized.slice(2, 4), 16),
        parseInt(normalized.slice(4, 6), 16)
      ];
    }
    if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
      return [
        parseInt(normalized[0] + normalized[0], 16),
        parseInt(normalized[1] + normalized[1], 16),
        parseInt(normalized[2] + normalized[2], 16)
      ];
    }
    return [255, 255, 255];
  }

  LivingASCII.Data = {
    STANDARD_RAMP,
    CHARACTER_SETS,
    COLOUR_MODES,
    FONT_PRESETS,
    BACKGROUND_PRESETS,
    DEFAULT_CONFIG,
    resolveCharacterRamp,
    hexToRgb
  };
})(window);
