// Font catalogue. The three "layout" fonts are the Latin Modern equivalents of
// the Computer Modern fonts LaTeX used in the original calendar:
//   \sffamily\footnotesize\bfseries -> cmssbx10 @ 8pt  -> lmsans10-bold
//   \sffamily\footnotesize\mdseries -> cmss8    @ 8pt  -> lmsans8-regular
//   \rmfamily\Huge\itshape          -> cmti12   @ 24.88pt -> lmroman12-italic
// The rest are offered for text overlays (e.g. the year on the front cover).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const CATALOG = [
  { key: 'lmss8', file: 'lmsans8-regular.otf', label: 'Latin Modern Sans', layout: true },
  { key: 'lmssbx10', file: 'lmsans10-bold.otf', label: 'Latin Modern Sans Bold', layout: true, overlay: true },
  { key: 'lmti12', file: 'lmroman12-italic.otf', label: 'Latin Modern Italic (month titles)', layout: true, overlay: true },
  { key: 'lmrb', file: 'lmroman10-bold.otf', label: 'Latin Modern Roman Bold', overlay: true },
  { key: 'lmrbi', file: 'lmroman10-bolditalic.otf', label: 'Latin Modern Roman Bold Italic', overlay: true },
  { key: 'bookman', file: 'URWBookman-Demi.otf', label: 'Bookman Demi', overlay: true },
  { key: 'bookmani', file: 'URWBookman-DemiItalic.otf', label: 'Bookman Demi Italic', overlay: true },
  { key: 'gothic', file: 'URWGothic-Demi.otf', label: 'Gothic Demi', overlay: true },
  { key: 'schoolbook', file: 'C059-Bold.otf', label: 'Schoolbook Bold', overlay: true },
  { key: 'palatino', file: 'P052-Bold.otf', label: 'Palladio Bold', overlay: true },
  { key: 'chancery', file: 'Z003-MediumItalic.otf', label: 'Chancery Script', overlay: true },
  { key: 'lobster', file: 'lobster.otf', label: 'Lobster', overlay: true },
  { key: 'comfortaa', file: 'Comfortaa-Bold.ttf', label: 'Comfortaa Bold', overlay: true },
  { key: 'dejavusans', file: 'DejaVuSans-Bold.ttf', label: 'DejaVu Sans Bold', overlay: true },
  { key: 'dejavuserif', file: 'DejaVuSerif-Bold.ttf', label: 'DejaVu Serif Bold', overlay: true },
];

const SEARCH_DIRS = [
  process.env.FONT_DIR,
  path.resolve(HERE, '..', 'fonts'),
  '/usr/share/texmf/fonts/opentype',
  '/usr/share/texlive/texmf-dist/fonts/opentype',
  '/usr/share/fonts',
  '/usr/local/share/fonts',
].filter(Boolean);

function indexFonts() {
  const found = new Map();
  const walk = (dir, depth = 0) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 8) walk(p, depth + 1);
      else if (/\.(otf|ttf)$/i.test(e.name) && !found.has(e.name.toLowerCase())) found.set(e.name.toLowerCase(), p);
    }
  };
  SEARCH_DIRS.forEach((d) => walk(d));
  return found;
}

const index = indexFonts();
export const FONTS = CATALOG
  .map((f) => ({ ...f, path: index.get(f.file.toLowerCase()) || null }))
  .filter((f) => f.path);
export const FONT_BY_KEY = Object.fromEntries(FONTS.map((f) => [f.key, f]));

const missing = CATALOG.filter((f) => f.layout && !FONT_BY_KEY[f.key]);
if (missing.length) {
  console.warn('WARNING: layout fonts not found:', missing.map((f) => f.file).join(', '),
    '- install fonts-lmodern or put the .otf files in ./fonts');
}

const fkCache = new Map();
export function fontkitFont(key) {
  if (!fkCache.has(key)) {
    const f = FONT_BY_KEY[key] || FONT_BY_KEY.lmss8;
    fkCache.set(key, f ? fontkit.openSync(f.path) : null);
  }
  return fkCache.get(key);
}

// Advance width of a string, in the same units as `size`.
export function textWidth(key, text, size) {
  const f = fontkitFont(key);
  if (!f) return text.length * size * 0.5;
  return (f.layout(text).advanceWidth / f.unitsPerEm) * size;
}

// Ink extent of a string relative to its baseline, y up, same units as `size`:
// { top } is the highest point (caps/ascenders), { bottom } the lowest
// (negative when a letter like y, g, p or j descends below the line).
export function inkBounds(key, text, size) {
  const f = fontkitFont(key);
  if (!f) return { top: size * 0.7, bottom: /[gjpqy]/.test(text) ? -size * 0.2 : 0 };
  const run = f.layout(text);
  let minY = Infinity;
  let maxY = -Infinity;
  run.glyphs.forEach((g, i) => {
    const b = g.bbox;
    const pos = run.positions[i];
    if (Number.isFinite(b.minY) && b.maxY > b.minY) {
      minY = Math.min(minY, b.minY + pos.yOffset);
      maxY = Math.max(maxY, b.maxY + pos.yOffset);
    }
  });
  if (!Number.isFinite(minY)) return { top: 0, bottom: 0 };
  return { top: (maxY / f.unitsPerEm) * size, bottom: (minY / f.unitsPerEm) * size };
}

export function publicFontList() {
  return FONTS.map(({ key, label, layout, overlay }) => ({ key, label, layout: !!layout, overlay: !!overlay }));
}
