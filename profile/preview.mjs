#!/usr/bin/env node
/**
 * Zero-dependency local preview server for the generated profile README.
 *
 *   npm run preview            -> http://localhost:4173/
 *   PORT=4180 npm run preview  -> custom port
 *
 * The page shows the same rows as README.md twice, at GitHub's 880px README
 * content width: one pane in light mode and one in dark mode, with the SVGs
 * running their CSS animations live. Only README.md and profile/cards/*.svg
 * are served; nothing else in the repository is exposed.
 */
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cardsDir = path.join(here, 'cards');
const readmePath = path.join(root, 'README.md');
const configPath = path.join(here, 'config.json');

const PORT = Number(process.env.PORT || process.argv[2] || 4173);
const HOST = '127.0.0.1';
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`Invalid port: ${process.env.PORT || process.argv[2]}. Use a number between 1 and 65535.`);
  process.exit(1);
}

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const PICTURE_RE = /<picture>\s*<source media="\(prefers-color-scheme: dark\)" srcset="([^"]+)">\s*<img width="([^"]+)" alt="([^"]*)" src="([^"]+)">\s*<\/picture>/g;

/** Turn README <picture> blocks into single-theme <img> tags for one pane. */
function themeMarkup(readme, theme, versions) {
  return readme
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(PICTURE_RE, (_match, darkSrc, width, alt, lightSrc) => {
      const src = theme === 'dark' ? darkSrc : lightSrc;
      const version = versions.get(path.basename(src));
      const suffix = version ? `?v=${encodeURIComponent(version)}` : '';
      return `<img width="${width}" alt="${alt}" src="/${src.replace(/^\/+/, '')}${suffix}">`;
    })
    .trim();
}

async function cardVersions() {
  const versions = new Map();
  let entries = [];
  try {
    entries = await fs.readdir(cardsDir);
  } catch {
    return versions;
  }
  for (const entry of entries) {
    if (!entry.endsWith('.svg')) continue;
    try {
      const stat = await fs.stat(path.join(cardsDir, entry));
      versions.set(entry, Math.round(stat.mtimeMs).toString(36));
    } catch {
      // A missing card is reported by validate.mjs; the preview simply shows a broken image.
    }
  }
  return versions;
}

function pane(theme, markup) {
  const label = theme === 'light' ? 'Light' : 'Dark';
  const scheme = theme === 'light' ? 'prefers-color-scheme: light' : 'prefers-color-scheme: dark';
  return `      <section class="pane ${theme}" aria-label="${label} mode preview">
        <div class="pane-head">
          <div class="pane-title"><span class="swatch" aria-hidden="true"></span><span class="mode">${label}</span><span class="scheme">${scheme}</span></div>
          <span class="ruler">880 px README width</span>
        </div>
        <div class="readme gh">
${markup.replace(/^/gm, '          ')}
        </div>
      </section>`;
}

async function renderPage() {
  let config = { name: 'Profile', username: 'CommanderTho', role: '', location: '' };
  try {
    config = { ...config, ...JSON.parse(await fs.readFile(configPath, 'utf8')) };
  } catch {
    // Fall back to generic labels.
  }
  let readme = '';
  let readmeError = '';
  try {
    readme = await fs.readFile(readmePath, 'utf8');
  } catch (error) {
    readmeError = `README.md is not ready yet (${error.code ?? error.message}). Run "npm run render" first.`;
  }
  const versions = await cardVersions();
  const panes = readmeError
    ? `<p class="error">${esc(readmeError)}</p>`
    : `${pane('light', themeMarkup(readme, 'light', versions))}\n${pane('dark', themeMarkup(readme, 'dark', versions))}`;
  const subtitle = [config.role, config.location].filter(Boolean).join(' · ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(config.name)} · GitHub README preview</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232563EB'/%3E%3Crect x='7' y='7' width='8' height='8' rx='2' fill='%23fff'/%3E%3Crect x='17' y='7' width='8' height='8' rx='2' fill='%23fff' opacity='.55'/%3E%3Crect x='7' y='17' width='8' height='8' rx='2' fill='%23fff' opacity='.8'/%3E%3Crect x='17' y='17' width='8' height='8' rx='2' fill='%23fff' opacity='.38'/%3E%3C/svg%3E">
<style>
  :root {
    color-scheme: light;
    --page: #EDF1F8;
    --ink: #0B1730;
    --muted: #52658A;
    --line: #D5DEEE;
    --panel: #FFFFFF;
    --accent: #2563EB;
    --shadow: 0 18px 44px rgba(17, 39, 84, 0.10), 0 2px 6px rgba(17, 39, 84, 0.06);
  }
  * { box-sizing: border-box; }
  html { background: var(--page); }
  body {
    margin: 0;
    min-height: 100vh;
    color: var(--ink);
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    background:
      radial-gradient(1100px 360px at 12% -8%, rgba(37, 99, 235, 0.10), transparent 62%),
      radial-gradient(900px 300px at 92% -12%, rgba(79, 141, 255, 0.10), transparent 60%),
      var(--page);
  }
  a { color: inherit; }
  .top {
    max-width: 1920px;
    margin: 0 auto;
    padding: 26px 24px 8px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 18px 24px;
    flex-wrap: wrap;
  }
  .brand { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .mark {
    flex: none;
    width: 42px; height: 42px;
    border-radius: 12px;
    background: linear-gradient(145deg, #3B82F6, #1C4BB4);
    box-shadow: 0 8px 18px rgba(37, 99, 235, 0.28);
    display: grid;
    grid-template-columns: repeat(2, 9px);
    grid-template-rows: repeat(2, 9px);
    gap: 3px;
    place-content: center;
  }
  .mark i { display: block; background: #FFFFFF; border-radius: 2.5px; }
  .mark i:nth-child(2) { opacity: 0.55; }
  .mark i:nth-child(3) { opacity: 0.8; }
  .mark i:nth-child(4) { opacity: 0.38; }
  h1 { margin: 0; font-size: 21px; line-height: 1.2; letter-spacing: -0.015em; font-weight: 750; }
  .sub { margin: 5px 0 0; color: var(--muted); font-size: 13.5px; line-height: 1.45; }
  .sub code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12.5px;
    background: rgba(37, 99, 235, 0.08);
    color: #1E48A8;
    padding: 1px 6px;
    border-radius: 6px;
  }
  .actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .chip, .btn {
    display: inline-flex; align-items: center; gap: 7px;
    height: 34px; padding: 0 13px;
    border-radius: 10px;
    font-size: 13px; font-weight: 650;
    text-decoration: none;
    white-space: nowrap;
  }
  .chip { color: var(--muted); background: rgba(255, 255, 255, 0.66); border: 1px solid var(--line); font-weight: 550; }
  .chip b { color: var(--ink); font-weight: 700; }
  .btn { color: #FFFFFF; background: #1D4ED8; border: 1px solid #1D4ED8; box-shadow: 0 4px 12px rgba(29, 78, 216, 0.22); }
  .btn:hover { background: #1A45C0; }
  .btn.ghost { color: var(--ink); background: #FFFFFF; border-color: var(--line); box-shadow: none; }
  .btn.ghost:hover { border-color: #B8C6E2; background: #F8FAFF; }
  .btn:focus-visible { outline: 3px solid rgba(37, 99, 235, 0.35); outline-offset: 2px; }
  .panes {
    max-width: 1920px;
    margin: 0 auto;
    padding: 16px 12px 24px;
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    align-items: flex-start;
    justify-content: center;
  }
  .pane {
    flex: none;
    width: 922px;
    max-width: 100%;
    border-radius: 18px;
    padding: 20px 20px 14px;
    border: 1px solid transparent;
  }
  .pane.light {
    background: #FFFFFF;
    border-color: #D7DFEE;
    color: #0B1730;
    box-shadow: var(--shadow);
  }
  .pane.dark {
    background: #0D1117;
    border-color: #263043;
    color: #E6EDF3;
    box-shadow: 0 18px 44px rgba(3, 7, 18, 0.42), 0 2px 6px rgba(3, 7, 18, 0.30);
  }
  .pane-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 16px;
    padding-bottom: 12px;
  }
  .pane.light .pane-head { border-bottom: 1px solid #E6ECF7; }
  .pane.dark .pane-head { border-bottom: 1px solid #1F293A; }
  .pane-title { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .swatch { width: 11px; height: 11px; border-radius: 3px; flex: none; }
  .pane.light .swatch { background: #2563EB; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
  .pane.dark .swatch { background: #4F8DFF; box-shadow: 0 0 0 3px rgba(79, 141, 255, 0.16); }
  .mode { font-size: 14px; font-weight: 750; letter-spacing: 0.01em; }
  .scheme {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11.5px;
    color: var(--muted);
  }
  .pane.dark .scheme { color: #8FA6C9; }
  .ruler {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    letter-spacing: 0.02em;
    padding: 4px 8px;
    border-radius: 7px;
    white-space: nowrap;
  }
  .pane.light .ruler { color: #4464AD; background: #F1F5FD; border: 1px solid #DCE6F9; }
  .pane.dark .ruler { color: #A6C5FD; background: #151F31; border: 1px solid #243350; }
  .readme { width: 880px; max-width: 100%; margin: 0 auto; }
  .gh p { margin: 0 0 16px; text-align: center; line-height: 0; }
  .gh p:last-child { margin-bottom: 4px; }
  .gh img { display: inline-block; max-width: 100%; height: auto; vertical-align: middle; border: 0; }
  .gh a { text-decoration: none; }
  .gh a:focus-visible { outline: 3px solid rgba(37, 99, 235, 0.45); outline-offset: 4px; border-radius: 12px; }
  .pane.dark .gh a:focus-visible { outline-color: rgba(79, 141, 255, 0.6); }
  .error {
    margin: 30px auto;
    max-width: 640px;
    padding: 18px 20px;
    border-radius: 12px;
    background: #FFFFFF;
    border: 1px solid var(--line);
    color: #8A1C1C;
    font-size: 14px;
  }
  .foot {
    max-width: 1860px;
    margin: 0 auto;
    padding: 0 24px 34px;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.6;
    text-align: center;
  }
  .foot code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
  @media (max-width: 500px) {
    .top { padding: 18px 14px 4px; }
    .panes { padding: 12px 8px 18px; gap: 16px; }
    .pane { padding: 14px 10px 8px; border-radius: 14px; }
  }
  @media (prefers-reduced-motion: reduce) { .btn { transition: none; } }
</style>
</head>
<body>
  <header class="top">
    <div class="brand">
      <div class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div>
        <h1>${esc(config.name)} · GitHub README preview</h1>
        <p class="sub">${esc(subtitle || config.username)} — light and dark side by side at GitHub's <code>880&nbsp;px</code> README width, with live CSS-only SVG cards.</p>
      </div>
    </div>
    <nav class="actions" aria-label="Preview actions">
      <span class="chip"><b>${readme ? (readme.match(/<picture>/g) ?? []).length : 0}</b> cards × 2 modes</span>
      <span class="chip">CSS keyframes only</span>
      <a class="btn ghost" href="/README.md" target="_blank" rel="noopener">README.md</a>
      <a class="btn" href="/">Reload cards</a>
    </nav>
  </header>
  <main class="panes">
${panes}
  </main>
  <p class="foot">
    Served locally from <code>profile/cards/*.svg</code> · loops run on each card's own <code>--cycle</code> (11–13 s), resting in the finished state ·
    with <code>prefers-reduced-motion</code> the cards stay still. Source: <code>README.md</code>.
  </p>
</body>
</html>
`;
}

function send(res, status, headers, body, headOnly) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  if (headOnly) res.end();
  else res.end(body);
}
function sendText(res, status, text, headOnly, extra = {}) {
  send(res, status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra }, text, headOnly);
}

const CARD_RE = /^\/profile\/cards\/([a-z0-9]+(?:-[a-z0-9]+)*-(?:light|dark))\.svg$/;

const server = http.createServer(async (req, res) => {
  const headOnly = req.method === 'HEAD';
  try {
    if (req.method !== 'GET' && !headOnly) {
      sendText(res, 405, 'Method Not Allowed\n', false, { Allow: 'GET, HEAD' });
      return;
    }
    const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/' || pathname === '/index.html') {
      send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, await renderPage(), headOnly);
      return;
    }
    if (pathname === '/healthz') {
      send(res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify({ ok: true, service: 'profile-preview' }), headOnly);
      return;
    }
    if (pathname === '/favicon.ico') {
      send(res, 204, { 'Cache-Control': 'public, max-age=86400' }, '', headOnly);
      return;
    }
    if (pathname === '/README.md') {
      try {
        const markdown = await fs.readFile(readmePath, 'utf8');
        send(res, 200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' }, markdown, headOnly);
      } catch {
        sendText(res, 404, 'README.md not found. Run "npm run render" first.\n', headOnly);
      }
      return;
    }
    const cardMatch = pathname.match(CARD_RE);
    if (cardMatch) {
      const file = path.join(cardsDir, `${cardMatch[1]}.svg`);
      try {
        const svg = await fs.readFile(file);
        send(res, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' }, svg, headOnly);
      } catch {
        sendText(res, 404, `Card not found: ${cardMatch[1]}.svg\n`, headOnly);
      }
      return;
    }
    sendText(res, 404, 'Not found\n', headOnly);
  } catch (error) {
    console.error(`Preview request failed: ${error.stack || error.message}`);
    if (!res.headersSent) sendText(res, 500, 'Internal preview error\n', headOnly);
    else res.end();
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Try: PORT=${PORT + 1} npm run preview`);
  } else {
    console.error(`Preview server error: ${error.message}`);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Profile preview running at http://localhost:${PORT}/`);
  console.log(`Light + dark panes at GitHub's 880px README width. Serving README.md and profile/cards/*.svg only. Ctrl+C to stop.`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
