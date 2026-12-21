import { makeFade, makePop } from '../anim.mjs';
import { lineIcon } from '../icons.mjs';
import { mix } from '../palette.mjs';
import { monoWidth, rect } from '../svg.mjs';

/**
 * Footer card — "$ git push origin main", a bar of squares filling left to
 * right, then "Everything up-to-date".
 */
export function buildFooter(ctx, { config }) {
  const { palette, mode } = ctx;
  const W = ctx.width;
  const trackPop = makePop({
    prefix: 'track',
    count: 24,
    phases: { holdEnd: 62.5, clearSpan: 3.8, clearDur: 0.7, buildStart: 69.5, buildSpan: 7.5 },
    buildDur: 1.2,
  });
  const fillPop = makePop({
    prefix: 'fill',
    count: 60,
    phases: { holdEnd: 62.5, clearSpan: 4.4, clearDur: 0.7, buildStart: 76, buildSpan: 11.5 },
    buildDur: 0.95,
  });
  const fade = makeFade({ prefix: 'f', count: 16, shiftX: 0, shiftY: 6, buildDur: 1.5 });
  const parts = [];
  const x = 44;
  const cell = 14;
  const gap = 6;
  const pitch = cell + gap;
  const count = 60;

  // Command line
  const cmd = '$ git push origin main';
  const cmdGroup = [
    ctx.txt(x, 52, '$', { size: 21, weight: 700, fill: palette.accent }),
    ctx.txt(x + 24, 52, 'git push origin main', { size: 21, weight: 700, fill: palette.text }),
  ].join('');
  parts.push(`<g class="${fade.cls(0.02)}">${cmdGroup}</g>`);
  void cmd;

  // Status line, top-right
  const status = 'Everything up-to-date';
  const statusX = W - 44;
  const statusWidth = monoWidth(status, 21);
  const checkSize = 16;
  const checkX = statusX - statusWidth - 14 - checkSize;
  const checkY = 35;
  parts.push(`<g class="${fade.cls(0.94)}">${ctx.txt(statusX, 52, status, { size: 21, weight: 700, fill: palette.text, anchor: 'end' })}</g>`);
  const check = [
    rect(checkX, checkY, checkSize, checkSize, { rx: 4, fill: palette.accent }),
    lineIcon('check', checkX + 2.5, checkY + 2.5, 11, palette.onAccent, 2.6),
  ].join('');
  parts.push(`<g class="${trackPop.cls(0.96)}">${check}</g>`);

  // Track + fill
  const y = 84;
  const run = (count - 1) * pitch + cell;
  const startX = Math.round((W - run) / 2);
  for (let i = 0; i < count; i += 1) {
    const cx = startX + i * pitch;
    parts.push(rect(cx, y, cell, cell, { rx: 3.2, fill: palette.levels[0], class: trackPop.cls(i / (count - 1)) }));
  }
  for (let i = 0; i < count; i += 1) {
    const cx = startX + i * pitch;
    // Light mode deepens toward the highlight; dark mode brightens toward it.
    const fill = mode === 'light'
      ? mix(palette.accent, palette.highlight, i / (count - 1))
      : mix(palette.levels[3], palette.highlight, i / (count - 1));
    parts.push(rect(cx, y, cell, cell, { rx: 3.2, fill, class: fillPop.cls(i / (count - 1)) }));
  }

  return { body: parts.join('\n'), css: `${trackPop.css}\n${fillPop.css}\n${fade.css}` };
}
