import { makeDrop, makeFade } from '../anim.mjs';
import { formatCompact, formatNumber } from '../data.mjs';
import { rect, sectionHeading } from '../svg.mjs';

const METRICS = [
  { key: 'commits', label: 'commits' },
  { key: 'pullRequests', label: 'PRs' },
  { key: 'issues', label: 'issues' },
  { key: 'stars', label: 'stars' },
  { key: 'repos', label: 'repos' },
];

/**
 * Stats card — five towers of stacked blocks, height on a log10(n + 1) scale
 * so small counts stay visible, with the exact number on top of each tower.
 */
export function buildStats(ctx, { data, isSample }) {
  const { palette } = ctx;
  const W = ctx.width;
  const H = ctx.height;
  const drop = makeDrop({ prefix: 'd', count: 24, buildDur: 1.9 });
  const fade = makeFade({ prefix: 'f', count: 16, shiftX: 0, shiftY: 7, buildDur: 1.45 });
  const parts = [];

  parts.push(sectionHeading(ctx, {
    title: 'GITHUB STATS',
    meta: 'public totals',
    sample: isSample,
    y: 42,
    x: 36,
  }));

  const values = METRICS.map((m) => Math.max(0, Math.round(Number(data.stats[m.key]) || 0)));
  const maxValue = Math.max(...values, 0);
  const maxBlocks = 8;
  const logMax = Math.log10(maxValue + 1);
  const blockCounts = values.map((value) => {
    if (value <= 0 || maxValue <= 0) return 0;
    return Math.max(1, Math.min(maxBlocks, Math.round(maxBlocks * (Math.log10(value + 1) / logMax))));
  });

  // Number of blocks in each tower (a zero tower gets one empty socket block).
  const unitsPerTower = blockCounts.map((count) => Math.max(1, count));
  const totalUnits = unitsPerTower.reduce((sum, count) => sum + count, 0);
  let unitIndex = 0;

  // Dotted square baseline.
  const axis = [];
  const axisY = 295;
  const axisCount = 69;
  const axisStart = 40;
  const axisPitch = 8.05;
  for (let i = 0; i < axisCount; i += 1) {
    axis.push(rect(axisStart + i * axisPitch, axisY, 5, 5, { rx: 1.4, fill: i % 5 === 0 ? palette.borderStrong : palette.border }));
  }
  parts.push(`<g>${axis.join('')}</g>`);

  const chartLeft = 36;
  const chartRight = W - 36;
  const colWidth = (chartRight - chartLeft) / METRICS.length;
  const baseY = 288;
  const blockH = 20;
  const blockGap = 4;

  METRICS.forEach((metric, towerIndex) => {
    const cx = chartLeft + colWidth * (towerIndex + 0.5);
    const value = values[towerIndex];
    const count = blockCounts[towerIndex];
    const towerUnits = unitsPerTower[towerIndex];
    const towerStartUnit = unitIndex;
    let topY = baseY - blockH;
    let topFraction = 0;

    if (count === 0) {
      // Socket block for a zero value.
      const frac = totalUnits === 1 ? 0 : unitIndex / (totalUnits - 1);
      topFraction = frac;
      parts.push(rect(cx - 28, baseY - blockH, 56, blockH, {
        rx: 5,
        fill: palette.levels[0],
        stroke: palette.border,
        'stroke-width': 1.2,
        class: drop.cls(frac),
      }));
      unitIndex += 1;
    } else {
      for (let j = 0; j < count; j += 1) {
        const frac = totalUnits === 1 ? 0 : unitIndex / (totalUnits - 1);
        const width = 58 - Math.min(8, j);
        const y = baseY - (j + 1) * blockH - j * blockGap;
        const level = count === 1 ? 4 : Math.min(4, Math.max(1, Math.round(1 + (j / (count - 1)) * 3)));
        parts.push(rect(cx - width / 2, y, width, blockH, {
          rx: 5,
          fill: palette.levels[level],
          class: drop.cls(frac),
        }));
        topY = y;
        topFraction = frac;
        unitIndex += 1;
      }
    }

    // Exact number on top; compact notation only for 5+ digit demo values.
    const numberLabel = value >= 10000 ? formatCompact(value) : formatNumber(value);
    const numberFrac = Math.min(1, topFraction + 0.035);
    const numberBaseline = topY - 11;
    parts.push(`<g class="${fade.cls(numberFrac)}">${ctx.txt(cx, numberBaseline, numberLabel, {
      size: 24,
      weight: 700,
      fill: value === 0 ? palette.secondary : palette.text,
      anchor: 'middle',
      title: `${metric.label}: ${formatNumber(value)}`,
    })}</g>`);

    // Axis label.
    const labelFrac = Math.min(0.92, 0.08 + towerIndex * 0.17 + (towerStartUnit / Math.max(1, totalUnits)) * 0.2);
    parts.push(`<g class="${fade.cls(labelFrac)}">${ctx.txt(cx, 327, metric.label, {
      size: 14,
      fill: palette.secondary,
      anchor: 'middle',
    })}</g>`);
  });

  return { body: parts.join('\n'), css: `${drop.css}\n${fade.css}` };
}
