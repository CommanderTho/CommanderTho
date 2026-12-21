import { makeFade, makePop } from '../anim.mjs';
import { computeStreak, flattenCalendar, formatNumber, formatShortDate, parseISODate } from '../data.mjs';
import { rect, sectionHeading } from '../svg.mjs';

function monthName(date) {
  return date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
}

function formatRange(start, end) {
  if (!start) return '';
  const a = parseISODate(start);
  const b = parseISODate(end || start);
  if (start === end) return formatShortDate(start);
  const aYear = a.getUTCFullYear();
  const bYear = b.getUTCFullYear();
  if (aYear === bYear) return `${monthName(a)} ${a.getUTCDate()} - ${monthName(b)} ${b.getUTCDate()}, ${bYear}`;
  return `${monthName(a)} ${a.getUTCDate()}, ${aYear} - ${monthName(b)} ${b.getUTCDate()}, ${bYear}`;
}

/**
 * Streak card — the full-year contribution graph, with longest-streak days
 * lighting up one after another, plus total/current/longest stats with dates.
 */
export function buildStreak(ctx, { data, isSample }) {
  const { palette } = ctx;
  const W = ctx.width;
  const H = ctx.height;
  const parts = [];
  const weeks = data.calendar?.weeks ?? [];
  const days = flattenCalendar(data.calendar);
  const streak = data.streak ?? computeStreak(data.calendar);
  const maxCount = Math.max(0, ...days.map((d) => d.count));

  const basePop = makePop({
    prefix: 'p',
    count: 24,
    phases: { holdEnd: 62.5, clearSpan: 4.2, clearDur: 0.8, buildStart: 69.5, buildSpan: 14 },
    buildDur: 1.5,
  });
  const fade = makeFade({ prefix: 'f', count: 16, shiftX: -7, shiftY: 0, buildDur: 1.55 });
  const longestDates = new Set(
    days
      .filter((d) => streak.longest.start && d.date >= streak.longest.start && d.date <= streak.longest.end)
      .map((d) => d.date),
  );
  const longestCells = [];
  const partsCss = [basePop.css, fade.css];

  parts.push(sectionHeading(ctx, {
    title: 'CONTRIBUTION STREAK',
    meta: 'last 12 months',
    sample: isSample,
    y: 44,
    x: 44,
  }));

  const x0 = 76;
  const y0 = 108;
  const cell = 12;
  const panelX = 910;
  const panelY = 92;
  const panelW = W - 44 - panelX;
  const panelH = 214;
  const maxRun = panelX - 26 - x0;
  const pitch = weeks.length > 1 ? Math.max(13, Math.min(15.31, (maxRun - cell) / (weeks.length - 1))) : 15.31;

  // Month labels
  const monthLabels = [];
  let lastLabelX = -Infinity;
  weeks.forEach((week, wi) => {
    for (const day of week.days ?? []) {
      const d = parseISODate(day.date);
      if (d.getUTCDate() === 1) {
        const lx = x0 + wi * pitch;
        if (lx - lastLabelX > 42) {
          monthLabels.push(ctx.txt(lx, 92, monthName(d), { size: 11, fill: palette.secondary }));
          lastLabelX = lx;
        }
        break;
      }
    }
  });
  parts.push(`<g>${monthLabels.join('')}</g>`);

  // Weekday labels
  const weekdayLabels = [];
  for (const [row, label] of [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]) {
    const baseline = y0 + row * pitch + cell * 0.82;
    weekdayLabels.push(ctx.txt(42, baseline, label, { size: 11, fill: palette.secondary }));
  }
  parts.push(`<g>${weekdayLabels.join('')}</g>`);

  // Contribution cells + remember geometry per date for streak overlays.
  const positions = new Map();
  const totalOrder = Math.max(1, weeks.length * 7 - 1);
  weeks.forEach((week, wi) => {
    for (const day of week.days ?? []) {
      const row = Number.isInteger(day.weekday) ? day.weekday : parseISODate(day.date).getUTCDay();
      const x = x0 + wi * pitch;
      const y = y0 + row * pitch;
      positions.set(day.date, { x, y });
      let level = 0;
      if (day.count > 0 && maxCount > 0) {
        level = 1 + Math.min(3, Math.floor((day.count / maxCount) * 4));
      }
      const frac = (wi * 7 + row) / totalOrder;
      parts.push(rect(x, y, cell, cell, {
        rx: 3.1,
        fill: palette.levels[level],
        class: basePop.cls(Math.min(1, frac)),
      }));
      if (longestDates.has(day.date)) longestCells.push(day.date);
    }
  });

  // Longest-streak cells light up one day at a time after the graph builds.
  longestCells.sort();
  if (longestCells.length > 0) {
    const n = longestCells.length;
    const buckets = Math.min(48, Math.max(1, n));
    const hl = makePop({
      prefix: 'hl',
      count: buckets,
      phases: { holdEnd: 62.5, clearSpan: 4.9, clearDur: 0.7, buildStart: 85, buildSpan: 5.8 },
      buildDur: 1.1,
    });
    partsCss.push(hl.css);
    longestCells.forEach((date, i) => {
      const pos = positions.get(date);
      if (!pos) return;
      const frac = n === 1 ? 0 : i / (n - 1);
      parts.push(rect(pos.x - 1, pos.y - 1, cell + 2, cell + 2, {
        rx: 4.1,
        fill: palette.highlight,
        stroke: palette.card,
        'stroke-width': 2.2,
        class: hl.cls(frac),
      }));
    });
  }

  // Legend + note under the graph.
  const legendY = 238;
  const legendX = x0;
  const lessW = 4 * 6.6;
  const legend = [];
  legend.push(ctx.txt(legendX, legendY + 11, 'Less', { size: 12, fill: palette.secondary }));
  const swatchX = legendX + lessW + 12;
  palette.levels.forEach((color, i) => {
    legend.push(rect(swatchX + i * 16, legendY + 1, 11, 11, { rx: 2.8, fill: color }));
  });
  legend.push(ctx.txt(swatchX + 5 * 16 + 2, legendY + 11, 'More', { size: 12, fill: palette.secondary }));
  const hlX = swatchX + 5 * 16 + 2 + 4 * 7.2 + 22;
  legend.push(rect(hlX, legendY, 13, 13, { rx: 3.2, fill: palette.highlight, stroke: palette.card, 'stroke-width': 1.5 }));
  legend.push(ctx.txt(hlX + 21, legendY + 11, 'longest streak', { size: 12, fill: palette.secondary }));
  legend.push(ctx.txt(legendX, legendY + 34, 'Each square is one day. Longest streak lights up day by day.', { size: 12, fill: palette.secondary }));
  parts.push(`<g>${legend.join('')}</g>`);

  // Stats panel on the right.
  parts.push(rect(panelX, panelY, panelW, panelH, { rx: 18, fill: palette.well, stroke: palette.borderSoft, 'stroke-width': 1.2 }));
  const sepY = [panelY + 68, panelY + 141];
  sepY.forEach((y) => {
    const dots = [];
    for (let i = 0; i < 23; i += 1) {
      dots.push(rect(panelX + 18 + i * 12.9, y, 5, 5, { rx: 1.5, fill: i % 4 === 0 ? palette.borderStrong : palette.border }));
    }
    parts.push(`<g>${dots.join('')}</g>`);
  });

  const innerLeft = panelX + 18;
  const innerRight = panelX + panelW - 18;
  const rowTops = [panelY, panelY + 73, panelY + 146];

  // Row 1 — total contributions
  {
    const top = rowTops[0];
    const row = [
      ctx.txt(innerLeft, top + 23, 'TOTAL CONTRIBUTIONS', { size: 11, weight: 700, fill: palette.secondary, spacing: 1.15 }),
      ctx.txt(innerRight, top + 23, 'in the last year', { size: 11.5, fill: palette.secondary, anchor: 'end' }),
      ctx.txt(innerLeft, top + 56, formatNumber(streak.totalContributions), { size: 30, weight: 700, fill: palette.text }),
    ];
    parts.push(`<g class="${fade.cls(0.08)}">${row.join('')}</g>`);
  }

  // Rows 2 & 3 — current and longest streak, with dates.
  const streakRows = [
    {
      label: 'CURRENT STREAK',
      info: streak.current,
      emptyDates: 'no active run',
      valueFill: palette.accent,
      frac: 0.27,
    },
    {
      label: 'LONGEST STREAK',
      info: streak.longest,
      emptyDates: 'no contributions yet',
      valueFill: palette.text,
      frac: 0.46,
    },
  ];
  streakRows.forEach((rowInfo, index) => {
    const top = rowTops[index + 1];
    const length = Math.max(0, rowInfo.info.length || 0);
    const lenLabel = formatNumber(length);
    const unit = length === 1 ? 'day' : 'days';
    const dates = length > 0 ? formatRange(rowInfo.info.start, rowInfo.info.end) : rowInfo.emptyDates;
    const row = [
      ctx.txt(innerLeft, top + 23, rowInfo.label, { size: 11, weight: 700, fill: palette.secondary, spacing: 1.15 }),
      ctx.txt(innerRight, top + 23, dates, { size: 11.5, fill: palette.secondary, anchor: 'end' }),
      ctx.txt(innerLeft, top + 56, lenLabel, { size: 30, weight: 700, fill: rowInfo.valueFill }),
      ctx.txt(innerLeft + lenLabel.length * 30 * 0.6 + 8, top + 56, unit, { size: 13, fill: palette.secondary }),
    ];
    parts.push(`<g class="${fade.cls(rowInfo.frac)}">${row.join('')}</g>`);
  });

  return { body: parts.join('\n'), css: partsCss.join('\n') };
}
