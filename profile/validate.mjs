#!/usr/bin/env node
/**
 * Validate everything render.mjs produces:
 *  - XML well-formedness, no scripts / events / SMIL / external resources
 *  - embedded subset fonts only (JetBrains Mono 400 + 700 as WOFF2 data URIs)
 *  - shared CSS cycle inside the configured 10-14s range, keyframes that rest
 *    in their finished state and reduced-motion override
 *  - colours rebuilt only from the configured accent for each mode
 *  - every square/text/dim/alt/README row matches config + data
 * Exits non-zero on the first failing run.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

import {
  computeStreak,
  formatCompact,
  formatNumber,
  formatShortDate,
  normalizeFetchedData,
} from './lib/data.mjs';
import { buildBothPalettes, contrast } from './lib/palette.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cardsDir = path.join(here, 'cards');
const config = JSON.parse(await fs.readFile(path.join(here, 'config.json'), 'utf8'));
const palettes = buildBothPalettes(config.theme);
const SVG_NS = 'http://www.w3.org/2000/svg';

const errors = [];
const checks = [];
let checkCount = 0;
function fail(message) {
  errors.push(message);
}
function expect(condition, message) {
  checkCount += 1;
  if (!condition) fail(message);
  return Boolean(condition);
}
function section(label, fn) {
  const before = errors.length;
  fn();
  checks.push({ label, passed: errors.length === before, added: errors.length - before });
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

// ---------- Data (same precedence as render.mjs) ----------
let isSample = false;
let data;
try {
  const raw = JSON.parse(await fs.readFile(path.join(here, 'data', 'github.json'), 'utf8'));
  data = normalizeFetchedData(raw, config.username);
  isSample = data.source === 'sample' || !data.fetchedAt;
} catch {
  isSample = true;
  data = null;
}
const sampleMode = isSample || !data;

// ---------- Expected card specs ----------
const DIMS = {
  header: [1280, 420],
  about: [1280, 330],
  stack: [1280, 280],
  stats: [630, 360],
  languages: [630, 360],
  streak: [1280, 340],
  'projects-heading': [1280, 96],
  project: [1280, 256],
  links: [630, 156],
  footer: [1280, 140],
};
const projectIds = config.projects.map((project, index) => (index === 0 ? 'project' : `project-${slugify(project.name)}`));
const linkIds = config.links.map((link, index) => (index === 0 ? 'links' : `link-${slugify(link.label)}`));
const allIds = ['header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects-heading', ...projectIds, ...linkIds, 'footer'];
const specById = new Map();
for (const id of ['header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects-heading', 'footer']) {
  specById.set(id, { id, width: DIMS[id][0], height: DIMS[id][1], group: id === 'stats' || id === 'languages' ? 'pair' : 'full' });
}
projectIds.forEach((id, index) => {
  specById.set(id, { id, width: DIMS.project[0], height: DIMS.project[1], group: 'project', project: config.projects[index], index });
});
linkIds.forEach((id, index) => {
  specById.set(id, { id, width: DIMS.links[0], height: DIMS.links[1], group: 'link', link: config.links[index], index });
});
const expectedRows = [
  ['header'],
  ['about'],
  ['stack'],
  ['stats', 'languages'],
  ['streak'],
  ['projects-heading'],
  ...projectIds.map((id) => [id]),
  ...linkIds.map((id) => [id]),
  ['footer'],
];

// ---------- Tiny CSS parsers ----------
function parseDecls(text) {
  const map = new Map();
  for (const part of text.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    if (colon < 0) continue;
    map.set(trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim());
  }
  return map;
}

function extractKeyframes(css) {
  const keyframes = new Map();
  const finder = /@keyframes\s+([A-Za-z0-9_-]+)\s*\{/g;
  let match;
  while ((match = finder.exec(css))) {
    const open = finder.lastIndex - 1;
    let depth = 1;
    let i = open + 1;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') depth -= 1;
      i += 1;
    }
    if (depth !== 0) return { keyframes, broken: match[1] };
    keyframes.set(match[1], css.slice(open + 1, i - 1));
    finder.lastIndex = i;
  }
  return { keyframes, broken: null };
}

function parseFrames(body) {
  const frames = new Map();
  const finder = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = finder.exec(body))) {
    const decls = parseDecls(match[2]);
    for (const selector of match[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!frames.has(selector)) frames.set(selector, new Map());
      const target = frames.get(selector);
      for (const [key, value] of decls) target.set(key, value);
    }
  }
  return frames;
}

/** Text actually inside a <text> element, excluding tooltip <title> children. */
function ownText(el) {
  let out = '';
  for (let child = el.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 3 || child.nodeType === 4) out += String(child.data ?? child.nodeValue ?? '');
  }
  return out;
}

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

/** Every colour must be a palette entry, white, or a mix between two of them. */
function isDerivedColor(hex, baseRgb) {
  const c = hexToRgb(hex);
  for (const a of baseRgb) {
    let closest = 0;
    for (let k = 0; k < 3; k += 1) closest += (c[k] - a[k]) ** 2;
    if (Math.sqrt(closest) <= 1.5) return true;
  }
  for (let i = 0; i < baseRgb.length; i += 1) {
    for (let j = i + 1; j < baseRgb.length; j += 1) {
      const a = baseRgb[i];
      const b = baseRgb[j];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const denom = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      if (denom === 0) continue;
      const t = Math.max(0, Math.min(1, (ac[0] * ab[0] + ac[1] * ab[1] + ac[2] * ab[2]) / denom));
      let d2 = 0;
      for (let k = 0; k < 3; k += 1) d2 += (c[k] - (a[k] + ab[k] * t)) ** 2;
      if (Math.sqrt(d2) <= 2.1) return true;
    }
  }
  return false;
}

function sameWithoutTiming(a, b) {
  const clean = (map) => [...map.entries()].filter(([key]) => key !== 'animation-timing-function').sort(([x], [y]) => x.localeCompare(y));
  const ca = clean(a);
  const cb = clean(b);
  return ca.length === cb.length && ca.every(([key, value], i) => key === cb[i][0] && value === cb[i][1]);
}

function parseClassRules(css) {
  const rules = new Map();
  const finder = /\.([A-Za-z_][\w-]*)\{([^{}]*)\}/g;
  let match;
  while ((match = finder.exec(css))) {
    rules.set(match[1], parseDecls(match[2]));
  }
  return rules;
}

// ---------- SVG validation ----------
const FORBIDDEN_TAGS = new Set([
  'script', 'foreignobject', 'image', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas',
  'animate', 'animatemotion', 'animatetransform', 'set', 'discard', 'a', 'use',
]);
const ALLOWED_TAGS = new Set([
  'svg', 'title', 'desc', 'style', 'defs', 'clippath', 'g', 'rect', 'path', 'text', 'tspan',
]);

function walk(node, out = []) {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 1) {
      out.push(child);
      walk(child, out);
    }
  }
  return out;
}

function validateSvg(fileName, spec, mode, svg) {
  const label = `${fileName}`;
  const meta = { text: '', classes: new Set() };
  const parseIssues = [];
  let doc;
  try {
    const parser = new DOMParser({ onError: (level, message) => parseIssues.push(`${level}: ${message}`) });
    doc = parser.parseFromString(svg, 'image/svg+xml');
  } catch (error) {
    fail(`${label}: XML parse failed: ${error.message}`);
    return meta;
  }
  if (parseIssues.length > 0) fail(`${label}: XML issues: ${parseIssues.join(' | ')}`);
  const rootEl = doc.documentElement;
  if (!rootEl || rootEl.localName !== 'svg') {
    fail(`${label}: root element is not <svg>`);
    return meta;
  }
  const width = Number(rootEl.getAttribute('width'));
  const height = Number(rootEl.getAttribute('height'));
  expect(rootEl.namespaceURI === SVG_NS, `${label}: root must use the SVG namespace`);
  expect(width === spec.width && height === spec.height, `${label}: dimensions ${width}x${height} != ${spec.width}x${spec.height}`);
  expect(rootEl.getAttribute('viewBox') === `0 0 ${spec.width} ${spec.height}`, `${label}: viewBox mismatch`);
  expect(rootEl.getAttribute('role') === 'img', `${label}: role="img" missing`);
  expect(rootEl.getAttribute('aria-labelledby') === 'card-title card-desc', `${label}: aria-labelledby mismatch`);
  expect((rootEl.getAttribute('xmlns') ?? SVG_NS) === SVG_NS, `${label}: xmlns missing`);

  // No inline stylesheet tricks, external xml:base etc.
  for (const attr of ['style', 'xml:base', 'src']) {
    expect(!rootEl.hasAttribute(attr), `${label}: root must not have ${attr}`);
  }

  const elements = walk(doc);
  const ids = new Map();
  const elementCounts = new Map();
  const usedWeights = new Set();
  const textValues = [];
  const usedClasses = new Map();

  for (const el of elements) {
    const name = String(el.localName).toLowerCase();
    elementCounts.set(name, (elementCounts.get(name) ?? 0) + 1);
    expect(!FORBIDDEN_TAGS.has(name), `${label}: forbidden element <${name}>`);
    expect(ALLOWED_TAGS.has(name), `${label}: unexpected element <${name}>`);
    expect(el.namespaceURI === SVG_NS || name === 'svg', `${label}: <${name}> is outside the SVG namespace`);

    const id = el.getAttribute('id');
    if (id) {
      expect(!ids.has(id), `${label}: duplicate id "${id}"`);
      ids.set(id, el);
    }

    for (let i = 0; i < el.attributes.length; i += 1) {
      const attr = el.attributes.item(i);
      const attrName = String(attr.name).toLowerCase();
      const attrValue = String(attr.value);
      expect(!attrName.startsWith('on'), `${label}: event handler attribute ${attr.name} on <${name}>`);
      expect(!['href', 'xlink:href', 'src', 'srcset', 'xml:base', 'style'].includes(attrName), `${label}: forbidden attribute ${attr.name} on <${name}>`);
      expect(!attrName.startsWith('xlink:'), `${label}: xlink attribute ${attr.name} on <${name}>`);
      expect(!/javascript:/i.test(attrValue), `${label}: javascript: URL on <${name}>`);
      if (attrName === 'clip-path') {
        const clip = attrValue.match(/^url\(#([\w-]+)\)$/);
        expect(clip && ids.has(clip[1]), `${label}: clip-path ${attrValue} must reference an internal clipPath`);
      }
    }

    const cls = el.getAttribute('class');
    if (cls) {
      for (const token of cls.split(/\s+/).filter(Boolean)) {
        usedClasses.set(token, (usedClasses.get(token) ?? 0) + 1);
      }
    }

    if (name === 'text') {
      const content = ownText(el);
      textValues.push(content);
      expect(content.trim().length > 0, `${label}: empty <text>`);
      const weight = Number(el.getAttribute('font-weight'));
      expect(weight === 400 || weight === 700, `${label}: unexpected font-weight "${el.getAttribute('font-weight')}" on text "${content}"`);
      if (weight === 400 || weight === 700) usedWeights.add(weight);
      const size = Number(el.getAttribute('font-size'));
      expect(Number.isFinite(size) && size > 0, `${label}: bad font-size on text "${content.slice(0, 24)}"`);
      const family = el.getAttribute('font-family');
      if (family !== null) expect(family.includes('JetBrains Mono'), `${label}: text font-family must be JetBrains Mono`);
      const fill = el.getAttribute('fill');
      expect(Boolean(fill) && fill !== 'none', `${label}: text "${content.slice(0, 24)}" has no fill`);
    }
  }

  meta.text = textValues.join('\n');
  meta.classes = usedClasses;
  meta.width = width;
  meta.height = height;

  // Title + desc: direct children, accessible ids, non-empty.
  const directTitles = [...rootEl.childNodes].filter((node) => node.nodeType === 1 && node.localName === 'title');
  const directDescs = [...rootEl.childNodes].filter((node) => node.nodeType === 1 && node.localName === 'desc');
  expect(directTitles.length === 1 && directTitles[0].getAttribute('id') === 'card-title' && directTitles[0].textContent.trim().length >= 3, `${label}: title#card-title missing or too short`);
  expect(directDescs.length === 1 && directDescs[0].getAttribute('id') === 'card-desc' && directDescs[0].textContent.trim().length > 20, `${label}: desc#card-desc missing or too short`);
  const styles = elements.filter((el) => el.localName === 'style');
  if (!expect(styles.length === 1, `${label}: expected exactly one <style> block, found ${styles.length}`)) return meta;
  const css = styles[0].textContent;

  // ---------- Fonts ----------
  const fontFaces = css.match(/@font-face\{[^}]*\}/g) ?? [];
  expect(fontFaces.length === usedWeights.size, `${label}: ${fontFaces.length} @font-face blocks for weights [${[...usedWeights].join(', ')}]`);
  for (const weight of usedWeights) {
    const face = fontFaces.find((block) => block.includes(`font-weight:${weight};`));
    expect(Boolean(face), `${label}: missing embedded font for weight ${weight}`);
    if (face) {
      expect(face.includes("font-family:'JetBrains Mono'"), `${label}: font ${weight} is not JetBrains Mono`);
      expect(/src:url\(data:font\/woff2;base64,[A-Za-z0-9+/=]{400,}\) format\('woff2'\)/.test(face), `${label}: font ${weight} is not an embedded WOFF2 data URI`);
    }
  }
  for (const face of fontFaces) {
    expect(/^@font-face\{font-family:'JetBrains Mono';font-style:normal;font-weight:(400|700);/.test(face), `${label}: malformed @font-face`);
  }
  expect(!/@import/i.test(css), `${label}: CSS @import is not allowed`);

  // ---------- Keyframes + animation wiring ----------
  const cycleMatch = css.match(/svg\{--cycle:([\d.]+)s\}/);
  const cycle = cycleMatch ? Number(cycleMatch[1]) : NaN;
  expect(Number.isFinite(cycle) && cycle >= config.animation.minSeconds && cycle <= config.animation.maxSeconds, `${label}: cycle ${cycle}s outside ${config.animation.minSeconds}-${config.animation.maxSeconds}s`);
  meta.duration = cycle;
  const reducedMotionRule = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
  expect(css.includes(reducedMotionRule), `${label}: prefers-reduced-motion override missing`);

  const { keyframes, broken } = extractKeyframes(css);
  expect(!broken, `${label}: unterminated @keyframes ${broken}`);
  expect(keyframes.size > 0, `${label}: no @keyframes found`);
  for (const [name, body] of keyframes) {
    const frames = parseFrames(body);
    const first = frames.get('0%');
    const last = frames.get('100%');
    if (!expect(Boolean(first) && Boolean(last), `${label}: keyframes ${name} missing 0% or 100% frame`)) continue;
    const firstOpacity = first.get('opacity');
    const lastOpacity = last.get('opacity');
    expect(firstOpacity !== undefined && firstOpacity === lastOpacity, `${label}: keyframes ${name} rest opacity differs between 0% and 100%`);
    if (firstOpacity === '1') {
      // Normal animations rest fully visible and unchanged at both ends.
      expect(sameWithoutTiming(first, last), `${label}: keyframes ${name} 0% and 100% frames differ`);
      const showFrame = [...frames.values()].some((frame) => frame.get('opacity') === '0');
      expect(showFrame, `${label}: keyframes ${name} never hides before rebuilding`);
    } else {
      expect(firstOpacity === '0', `${label}: keyframes ${name} 0% opacity must be 0 or 1`);
    }
    // Ensure the animation actually moves/scales between keyframes.
    const transforms = new Set([...frames.values()].map((frame) => frame.get('transform')).filter(Boolean));
    expect(transforms.size >= 2, `${label}: keyframes ${name} has no transform movement`);
  }

  const classRules = parseClassRules(css);
  expect(classRules.get('anim')?.get('transform-box') === 'fill-box', `${label}: .anim transform-box missing`);
  expect(classRules.get('anim')?.get('transform-origin') === 'center', `${label}: .anim transform-origin missing`);
  const animatedRules = new Map();
  for (const [name, decls] of classRules) {
    if (decls.has('animation')) animatedRules.set(name, decls.get('animation'));
  }
  expect(animatedRules.size > 0, `${label}: no animated classes`);
  const cssWithoutMotionOverride = css.replace(reducedMotionRule, '');
  const animDeclarations = cssWithoutMotionOverride.match(/animation:/g) ?? [];
  expect(animDeclarations.length === animatedRules.size, `${label}: found ${animDeclarations.length} animation declarations for ${animatedRules.size} rules`);
  for (const [name, value] of animatedRules) {
    const parsed = value.match(/^([A-Za-z0-9_-]+)\s+var\(--cycle\)\s+linear\s+infinite\s+both$/);
    if (!expect(Boolean(parsed), `${label}: class .${name} animation must use var(--cycle) linear infinite both (got "${value}")`)) continue;
    expect(keyframes.has(parsed[1]), `${label}: class .${name} references missing @keyframes ${parsed[1]}`);
  }
  const animatedKeyframes = new Set([...animatedRules.values()].map((value) => value.split(/\s+/)[0]));
  expect(animatedKeyframes.size === keyframes.size, `${label}: ${keyframes.size - animatedKeyframes.size} @keyframes blocks are never used`);
  for (const token of usedClasses.keys()) {
    if (token === 'anim') continue;
    const rule = classRules.get(token);
    expect(Boolean(rule), `${label}: class "${token}" has no CSS rule`);
    expect(Boolean(rule?.has('animation')), `${label}: class "${token}" is not animated`);
  }
  const animUsers = elements.filter((el) => (el.getAttribute('class') ?? '').split(/\s+/).includes('anim'));
  expect(animUsers.length > 0, `${label}: no .anim elements found`);
  for (const el of animUsers) {
    const tokens = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
    expect(tokens.length >= 2, `${label}: .anim element without keyframe bucket class`);
  }

  // Internal URL references only.
  const cssWithoutFonts = css.replace(/url\(data:font\/woff2;base64,[A-Za-z0-9+/=]+\)/g, 'url(DATA_FONT)');
  for (const match of cssWithoutFonts.matchAll(/url\(([^)]*)\)/g)) {
    expect(match[1].startsWith('#') || match[1] === 'DATA_FONT', `${label}: non-embedded url(${match[1].slice(0, 50)}) in CSS`);
  }
  for (const match of cssWithoutFonts.matchAll(/url\(#([\w-]+)\)/g)) {
    expect(ids.has(match[1]), `${label}: url(#${match[1]}) targets a missing id`);
  }
  expect(!/https?:\/\//i.test(styles[0].textContent.replace(/url\(data:font\/woff2;base64,[A-Za-z0-9+/=]+\)/g, '')), `${label}: external URL inside <style>`);

  // ---------- Colours rebuilt from this mode's accent palette ----------
  const palette = palettes[mode];
  const allowedColors = new Set(['#FFFFFF']);
  for (const value of Object.values(palette)) {
    if (typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value)) allowedColors.add(value.toUpperCase());
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry === 'string' && /^#[0-9A-Fa-f]{6}$/.test(entry)) allowedColors.add(entry.toUpperCase());
      }
    }
  }
  const baseRgb = [...allowedColors].map(hexToRgb);
  const usedColors = new Set();
  for (const match of svg.matchAll(/#[0-9A-Fa-f]{6}\b/g)) usedColors.add(match[0].toUpperCase());
  for (const color of usedColors) {
    expect(isDerivedColor(color, baseRgb), `${label}: colour ${color} is not derived from the ${mode} accent palette`);
  }
  expect(usedColors.has(palette.accent.toUpperCase()), `${label}: accent ${palette.accent} is not used`);
  expect(svg.includes(`fill="${palette.card}"`), `${label}: card surface ${palette.card} is not used`);
  if (['header', 'languages', 'streak'].includes(spec.id)) {
    expect(svg.includes(`fill="${palette.levels[0]}"`), `${label}: empty square shade ${palette.levels[0]} is not used`);
  }

  // ---------- Required structure per card ----------
  const batch = (elmName) => elements.filter((el) => el.localName === elmName);
  if (spec.id === 'header') {
    const rects = batch('rect');
    expect(rects.length >= 1600 + 41 * 7, `${label}: header should contain the 40x40 avatar grid and 41x7 name grid`);
    expect(ids.has('name-grid-clip'), `${label}: header sweep clipPath missing`);
    const gridRects = rects.filter((r) => /anim lit-\d+/.test(r.getAttribute('class') ?? ''));
    expect(gridRects.length >= 20, `${label}: header lit name squares missing`);
    const clipped = elements.filter((el) => el.getAttribute('clip-path') === 'url(#name-grid-clip)');
    expect(clipped.length === 1, `${label}: header sweep group must be clipped once`);
  }
  if (spec.id === 'stack') {
    expect(batch('g').some((g) => /anim flip-\d+/.test(g.getAttribute('class') ?? '')), `${label}: stack flip tiles missing`);
  }
  if (spec.id === 'stats') {
    const drops = batch('rect').filter((r) => /anim (d|drop)-\d+/.test(r.getAttribute('class') ?? ''));
    expect(drops.length >= 5, `${label}: stats tower blocks missing`);
  }
  if (spec.id === 'languages') {
    const fills = batch('rect').filter((r) => /anim fill-\d+/.test(r.getAttribute('class') ?? ''));
    const bases = batch('rect').filter((r) => /anim base-\d+/.test(r.getAttribute('class') ?? ''));
    expect(bases.length === 100, `${label}: language grid must have 100 base squares (found ${bases.length})`);
    expect(fills.length === 100, `${label}: language grid must have 100 fill overlays (found ${fills.length})`);
  }
  if (spec.id === 'streak') {
    const cells = batch('rect').filter((r) => /anim p-\d+/.test(r.getAttribute('class') ?? ''));
    expect(cells.length >= 365, `${label}: streak calendar should have a full year of day squares (found ${cells.length})`);
  }
  if (spec.id === 'project') {
    const mosaic = batch('rect').filter((r) => /anim p-\d+/.test(r.getAttribute('class') ?? ''));
    expect(mosaic.length >= 9, `${label}: project mosaic missing`);
  }
  if (spec.id === 'links') {
    expect(batch('g').some((g) => /anim flip-\d+/.test(g.getAttribute('class') ?? '')), `${label}: link logo tile flip missing`);
  }
  if (spec.id === 'footer') {
    const track = batch('rect').filter((r) => /anim track-\d+/.test(r.getAttribute('class') ?? ''));
    const fill = batch('rect').filter((r) => /anim fill-\d+/.test(r.getAttribute('class') ?? ''));
    expect(track.length === 60 && fill.length === 60, `${label}: footer square progress bar should have 60 track + 60 fill squares (found ${track.length}/${fill.length})`);
  }

  return meta;
}

// ---------- Read README + SVG files ----------
const readText = (file) => fs.readFile(file, 'utf8').then((text) => text.replace(/\r\n/g, '\n'));
let readme = '';
try {
  readme = await readText(path.join(root, 'README.md'));
} catch (error) {
  fail(`README.md not readable: ${error.message}`);
}
let cardFiles = [];
try {
  cardFiles = (await fs.readdir(cardsDir)).sort();
} catch (error) {
  fail(`profile/cards not readable: ${error.message}`);
}

// Check exact file set.
const expectedFiles = allIds.flatMap((id) => [`${id}-light.svg`, `${id}-dark.svg`]).sort();
section('card files', () => {
  const extra = cardFiles.filter((file) => !expectedFiles.includes(file));
  const missing = expectedFiles.filter((file) => !cardFiles.includes(file));
  expect(extra.length === 0, `unexpected files in profile/cards: ${extra.join(', ')}`);
  expect(missing.length === 0, `missing rendered cards: ${missing.join(', ')}`);
});

const svgTexts = new Map();
const metaByFile = new Map();
for (const fileName of expectedFiles) {
  let svg;
  try {
    svg = await readText(path.join(cardsDir, fileName));
  } catch {
    continue;
  }
  svgTexts.set(fileName, svg);
  const id = fileName.replace(/-(light|dark)\.svg$/, '');
  const mode = fileName.includes('-dark.svg') ? 'dark' : 'light';
  const spec = specById.get(id);
  const meta = validateSvg(fileName, spec, mode, svg);
  metaByFile.set(fileName, meta);
  if (svg.length > 600 * 1024) fail(`${fileName}: unusually large (${(svg.length / 1024).toFixed(0)} kB)`);
}

// Pair-level checks: light/dark share structure and stay different.
section('structure + resources', () => {
  for (const id of allIds) {
    const light = svgTexts.get(`${id}-light.svg`);
    const dark = svgTexts.get(`${id}-dark.svg`);
    if (!light || !dark) continue;
    expect(light !== dark, `${id}: light and dark files are identical`);
    expect(!/<script\b/i.test(light) && !/<script\b/i.test(dark), `${id}: contains a script tag`);
    expect(!/<(animate|set|animateTransform|animateMotion)\b/i.test(light), `${id}: SMIL animation is not allowed`);
    const lm = metaByFile.get(`${id}-light.svg`);
    const dm = metaByFile.get(`${id}-dark.svg`);
    expect(lm?.duration === dm?.duration, `${id}: light/dark cycle durations differ`);
    expect(JSON.stringify([...(lm?.classes.keys() ?? [])].sort()) === JSON.stringify([...(dm?.classes.keys() ?? [])].sort()), `${id}: light/dark animated class sets differ`);
    expect(lm?.text.replace(/\s+/g, ' ') === dm?.text.replace(/\s+/g, ' '), `${id}: light/dark visible text differs`);
  }
});

// Cycle range 10-14s and variety across cards.
const durations = [...new Set([...metaByFile.values()].map((m) => m.duration))];
for (const duration of durations) {
  expect(duration >= 10 && duration <= 14, `cycle ${duration}s is outside 10-14s`);
}

// ---------- Content checks ----------
const svgText = (id) => metaByFile.get(`${id}-light.svg`)?.text ?? '';
section('card content', () => {
  // Header
  const header = svgText('header');
  for (const expected of ["HELLO, I'M", config.role, config.location, `Started in ${config.started}`]) {
    expect(header.includes(expected), `header: missing "${expected}"`);
  }
  expect(metaByFile.get('header-light.svg')?.classes.has('sweep') === true, 'header: sweep animation missing');

  // About
  const about = svgText('about');
  const commits = (config.about ?? []).slice(0, 3);
  for (const item of commits) {
    expect(about.includes(item.message), `about: missing commit message "${item.message}"`);
    expect(about.includes(item.date), `about: missing commit date "${item.date}"`);
  }
  expect(about.includes('(HEAD -> main)'), 'about: newest commit must show (HEAD -> main)');
  const hashes = [...about.matchAll(/\b[0-9a-f]{7}\b/g)].map((m) => m[0]);
  expect(hashes.length === commits.length, `about: expected ${commits.length} 7-character hashes, found ${hashes.length}`);
  expect(new Set(hashes).size === hashes.length, 'about: commit hashes should differ per message');

  // Stack
  const stack = svgText('stack');
  for (const tool of config.stack) expect(stack.includes(tool), `stack: missing "${tool}"`);

  // Projects heading
  const projHeading = svgText('projects-heading');
  const repoWord = config.projects.length === 1 ? 'REPOSITORY' : 'REPOSITORIES';
  expect(projHeading.includes('PROJECTS'), 'projects-heading: missing PROJECTS');
  expect(projHeading.includes(`${String(config.projects.length).padStart(2, '0')} ${repoWord}`), `projects-heading: missing count label ${config.projects.length} ${repoWord}`);

  // Projects
  config.projects.forEach((project, index) => {
    const id = projectIds[index];
    const text = svgText(id);
    expect(text.includes(project.name), `${id}: missing project name`);
    expect(text.includes(project.language), `${id}: missing language`);
    expect(text.includes(String(project.url).replace(/^https?:\/\//, '').replace(/\/$/, '')), `${id}: missing displayed URL`);
    for (const tag of project.tags ?? []) expect(text.includes(`#${tag}`), `${id}: missing tag #${tag}`);
    const flat = text.replace(/\s+/g, ' ');
    for (const word of String(project.description).split(/\s+/)) {
      expect(flat.includes(word.replace(/\.$/, '')), `${id}: description word "${word}" missing`);
    }
  });

  // Links
  config.links.forEach((link, index) => {
    const id = linkIds[index];
    const text = svgText(id);
    expect(text.includes(link.label), `${id}: missing link label`);
    expect(text.includes(String(link.url).replace(/^https?:\/\//, '').replace(/\/$/, '')), `${id}: missing link handle`);
  });

  // Footer
  const footer = svgText('footer');
  expect(footer.includes('git push origin main'), 'footer: missing git push command');
  expect(footer.includes('Everything up-to-date'), 'footer: missing Everything up-to-date');
});

// Data-driven checks (stats / languages / streak), only when real/sample data is loaded.
if (data) {
  section('data labels', () => {
    const stats = svgText('stats');
    for (const label of ['commits', 'PRs', 'issues', 'stars', 'repos']) {
      expect(stats.split('\n').includes(label), `stats: axis label "${label}" missing`);
    }
    const statNumbers = ['commits', 'pullRequests', 'issues', 'stars', 'repos'].map((key) => {
      const value = Math.max(0, Math.round(Number(data.stats[key]) || 0));
      return value >= 10000 ? formatCompact(value) : formatNumber(value);
    });
    const numericTexts = stats.split('\n').filter((line) => /^\d[\d,.]*[kM]?$/.test(line));
    expect(statNumbers.every((n) => numericTexts.includes(n)), `stats: expected values ${statNumbers.join(', ')} on towers, found ${numericTexts.join(', ')}`);

    const languages = svgText('languages');
    const raw = (data.languages ?? []).filter((lang) => lang.bytes > 0).sort((a, b) => b.bytes - a.bytes);
    if (raw.length === 0) {
      expect(languages.includes('No language bytes yet'), 'languages: empty-data message missing');
    } else {
      const top = raw.slice(0, 4);
      for (const lang of top) expect(languages.includes(lang.name.slice(0, Math.max(8, lang.name.length - 3))), `languages: legend entry for ${lang.name} missing`);
      if (raw.length > 4) expect(languages.includes('Other'), 'languages: "Other" bucket missing for >4 languages');
    }

    const streak = data.streak ?? computeStreak(data.calendar);
    const streakText = svgText('streak');
    expect(streakText.includes(formatNumber(streak.totalContributions)), `streak: total contributions ${streak.totalContributions} missing`);
    for (const label of ['TOTAL CONTRIBUTIONS', 'CURRENT STREAK', 'LONGEST STREAK', 'longest streak']) {
      expect(streakText.includes(label), `streak: "${label}" missing`);
    }
    const n = Math.max(0, Math.round(streak.current.length || 0));
    const m = Math.max(0, Math.round(streak.longest.length || 0));
    expect(streakText.split('\n').includes(String(n)), `streak: current streak length ${n} missing`);
    expect(streakText.split('\n').includes(String(m)), `streak: longest streak length ${m} missing`);
    if (streak.current.length === 1) expect(streakText.includes(formatShortDate(streak.current.end)), 'streak: current streak date missing');
    if (streak.longest.length === 1) expect(streakText.includes(formatShortDate(streak.longest.end)), 'streak: longest streak date missing');
  });

  section('sample data labels', () => {
    const chips = ['stats', 'languages', 'streak'].map((id) => [id, svgText(id).includes('Sample data')]);
    if (sampleMode) {
      for (const [id, hasChip] of chips) expect(hasChip, `${id}: sample data must show the "Sample data" label`);
    } else {
      for (const [id, hasChip] of chips) expect(!hasChip, `${id}: real fetched data must not be labelled sample`);
      for (const id of allIds) expect(!svgText(id).includes('Sample data'), `${id}: real fetched data must not show a Sample data label`);
    }
  });
}

// ---------- README validation ----------
section('README.md', () => {
  const pictureRe = /<picture>\s*<source media="\(prefers-color-scheme: dark\)" srcset="(profile\/cards\/([a-z0-9-]+)-dark\.svg)">\s*<img width="([^"]+)" alt="([^"]*)" src="(profile\/cards\/([a-z0-9-]+)-light\.svg)">\s*<\/picture>/g;
  const pictures = [...readme.matchAll(pictureRe)].map((m) => ({
    raw: m[0],
    dark: m[1],
    darkId: m[2],
    width: m[3],
    alt: m[4],
    light: m[5],
    lightId: m[6],
    index: m.index,
  }));
  expect(pictures.length === allIds.length, `README: expected ${allIds.length} <picture> cards, found ${pictures.length}`);
  expect((readme.match(/<picture>/g) ?? []).length === pictures.length, 'README: some <picture> blocks have unexpected markup');
  expect((readme.match(/<img\b/g) ?? []).length === pictures.length, 'README: unexpected <img> tags');
  expect((readme.match(/<source\b/g) ?? []).length === pictures.length, 'README: unexpected <source> tags');
  const seenIds = new Set();
  for (const pic of pictures) {
    const spec = specById.get(pic.lightId);
    if (!expect(Boolean(spec), `README: references unknown card "${pic.lightId}"`)) continue;
    expect(pic.darkId === pic.lightId, `README: dark/light ids differ (${pic.darkId} vs ${pic.lightId})`);
    expect(!seenIds.has(pic.lightId), `README: card "${pic.lightId}" is used more than once`);
    seenIds.add(pic.lightId);
    const expectedWidth = spec.group === 'pair' ? '49%' : spec.group === 'link' ? '23%' : '100%';
    expect(pic.width === expectedWidth, `README: ${pic.lightId} width should be ${expectedWidth}, found ${pic.width}`);
    expect(pic.alt.trim().length >= 20, `README: ${pic.lightId} alt text is too short`);
    expect(!/[<>]/.test(pic.alt.replace(/&(?:amp|lt|gt|quot|apos);/g, '')), `README: ${pic.lightId} alt has unescaped markup`);
    expect(cardFiles.includes(`${pic.lightId}-light.svg`) && cardFiles.includes(`${pic.lightId}-dark.svg`), `README: ${pic.lightId} image file missing`);
  }
  expect(allIds.every((id) => seenIds.has(id)), `README: missing cards: ${allIds.filter((id) => !seenIds.has(id)).join(', ')}`);

  // Paragraph rows: exact order and pairing; project/link wrapped in <a>.
  const paragraphs = [...readme.matchAll(/<p align="center">\n([\s\S]*?)\n<\/p>/g)].map((m) => m[1]);
  expect(paragraphs.length === expectedRows.length, `README: expected ${expectedRows.length} centered rows, found ${paragraphs.length}`);
  const anchors = [];
  expectedRows.forEach((row, index) => {
    const block = paragraphs[index];
    if (block === undefined) { fail(`README: missing row ${index}`); return; }
    const ids = [...block.matchAll(pictureRe)].map((m) => m[6]);
    expect(JSON.stringify(ids) === JSON.stringify(row), `README: row ${index + 1} should be [${row.join(', ')}], found [${ids.join(', ')}]`);
    for (const anchor of block.matchAll(/<a href="([^"]+)">\s*(<picture>[\s\S]*?<\/picture>)\s*<\/a>/g)) {
      const innerId = [...anchor[2].matchAll(pictureRe)][0]?.[6];
      anchors.push({ id: innerId, href: anchor[1] });
    }
    if (row.length === 2) {
      // pair cards are adjacent with no whitespace between the two picture blocks
      expect(block.includes('</picture><picture>'), 'README: pair cards should sit adjacent (49% + 49%)');
    }
    const spec = specById.get(row[0]);
    if (spec?.group === 'project') {
      const anchor = anchors.find((a) => a.id === spec.id);
      expect(anchor?.href === spec.project.url, `README: ${spec.id} must be wrapped in <a href="${spec.project.url}">`);
      expect(!block.includes('</a></picture>') && block.includes('<a href='), `README: ${spec.id} link wrapper malformed`);
      const outside = block.replace(/<a href="[^"]+">\s*<picture>[\s\S]*?<\/picture>\s*<\/a>/, '');
      expect(!outside.includes('<picture>') && !outside.includes('<a '), `README: ${spec.id} row must contain only the linked picture`);
    } else if (spec?.group === 'link') {
      const anchor = anchors.find((a) => a.id === spec.id);
      expect(anchor?.href === spec.link.url, `README: ${spec.id} must be wrapped in <a href="${spec.link.url}">`);
      const outside = block.replace(/<a href="[^"]+">\s*<picture>[\s\S]*?<\/picture>\s*<\/a>/, '');
      expect(!outside.includes('<picture>') && !outside.includes('<a '), `README: ${spec.id} row must contain only the linked picture`);
    } else {
      expect(!block.includes('<a '), `README: ${row[0]} row must not be wrapped in <a>`);
    }
  });
  expect(anchors.length === config.projects.length + config.links.length, `README: expected ${config.projects.length + config.links.length} linked cards, found ${anchors.length}`);
  expect(!/(?:src|srcset)="(?:https?:)?\/\//.test(readme), 'README: images must be local relative files');
  expect(!/href="javascript:/i.test(readme), 'README: javascript: link found');
  expect(readme.trimStart().startsWith('<!-- Generated by profile/render.mjs'), 'README: generated-by comment missing');
});

// ---------- Palette contrast ----------
section('palette contrast', () => {
  for (const mode of ['light', 'dark']) {
    const p = palettes[mode];
    const textContrast = contrast(p.text, p.card);
    const secondaryContrast = contrast(p.secondary, p.card);
    const accentContrast = contrast(p.accent, p.card);
    expect(textContrast >= 7, `${mode}: text/card contrast ${textContrast.toFixed(2)} < 7`);
    expect(secondaryContrast >= 4.5, `${mode}: secondary/card contrast ${secondaryContrast.toFixed(2)} < 4.5`);
    expect(accentContrast >= 3.5, `${mode}: accent/card contrast ${accentContrast.toFixed(2)} < 3.5`);
  }
});

// ---------- Report ----------
for (const item of checks) {
  if (!item.passed) console.log(`  FAIL  ${item.label} (${item.added} issue${item.added === 1 ? '' : 's'})`);
}
if (errors.length > 0) {
  console.error(`\nValidation failed with ${errors.length} issue${errors.length === 1 ? '' : 's'}:`);
  for (const error of errors.slice(0, 60)) console.error(` - ${error}`);
  if (errors.length > 60) console.error(` ... and ${errors.length - 60} more`);
  process.exit(1);
}
const totalKb = [...svgTexts.values()].reduce((sum, svg) => sum + Buffer.byteLength(svg, 'utf8'), 0) / 1024;
console.log(`Validated ${expectedFiles.length} SVGs (${totalKb.toFixed(0)} kB), README.md, and palettes: ${checkCount} checks passed.`);
console.log(`  data: ${sampleMode ? 'SAMPLE (labelled on stats/languages/streak)' : `fetched GitHub data ${data.fetchedAt}`}`);
console.log(`  cycles: ${durations.sort((a, b) => a - b).join('s, ')}s (allowed ${config.animation.minSeconds}-${config.animation.maxSeconds}s)`);
console.log('  cards: no scripts, events, SMIL, external URLs or raster images; embedded JetBrains Mono 400/700 subset fonts only');
console.log('  animation: CSS keyframes only, loop-synchronised var(--cycle), finished resting frame, prefers-reduced-motion disables motion');
console.log('  contrast: light text/card ' + contrast(palettes.light.text, palettes.light.card).toFixed(2) + ', dark text/card ' + contrast(palettes.dark.text, palettes.dark.card).toFixed(2));
