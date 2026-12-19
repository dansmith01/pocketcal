// SVG rendering of pages from the server's layout primitives.
// 1 SVG unit = 1/100 inch (avoids tiny font sizes some browsers mishandle).

import { resolveSlot, fadeFor } from '/shared/crop.js';
import { overlayFace, overlayOpacity } from '/shared/text.js';

export const U = 100;
const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

export function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

// Transform that maps the original (EXIF-oriented) image onto the page.
export function photoTransform(r, ph) {
  const k = (ph.w * U) / r.rect.w;
  const tx = ph.x * U - r.rect.x * k;
  const ty = ph.y * U - r.rect.y * k;
  const W0 = r.photo.width;
  const H0 = r.photo.height;
  let rot = '';
  if (r.rot === 90) rot = ` translate(${H0},0) rotate(90)`;
  else if (r.rot === 180) rot = ` translate(${W0},${H0}) rotate(180)`;
  else if (r.rot === 270) rot = ` translate(0,${W0}) rotate(270)`;
  return `translate(${tx},${ty}) scale(${k})${rot}`;
}

export function overlayLines(t, year) {
  return String(t.text || '').replace(/\{year\}/gi, String(year)).split(/\r?\n/);
}

// Opacity is applied to each fill and stroke separately (not to the group), the
// same way PDFKit draws it, so the preview matches the PDF.
export function drawOverlayText(parent, t, ph, year, families) {
  const g = el('g', { class: 'overlay-text' }, parent);
  const lines = overlayLines(t, year);
  const size = (t.size || 48) / 72 * U;
  const cx = (ph.x + (t.x ?? 0.5) * ph.w) * U;
  const by = (ph.y + (t.y ?? 0.85) * ph.h) * U;
  const lh = size * (t.lineHeight || 1.1);
  const ow = (t.outlineWidth || 0) / 72 * U;
  const font = `pc-${overlayFace(families, t).face}`;
  const opacity = overlayOpacity(t);
  const pass = (dx, dy, fill, stroke, opacity) => {
    lines.forEach((ln, i) => {
      const tx = el('text', {
        x: cx + dx, y: by + i * lh + dy, 'font-family': font, 'font-size': size, 'text-anchor': 'middle',
        fill, 'fill-opacity': opacity, 'stroke-opacity': opacity,
        stroke: stroke && ow > 0 ? stroke : 'none', 'stroke-width': ow * 2, 'stroke-linejoin': 'round', 'paint-order': 'stroke',
        'xml:space': 'preserve',
      }, g);
      tx.textContent = ln;
    });
  };
  if (t.shadow) {
    const d = size * 0.045;
    pass(d, d, t.shadowColor || '#000000', t.shadowColor || '#000000', (t.shadowOpacity ?? 0.5) * opacity);
  }
  pass(0, 0, t.color || '#ffffff', t.outline || null, opacity);
  return g;
}

function drawItems(g, items, grid) {
  for (const it of items) {
    if (it.t === 'rect') {
      el('rect', { x: it.x * U, y: it.y * U, width: it.w * U, height: it.h * U, fill: '#000' }, g);
    } else if (!grid) {
      continue;
    } else if (it.t === 'text') {
      const t = el('text', {
        x: it.x * U, y: it.y * U, 'font-family': `pc-${it.font}`, 'font-size': it.size * U,
        'text-anchor': it.anchor === 'middle' ? 'middle' : 'start', fill: '#000',
      }, g);
      t.textContent = it.text;
    } else if (it.t === 'icon') {
      el('image', { href: `/api/emoji/${it.code}.svg`, x: it.x * U, y: it.y * U, width: it.size * U, height: it.size * U }, g);
    }
  }
}

// Draw one page (4in x 3.4in) into group g.
// opts: { kind: 'thumb'|'preview', grid, fade, placeholder, photoUrl }
export function drawPage(g, ctx, slotId, opts = {}) {
  g.replaceChildren();
  const { project, layout } = ctx;
  const page = layout.pages[slotId];
  const ph = page.photo;
  const id = `c${++uid}`;
  el('rect', { x: 0, y: 0, width: 4 * U, height: 3.4 * U, fill: '#fff' }, g);
  const clip = el('clipPath', { id }, el('defs', {}, g));
  el('rect', { x: ph.x * U, y: ph.y * U, width: ph.w * U, height: ph.h * U }, clip);
  const photoG = el('g', { 'clip-path': `url(#${id})`, class: 'photo' }, g);
  const r = resolveSlot(project, slotId);
  let img = null;
  if (r) {
    img = el('image', {
      href: ctx.photoUrl(r.photo.id, opts.kind || 'preview'), width: r.photo.width, height: r.photo.height,
      preserveAspectRatio: 'none', transform: photoTransform(r, ph),
    }, photoG);
  } else if (opts.placeholder !== false) {
    el('rect', { x: ph.x * U, y: ph.y * U, width: ph.w * U, height: ph.h * U, fill: '#eef1f6' }, photoG);
    const t = el('text', {
      x: (ph.x + ph.w / 2) * U, y: (ph.y + ph.h / 2) * U, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
      'font-size': 22, fill: '#8a94a6', 'font-family': 'system-ui, sans-serif',
    }, photoG);
    t.textContent = 'Drop a photo here';
  }
  const f = opts.fade === false ? 0 : fadeFor(project, slotId);
  const fadeRect = el('rect', { x: ph.x * U, y: ph.y * U, width: ph.w * U, height: ph.h * U, fill: '#fff', opacity: f, 'pointer-events': 'none' }, g);
  const st = project.slots[slotId];
  let textG = null;
  if (st?.text?.text) textG = drawOverlayText(g, st.text, ph, project.year, ctx.families);
  const itemsG = el('g', { 'pointer-events': 'none' }, g);
  drawItems(itemsG, page.items, opts.grid !== false);
  return { img, photoG, fadeRect, textG, resolved: r, ph };
}

// Build an SVG of a reader spread: left page at x 0, right page at x 4in.
export function spreadSvg(ctx, spread, opts = {}) {
  const svg = el('svg', { viewBox: `0 0 ${8 * U} ${3.4 * U}`, class: 'spread-svg', preserveAspectRatio: 'xMidYMid meet' });
  const gl = el('g', { 'data-side': 'L' }, svg);
  const gr = el('g', { 'data-side': 'R', transform: `translate(${4 * U},0)` }, svg);
  const L = drawPage(gl, ctx, spread.left, opts);
  const R = drawPage(gr, ctx, spread.right, opts);
  return { svg, pages: { L: { g: gl, ...L, slot: spread.left }, R: { g: gr, ...R, slot: spread.right } } };
}
