import { makeFade, makePop } from '../anim.mjs';
import { rect, sectionHeading } from '../svg.mjs';

function shortHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7);
}

/**
 * About card — a git log --graph panel. Newest commit first, HEAD -> main on
 * the newest line, hashes derived from each commit message.
 */
export function buildAbout(ctx, { config }) {
  const { palette } = ctx;
  const pop = makePop({ prefix: 'p', count: 24 });
  const fade = makeFade({ prefix: 'f', count: 16, shiftX: -9 });
  const W = ctx.width;
  const H = ctx.height;
  const parts = [];

  parts.push(sectionHeading(ctx, { title: 'ABOUT', meta: 'git log --graph --oneline', y: 44, x: 44 }));

  const panelX = 36;
  const panelY = 70;
  const panelW = W - panelX * 2;
  const panelH = 232;
  parts.push(rect(panelX, panelY, panelW, panelH, { rx: 16, fill: palette.well, stroke: palette.borderSoft, 'stroke-width': 1.2 }));

  const graphX = 82;
  const lineTop = 88;
  const lineBottom = 286;
  const lineBlocks = 19;
  const lineParts = [];
  for (let j = 0; j < lineBlocks; j += 1) {
    const y = lineTop + ((lineBottom - lineTop) * j) / (lineBlocks - 1);
    const f = j / (lineBlocks - 1);
    lineParts.push(rect(graphX - 3, y, 6, 6, { rx: 2, fill: palette.borderStrong, class: pop.cls(f) }));
  }
  parts.push(`<g>${lineParts.join('')}</g>`);

  const commits = (config.about ?? []).slice(0, 3);
  const hashX = 114;
  const dateX = W - 68;
  commits.forEach((commit, index) => {
    const centerY = 126 + index * 56;
    const frac = (centerY - lineTop) / (lineBottom - lineTop);
    const hash = shortHash(commit.message);
    const isHead = index === 0;
    const headLabel = '(HEAD -> main)';

    // Square commit node on the branch line.
    const node = [];
    if (isHead) {
      node.push(rect(graphX - 11, centerY - 11, 22, 22, { rx: 6, fill: palette.card, stroke: palette.accent, 'stroke-width': 2.4 }));
      node.push(rect(graphX - 5, centerY - 5, 10, 10, { rx: 2.6, fill: palette.accent }));
    } else {
      node.push(rect(graphX - 6, centerY - 6, 12, 12, { rx: 3, fill: palette.accent }));
      node.push(rect(graphX - 2, centerY - 2, 4, 4, { rx: 1, fill: palette.well }));
    }
    parts.push(`<g class="${pop.cls(frac)}">${node.join('')}</g>`);

    const row = [];
    const baseline = centerY + 6;
    row.push(ctx.txt(hashX, baseline, hash, { size: 17, weight: 700, fill: palette.accent }));
    let cursor = hashX + hash.length * 17 * 0.6 + 16;
    if (isHead) {
      row.push(ctx.txt(cursor, baseline, headLabel, { size: 16, weight: 700, fill: palette.highlight }));
      cursor += headLabel.length * 16 * 0.6 + 18;
    }
    row.push(ctx.txt(cursor, baseline, commit.message, { size: 18, weight: 700, fill: palette.text }));
    const date = String(commit.date ?? '');
    row.push(rect(dateX - date.length * 15 * 0.6 - 16, centerY - 3, 6, 6, { rx: 1.8, fill: palette.accent }));
    row.push(ctx.txt(dateX, baseline, date, { size: 15, fill: palette.secondary, anchor: 'end' }));
    parts.push(`<g class="${fade.cls(frac)}">${row.join('')}</g>`);
  });

  return { body: parts.join('\n'), css: `${pop.css}\n${fade.css}` };
}
