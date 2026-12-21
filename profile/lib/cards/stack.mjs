import { makeFlip } from '../anim.mjs';
import { brandIcon } from '../icons.mjs';
import { rect, sectionHeading } from '../svg.mjs';

/**
 * Stack card — square tiles with a simple-icons logo (or line-icon fallback)
 * and the tool name, flipping in one after another.
 */
export function buildStack(ctx, { config }) {
  const { palette } = ctx;
  const stack = config.stack ?? [];
  const n = Math.max(1, stack.length);
  const flip = makeFlip({ prefix: 'flip', count: 16, buildDur: 2.3 });
  const parts = [];
  const W = ctx.width;
  const H = ctx.height;

  parts.push(sectionHeading(ctx, { title: 'STACK', meta: `${n} ${n === 1 ? 'tool' : 'tools'}`, y: 42, x: 44 }));

  const gap = n <= 5 ? 44 : 28;
  const tile = Math.min(180, Math.floor((W - 88 - gap * (n - 1)) / n));
  const total = tile * n + gap * (n - 1);
  const startX = Math.round((W - total) / 2);
  const baseY = 70 + (180 - tile) / 2;

  stack.forEach((name, index) => {
    const x = startX + index * (tile + gap);
    const y = baseY;
    const frac = n === 1 ? 0 : index / (n - 1);
    const cx = x + tile / 2;
    const tileParts = [];

    tileParts.push(rect(x, y, tile, tile, { rx: 20, fill: palette.tile, stroke: palette.border, 'stroke-width': 1.6 }));
    // small corner blocks (top-right) and tile index (top-left)
    tileParts.push(rect(x + tile - 28, y + 16, 12, 12, { rx: 3, fill: palette.accent }));
    tileParts.push(rect(x + tile - 42, y + 16, 8, 8, { rx: 2, fill: palette.levels[2] }));
    tileParts.push(ctx.txt(x + 18, y + 28, `0${index + 1}`.slice(-2), { size: 11, fill: palette.secondary, spacing: 1 }));

    const boxSize = Math.min(94, Math.round(tile * 0.54));
    const boxX = x + (tile - boxSize) / 2;
    const boxY = y + Math.max(20, (tile - boxSize) / 2 - 22);
    tileParts.push(rect(boxX, boxY, boxSize, boxSize, { rx: 17, fill: palette.well, stroke: palette.borderSoft, 'stroke-width': 1.2 }));
    const logoSize = Math.round(boxSize * 0.54);
    tileParts.push(brandIcon(name, boxX + (boxSize - logoSize) / 2, boxY + (boxSize - logoSize) / 2, logoSize, palette.accent));
    tileParts.push(ctx.txt(cx, y + tile - 30, name, {
      size: tile >= 150 ? 22 : 18,
      weight: 700,
      fill: palette.text,
      anchor: 'middle',
    }));

    parts.push(`<g class="${flip.cls(frac)}">${tileParts.join('')}</g>`);
  });

  return { body: parts.join('\n'), css: flip.css };
}
