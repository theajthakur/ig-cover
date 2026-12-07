#!/usr/bin/env node
// ig-cover: render a cover designed in HTML/SVG to an image, check it against the places it will be seen, and preview it there.
// No npm packages. Needs Node 22+ and Google Chrome, Chromium or Microsoft Edge. CHROME=/path/to/browser overrides the search.
//
//   node cover.mjs list                                   the starting layouts in ../templates
//   node cover.mjs new <layout> <out.html>                copy a layout to start a cover
//   node cover.mjs render <cover.html> [options]          write the image, run the checks, write a preview
//   node cover.mjs check <cover.html> [options]           checks only (exit code 2 when anything FAILs)
//
// options:
//   --format reel|feed|square|yt   size and safe zones (default: <meta name="ig-cover:format">, else reel)
//   --brand <name|file.json>       brand colours, fonts and assets (name = ~/.claude/ig-cover/brands/<name>.json)
//   --out <file.png|file.jpg>      image path (default: next to the HTML, same name). .jpg writes JPEG quality 92
//   --guides                       also write <name>.guides.png with the crops and the safe zone drawn on
//   --no-preview                   skip <name>.preview.png (profile grid for Instagram, card sizes for YouTube)
//   --neighbors <dir>              real images to put around the cover in the grid preview
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const BRANDS = path.join(os.homedir(), '.claude', 'ig-cover', 'brands');

// Where each format is seen, in image pixels. key = the box the title and subject must stay inside,
// so every crop Instagram/YouTube applies still shows them. avoid = boxes covered by the app's own UI.
export const FORMATS = {
  reel: {
    w: 1080, h: 1920, minTitle: 90, label: 'Instagram Reel cover 9:16',
    key: { x: 60, y: 300, w: 960, h: 1320 },
    crops: [{ name: 'profile grid 3:4', x: 0, y: 240, w: 1080, h: 1440 }, { name: 'feed 4:5', x: 0, y: 285, w: 1080, h: 1350 }],
    avoid: [],
  },
  feed: {
    w: 1080, h: 1350, minTitle: 80, label: 'Instagram feed post / carousel cover 4:5',
    key: { x: 90, y: 60, w: 900, h: 1230 },
    crops: [{ name: 'profile grid 3:4', x: 34, y: 0, w: 1012, h: 1350 }],
    avoid: [],
  },
  square: {
    w: 1080, h: 1080, minTitle: 80, label: 'Square post 1:1',
    key: { x: 165, y: 60, w: 750, h: 960 },
    crops: [{ name: 'profile grid 3:4', x: 135, y: 0, w: 810, h: 1080 }],
    avoid: [],
  },
  yt: {
    w: 1280, h: 720, minTitle: 100, label: 'YouTube thumbnail 16:9',
    key: { x: 40, y: 40, w: 1200, h: 640 },
    crops: [],
    avoid: [{ name: 'timestamp', x: 1080, y: 610, w: 200, h: 110 }],
  },
};

const CHROME = [process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
  '/usr/bin/microsoft-edge',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => { console.error('✗ ' + msg); process.exit(1); };

// ---------- args ----------
function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2);
    if (['guides', 'no-preview'].includes(k)) o[k] = true;
    else o[k] = argv[++i];
  }
  return o;
}

// ---------- brand ----------
function loadBrand(ref) {
  if (!ref) return null;
  let file = ref;
  if (!/\.json$/i.test(ref)) file = path.join(BRANDS, ref + '.json');
  if (!fs.existsSync(file)) die(`brand not found: ${file}\n  make one from ${path.join(ROOT, 'brands', 'example.json')}`);
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  const dir = path.dirname(path.resolve(file));
  const url = (p) => (/^(https?|data|file):/.test(p) ? p : pathToFileURL(path.resolve(dir, p)).href);
  const vars = [];
  const c = b.colors || {};
  for (const [k, v] of Object.entries({ bg: c.bg, ink: c.ink, accent: c.accent, 'accent-2': c.accent2, muted: c.muted })) if (v) vars.push(`--${k}:${v}`);
  const f = b.fonts || {};
  const faces = (f.files || []).map((x) => `@font-face{font-family:"${x.family}";src:url("${url(x.src)}");font-weight:${x.weight || 'normal'};font-style:${x.style || 'normal'};font-display:block}`);
  const stack = (first) => `"${first}", var(--font-fallback)`;
  if (f.display) vars.push(`--font-display:${stack(f.display)}`);
  if (f.body) vars.push(`--font-body:${stack(f.body)}`);
  const css = `${faces.join('\n')}\n:root{--font-fallback:"Arial Black",Arial,"Noto Sans Devanagari","Nirmala UI","Kohinoor Devanagari","Mangal",sans-serif;${vars.join(';')}}`;
  const assets = Object.fromEntries(Object.entries(b.assets || {}).map(([k, v]) => [k, url(v)]));
  return { ...b, css, assets, file };
}

// ---------- browser (Chrome DevTools Protocol over the built-in WebSocket) ----------
async function openBrowser() {
  if (!CHROME) die('Chrome/Edge not found. Install Google Chrome (or Chromium/Edge) or set CHROME=/path/to/browser');
  if (typeof WebSocket === 'undefined') die('Node 22 or newer is needed (built-in WebSocket)');
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'igc-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run',
    '--no-default-browser-check', '--hide-scrollbars', '--allow-file-access-from-files', '--force-color-profile=srgb',
    '--font-render-hinting=none', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 300 && !port; i++) { try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch { await sleep(100); } }
  if (!port) { proc.kill(); die('the browser did not start'); }
  let page;
  for (let i = 0; i < 50 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); if (!page) await sleep(100); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(`${m.params.entry.text}${m.params.entry.url ? ' ' + m.params.entry.url : ''}`);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => {
    const x = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (x.exceptionDetails) throw new Error(x.exceptionDetails.exception?.description || x.exceptionDetails.text);
    return x.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  const close = () => { try { ws.close(); } catch {} proc.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} }, 500); };
  return { send, ev, errors, close };
}

const settle = `(async () => {
  for (let i = 0; i < 200 && document.readyState !== 'complete'; i++) await new Promise(r => setTimeout(r, 25));
  await document.fonts.ready;
  await Promise.all([...document.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
})()`;

async function shot(B, fmt, { type = 'png', quality = 92, w = fmt.w, h = fmt.h } = {}) {
  const r = await B.send('Page.captureScreenshot', { format: type, ...(type === 'jpeg' ? { quality } : {}), clip: { x: 0, y: 0, width: w, height: h, scale: 1 }, captureBeyondViewport: false });
  return Buffer.from(r.data, 'base64');
}

// ---------- the checks (run inside the page) ----------
const QA = (fmt) => `(async () => {
  const F = ${JSON.stringify(fmt)};
  const out = { fail: [], warn: [], info: [], els: [] };
  const inside = (b, z) => b.x >= z.x - 1 && b.y >= z.y - 1 && b.x + b.w <= z.x + z.w + 1 && b.y + b.h <= z.y + z.h + 1;
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  // the painted box of an element: its text, its graphics, and any descendant that paints a background or border.
  // An empty layout box (a full-width <h1> around short text) does not count.
  const box = (el) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = (r) => { if (r.width < 1 || r.height < 1) return; x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); };
    for (const e of [el, ...el.querySelectorAll('*')]) {
      const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) continue;
      const graphic = e instanceof SVGElement || /^(IMG|CANVAS|VIDEO|PICTURE)$/.test(e.tagName);
      const paints = s.backgroundImage !== 'none' || !/rgba\\(0, 0, 0, 0\\)|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none';
      if (graphic && e.tagName.toLowerCase() === 'svg' || graphic && !(e instanceof SVGElement) || paints) add(e.getBoundingClientRect());
      for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(n); for (const q of r.getClientRects()) add(q); }
    }
    return x1 < x0 ? null : { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
  };
  const roles = [...document.querySelectorAll('[data-role]')];
  const titles = roles.filter(e => e.dataset.role === 'title');
  if (!titles.length) out.warn.push('no element has data-role="title": a cover without a title only works for an image that explains itself');
  if (!roles.some(e => e.dataset.role === 'subject')) out.warn.push('no element has data-role="subject": mark the main drawing so its position is checked');

  // words in the title(s), all of them together: what the eye has to read in one glance
  const words = titles.map(t => t.innerText.trim()).join(' ').split(/\\s+/).filter(w => /[\\p{L}\\p{N}]/u.test(w));
  out.info.push('title: "' + titles.map(t => t.innerText.replace(/\\s+/g, ' ').trim()).join(' / ') + '" (' + words.length + ' words)');
  if (words.length > 6) out.fail.push('title has ' + words.length + ' words; 6 at most, 3-5 is better. It has to read in one glance at thumbnail size');
  else if (words.length === 6) out.warn.push('title has 6 words; 3-5 reads faster');

  for (const el of roles) {
    const role = el.dataset.role, name = role + (el.id ? '#' + el.id : '');
    const b = box(el); if (!b) { out.warn.push(name + ' is not visible'); continue; }
    const s = getComputedStyle(el);
    const rec = { role, name, box: b };
    if (!inside(b, F.key)) out.fail.push(name + ' leaves the safe zone (' + JSON.stringify(b) + ' vs key ' + JSON.stringify(F.key) + '): it will be cut off in ' + (F.crops.map(c => c.name).join(' / ') || 'the frame'));
    for (const a of F.avoid) if (overlap(b, a) > 0) out.fail.push(name + ' sits under the ' + a.name + ' overlay');
    if (role === 'title' || role === 'badge') {
      // text that is clipped or wraps out of its box
      for (const t of [el, ...el.querySelectorAll('*')]) {
        if (t.scrollWidth > t.clientWidth + 2 && getComputedStyle(t).overflow !== 'visible') out.fail.push(name + ' text is clipped horizontally');
      }
      let fs = 0; for (const t of [el, ...el.querySelectorAll('*')]) if (t.childNodes && [...t.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) fs = Math.max(fs, parseFloat(getComputedStyle(t).fontSize));
      rec.fontSize = fs;
      if (role === 'title' && fs < F.minTitle) out.fail.push(name + ' font is ' + fs + 'px; at least ' + F.minTitle + 'px so it reads on the profile grid');
      // longest line must not run edge to edge
      if (b.w > F.key.w - 4 && role === 'title') out.warn.push(name + ' runs the full width of the safe zone; leave some air');
      rec.color = s.color; rec.stroke = s.webkitTextStrokeWidth && parseFloat(s.webkitTextStrokeWidth) >= 3 ? s.webkitTextStrokeColor : null;
      rec.shadow = s.textShadow !== 'none'; rec.clipText = s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text';
    }
    out.els.push(rec);
  }
  // key elements stacked on top of each other
  for (let i = 0; i < out.els.length; i++) for (let j = i + 1; j < out.els.length; j++) {
    const a = out.els[i], b = out.els[j]; if (a.role === 'decor' || b.role === 'decor') continue;
    const o = overlap(a.box, b.box), m = Math.min(a.box.w * a.box.h, b.box.w * b.box.h);
    if (m && o / m > 0.2 && ((a.role === 'title') !== (b.role === 'title'))) out.warn.push(a.name + ' and ' + b.name + ' overlap ' + Math.round(100 * o / m) + '%: check the title still reads');
  }
  // fonts and images that did not load
  for (const f of document.fonts) if (f.status === 'error') out.fail.push('font failed to load: ' + f.family);
  for (const im of document.images) if (!im.naturalWidth) out.fail.push('image failed to load: ' + (im.getAttribute('src') || '(no src)').slice(0, 120));
  // anything painted outside the canvas is wasted (and a sign of a layout bug)
  if (document.documentElement.scrollWidth > F.w + 1 || document.documentElement.scrollHeight > F.h + 1) out.warn.push('content is larger than the ' + F.w + 'x' + F.h + ' canvas and gets cut');
  return out;
})()`;

// contrast: screenshot with the text hidden, then measure the pixels behind each text box in the page itself
const CONTRAST = (dataUrl, els) => `(async () => {
  const els = ${JSON.stringify(els)};
  const im = new Image(); im.src = ${JSON.stringify(dataUrl)}; await im.decode();
  const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const rgb = s => (s.match(/[\\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const res = [];
  for (const e of els) {
    if (!(e.role === 'title' || e.role === 'badge') || e.clipText) continue;
    const b = e.box, d = c.getImageData(Math.max(0, b.x), Math.max(0, b.y), Math.max(1, Math.min(b.w, cv.width - b.x)), Math.max(1, Math.min(b.h, cv.height - b.y))).data;
    // judge against the worst part of the background, not the average: sample a grid and keep the 10% closest to the text colour
    const fill = rgb(e.color), samples = [];
    for (let i = 0; i < d.length; i += 4 * 37) samples.push([d[i], d[i + 1], d[i + 2]]);
    samples.sort((p, q) => ratio(fill, p) - ratio(fill, q));
    const worst = samples.slice(0, Math.max(1, Math.floor(samples.length * 0.1)));
    const avg = [0, 1, 2].map(k => worst.reduce((s, p) => s + p[k], 0) / worst.length);
    let cr = ratio(fill, avg), via = 'fill';
    if (e.stroke) { const sr = ratio(rgb(e.stroke), avg); if (sr > cr) { cr = sr; via = 'outline'; } }
    res.push({ name: e.name, ratio: Math.round(cr * 10) / 10, via, shadow: e.shadow });
  }
  return res;
})()`;

const guidesHtml = (fmt) => `<div class="igc-guides">${[
  ...fmt.crops.map((c) => `<div class="crop" style="left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px"><span>${c.name}</span></div>`),
  `<div class="key" style="left:${fmt.key.x}px;top:${fmt.key.y}px;width:${fmt.key.w}px;height:${fmt.key.h}px"><span style="top:auto;bottom:6px">safe zone: title + subject inside</span></div>`,
  ...fmt.avoid.map((a) => `<div class="avoid" style="left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px"><span>${a.name}</span></div>`),
].join('')}</div>`;

// ---------- previews: the cover where people actually see it ----------
function previewHtml(fmtKey, coverUrl, neighbors) {
  if (fmtKey === 'yt') {
    const card = (w, label, dark) => `<div style="width:${w}px"><div style="position:relative;width:${w}px;height:${Math.round(w * 9 / 16)}px;border-radius:${Math.round(w / 28)}px;overflow:hidden;background:#222"><img src="${coverUrl}" style="width:100%;height:100%;object-fit:cover"><b style="position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.8);color:#fff;font:600 ${Math.max(11, w / 30)}px Arial;padding:2px 5px;border-radius:4px">0:58</b></div><div style="margin-top:10px;height:14px;width:85%;background:${dark ? '#3a3a3a' : '#ddd'};border-radius:7px"></div><div style="margin-top:8px;height:12px;width:55%;background:${dark ? '#2c2c2c' : '#e9e9e9'};border-radius:6px"></div><p style="font:600 15px Arial;color:#888;margin-top:10px">${label}</p></div>`;
    return { w: 1280, h: 760, html: `<body style="margin:0;background:#0f0f0f;width:1280px;height:760px;display:flex;gap:40px;padding:40px;align-items:flex-start;font-family:Arial">${card(620, 'home feed', true)}<div style="display:flex;flex-direction:column;gap:40px">${card(360, 'suggested / search', true)}${card(168, 'sidebar, smallest', true)}</div></body>` };
  }
  // Instagram profile grid: 3 columns of 3:4 tiles, the cover in the middle
  const tw = 358, th = Math.round(tw * 4 / 3), gap = 3;
  const tiles = [];
  for (let i = 0; i < 9; i++) {
    if (i === 4) tiles.push(`<div style="width:${tw}px;height:${th}px;overflow:hidden;outline:6px solid #ffd400;outline-offset:-6px"><img src="${coverUrl}" style="width:100%;height:100%;object-fit:cover"></div>`);
    else if (neighbors[i]) tiles.push(`<div style="width:${tw}px;height:${th}px;overflow:hidden"><img src="${neighbors[i]}" style="width:100%;height:100%;object-fit:cover"></div>`);
    else tiles.push(`<div style="width:${tw}px;height:${th}px;background:repeating-linear-gradient(135deg,#e7e7e7 0 18px,#efefef 18px 36px)"></div>`);
  }
  const W = tw * 3 + gap * 2, H = 150 + th * 3 + gap * 2;
  return { w: W, h: H, html: `<body style="margin:0;background:#fff;width:${W}px;height:${H}px;font-family:Arial"><div style="height:150px;display:flex;align-items:center;justify-content:center;gap:120px;border-bottom:1px solid #ddd;color:#999;font:700 34px Arial"><span>▦</span><span style="color:#000">▶</span><span>☺</span></div><div style="display:grid;grid-template-columns:repeat(3,${tw}px);gap:${gap}px">${tiles.join('')}</div></body>` };
}

async function setDoc(B, html) {
  const { frameTree } = await B.send('Page.getFrameTree');
  await B.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
  await B.ev(settle);
}

// ---------- commands ----------
function list() {
  for (const f of fs.readdirSync(path.join(ROOT, 'templates')).filter((f) => f.endsWith('.html'))) {
    const src = fs.readFileSync(path.join(ROOT, 'templates', f), 'utf8');
    const fmt = (src.match(/name="ig-cover:format" content="(\w+)"/) || [])[1] || 'reel';
    const about = (src.match(/<!--\s*about:\s*([\s\S]*?)-->/) || [])[1]?.trim().replace(/\s+/g, ' ') || '';
    console.log(`${f.replace('.html', '').padEnd(14)} ${fmt.padEnd(7)} ${about}`);
  }
}

function newCover(layout, out) {
  if (!layout || !out) die('usage: node cover.mjs new <layout> <out.html>   (see: node cover.mjs list)');
  const src = path.join(ROOT, 'templates', layout.replace(/\.html$/, '') + '.html');
  if (!fs.existsSync(src)) die(`no layout "${layout}". Run: node cover.mjs list`);
  if (fs.existsSync(out)) die(`${out} already exists; not overwriting it`);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.copyFileSync(src, out);
  console.log(`✓ ${out}  (from ${layout}). Edit the text and the drawing, then: node cover.mjs render ${out}`);
}

async function render(file, o, checkOnly) {
  if (!file || !fs.existsSync(file)) die(`no such file: ${file}`);
  file = path.resolve(file);
  const src = fs.readFileSync(file, 'utf8');
  const fmtKey = o.format || (src.match(/name="ig-cover:format" content="(\w+)"/) || [])[1] || 'reel';
  const fmt = FORMATS[fmtKey]; if (!fmt) die(`unknown format ${fmtKey}: ${Object.keys(FORMATS).join(', ')}`);
  const brandRef = o.brand || (src.match(/name="ig-cover:brand" content="([^"]+)"/) || [])[1];
  const brand = loadBrand(brandRef);
  const base = fs.readFileSync(path.join(HERE, 'base.css'), 'utf8');
  const ext = path.extname(o.out || '').toLowerCase();
  const outFile = path.resolve(o.out || file.replace(/\.html?$/i, '.png'));
  const stem = outFile.replace(/\.(png|jpe?g)$/i, '');

  const B = await openBrowser();
  try {
    await B.send('Emulation.setDeviceMetricsOverride', { width: fmt.w, height: fmt.h, deviceScaleFactor: 1, mobile: false });
    await B.send('Page.navigate', { url: pathToFileURL(file).href });
    await sleep(150);
    await B.ev(settle);
    // base layer first, the cover's own <style> keeps priority for anything it sets; brand variables go last
    await B.ev(`(() => {
      const base = document.createElement('style'); base.id = 'igc-base'; base.textContent = ${JSON.stringify(base)};
      document.head.prepend(base);
      const brand = document.createElement('style'); brand.id = 'igc-brand'; brand.textContent = ${JSON.stringify(brand ? brand.css : '')};
      base.after(brand);
      document.documentElement.style.setProperty('--W', '${fmt.w}px'); document.documentElement.style.setProperty('--H', '${fmt.h}px');
      document.body.classList.add('fmt-${fmtKey}');
      const B = ${JSON.stringify(brand ? { assets: brand.assets, name: brand.name || '', handle: brand.handle || '' } : null)};
      if (B) {
        for (const el of document.querySelectorAll('[data-brand-src]')) { const u = B.assets[el.dataset.brandSrc]; if (u) el.src = u; }
        for (const el of document.querySelectorAll('[data-brand-text]')) { const t = B[el.dataset.brandText]; if (t) el.textContent = t; }
      }
      return true;
    })()`);
    await B.ev(settle);
    await sleep(100);

    const qa = await B.ev(QA(fmt));
    // contrast pass: hide only the text paint, keep pills and backgrounds
    await B.ev(`(() => { const s = document.createElement('style'); s.id = 'igc-hide'; s.textContent = '[data-role=title], [data-role=title] *, [data-role=badge], [data-role=badge] * { color: transparent !important; -webkit-text-stroke-color: transparent !important; text-shadow: none !important; -webkit-text-fill-color: transparent !important }'; document.head.append(s); return true; })()`);
    await sleep(50);
    const bare = await shot(B, fmt);
    await B.ev(`(document.getElementById('igc-hide').remove(), true)`);
    const contrast = await B.ev(CONTRAST('data:image/png;base64,' + bare.toString('base64'), qa.els));
    for (const c of contrast) {
      if (c.ratio < 3) (c.shadow ? qa.warn : qa.fail).push(`${c.name} contrast is ${c.ratio}:1 against what is behind it (${c.via}); needs 3:1 or more${c.shadow ? ' (has a shadow, so check by eye)' : ', add an outline (.stroke), a pill behind it, or a darker/lighter area'}`);
      else qa.info.push(`${c.name} contrast ${c.ratio}:1 (${c.via})`);
    }
    for (const e of B.errors) qa.fail.push('page error: ' + e);

    console.log(`\n${path.basename(file)}  ·  ${fmt.label} ${fmt.w}x${fmt.h}${brand ? '  ·  brand ' + (brand.name || brandRef) : ''}`);
    for (const m of qa.info) console.log('  ·    ' + m);
    for (const m of qa.warn) console.log('  WARN ' + m);
    for (const m of qa.fail) console.log('  FAIL ' + m);

    if (!checkOnly) {
      const jpg = ext === '.jpg' || ext === '.jpeg';
      const img = await shot(B, fmt, { type: jpg ? 'jpeg' : 'png' });
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, img);
      console.log(`\n✓ ${outFile}`);
      if (o.guides) {
        await B.ev(`(() => { const d = document.createElement('div'); d.innerHTML = ${JSON.stringify(guidesHtml(fmt))}; document.body.append(d.firstChild); return true; })()`);
        await sleep(50);
        fs.writeFileSync(stem + '.guides.png', await shot(B, fmt));
        console.log(`✓ ${stem}.guides.png`);
      }
      if (!o['no-preview']) {
        const mime = jpg ? 'image/jpeg' : 'image/png';
        const nb = [];
        if (o.neighbors && fs.existsSync(o.neighbors)) {
          const imgs = fs.readdirSync(o.neighbors).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).slice(0, 8);
          const slots = [0, 1, 2, 3, 5, 6, 7, 8];
          imgs.forEach((f, i) => { nb[slots[i]] = `data:image/${path.extname(f).slice(1).replace('jpg', 'jpeg')};base64,` + fs.readFileSync(path.join(o.neighbors, f)).toString('base64'); });
        }
        const p = previewHtml(fmtKey, `data:${mime};base64,` + img.toString('base64'), nb);
        await B.send('Emulation.setDeviceMetricsOverride', { width: p.w, height: p.h, deviceScaleFactor: 1, mobile: false });
        await setDoc(B, p.html);
        fs.writeFileSync(stem + '.preview.png', await shot(B, fmt, { w: p.w, h: p.h }));
        console.log(`✓ ${stem}.preview.png  (${fmtKey === 'yt' ? 'YouTube card sizes' : 'profile grid, cover in the middle'})`);
      }
    }
    const verdict = qa.fail.length ? 'FIX' : qa.warn.length ? 'READY (check the warnings)' : 'READY';
    console.log(`\n${verdict}: ${qa.fail.length} fail, ${qa.warn.length} warn`);
    return qa.fail.length ? 2 : 0;
  } finally { B.close(); }
}

// ---------- main ----------
const o = parseArgs(process.argv.slice(2));
const [cmd, a, b] = o._;
if (cmd === 'list') list();
else if (cmd === 'new') newCover(a, b);
else if (cmd === 'render' || cmd === 'check') process.exitCode = await render(a, o, cmd === 'check');
else {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 18).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exitCode = cmd ? 1 : 0;
}
