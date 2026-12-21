/**
 * Every shade on every card is rebuilt from one blue accent per mode.
 * No colour below is hand-picked outside this file.
 */

export function parseHex(hex) {
  const value = String(hex).replace('#', '').trim();
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`Invalid hex colour: ${hex}`);
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function toHex({ r, g, b }) {
  const part = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

/** Mix colour a toward colour b by t (0..1). */
export function mix(a, b, t) {
  const ca = typeof a === 'string' ? parseHex(a) : a;
  const cb = typeof b === 'string' ? parseHex(b) : b;
  return toHex({
    r: ca.r + (cb.r - ca.r) * t,
    g: ca.g + (cb.g - ca.g) * t,
    b: ca.b + (cb.b - ca.b) * t,
  });
}

function luminance(hex) {
  const { r, g, b } = parseHex(hex);
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Palette keys:
 *  - card/border/text/secondary: surfaces and type
 *  - levels: the five contribution-square shades, empty -> full
 *  - avatar: seven accent shades, quiet -> intense (flipped brightness in dark mode)
 *  - well/tile/borderSoft: tinted inset and raised surfaces
 */
export function buildPalette(mode, theme) {
  const accent = theme.accent;
  const page = theme.page;
  const isDark = mode === 'dark';

  if (!isDark) {
    const card = mix('#FFFFFF', accent, 0.042);
    const well = mix(card, accent, 0.075);
    const borderSoft = mix(card, accent, 0.11);
    const border = mix(card, accent, 0.22);
    const borderStrong = mix(card, accent, 0.38);
    const text = mix('#020617', accent, 0.14);
    const secondary = mix(mix(text, accent, 0.55), card, 0.2);
    const tile = mix('#FFFFFF', accent, 0.018);
    const levels = [
      mix(card, accent, 0.11),
      mix(card, accent, 0.28),
      mix(card, accent, 0.5),
      mix(card, accent, 0.74),
      accent,
    ];
    const avatar = [0.25, 0.36, 0.48, 0.6, 0.72, 0.85, 1].map((t) => mix(card, accent, t));
    const highlight = mix(accent, text, 0.3);
    const highlightSoft = mix(accent, card, 0.55);
    return {
      mode,
      accent,
      page,
      card,
      well,
      tile,
      border,
      borderSoft,
      borderStrong,
      text,
      secondary,
      levels,
      avatar,
      highlight,
      highlightSoft,
      accentInk: accent,
      onAccent: '#FFFFFF',
      fixedFonts: {},
    };
  }

  const card = mix(page, accent, 0.05);
  const well = mix(card, accent, 0.065);
  const borderSoft = mix(card, accent, 0.11);
  const border = mix(card, accent, 0.23);
  const borderStrong = mix(card, accent, 0.4);
  const text = mix('#F8FAFC', accent, 0.08);
  const secondary = mix(text, accent, 0.44);
  const tile = mix(card, accent, 0.09);
  const levels = [
    mix(card, accent, 0.13),
    mix(card, accent, 0.29),
    mix(card, accent, 0.48),
    mix(card, accent, 0.71),
    mix(accent, '#FFFFFF', 0.12),
  ];
  // Dark mode flips the brightness ramp so dark source pixels become bright squares.
  const avatar = [0.34, 0.46, 0.58, 0.7, 0.82, 0.93, 1.04].map((t) => (
    t <= 1 ? mix(card, accent, t) : mix(accent, '#FFFFFF', t - 1)
  ));
  const highlight = mix('#FFFFFF', accent, 0.08);
  const highlightSoft = mix(accent, card, 0.45);
  return {
    mode,
    accent,
    page,
    card,
    well,
    tile,
    border,
    borderSoft,
    borderStrong,
    text,
    secondary,
    levels,
    avatar,
    highlight,
    highlightSoft,
    accentInk: accent,
    onAccent: '#06101F',
    fixedFonts: {},
  };
}

export function buildBothPalettes(theme) {
  return {
    light: buildPalette('light', theme.light),
    dark: buildPalette('dark', theme.dark),
  };
}
