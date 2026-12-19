// PDF assembly: 6 letter pages, 3 strips each, imposed for saddle stitching
// exactly like buildcal.pl. Page images are rendered (and cached) by sharp;
// lines, text and icons come from the shared layout.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { once } from 'node:events';
import PDFDocument from 'pdfkit';
import { imposition } from '../shared/book.js';
import { resolveSlot, fadeFor } from '../shared/crop.js';
import { buildLayout, PAGE_W, PAGE_H } from './layout.js';
import { FONT_BY_KEY, FAMILIES } from './fonts.js';
import { overlayFace, overlayOpacity } from '../shared/text.js';
import { renderPageImage, renderKey, iconPng } from './images.js';
import { emojiFile } from './emoji.js';

const IN = 72; // PDF points per inch
const clamp = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : d));
const r2 = (v) => Math.round(v * 100) / 100;

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

export function overlayLines(t, year) {
  return String(t.text || '').replace(/\{year\}/gi, String(year)).split(/\r?\n/);
}

function drawOverlay(doc, t, photo, x0, y0, year) {
  const lines = overlayLines(t, year);
  if (!lines.join('').trim()) return;
  const { face } = overlayFace(FAMILIES, t);
  const font = FONT_BY_KEY[face] ? face : 'lmss8';
  const opacity = overlayOpacity(t); // PDFKit applies it per fill/stroke operation
  const size = clamp(t.size, 4, 400, 48);
  const cx = x0 + (photo.x + (t.x ?? 0.5) * photo.w) * IN;
  const by = y0 + (photo.y + (t.y ?? 0.85) * photo.h) * IN;
  const lh = size * (t.lineHeight || 1.1);
  const ow = clamp(t.outlineWidth, 0, 20, 0);
  doc.font(font).fontSize(size);
  const pass = (dx, dy, fill, stroke, opacity) => {
    lines.forEach((ln, i) => {
      const w = doc.widthOfString(ln);
      const x = cx - w / 2 + dx;
      const y = by + i * lh + dy;
      if (stroke && ow > 0) {
        doc.save().lineJoin('round').lineWidth(2 * ow).strokeColor(stroke, opacity)
          .text(ln, x, y, { lineBreak: false, baseline: 'alphabetic', stroke: true, fill: false }).restore();
      }
      doc.save().fillColor(fill, opacity).text(ln, x, y, { lineBreak: false, baseline: 'alphabetic' }).restore();
    });
  };
  if (t.shadow) {
    const d = size * 0.045;
    pass(d, d, t.shadowColor || '#000000', t.shadowColor || '#000000', (t.shadowOpacity ?? 0.5) * opacity);
  }
  pass(0, 0, t.color || '#ffffff', t.outline || null, opacity);
}

function drawPage(doc, ctx, sid, x0, y0) {
  const { project, layout, images, icons } = ctx;
  const page = layout.pages[sid];
  doc.save();
  doc.rect(x0, y0, PAGE_W * IN, PAGE_H * IN).clip();
  const img = images[sid];
  const ph = page.photo;
  if (img) doc.image(img, x0 + ph.x * IN, y0 + ph.y * IN, { width: ph.w * IN, height: ph.h * IN });
  const text = project.slots[sid]?.text;
  if (text && text.text) drawOverlay(doc, text, ph, x0, y0, project.year);
  doc.fillColor('#000000');
  for (const it of page.items) {
    if (it.t === 'rect') {
      doc.rect(x0 + it.x * IN, y0 + it.y * IN, it.w * IN, it.h * IN).fill('#000000');
    } else if (it.t === 'text') {
      doc.font(it.font).fontSize(it.size * IN);
      let x = x0 + it.x * IN;
      if (it.anchor === 'middle') x -= doc.widthOfString(it.text) / 2;
      doc.fillColor('#000000').text(it.text, x, y0 + it.y * IN, { lineBreak: false, baseline: 'alphabetic' });
    } else if (it.t === 'icon') {
      const png = icons.get(it.code);
      if (png) doc.image(png, x0 + it.x * IN, y0 + it.y * IN, { width: it.size * IN, height: it.size * IN });
    }
  }
  doc.restore();
}

export async function renderPdf(store, project, outFile, onProgress = () => {}) {
  const layout = buildLayout(project);
  const s = project.settings;
  const dpi = clamp(s.dpi, 72, 600, 300);
  const quality = clamp(s.jpegQuality, 50, 100, 95);
  const slotIds = Object.keys(layout.pages);
  const total = slotIds.length + 2;
  let done = 0;

  // 1. Crop/resize/fade every page image (cached by content + parameters).
  const images = {};
  await pool(slotIds, 3, async (sid) => {
    const r = resolveSlot(project, sid);
    if (r) {
      const fade = fadeFor(project, sid);
      const key = renderKey({
        v: 1, sha: r.photo.sha, rot: r.rot, rect: [r.rect.x, r.rect.y, r.rect.w, r.rect.h].map(r2), dpi, fade, quality,
      });
      const cacheFile = store.dir(project.id, 'cache', `page-${key}.jpg`);
      let buf;
      try {
        buf = await fsp.readFile(cacheFile);
      } catch {
        buf = await renderPageImage({
          src: store.photoPath(project.id, r.photo), rot: r.rot, rect: r.rect, W: r.W, H: r.H, dpi, fade, quality,
        });
        await fsp.writeFile(cacheFile, buf);
      }
      images[sid] = buf;
    }
    onProgress(++done, total, 'Rendering photos');
  });

  // 2. Icons used by special dates.
  const icons = new Map();
  for (const page of Object.values(layout.pages)) {
    for (const it of page.items) {
      if (it.t === 'icon' && !icons.has(it.code)) {
        const f = emojiFile(it.code);
        icons.set(it.code, f ? await iconPng(f) : null);
      }
    }
  }
  onProgress(++done, total, 'Building PDF');

  // 3. Compose.
  const doc = new PDFDocument({
    size: 'LETTER', margin: 0, autoFirstPage: false,
    info: { Title: `${project.name || 'Pocket calendar'} (${project.year})`, Creator: 'PocketCal' },
  });
  for (const f of Object.values(FONT_BY_KEY)) doc.registerFont(f.key, f.path);
  const tmp = outFile + '.tmp';
  const out = fs.createWriteStream(tmp);
  doc.pipe(out);
  const pr = s.print;
  const ctx = { project, layout, images, icons };
  for (const page of imposition()) {
    doc.addPage({ size: 'LETTER', margin: 0 });
    const front = page.side === 'front';
    const ox = clamp(front ? pr.frontX : pr.backX, -1, 1, 0);
    const oy = clamp(front ? pr.frontY : pr.backY, -1, 1, 0);
    page.strips.forEach((strip, i) => {
      const sx = (8.5 - 2 * PAGE_W) / 2 + ox;
      const sy = clamp(pr.top, 0, 2, 0.25) + i * (PAGE_H + clamp(pr.gap, 0, 1, 0.166)) + oy;
      strip.forEach((sid, half) => drawPage(doc, ctx, sid, (sx + half * PAGE_W) * IN, sy * IN));
    });
  }
  doc.end();
  await once(out, 'finish');
  await fsp.rename(tmp, outFile);
  onProgress(++done, total, 'Done');
  return outFile;
}
