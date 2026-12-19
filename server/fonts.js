// Font catalogue. The three "layout" fonts are the Latin Modern equivalents of
// the Computer Modern fonts LaTeX used in the original calendar:
//   \sffamily\footnotesize\bfseries -> cmssbx10 @ 8pt  -> lmsans10-bold
//   \sffamily\footnotesize\mdseries -> cmss8    @ 8pt  -> lmsans8-regular
//   \rmfamily\Huge\itshape          -> cmti12   @ 24.88pt -> lmroman12-italic
// Text overlays (e.g. the year on the front cover) choose from font families.
// Bold and italic use each family's real bold/italic files; PDFKit has no
// synthetic bold or italic, so a family without such a file simply doesn't
// offer that style.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const LAYOUT = [
  { key: 'lmss8', file: 'lmsans8-regular.otf' },
  { key: 'lmssbx10', file: 'lmsans10-bold.otf' },
  { key: 'lmti12', file: 'lmroman12-italic.otf' },
];

const STYLES = ['regular', 'bold', 'italic', 'bolditalic'];
const FAMILY_DEFS = [
  { key: 'bookman', label: 'Bookman', faces: ['URWBookman-Light.otf', 'URWBookman-Demi.otf', 'URWBookman-LightItalic.otf', 'URWBookman-DemiItalic.otf'] },
  { key: 'schoolbook', label: 'Century Schoolbook', faces: ['C059-Roman.otf', 'C059-Bold.otf', 'C059-Italic.otf', 'C059-BdIta.otf'] },
  { key: 'palladio', label: 'Palladio', faces: ['P052-Roman.otf', 'P052-Bold.otf', 'P052-Italic.otf', 'P052-BoldItalic.otf'] },
  { key: 'nimbusroman', label: 'Nimbus Roman', faces: ['NimbusRoman-Regular.otf', 'NimbusRoman-Bold.otf', 'NimbusRoman-Italic.otf', 'NimbusRoman-BoldItalic.otf'] },
  { key: 'nimbussans', label: 'Nimbus Sans', faces: ['NimbusSans-Regular.otf', 'NimbusSans-Bold.otf', 'NimbusSans-Italic.otf', 'NimbusSans-BoldItalic.otf'] },
  { key: 'gothic', label: 'URW Gothic', faces: ['URWGothic-Book.otf', 'URWGothic-Demi.otf', 'URWGothic-BookOblique.otf', 'URWGothic-DemiOblique.otf'] },
  { key: 'lmroman', label: 'Latin Modern Roman', faces: ['lmroman10-regular.otf', 'lmroman10-bold.otf', 'lmroman10-italic.otf', 'lmroman10-bolditalic.otf'] },
  { key: 'lmsans', label: 'Latin Modern Sans', faces: ['lmsans10-regular.otf', 'lmsans10-bold.otf', 'lmsans10-oblique.otf', 'lmsans10-boldoblique.otf'] },
  { key: 'dejavusans', label: 'DejaVu Sans', faces: ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'DejaVuSans-Oblique.ttf', 'DejaVuSans-BoldOblique.ttf'] },
  { key: 'dejavuserif', label: 'DejaVu Serif', faces: ['DejaVuSerif.ttf', 'DejaVuSerif-Bold.ttf', 'DejaVuSerif-Italic.ttf', 'DejaVuSerif-BoldItalic.ttf'] },
  { key: 'comfortaa', label: 'Comfortaa', faces: ['Comfortaa-Regular.ttf', 'Comfortaa-Bold.ttf'] },
  { key: 'chancery', label: 'Chancery (script)', faces: ['Z003-MediumItalic.otf'] },
  { key: 'lobster', label: 'Lobster (script)', faces: ['lobster.otf'] },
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
const find = (file) => (file ? index.get(file.toLowerCase()) || null : null);

// Every font face, keyed for PDFKit and the browser (as "pc-<key>").
export const FONTS = [];
for (const f of LAYOUT) {
  if (find(f.file)) FONTS.push({ key: f.key, path: find(f.file), layout: true });
}
// Families with the face key of each style that exists (null when missing).
export const FAMILIES = [];
for (const fam of FAMILY_DEFS) {
  const styles = {};
  STYLES.forEach((style, i) => {
    const p = find(fam.faces[i]);
    styles[style] = p ? `${fam.key}-${style}` : null;
    if (p) FONTS.push({ key: styles[style], path: p });
  });
  if (styles.regular) FAMILIES.push({ key: fam.key, label: fam.label, styles });
}
export const FONT_BY_KEY = Object.fromEntries(FONTS.map((f) => [f.key, f]));

const missing = LAYOUT.filter((f) => !FONT_BY_KEY[f.key]);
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
  return { faces: FONTS.map(({ key, layout }) => ({ key, layout: !!layout })), families: FAMILIES };
}
