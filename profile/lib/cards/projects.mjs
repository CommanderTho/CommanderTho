import { makeFade, makePop } from '../anim.mjs';
import { lineIcon } from '../icons.mjs';
import { monoWidth, pill, rect, sectionHeading, wrapText } from '../svg.mjs';

function truncateWithEllipsis(text, maxChars) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`;
}

/**
 * Small Projects heading card.
 */
export function buildProjectsHeading(ctx, { config }) {
  const { palette } = ctx;
  const pop = makePop({ prefix: 'p', count: 8, buildDur: 1.4 });
  const fade = makeFade({ prefix: 'f', count: 8, shiftX: -8 });
  const count = config.projects?.length ?? 0;
  const parts = [];
  const x = 44;
  const midY = 48;

  parts.push(rect(x, midY - 14, 15, 15, { rx: 3.6, fill: palette.accent, class: pop.cls(0.4) }));
  parts.push(rect(x + 19, midY - 6, 9, 9, { rx: 2.2, fill: palette.highlightSoft, class: pop.cls(0.8) }));
  parts.push(`<g class="${fade.cls(0.1)}">${ctx.txt(x + 46, midY + 6, 'PROJECTS', { size: 19, weight: 700, fill: palette.text, spacing: 2.8 })}</g>`);

  const label = `${String(count).padStart(2, '0')} ${count === 1 ? 'REPOSITORY' : 'REPOSITORIES'}`;
  parts.push(`<g class="${fade.cls(0.35)}">${ctx.txt(ctx.width - x, midY + 4, label, { size: 12, fill: palette.secondary, anchor: 'end', spacing: 1.5 })}</g>`);

  // A small square ruler on the right balances the heading.
  const ruler = [];
  const total = 14;
  const start = ctx.width - x - monoWidth(label, 12) - 1.5 * label.length - 34 - total * 10;
  for (let i = 0; i < total; i += 1) {
    ruler.push(rect(start + i * 10, midY - 3, 6, 6, { rx: 1.6, fill: i < 4 ? palette.accent : palette.border, class: pop.cls(0.2 + (i / total) * 0.7) }));
  }
  parts.push(`<g>${ruler.join('')}</g>`);

  return { body: parts.join('\n'), css: `${pop.css}\n${fade.css}` };
}

/**
 * Project card — full-width, wrapped in a link by README.md.
 */
export function buildProject(ctx, { project, index }) {
  const { palette } = ctx;
  const pop = makePop({ prefix: 'p', count: 24 });
  const fade = makeFade({ prefix: 'f', count: 16, shiftX: 0, shiftY: 6 });
  const parts = [];
  const W = ctx.width;
  const left = 44;

  // Kicker
  const kicker = `PROJECT ${String(index + 1).padStart(2, '0')}`;
  parts.push(`<g class="${fade.cls(0.0)}">${ctx.txt(left, 45, kicker, { size: 12, weight: 700, fill: palette.secondary, spacing: 2.2 })}</g>`);

  // Title + arrow
  const titleSize = 42;
  const titleBase = 98;
  const arrowSize = 30;
  const arrowX = left + monoWidth(project.name, titleSize) + 16;
  const titleGroup = [
    ctx.txt(left, titleBase, project.name, { size: titleSize, weight: 700, fill: palette.text }),
    lineIcon('arrow-up-right', arrowX, titleBase - 30, arrowSize, palette.accent, 2.6),
  ].join('');
  parts.push(`<g class="${fade.cls(0.09)}">${titleGroup}</g>`);

  // URL line
  const displayUrl = String(project.url).replace(/^https?:\/\//, '').replace(/\/$/, '');
  parts.push(`<g class="${fade.cls(0.17)}">${ctx.txt(left + 4, 126, displayUrl, { size: 15, fill: palette.secondary })}</g>`);

  // Description, wrapped to two lines at most.
  const lines = wrapText(project.description, 68);
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] = truncateWithEllipsis(`${shown[1]} ${lines.slice(2).join(' ')}`, 68);
  const descGroup = shown
    .map((line, i) => ctx.txt(left, 160 + i * 26, line, { size: 20, fill: palette.text }))
    .join('');
  parts.push(`<g class="${fade.cls(0.25)}">${descGroup}</g>`);

  // Language square dot + tags
  const bottomY = 214;
  const dot = rect(left, bottomY - 13, 11, 11, { rx: 2.8, fill: palette.accent, class: pop.cls(0.36) });
  const languageText = ctx.txt(left + 20, bottomY, project.language, { size: 17, weight: 700, fill: palette.text });
  parts.push(`<g class="${fade.cls(0.34)}">${dot}${languageText}</g>`);

  let cursor = left + 20 + monoWidth(project.language, 17) + 30;
  (project.tags ?? []).forEach((tag, i) => {
    const p = pill(ctx, {
      x: cursor,
      y: bottomY - 19,
      label: `#${tag}`,
      size: 14,
      fill: palette.well,
      stroke: palette.border,
      textFill: palette.secondary,
      height: 30,
    });
    parts.push(`<g class="${pop.cls(0.44 + i * 0.13)}">${p.markup}</g>`);
    cursor += p.width + 10;
  });

  // Rubik's cube mosaic on the right: 3x3 blocks in eight accent shades.
  const panelSize = 148;
  const panelX = W - 44 - panelSize;
  const panelY = 52;
  parts.push(rect(panelX, panelY, panelSize, panelSize, { rx: 20, fill: palette.well, stroke: palette.border, 'stroke-width': 1.4 }));
  const cell = 34;
  const gap = 7;
  const gridSize = cell * 3 + gap * 2;
  const gridX = panelX + (panelSize - gridSize) / 2;
  const gridY = panelY + (panelSize - gridSize) / 2;
  const pattern = [6, 2, 4, 3, 0, 6, 5, 6, 1];
  for (let i = 0; i < 9; i += 1) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const shade = palette.avatar[pattern[i]];
    parts.push(rect(gridX + col * (cell + gap), gridY + row * (cell + gap), cell, cell, {
      rx: 6,
      fill: shade,
      stroke: pattern[i] <= 1 ? palette.borderStrong : 'none',
      'stroke-width': pattern[i] <= 1 ? 1.2 : undefined,
      class: pop.cls(0.42 + (i / 8) * 0.58),
    }));
  }
  // Four tiny anchor squares around the cube panel keep the square motif going.
  const cornerSquares = [
    [panelX + 12, panelY + 12, 7, palette.levels[2]],
    [panelX + panelSize - 19, panelY + 12, 7, palette.accent],
    [panelX + 12, panelY + panelSize - 19, 7, palette.borderStrong],
    [panelX + panelSize - 19, panelY + panelSize - 19, 7, palette.levels[2]],
  ];
  parts.push(cornerSquares.map(([x, y, s, fill]) => rect(x, y, s, s, { rx: 2, fill })).join(''));

  return { body: parts.join('\n'), css: `${pop.css}\n${fade.css}` };
}
