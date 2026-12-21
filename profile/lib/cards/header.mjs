import { makeFade, makePop } from '../anim.mjs';
import { lineIcon } from '../icons.mjs';
import { rect } from '../svg.mjs';

const PIXEL_FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
};

function rasteriseName(name) {
  const chars = [...String(name).toUpperCase()];
  const safeChars = chars.length > 0 ? chars : ['?'];
  const columns = safeChars.length * 5 + (safeChars.length - 1);
  const lit = new Set();
  safeChars.forEach((ch, index) => {
    const glyph = PIXEL_FONT[ch] ?? PIXEL_FONT['?'];
    const offset = index * 6;
    glyph.forEach((row, y) => {
      [...row].forEach((bit, x) => {
        if (bit === '1') lit.add(`${offset + x},${y}`);
      });
    });
  });
  return { columns, lit };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Header card: 40x40 accent-shade avatar mosaic on the left; the name on a
 * 5x7 pixel-square grid on the right. That grid begins as a random
 * contribution graph, lights the name squares left-to-right, then a soft
 * square light band sweeps over it.
 */
export function buildHeader(ctx, { config, avatarGrid }) {
  const { palette } = ctx;
  const W = ctx.width;
  const H = ctx.height;
  const parts = [];

  const avPop = makePop({
    prefix: 'av',
    count: 24,
    phases: { holdEnd: 62.5, clearSpan: 4.0, clearDur: 0.7, buildStart: 69.5, buildSpan: 12.5 },
    buildDur: 1.25,
  });
  const ngPop = makePop({
    prefix: 'ng',
    count: 24,
    phases: { holdEnd: 62.5, clearSpan: 4.3, clearDur: 0.7, buildStart: 69.5, buildSpan: 12 },
    buildDur: 1.15,
  });
  const litPop = makePop({
    prefix: 'lit',
    count: 24,
    phases: { holdEnd: 62.5, clearSpan: 4.8, clearDur: 0.7, buildStart: 82.5, buildSpan: 7 },
    buildDur: 1.35,
  });
  const fade = makeFade({ prefix: 'f', count: 12, shiftX: -6, shiftY: 0, buildDur: 1.4 });

  // ---------- Left: avatar mosaic ----------
  const panelX = 15;
  const panelY = 6;
  const panelW = 410;
  const panelH = 408;
  parts.push(rect(panelX, panelY, panelW, panelH, { rx: 22, fill: palette.well, stroke: palette.border, 'stroke-width': 1.3 }));

  const gridN = avatarGrid.grid;
  const avPitch = 10;
  const avCell = 8.2;
  const avX = 21;
  const avY = 11;
  avatarGrid.cells.forEach((cell) => {
    const fill = cell.shade < 0 ? palette.levels[0] : palette.avatar[cell.shade];
    const frac = (cell.x + cell.y) / (2 * (gridN - 1));
    parts.push(rect(avX + cell.x * avPitch, avY + cell.y * avPitch, avCell, avCell, {
      rx: 2.15,
      fill,
      class: avPop.cls(frac),
    }));
  });

  // ---------- Right: name grid ----------
  const paneX = 468;
  const paneW = W - 44 - paneX; // 768
  const { columns, lit } = rasteriseName(config.name);
  const pitch = Math.min(18.5, paneW / (columns - 0.2));
  const gap = pitch * 0.2;
  const cell = pitch - gap;
  const radius = cell * 0.23;
  const gridW = columns * pitch - gap;
  const gridH = 7 * pitch - gap;
  const gridX = paneX + (paneW - gridW) / 2;
  const gridY = 112;

  const random = mulberry32(hashString(`${config.username}:${config.name}:name-graph`));
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const roll = random();
      const level = roll < 0.34 ? 0 : roll < 0.74 ? 1 : 2;
      const order = Math.min(1, (col / Math.max(1, columns - 1)) * 0.78 + (row / 6) * 0.22);
      parts.push(rect(gridX + col * pitch, gridY + row * pitch, cell, cell, {
        rx: radius,
        fill: palette.levels[level],
        class: ngPop.cls(order),
      }));
    }
  }

  // Lit name squares, ordered by column so the name appears left to right.
  const litCells = [...lit].map((key) => key.split(',').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  litCells.forEach(([col, row]) => {
    const order = columns === 1 ? 0 : col / (columns - 1);
    parts.push(rect(gridX + col * pitch, gridY + row * pitch, cell, cell, {
      rx: radius,
      fill: palette.highlight,
      stroke: palette.card,
      'stroke-width': Math.max(1, cell * 0.085),
      class: litPop.cls(order),
    }));
  });

  // Soft square light band sweeping across the name after it lights up.
  parts.push(`<defs><clipPath id="name-grid-clip">${rect(gridX - 2, gridY - 2, gridW + 4, gridH + 4, { rx: 10, fill: '#FFFFFF' })}</clipPath></defs>`);
  const sweepCells = [];
  for (let row = 0; row < 7; row += 1) {
    for (let k = 0; k < 6; k += 1) {
      const col = row + k;
      if (col >= columns) continue;
      sweepCells.push(rect(gridX + col * pitch, gridY + row * pitch, cell, cell, { rx: radius, fill: '#FFFFFF' }));
    }
  }
  parts.push(`<g clip-path="url(#name-grid-clip)"><g class="sweep" opacity="0">${sweepCells.join('')}</g></g>`);
  const sweepCss = `@keyframes name-sweep{0%,86.5%{opacity:0;transform:translateX(-120px)}87.5%{opacity:.6}90%{opacity:.45}93.6%{opacity:0;transform:translateX(780px)}93.7%,100%{opacity:0;transform:translateX(780px)}}.sweep{animation:name-sweep var(--cycle) linear infinite both;transform-box:fill-box;transform-origin:center}`;

  // ---------- Text under the name ----------
  const textX = gridX;
  const eyebrow = [
    rect(textX, 80, 10, 10, { rx: 2.5, fill: palette.accent }),
    rect(textX + 13, 86, 6, 6, { rx: 1.6, fill: palette.borderStrong }),
    ctx.txt(textX + 31, 92, "HELLO, I'M", { size: 13, weight: 700, fill: palette.secondary, spacing: 2.4 }),
  ].join('');
  parts.push(`<g class="${fade.cls(0.04)}">${eyebrow}</g>`);

  const roleBaseline = gridY + gridH + 50;
  parts.push(`<g class="${fade.cls(0.14)}">${ctx.txt(textX, roleBaseline, config.role, {
    size: Math.min(20.5, (paneW - 4) / (config.role.length * 0.6)),
    weight: 700,
    fill: palette.text,
  })}</g>`);

  const infoBaseline = roleBaseline + 38;
  const info = [
    lineIcon('pin', textX, infoBaseline - 16, 19, palette.accent, 2.1),
    ctx.txt(textX + 28, infoBaseline, config.location, { size: 18, weight: 700, fill: palette.text }),
  ];
  const locationWidth = String(config.location).length * 18 * 0.6;
  if (config.started) {
    const sepX = textX + 28 + locationWidth + 18;
    info.push(rect(sepX, infoBaseline - 10, 6, 6, { rx: 1.6, fill: palette.borderStrong }));
    info.push(ctx.txt(sepX + 18, infoBaseline - 1, `Started in ${config.started}`, { size: 16, fill: palette.secondary }));
  }
  parts.push(`<g class="${fade.cls(0.24)}">${info.join('')}</g>`);

  return {
    body: parts.join('\n'),
    css: [avPop.css, ngPop.css, litPop.css, fade.css, sweepCss].join('\n'),
  };
}
