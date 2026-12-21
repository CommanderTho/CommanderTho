/**
 * Logos come from simple-icons. If a label has no brand logo, a simple line
 * icon is drawn instead (the `fallbackIcon` path below).
 */
import * as simpleIcons from 'simple-icons';

const iconsByTitle = new Map();
for (const icon of Object.values(simpleIcons)) {
  if (icon && typeof icon === 'object' && icon.title && icon.path) {
    iconsByTitle.set(icon.title.toLowerCase(), icon);
  }
}

export function findBrandIcon(label) {
  const key = String(label).trim().toLowerCase();
  if (iconsByTitle.has(key)) return iconsByTitle.get(key);
  // A few friendly aliases for common stack/link labels.
  const aliases = {
    'node': 'node.js',
    'nodejs': 'node.js',
    'node.js': 'node.js',
    'c++': 'c++',
    'cpp': 'c++',
    'github': 'github',
    'gh': 'github',
  };
  const alias = aliases[key];
  return alias ? iconsByTitle.get(alias) ?? null : null;
}

/** Filled simple-icons brand mark scaled into a size x size box. */
export function brandIcon(label, x, y, size, fill) {
  const icon = findBrandIcon(label);
  if (!icon) return fallbackLineIcon(label, x, y, size, fill);
  const scale = size / 24;
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="${fill}" aria-hidden="true"><path d="${icon.path}"/></g>`;
}

/**
 * Simple line icon for labels without a simple-icons logo.
 * A neat rounded-square outline with a terminal chevron/underscore inside.
 */
export function fallbackLineIcon(label, x, y, size, color) {
  const inset = size * 0.12;
  const inner = size - inset * 2;
  const scale = inner / 24;
  const sw = Math.max(1.4, size * 0.075) / scale;
  void label;
  return `<g transform="translate(${x + inset} ${y + inset}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="1.5" y="1.5" width="21" height="21" rx="3.2"/>
    <path d="M7.5 9.2 10.8 12l-3.3 2.8"/>
    <path d="M12.8 15.2h4.2"/>
  </g>`;
}

/** Extra custom line icons (not brand logos) drawn with strokes. */
export function lineIcon(name, x, y, size, color, strokeWidth) {
  const sw = strokeWidth ?? Math.max(1.5, size * 0.09);
  const paths = {
    pin: [
      'M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z',
      'M12 12.3a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z',
    ],
    'arrow-up-right': ['M7 17 17 7', 'M8.5 7H17v8.5'],
    check: ['M5 12.5 9.8 17.2 19 7.5'],
    branch: ['M7 4v10.5a4 4 0 0 0 4 4h5', 'M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M7 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z', 'M19 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z'],
    star: ['M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8L12 3.6Z'],
    repo: ['M5 4.5h11a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2V4.5Z', 'M5 16.5h13', 'M9 8.5h5'],
    arrow: ['M5 12h13', 'M13 6.5 18.5 12 13 17.5'],
  };
  const d = paths[name] ?? paths.arrow;
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="${(sw / (size / 24)).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d.map((p) => `<path d="${p}"/>`).join('')}</g>`;
}

export function iconNames() {
  return [...iconsByTitle.keys()];
}
