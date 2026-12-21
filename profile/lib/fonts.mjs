/**
 * JetBrains Mono (via @fontsource) subset with subset-font to only the glyphs
 * that each card actually uses, then embedded as base64 WOFF2.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const here = path.dirname(fileURLToPath(import.meta.url));
const fontDir = path.resolve(here, '..', '..', 'node_modules', '@fontsource', 'jetbrains-mono', 'files');
const sources = {
  400: path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2'),
  700: path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2'),
};
const sourceCache = new Map();
const subsetCache = new Map();

async function source(weight) {
  if (!sourceCache.has(weight)) {
    sourceCache.set(weight, await fs.readFile(sources[weight]));
  }
  return sourceCache.get(weight);
}

/**
 * @param {Record<number, Set<string>>} charsByWeight
 * @returns {Promise<{css: string, bytes: number, glyphs: Record<string, number>}>}
 */
export async function embeddedFontCss(charsByWeight) {
  const blocks = [];
  const glyphs = {};
  let bytes = 0;

  for (const weight of [400, 700]) {
    const chars = [...(charsByWeight[weight] ?? new Set())].sort();
    if (chars.length === 0) continue;
    const text = chars.join('');
    const key = `${weight}\u0000${text}`;
    if (!subsetCache.has(key)) {
      const subset = await subsetFont(await source(weight), text, {
        targetFormat: 'woff2',
        noHinting: true,
      });
      subsetCache.set(key, subset);
    }
    const subset = subsetCache.get(key);
    bytes += subset.length;
    glyphs[weight] = chars.length;
    blocks.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2')}`,
    );
  }
  return { css: blocks.join('\n'), bytes, glyphs };
}
