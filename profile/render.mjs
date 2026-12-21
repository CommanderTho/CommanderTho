#!/usr/bin/env node
/**
 * Render every profile card twice (light + dark) to profile/cards/*.svg,
 * then write README.md using <picture> with prefers-color-scheme.
 * Everything shown comes from profile/config.json, the uploaded avatar,
 * and profile/data/github.json (or clearly labelled sample data).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseCss } from './lib/anim.mjs';
import { readAvatarGrid } from './lib/avatar.mjs';
import {
  computeStreak,
  formatNumber,
  makeSampleData,
  normalizeFetchedData,
} from './lib/data.mjs';
import { embeddedFontCss } from './lib/fonts.mjs';
import { buildBothPalettes } from './lib/palette.mjs';
import { createContext, esc } from './lib/svg.mjs';

import { buildAbout } from './lib/cards/about.mjs';
import { buildFooter } from './lib/cards/footer.mjs';
import { buildHeader } from './lib/cards/header.mjs';
import { buildLanguages } from './lib/cards/languages.mjs';
import { buildLink } from './lib/cards/links.mjs';
import { buildProject, buildProjectsHeading } from './lib/cards/projects.mjs';
import { buildStack } from './lib/cards/stack.mjs';
import { buildStats } from './lib/cards/stats.mjs';
import { buildStreak } from './lib/cards/streak.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cardsDir = path.join(here, 'cards');
const dataFile = path.join(here, 'data', 'github.json');
const configFile = path.join(here, 'config.json');

const config = JSON.parse(await fs.readFile(configFile, 'utf8'));
const palettes = buildBothPalettes(config.theme);

// ---------- Data: real fetch if present, otherwise labelled sample data ----------
let isSample = false;
let data;
try {
  const raw = JSON.parse(await fs.readFile(dataFile, 'utf8'));
  data = normalizeFetchedData(raw, config.username);
  isSample = data.source === 'sample' || !data.fetchedAt;
} catch (error) {
  if (error.code !== 'ENOENT') {
    console.warn(`Could not use profile/data/github.json (${error.message}); falling back to labelled sample data.`);
  }
  data = normalizeFetchedData(makeSampleData(new Date()), config.username);
  isSample = true;
}

// ---------- Avatar photo from the repo, processed through sharp ----------
const avatarPath = path.join(root, config.avatar?.path ?? 'profile/avatar.jpg');
try {
  await fs.access(avatarPath);
} catch {
  throw new Error(
    `Avatar photo not found at ${path.relative(root, avatarPath)}. ` +
      'Upload your photo as profile/avatar.jpg or profile/avatar.png and update avatar.path in profile/config.json.',
  );
}
const avatarGrid = await readAvatarGrid(root, config.avatar);

// ---------- Helpers ----------
function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

function languageSummary(languages) {
  const total = languages.reduce((sum, lang) => sum + lang.bytes, 0);
  if (total <= 0) return 'no public language bytes yet';
  return languages
    .slice(0, 4)
    .map((lang) => `${lang.name} ${((lang.bytes / total) * 100).toFixed(1)}%`)
    .join(', ');
}

function streakSummary(streak) {
  const current = streak.current.length > 0
    ? `${streak.current.length} ${streak.current.length === 1 ? 'day' : 'days'} (${streak.current.start} to ${streak.current.end})`
    : '0 days';
  const longest = streak.longest.length > 0
    ? `${streak.longest.length} ${streak.longest.length === 1 ? 'day' : 'days'} (${streak.longest.start} to ${streak.longest.end})`
    : '0 days';
  return { current, longest };
}

const sampleSuffix = isSample ? ' (sample data)' : '';
const streak = data.streak ?? computeStreak(data.calendar);
const streakText = streakSummary(streak);
const metrics = [
  ['commits', data.stats.commits],
  ['pull requests', data.stats.pullRequests],
  ['issues', data.stats.issues],
  ['stars', data.stats.stars],
  ['repositories', data.stats.repos],
];

// ---------- Card specifications ----------
const specs = [];

specs.push({
  id: 'header',
  width: 1280,
  height: 420,
  duration: 12,
  group: 'full',
  build: (ctx) => buildHeader(ctx, { config, avatarGrid }),
  title: () => `${config.name} — GitHub profile header`,
  desc: () => `Square-grid accent mosaic portrait of ${config.name}; the name is written in a 5x7 pixel font on a contribution-style square grid. ${config.role}. ${config.location}.`,
  alt: () => `${config.name} — ${config.role} in ${config.location}. Animated square-grid portrait and pixel-square name header.`,
});

specs.push({
  id: 'about',
  width: 1280,
  height: 330,
  duration: 11.5,
  group: 'full',
  build: (ctx) => buildAbout(ctx, { config }),
  title: () => 'About — git log --graph',
  desc: () => `A git log --graph panel: ${config.about.map((item) => `${item.message} (${item.date})`).join('; ')}. The newest commit is HEAD -> main.`,
  alt: () => `Git log graph: ${config.about.map((item) => `${item.message} (${item.date})`).join('; ')}. The newest commit says HEAD -> main.`,
});

specs.push({
  id: 'stack',
  width: 1280,
  height: 280,
  duration: 12,
  group: 'full',
  build: (ctx) => buildStack(ctx, { config }),
  title: () => 'Stack',
  desc: () => `Square tiles that flip in one by one: ${config.stack.join(', ')}. Logos come from simple-icons with a line-icon fallback.`,
  alt: () => `Stack tiles flipping in: ${config.stack.join(', ')}.`,
});

specs.push({
  id: 'stats',
  width: 630,
  height: 360,
  duration: 12,
  group: 'pair',
  build: (ctx) => buildStats(ctx, { data, isSample }),
  title: () => 'GitHub stats',
  desc: () => `Towers of stacked blocks on a log scale: ${metrics.map(([label, value]) => `${formatNumber(value)} ${label}`).join(', ')}.${isSample ? ' Sample data.' : ''}`,
  alt: () => `GitHub stats as stacked block towers: ${metrics.map(([label, value]) => `${formatNumber(value)} ${label}`).join(', ')}${sampleSuffix}.`,
});

specs.push({
  id: 'languages',
  width: 630,
  height: 360,
  duration: 12,
  group: 'pair',
  build: (ctx) => buildLanguages(ctx, { data, isSample }),
  title: () => 'Languages',
  desc: () => `A 10 by 10 square grid where each square is 1% of public language bytes: ${languageSummary(data.languages)}.${isSample ? ' Sample data.' : ''}`,
  alt: () => `Language share as a 10 by 10 square grid filling one percent at a time: ${languageSummary(data.languages)}${sampleSuffix}.`,
});

specs.push({
  id: 'streak',
  width: 1280,
  height: 340,
  duration: 13,
  group: 'full',
  build: (ctx) => buildStreak(ctx, { data, isSample }),
  title: () => 'Contribution streak',
  desc: () => `Full-year contribution graph with the longest streak lighting up day by day. Total contributions: ${formatNumber(streak.totalContributions)}. Current streak: ${streakText.current}. Longest streak: ${streakText.longest}.${isSample ? ' Sample data.' : ''}`,
  alt: () => `Contribution calendar with the longest streak highlighted: ${formatNumber(streak.totalContributions)} total contributions, current streak ${streakText.current}, longest streak ${streakText.longest}${sampleSuffix}.`,
});

specs.push({
  id: 'projects-heading',
  width: 1280,
  height: 96,
  duration: 11.5,
  group: 'full',
  build: (ctx) => buildProjectsHeading(ctx, { config }),
  title: () => 'Projects',
  desc: () => `${config.projects.length} public ${config.projects.length === 1 ? 'repository' : 'repositories'} highlighted on the profile.`,
  alt: () => `Projects heading: ${config.projects.length} public ${config.projects.length === 1 ? 'repository' : 'repositories'}.`,
});

config.projects.forEach((project, index) => {
  specs.push({
    id: index === 0 ? 'project' : `project-${slugify(project.name)}`,
    width: 1280,
    height: 256,
    duration: 12.5,
    group: 'project',
    href: project.url,
    project,
    index,
    build: (ctx) => buildProject(ctx, { project, index }),
    title: () => `${project.name} — project`,
    desc: () => `${project.description} Main language: ${project.language}. Tags: ${project.tags.join(', ')}. ${project.url}`,
    alt: () => `${project.name} — ${project.description} Main language: ${project.language}. Tags: ${project.tags.join(', ')}. Link: ${project.url}`,
  });
});

config.links.forEach((link, index) => {
  specs.push({
    id: index === 0 ? 'links' : `link-${slugify(link.label)}`,
    width: 630,
    height: 156,
    duration: 11.5,
    group: 'link',
    href: link.url,
    link,
    build: (ctx) => buildLink(ctx, { link }),
    title: () => `${link.label} link`,
    desc: () => `A small GitHub button card with the ${link.label} logo, linking to ${link.url}.`,
    alt: () => `${link.label} link button: ${link.url}.`,
  });
});

specs.push({
  id: 'footer',
  width: 1280,
  height: 140,
  duration: 11,
  group: 'full',
  build: (ctx) => buildFooter(ctx, { config }),
  title: () => 'git push origin main',
  desc: () => 'A terminal footer: "$ git push origin main", a bar of squares filling left to right, then "Everything up-to-date".',
  alt: () => 'Terminal footer: git push origin main, a square progress bar filling up, then Everything up-to-date.',
});

const specById = new Map(specs.map((spec) => [spec.id, spec]));
const { minSeconds, maxSeconds } = config.animation;
for (const spec of specs) {
  if (spec.duration < minSeconds || spec.duration > maxSeconds) {
    throw new Error(`Card ${spec.id} cycle ${spec.duration}s is outside the configured ${minSeconds}-${maxSeconds}s range`);
  }
}

// README row layout: full-width cards, 49% pairs, full-width project(s), 23% link button(s).
const rows = [
  { type: 'single', id: 'header' },
  { type: 'single', id: 'about' },
  { type: 'single', id: 'stack' },
  { type: 'pair', ids: ['stats', 'languages'] },
  { type: 'single', id: 'streak' },
  { type: 'single', id: 'projects-heading' },
  ...config.projects.map((project, index) => ({ type: 'single', id: index === 0 ? 'project' : `project-${slugify(project.name)}`, link: project.url })),
  ...config.links.map((link, index) => ({ type: 'single', id: index === 0 ? 'links' : `link-${slugify(link.label)}`, width: '23%', link: link.url })),
  { type: 'single', id: 'footer' },
];

function picture(spec, width) {
  const base = `profile/cards/${spec.id}`;
  return `<picture>
    <source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg">
    <img width="${width}" alt="${esc(spec.alt())}" src="${base}-light.svg">
  </picture>`;
}

const readmeParts = rows.map((row) => {
  if (row.type === 'pair') {
    const [a, b] = row.ids.map((id) => specById.get(id));
    return `<p align="center">\n  ${picture(a, '49%')}${picture(b, '49%')}\n</p>`;
  }
  const spec = specById.get(row.id);
  const width = row.width ?? '100%';
  if (row.link) {
    return `<p align="center">\n  <a href="${esc(row.link)}">\n    ${picture(spec, width)}\n  </a>\n</p>`;
  }
  return `<p align="center">\n  ${picture(spec, width)}\n</p>`;
});

const readme = `<!-- Generated by profile/render.mjs from profile/config.json. Do not edit by hand. -->\n\n${readmeParts.join('\n\n')}\n`;

// ---------- Render all cards, light and dark ----------
await fs.mkdir(cardsDir, { recursive: true });
for (const file of await fs.readdir(cardsDir)) {
  if (file.endsWith('.svg')) await fs.unlink(path.join(cardsDir, file));
}

let totalBytes = 0;
let fileCount = 0;
const report = [];
for (const mode of ['light', 'dark']) {
  const palette = palettes[mode];
  for (const spec of specs) {
    const ctx = createContext({ palette, mode, width: spec.width, height: spec.height });
    const card = await spec.build(ctx);
    const fonts = await embeddedFontCss(ctx.charsByWeight);
    const css = [fonts.css, baseCss(spec.duration), card.css].filter(Boolean).join('\n');
    const title = spec.title();
    const desc = spec.desc();
    const background = `<rect x="0.75" y="0.75" width="${spec.width - 1.5}" height="${spec.height - 1.5}" rx="22" fill="${palette.card}" stroke="${palette.border}" stroke-width="1.5"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}" viewBox="0 0 ${spec.width} ${spec.height}" role="img" aria-labelledby="card-title card-desc" shape-rendering="geometricPrecision">
<title id="card-title">${esc(title)}</title>
<desc id="card-desc">${esc(desc)}</desc>
<style>
${css}
</style>
${background}
${card.body}
</svg>
`;
    const file = path.join(cardsDir, `${spec.id}-${mode}.svg`);
    await fs.writeFile(file, svg, 'utf8');
    const bytes = Buffer.byteLength(svg, 'utf8');
    totalBytes += bytes;
    fileCount += 1;
    report.push({ file: `${spec.id}-${mode}.svg`, bytes, duration: spec.duration, fontBytes: fonts.bytes, glyphs: fonts.glyphs, size: `${spec.width}x${spec.height}` });
  }
}

await fs.writeFile(path.join(root, 'README.md'), readme, 'utf8');

// ---------- Summary ----------
function describePalette(name) {
  const p = palettes[name];
  return `${name}: card ${p.card}, border ${p.border}, text ${p.text}, secondary ${p.secondary}, squares [${p.levels.join(', ')}]`;
}
console.log(`Data: ${isSample ? 'SAMPLE DATA (labelled on cards)' : `GitHub GraphQL data fetched ${data.fetchedAt}`}`);
console.log(`Avatar: ${config.avatar.path} crop ${avatarGrid.crop.size}x${avatarGrid.crop.size}+${avatarGrid.crop.left}+${avatarGrid.crop.top} -> ${avatarGrid.grid}x${avatarGrid.grid} grid, shades used: ${avatarGrid.usedShades.join(', ')}`);
console.log(`Palette ${describePalette('light')}`);
console.log(`Palette ${describePalette('dark')}`);
console.log(`Wrote ${fileCount} SVGs (${(totalBytes / 1024).toFixed(1)} kB total) to profile/cards/ and README.md (${rows.length} rows)`);
for (const row of report) {
  console.log(`  ${row.file.padEnd(31)} ${row.size.padEnd(9)} ${(row.bytes / 1024).toFixed(1).padStart(6)} kB  cycle ${row.duration}s  glyphs ${JSON.stringify(row.glyphs)}`);
}
