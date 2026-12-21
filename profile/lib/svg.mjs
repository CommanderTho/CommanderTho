/**
 * Minimal SVG helpers. No scripts, no external references, no event attributes.
 */

export function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function attrs(values = {}) {
  const parts = [];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === false) continue;
    parts.push(`${key}="${esc(value)}"`);
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}

export function rect(x, y, w, h, opts = {}) {
  const { radius = 0, ...rest } = opts;
  return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${radius ? ` rx="${fmt(radius)}"` : ''}${attrs(rest)}/>`;
}

export function fmt(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}

/**
 * Context passed to card builders. Every visible string goes through ctx.txt()
 * so fonts are subset to exactly the characters on that card, per weight.
 */
export function createContext({ palette, mode, width, height }) {
  const charsByWeight = { 400: new Set(), 700: new Set() };
  const ctx = {
    palette,
    mode,
    width,
    height,
    charsByWeight,
    txt(x, y, value, opts = {}) {
      const str = String(value);
      const weight = opts.weight === 700 ? 700 : 400;
      for (const ch of str) {
        if (ch >= ' ' && ch !== '\u00a0') charsByWeight[weight].add(ch);
      }
      const {
        weight: _weight,
        size = 16,
        fill = palette.text,
        anchor = 'start',
        spacing,
        class: className,
        opacity,
        title,
      } = opts;
      const a = {
        x: fmt(x),
        y: fmt(y),
        'font-size': fmt(size),
        'font-weight': weight,
        fill,
        'text-anchor': anchor === 'middle' ? 'middle' : anchor === 'end' ? 'end' : undefined,
        'letter-spacing': spacing !== undefined ? fmt(spacing) : undefined,
        class: className,
        opacity,
      };
      const body = title
        ? `<title>${esc(title)}</title>${esc(str)}`
        : esc(str);
      return `<text${attrs(a)}>${body}</text>`;
    },
    raw(markup) {
      return markup;
    },
  };
  return ctx;
}

/** Width estimate for JetBrains Mono (0.6em advance) for layout decisions. */
export function monoWidth(text, size) {
  return String(text).length * size * 0.6;
}

export function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Small square section mark: two offset blocks, the visual motif of every heading. */
export function sectionMark(x, y, color, secondary) {
  return [
    rect(x, y, 11, 11, { rx: 2.6, fill: color }),
    rect(x + 14, y + 7, 7, 7, { rx: 1.8, fill: secondary }),
  ].join('');
}

/** Heading row used on every card. */
export function sectionHeading(ctx, { title, meta, y = 46, x = 40, sample = false }) {
  const { palette } = ctx;
  const left = sectionMark(x, y - 13, palette.accent, palette.highlightSoft);
  const titleEl = ctx.txt(x + 32, y, title, {
    size: 15,
    weight: 700,
    fill: palette.text,
    spacing: 2.2,
  });
  let rightEl = '';
  if (sample) {
    rightEl = sampleChip(ctx, ctx.width - x, y - 5, 'end');
  } else if (meta) {
    rightEl = ctx.txt(ctx.width - x, y, meta, {
      size: 13,
      fill: palette.secondary,
      anchor: 'end',
      spacing: 0.2,
    });
  }
  return left + titleEl + rightEl;
}

/** Small "Sample data" chip shown only on cards rendered from sample data. */
export function sampleChip(ctx, anchorX, baselineY, anchor = 'end') {
  const { palette } = ctx;
  const label = 'Sample data';
  const size = 12;
  const textW = monoWidth(label, size) + 2;
  const padX = 10;
  const chipW = padX * 2 + 8 + textW;
  const chipH = 24;
  const left = anchor === 'end' ? anchorX - chipW : anchorX;
  const top = baselineY - 17;
  return [
    rect(left, top, chipW, chipH, { rx: 6, fill: palette.card, stroke: palette.borderStrong, 'stroke-width': 1.2 }),
    rect(left + padX, top + 8, 8, 8, { rx: 2, fill: palette.accent }),
    ctx.txt(left + padX + 14, top + 16.5, label, { size, fill: palette.secondary }),
  ].join('');
}

/** Tiny status/tag pill made from a square + text. */
export function pill(ctx, { x, y, label, size = 13, weight = 400, fill, stroke, textFill, height = 28, dot = false }) {
  const { palette } = ctx;
  const padX = 11;
  const dotW = dot ? 13 : 0;
  const w = padX * 2 + dotW + monoWidth(label, size);
  const baseline = y + height / 2 + size * 0.36;
  const parts = [
    rect(x, y, w, height, { rx: 7, fill: fill ?? palette.well, stroke: stroke, 'stroke-width': stroke ? 1.2 : undefined }),
  ];
  if (dot) parts.push(rect(x + padX, y + height / 2 - 4, 8, 8, { rx: 2, fill: palette.accent }));
  parts.push(ctx.txt(x + padX + dotW, baseline, label, { size, weight, fill: textFill ?? palette.text }));
  return { markup: parts.join(''), width: w };
}

/** Absolutely positioned square-grid cell. */
export function cell(x, y, size, radius, fill, extra = {}) {
  return rect(x, y, size, size, { rx: radius, fill, ...extra });
}

/** Render icon-like line paths (for custom line icons). */
export function linePath(d, opts = {}) {
  const {
    stroke = 'currentColor',
    width = 1.8,
    fill = 'none',
    cap = 'round',
    join = 'round',
    ...rest
  } = opts;
  return `<path d="${esc(d)}" fill="${fill}" stroke="${stroke}" stroke-width="${fmt(width)}" stroke-linecap="${cap}" stroke-linejoin="${join}"${attrs(rest)}/>`;
}
