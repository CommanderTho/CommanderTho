import { makeFade, makeFlip, makePop } from '../anim.mjs';
import { brandIcon, lineIcon } from '../icons.mjs';
import { monoWidth, rect } from '../svg.mjs';

/**
 * Links card — one small button card per link, wrapped in <a> by README.md.
 */
export function buildLink(ctx, { link }) {
  const { palette } = ctx;
  const flip = makeFlip({ prefix: 'flip', count: 12, buildDur: 2.0 });
  const pop = makePop({ prefix: 'p', count: 12, buildDur: 1.4 });
  const fade = makeFade({ prefix: 'f', count: 12, shiftX: 0, shiftY: 5 });
  const parts = [];

  parts.push(rect(1.5, 1.5, ctx.width - 3, ctx.height - 3, { rx: 21, fill: 'none', stroke: palette.accent, 'stroke-width': 2, opacity: 0.6 }));

  // Logo tile flips in.
  const tileX = 32;
  const tileY = 30;
  const tileSize = 96;
  const tile = [
    rect(tileX, tileY, tileSize, tileSize, { rx: 20, fill: palette.tile, stroke: palette.borderStrong, 'stroke-width': 1.4 }),
    brandIcon(link.label, tileX + 23, tileY + 23, 50, palette.accent),
    rect(tileX + tileSize - 24, tileY + 12, 8, 8, { rx: 2, fill: palette.accent }),
  ].join('');
  parts.push(`<g class="${flip.cls(0)}">${tile}</g>`);

  const textX = 152;
  parts.push(`<g class="${fade.cls(0.18)}">${ctx.txt(textX, 76, link.label, { size: 44, weight: 700, fill: palette.text })}</g>`);
  const handle = String(link.url).replace(/^https?:\/\//, '').replace(/\/$/, '');
  parts.push(`<g class="${fade.cls(0.32)}">${ctx.txt(textX + 2, 108, handle, { size: 19, fill: palette.secondary })}</g>`);

  // Square arrow button.
  const arrowBox = 44;
  const arrowX = ctx.width - 34 - arrowBox;
  const arrowY = 56;
  const arrow = [
    rect(arrowX, arrowY, arrowBox, arrowBox, { rx: 13, fill: palette.well, stroke: palette.border, 'stroke-width': 1.3 }),
    lineIcon('arrow-up-right', arrowX + 10, arrowY + 10, 24, palette.accent, 2.2),
  ].join('');
  parts.push(`<g class="${pop.cls(0.46)}">${arrow}</g>`);

  // Three small progress-like squares as a quiet decoration.
  const dotY = 118;
  const dotBase = ctx.width - 34 - 64;
  [0, 1, 2].forEach((i) => {
    parts.push(rect(dotBase + i * 12, dotY, 7, 7, { rx: 2, fill: i === 2 ? palette.accent : palette.borderStrong, class: pop.cls(0.55 + i * 0.18) }));
  });

  // Make sure long labels do not run into the arrow button.
  overflowGuard(link.label, textX, arrowX - 12, 44);

  return { body: parts.join('\n'), css: `${flip.css}\n${pop.css}\n${fade.css}` };
}

function overflowGuard(text, x, maxX, size) {
  if (x + monoWidth(text, size) > maxX) {
    throw new Error(`Link label "${text}" is too long for the link button card`);
  }
}
