import { makeFade, makePop } from '../anim.mjs';
import { formatBytes } from '../data.mjs';
import { mix } from '../palette.mjs';
import { monoWidth, rect, sectionHeading } from '../svg.mjs';

function allocateSquares(items, total = 100) {
  if (items.length === 0) return [];
  const sum = items.reduce((s, item) => s + item.bytes, 0);
  if (sum <= 0) return [];
  const raw = items.map((item) => (item.bytes / sum) * total);
  const counts = raw.map(Math.floor);
  let remaining = total - counts.reduce((s, c) => s + c, 0);
  const order = raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let k = 0; remaining > 0; k += 1, remaining -= 1) {
    counts[order[k % order.length].index] += 1;
  }
  // Every language present gets at least one square (when there are enough squares).
  if (items.length <= total) {
    for (let i = 0; i < counts.length; i += 1) {
      if (counts[i] === 0) {
        let donor = 0;
        for (let j = 1; j < counts.length; j += 1) if (counts[j] > counts[donor]) donor = j;
        counts[donor] -= 1;
        counts[i] = 1;
      }
    }
  }
  return counts;
}

function prepareLanguages(data, palette) {
  const raw = (data.languages ?? []).filter((lang) => lang && lang.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  const top = raw.slice(0, 4).map((lang) => ({ name: String(lang.name), bytes: lang.bytes }));
  const rest = raw.slice(4);
  if (rest.length > 0) {
    const restBytes = rest.reduce((sum, lang) => sum + lang.bytes, 0);
    top.push({ name: 'Other', bytes: restBytes });
  }
  const colors = [
    palette.levels[4],
    palette.levels[3],
    palette.levels[2],
    palette.levels[1],
    mix(palette.secondary, palette.levels[2], 0.35),
  ];
  const totalBytes = top.reduce((sum, lang) => sum + lang.bytes, 0);
  return top.map((lang, i) => ({
    ...lang,
    color: colors[i],
    percent: totalBytes > 0 ? (lang.bytes / totalBytes) * 100 : 0,
  }));
}

/**
 * Languages card — a 10x10 grid where every square is 1% of public language
 * bytes, filling square by square, with a legend on the right.
 */
export function buildLanguages(ctx, { data, isSample }) {
  const { palette } = ctx;
  const W = ctx.width;
  const H = ctx.height;
  const langs = prepareLanguages(data, palette);
  const counts = allocateSquares(langs, 100);
  const parts = [];

  parts.push(sectionHeading(ctx, {
    title: 'LANGUAGES',
    meta: 'share by bytes',
    sample: isSample,
    y: 42,
    x: 36,
  }));

  const x0 = 36;
  const y0 = 82;
  const cell = 22;
  const gap = 4;
  const pitch = cell + gap;

  const basePop = makePop({
    prefix: 'base',
    count: 24,
    phases: { holdEnd: 62.5, clearSpan: 2.4, clearDur: 0.6, buildStart: 69.5, buildSpan: 9 },
    buildDur: 1.2,
  });
  const rowFade = makeFade({ prefix: 'row', count: 16, shiftX: -8, hideDur: 0.6, buildDur: 1.5 });
  let fillCss = '';

  // Base 10x10 empty grid.
  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 10; col += 1) {
      const index = row * 10 + col;
      parts.push(rect(x0 + col * pitch, y0 + row * pitch, cell, cell, {
        rx: 4.5,
        fill: palette.levels[0],
        class: basePop.cls(index / 99),
      }));
    }
  }

  // Filled overlays, 1% per square, in language order.
  if (langs.length > 0) {
    const cellLang = [];
    counts.forEach((count, langIndex) => {
      for (let k = 0; k < count; k += 1) cellLang.push(langIndex);
    });
    while (cellLang.length < 100) cellLang.push(0);
    const fillPop = makePop({
      prefix: 'fill',
      count: 100,
      phases: { holdEnd: 62.5, clearSpan: 2.4, clearDur: 0.6, buildStart: 76, buildSpan: 14.5 },
      buildDur: 0.95,
    });
    fillCss = fillPop.css;
    for (let index = 0; index < 100; index += 1) {
      const row = Math.floor(index / 10);
      const col = index % 10;
      const langIndex = cellLang[index];
      parts.push(rect(x0 + col * pitch, y0 + row * pitch, cell, cell, {
        rx: 4.5,
        fill: langs[langIndex].color,
        class: fillPop.cls(index / 99),
      }));
    }
  }

  // Legend
  const legendX = 332;
  const legendRight = W - 36;
  parts.push(ctx.txt(legendX, 92, 'LANGUAGE', { size: 11, fill: palette.secondary, spacing: 1.4 }));
  parts.push(ctx.txt(legendRight, 92, 'SHARE', { size: 11, fill: palette.secondary, anchor: 'end', spacing: 1.4 }));

  if (langs.length === 0) {
    parts.push(`<g class="${rowFade.cls(0.2)}">${ctx.txt(legendX, 136, 'No language bytes yet', { size: 16, weight: 700, fill: palette.text })}</g>`);
    parts.push(`<g class="${rowFade.cls(0.35)}">${ctx.txt(legendX, 160, 'Public repositories only.', { size: 12, fill: palette.secondary })}</g>`);
  }

  langs.forEach((lang, index) => {
    const baseline = 124 + index * 46;
    const maxNameChars = Math.max(8, Math.floor((legendRight - (legendX + 24) - monoWidth('100.0%', 15) - 14) / (15 * 0.6)));
    const name = lang.name.length > maxNameChars ? `${lang.name.slice(0, maxNameChars - 1)}...` : lang.name;
    const row = [
      rect(legendX, baseline - 13, 14, 14, { rx: 3.5, fill: lang.color }),
      ctx.txt(legendX + 24, baseline, name, { size: 15, weight: 700, fill: palette.text }),
      ctx.txt(legendRight, baseline, `${lang.percent.toFixed(1)}%`, { size: 15, fill: palette.text, anchor: 'end' }),
      ctx.txt(legendX + 24, baseline + 16, formatBytes(lang.bytes), { size: 11, fill: palette.secondary }),
    ];
    parts.push(`<g class="${rowFade.cls(0.08 + index * 0.17)}">${row.join('')}</g>`);
  });

  return { body: parts.join('\n'), css: `${basePop.css}\n${fillCss}\n${rowFade.css}` };
}
