// Spread editor: drag to pan, wheel to zoom, with the calendar grid overlaid.

import {
  S, $, on, ctx, emit, toast, changeSlots, snapshot, scheduleSave, slotState, clearSlot, swapSlots, isEmpty, assignPhoto,
} from './state.js';
import { SPREADS, SLOT_BY_ID } from '/shared/book.js';
import {
  resolveSlot, controllingSlot, clampCrop, cropRect, rotatedSize, PAGE_ASPECT, SPREAD_ASPECT, MAX_ZOOM, effectiveDpi, fadeFor,
} from '/shared/crop.js';
import { spreadSvg, photoTransform, el, U } from './render.js';
import { handleDrop, hasFiles, uploadFiles, DT_PHOTO, DT_SLOT, setEditorSlotGetter } from './library.js';
import { photoUrl } from './api.js';
import { DEFAULT_TEXT, textStyle, styleAvailability } from '/shared/text.js';

let view = null; // { svg, pages, ghost }
let drag = null;
let ghostFor = null; // slot whose full photo is shown faintly while adjusting

const spread = () => SPREADS[S.spread];
const slotOf = (side) => (side === 'L' ? spread().left : spread().right);
export const currentSlot = () => slotOf(S.side);
setEditorSlotGetter(currentSlot);

// ---- geometry -----------------------------------------------------------------
// Area (spread SVG units) covered by the controlling crop, plus crop params.
function cropFrame(slotId) {
  const p = S.project;
  const r = resolveSlot(p, slotId);
  if (!r) return null;
  const ctl = controllingSlot(p, slotId);
  const st = p.slots[ctl];
  const sp = spread();
  const ph = S.layout.pages[slotId].photo;
  if (r.span) {
    const phL = S.layout.pages[sp.left].photo;
    return { r, ctl, st, aspect: SPREAD_ASPECT, rect: r.full, area: { x: phL.x * U, y: phL.y * U, w: 2 * phL.w * U, h: phL.h * U } };
  }
  const off = slotId === sp.right ? 4 * U : 0;
  return { r, ctl, st, aspect: PAGE_ASPECT, rect: r.rect, area: { x: off + ph.x * U, y: ph.y * U, w: ph.w * U, h: ph.h * U } };
}

function svgPoint(e) {
  const m = view.svg.getScreenCTM().inverse();
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
}

function setCrop(f, crop) {
  f.st.crop = clampCrop(f.r.W, f.r.H, f.aspect, crop);
}

function pan(slotId, dx, dy) {
  const f = cropFrame(slotId);
  if (!f) return;
  const k = f.area.w / f.rect.w;
  const c = f.st.crop || { cx: 0.5, cy: 0.5, zoom: 1 };
  setCrop(f, { ...c, cx: (f.rect.x + f.rect.w / 2 - dx / k) / f.r.W, cy: (f.rect.y + f.rect.h / 2 - dy / k) / f.r.H });
}

function zoomAt(slotId, factor, pt) {
  const f = cropFrame(slotId);
  if (!f) return;
  const c = f.st.crop || { cx: 0.5, cy: 0.5, zoom: 1 };
  const z = Math.min(MAX_ZOOM, Math.max(1, (c.zoom || 1) * factor));
  const k = f.area.w / f.rect.w;
  const sx = pt ? pt.x : f.area.x + f.area.w / 2;
  const sy = pt ? pt.y : f.area.y + f.area.h / 2;
  const px = f.rect.x + (sx - f.area.x) / k;
  const py = f.rect.y + (sy - f.area.y) / k;
  const nr = cropRect(f.r.W, f.r.H, f.aspect, { zoom: z, cx: 0.5, cy: 0.5 });
  const k2 = f.area.w / nr.w;
  const x = px - (sx - f.area.x) / k2;
  const y = py - (sy - f.area.y) / k2;
  setCrop(f, { zoom: z, cx: (x + nr.w / 2) / f.r.W, cy: (y + nr.h / 2) / f.r.H });
}

// Cheap refresh while dragging: only move the images.
function updatePhotos() {
  if (!view) return;
  for (const side of ['L', 'R']) {
    const pg = view.pages[side];
    const r = resolveSlot(S.project, pg.slot);
    if (pg.img && r) pg.img.setAttribute('transform', photoTransform(r, pg.ph));
  }
  updateGhost();
  updatePanelValues();
}

function updateGhost() {
  const g = view?.ghost;
  if (!g) return;
  g.replaceChildren();
  if (!ghostFor) return;
  const f = cropFrame(ghostFor);
  if (!f) return;
  const off = ghostFor === spread().right && !f.r.span ? 4 * U : 0;
  const ph = f.r.span ? S.layout.pages[spread().left].photo : S.layout.pages[ghostFor].photo;
  const r = f.r.span ? { ...f.r, rect: { ...f.rect, w: f.rect.w / 2 } } : f.r;
  el('image', {
    href: photoUrl(S.project.id, f.r.photo.id, 'preview'), width: f.r.photo.width, height: f.r.photo.height,
    preserveAspectRatio: 'none', opacity: 0.28, transform: `translate(${off},0) ${photoTransform(r, ph)}`,
  }, g);
  el('rect', { x: f.area.x, y: f.area.y, width: f.area.w, height: f.area.h, fill: 'none', stroke: '#2563eb', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'stroke-dasharray': '6 4' }, g);
}

// ---- stage ----------------------------------------------------------------------
export function renderStage() {
  if (!S.project || !S.layout) return;
  const sp = spread();
  const v = spreadSvg(ctx(), sp, { kind: 'preview', grid: S.showGrid, fade: S.showFade });
  view = v;
  const svg = v.svg;
  svg.classList.add('editor-svg');
  // Selection outline + ghost layer on top
  const selX = S.side === 'R' ? 4 * U : 0;
  el('rect', {
    x: selX + 1, y: 1, width: 4 * U - 2, height: 3.4 * U - 2, fill: 'none', stroke: '#2563eb', 'stroke-width': 3,
    'vector-effect': 'non-scaling-stroke', class: 'sel-outline', 'pointer-events': 'none',
  }, svg);
  v.ghost = el('g', { 'pointer-events': 'none' }, svg);
  for (const side of ['L', 'R']) {
    const pg = v.pages[side];
    if (pg.textG) pg.textG.classList.add('draggable-text');
  }
  $('#stage').replaceChildren(svg);
  $('#edTitle').textContent = sp.label;
  $('#edSub').textContent = sp.month !== undefined ? String(S.project.year) : sp.sub;
  $('#prevBtn').disabled = S.spread === 0;
  $('#nextBtn').disabled = S.spread === SPREADS.length - 1;
}

export function renderEditor() {
  renderStage();
  renderPanel();
}

export function openEditor(i, side = 'L') {
  S.view = 'editor';
  S.spread = Math.max(0, Math.min(SPREADS.length - 1, i));
  S.side = side;
  $('#bookView').hidden = true;
  $('#editorView').hidden = false;
  renderEditor();
  history.replaceState(null, '', `#spread=${SPREADS[S.spread].id}`);
}

export function closeEditor() {
  S.view = 'book';
  $('#editorView').hidden = true;
  $('#bookView').hidden = false;
  emit('show-book');
  history.replaceState(null, '', '#');
}

function go(delta) {
  const n = S.spread + delta;
  if (n < 0 || n >= SPREADS.length) return;
  S.spread = n;
  renderEditor();
  history.replaceState(null, '', `#spread=${SPREADS[S.spread].id}`);
}

function select(side) {
  if (S.side === side) return;
  S.side = side;
  renderEditor();
}

// ---- panel ----------------------------------------------------------------------
const zoomToSlider = (z) => Math.round((Math.log(z) / Math.log(MAX_ZOOM)) * 1000);
const sliderToZoom = (v) => Math.exp((v / 1000) * Math.log(MAX_ZOOM));

function updatePanelValues() {
  const f = cropFrame(currentSlot());
  const zr = $('#pZoom');
  if (zr && f) zr.value = zoomToSlider(f.st.crop?.zoom || 1);
  const dpi = $('#pDpi');
  if (dpi) {
    const r = resolveSlot(S.project, currentSlot());
    const d = Math.round(effectiveDpi(r));
    const want = S.project.settings.dpi || 300;
    dpi.textContent = r ? `${d} dpi` : '';
    dpi.className = 'dpi ' + (d >= Math.min(want, 200) ? 'ok' : d >= 150 ? 'meh' : 'bad');
    dpi.title = d < 150 ? 'The photo is being enlarged a lot here and may print blurry' : 'Enough resolution for a sharp print';
  }
}

function fontOptions(sel) {
  return S.fontFamilies.map((f) => `<option value="${f.key}"${f.key === sel ? ' selected' : ''}>${esc(f.label)}</option>`).join('');
}

const familyOf = (key) => S.fontFamilies.find((f) => f.key === key);

// Store family/bold/italic explicitly, dropping styles the family doesn't have.
function setTextStyle(t, change) {
  const cur = { ...textStyle(t), ...change };
  const fam = familyOf(cur.family) || S.fontFamilies[0];
  const s = fam?.styles || {};
  let { bold, italic } = cur;
  if (bold && italic && !s.bolditalic) {
    if ('italic' in change && s.italic) bold = false;
    else if (s.bold) italic = false;
    else if (s.italic) bold = false;
    else { bold = false; italic = false; }
  }
  if (bold && !italic && !s.bold) bold = false;
  if (italic && !bold && !s.italic) italic = false;
  Object.assign(t, { font: fam?.key || cur.family, bold, italic });
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function renderPanel() {
  const panel = $('#panel');
  const slotId = currentSlot();
  const slot = SLOT_BY_ID[slotId];
  const sp = spread();
  const p = S.project;
  const r = resolveSlot(p, slotId);
  const ctl = controllingSlot(p, slotId);
  const st = p.slots[slotId] || {};
  const span = !!p.slots[sp.left]?.span && !!r;
  const fadeDefault = slot.faded ? (p.settings.fade ?? 50) : 0;
  const fadeMode = typeof st.fade === 'number' ? (st.fade === 0 ? 'none' : 'custom') : 'default';
  const t = st.text;
  const ts = t ? textStyle(t) : null;
  const avail = t ? styleAvailability(familyOf(ts.family), ts) : null;
  const styleBtn = (id, on, ok, label, what) => `<button type="button" id="${id}" class="small tbtn" aria-pressed="${on}"
    ${ok || on ? '' : 'disabled'} title="${ok || on ? what : `This font has no ${what.toLowerCase()} version`}">${label}</button>`;

  panel.innerHTML = `
    <div class="seg" role="tablist">
      <button data-side="L" class="${S.side === 'L' ? 'on' : ''}">Left page</button>
      <button data-side="R" class="${S.side === 'R' ? 'on' : ''}">Right page</button>
    </div>
    <h3>${esc(slot.label)}</h3>
    ${r ? `
      <div class="photo-info">
        <img src="${photoUrl(p.id, r.photo.id, 'thumb')}" alt="">
        <div><div class="name" title="${esc(r.photo.name)}">${esc(r.photo.name)}</div>
        <div class="meta">${r.photo.width}×${r.photo.height} · <span id="pDpi" class="dpi"></span></div></div>
      </div>
      <div class="row wrap">
        <label class="btn small ghost">Replace…<input id="pReplace" type="file" accept="image/*,.heic,.heif" hidden></label>
        <button id="pRemove" class="small ghost">Remove</button>
        <button id="pSwap" class="small ghost" title="Exchange the left and right photos">Swap L ↔ R</button>
      </div>
      <label class="field">Zoom
        <span class="range"><input id="pZoom" type="range" min="0" max="1000" step="1"><button id="pFit" class="small ghost" title="Show as much of the photo as possible">Fit</button></span>
      </label>
      <div class="field">Rotate
        <span class="row"><button id="pRotL" class="small ghost" title="Rotate left">⟲ 90°</button><button id="pRotR" class="small ghost" title="Rotate right">⟳ 90°</button></span>
      </div>
      <label class="check"><input id="pSpan" type="checkbox" ${span ? 'checked' : ''}> One photo across both pages</label>
    ` : `
      <div class="empty-slot">
        <p>No photo on this page yet.</p>
        <p class="hint">Drag one from the photo panel or from Explorer onto the page, or</p>
        <label class="btn small">Choose a file…<input id="pReplace" type="file" accept="image/*,.heic,.heif" hidden></label>
      </div>
    `}
    <label class="field">Fade
      <select id="pFadeMode">
        <option value="default" ${fadeMode === 'default' ? 'selected' : ''}>Default (${fadeDefault}%)</option>
        <option value="none" ${fadeMode === 'none' ? 'selected' : ''}>None</option>
        <option value="custom" ${fadeMode === 'custom' ? 'selected' : ''}>Custom</option>
      </select>
    </label>
    ${fadeMode === 'custom' ? `<label class="field">Amount <span class="range"><input id="pFade" type="range" min="1" max="90" value="${st.fade}"><output>${st.fade}%</output></span></label>` : ''}
    <div class="text-box">
      <div class="text-head"><b>Text on this page</b>${t ? '<button id="pTextDel" class="small ghost">Remove</button>' : '<button id="pTextAdd" class="small">Add text</button>'}</div>
      ${t ? `
        <textarea id="pText" rows="2" placeholder="{year}">${esc(t.text)}</textarea>
        <div class="hint">Drag the text on the page to move it. <code>{year}</code> becomes ${p.year}.</div>
        <div class="field">Font
          <span class="font-row"><select id="pFont">${fontOptions(ts.family)}</select>${styleBtn('pBold', ts.bold, avail.bold, '<b>B</b>', 'Bold')}${styleBtn('pItalic', ts.italic, avail.italic, '<i>I</i>', 'Italic')}</span>
        </div>
        <label class="field">Size <span class="range"><input id="pSize" type="range" min="8" max="160" value="${t.size}"><output>${t.size}pt</output></span></label>
        <label class="field">Opacity <span class="range"><input id="pOpacity" type="range" min="5" max="100" value="${t.opacity ?? 100}"><output>${t.opacity ?? 100}%</output></span></label>
        <div class="field colors">
          <label>Fill <input id="pColor" type="color" value="${t.color || '#ffffff'}"></label>
          <label>Outline <input id="pOutline" type="color" value="${t.outline || '#000000'}"></label>
          <label>Width <input id="pOutlineW" type="number" min="0" max="10" step="0.25" value="${t.outlineWidth ?? 0}"></label>
        </div>
        <label class="check"><input id="pShadow" type="checkbox" ${t.shadow ? 'checked' : ''}> Drop shadow</label>
      ` : ''}
    </div>
  `;
  updatePanelValues();
  void ctl;

  // --- wiring
  panel.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => select(b.dataset.side)));
  const replace = $('#pReplace');
  if (replace) replace.addEventListener('change', (e) => { uploadFiles([...e.target.files], slotId); e.target.value = ''; });
  $('#pRemove')?.addEventListener('click', () => clearSlot(slotId));
  $('#pSwap')?.addEventListener('click', () => swapSlots(sp.left, sp.right));
  const zoom = $('#pZoom');
  if (zoom) {
    zoom.addEventListener('pointerdown', () => snapshot());
    zoom.addEventListener('input', () => {
      const f = cropFrame(slotId);
      const target = sliderToZoom(+zoom.value);
      zoomAt(slotId, target / (f.st.crop?.zoom || 1));
      updatePhotos();
    });
    zoom.addEventListener('change', () => { scheduleSave();  });
  }
  $('#pFit')?.addEventListener('click', () => {
    changeSlots(() => { const f = cropFrame(slotId); setCrop(f, { cx: 0.5, cy: 0.5, zoom: 1 }); });
  });
  const rotate = (d) => changeSlots((slots) => {
    const s = slots[ctl];
    s.rot = (((s.rot || 0) + d) % 360 + 360) % 360;
    s.crop = { cx: 0.5, cy: 0.5, zoom: 1 };
  });
  $('#pRotL')?.addEventListener('click', () => rotate(-90));
  $('#pRotR')?.addEventListener('click', () => rotate(90));
  $('#pSpan')?.addEventListener('change', (e) => {
    changeSlots((slots) => {
      const left = (slots[sp.left] ||= {});
      if (e.target.checked) {
        // Use the photo of the page being edited for the whole spread.
        const src = slots[ctl] || {};
        if (ctl !== sp.left) { left.photo = src.photo; left.rot = src.rot || 0; }
        left.crop = { cx: 0.5, cy: 0.5, zoom: 1 };
        left.span = true;
      } else {
        left.span = false;
        left.crop = { cx: 0.5, cy: 0.5, zoom: 1 };
      }
    });
  });
  $('#pFadeMode').addEventListener('change', (e) => changeSlots((slots) => {
    const s = (slots[slotId] ||= {});
    if (e.target.value === 'default') delete s.fade;
    else if (e.target.value === 'none') s.fade = 0;
    else s.fade = slot.faded ? (p.settings.fade ?? 50) : 30;
  }));
  const fade = $('#pFade');
  if (fade) {
    fade.addEventListener('pointerdown', () => snapshot());
    fade.addEventListener('input', () => {
      slotState(slotId).fade = +fade.value;
      fade.nextElementSibling.textContent = `${fade.value}%`;
      const pg = view.pages[S.side];
      pg.fadeRect.setAttribute('opacity', S.showFade ? fadeFor(S.project, slotId) : 0);
    });
    fade.addEventListener('change', () => { scheduleSave();  });
  }
  $('#pTextAdd')?.addEventListener('click', () => changeSlots((slots) => {
    const s = (slots[slotId] ||= {});
    s.text = { ...DEFAULT_TEXT, text: slotId === '01-Frnt' ? '{year}' : 'Text' };
    setTextStyle(s.text, {});
  }));
  $('#pTextDel')?.addEventListener('click', () => changeSlots((slots) => { delete slots[slotId].text; }));
  const tf = (id, key, conv = (v) => v, unit = 'pt') => {
    const input = $(id);
    if (!input) return;
    input.addEventListener('focus', () => snapshot());
    input.addEventListener('input', () => {
      slotState(slotId).text[key] = conv(input.type === 'checkbox' ? input.checked : input.value);
      if (input.nextElementSibling?.tagName === 'OUTPUT') input.nextElementSibling.textContent = `${input.value}${unit}`;
      renderStage();
      scheduleSave();
    });
  };
  // Font family and bold/italic re-render the panel so the B/I buttons update.
  $('#pFont')?.addEventListener('change', (e) => changeSlots((slots) => setTextStyle(slots[slotId].text, { family: e.target.value })));
  $('#pBold')?.addEventListener('click', () => changeSlots((slots) => setTextStyle(slots[slotId].text, { bold: !ts.bold })));
  $('#pItalic')?.addEventListener('click', () => changeSlots((slots) => setTextStyle(slots[slotId].text, { italic: !ts.italic })));
  tf('#pText', 'text');
  tf('#pSize', 'size', Number);
  tf('#pOpacity', 'opacity', Number, '%');
  tf('#pColor', 'color');
  tf('#pOutline', 'outline');
  tf('#pOutlineW', 'outlineWidth', Number);
  tf('#pShadow', 'shadow', Boolean);
}

// ---- interaction ----------------------------------------------------------------
function sideFromPoint(pt) { return pt.x < 4 * U ? 'L' : 'R'; }

function onPointerDown(e) {
  if (!view || e.button !== 0) return;
  const pt = svgPoint(e);
  const side = sideFromPoint(pt);
  const slotId = slotOf(side);
  const onText = e.target.closest?.('.draggable-text');
  if (side !== S.side) {
    S.side = side;
    renderPanel();
    view.svg.querySelector('.sel-outline').setAttribute('x', side === 'R' ? 4 * U + 1 : 1);
  }
  if (onText && slotState(slotId).text) {
    drag = { mode: 'text', slot: slotId, last: pt, snap: false, ox: 0, oy: 0, g: onText };
  } else if (!isEmpty(slotId)) {
    drag = { mode: 'photo', slot: slotId, last: pt, snap: false };
    ghostFor = slotId;
  } else return;
  view.svg.setPointerCapture(e.pointerId);
  view.svg.classList.add('dragging');
  e.preventDefault();
}

function onPointerMove(e) {
  if (!drag) return;
  const pt = svgPoint(e);
  const dx = pt.x - drag.last.x;
  const dy = pt.y - drag.last.y;
  if (!dx && !dy) return;
  if (!drag.snap) { snapshot(); drag.snap = true; }
  drag.last = pt;
  if (drag.mode === 'photo') {
    pan(drag.slot, dx, dy);
    updatePhotos();
  } else {
    const t = slotState(drag.slot).text;
    const ph = S.layout.pages[drag.slot].photo;
    t.x = Math.round((t.x + dx / (ph.w * U)) * 10000) / 10000;
    t.y = Math.round((t.y + dy / (ph.h * U)) * 10000) / 10000;
    drag.ox += dx;
    drag.oy += dy;
    drag.g.setAttribute('transform', `translate(${drag.ox},${drag.oy})`);
  }
}

function onPointerUp() {
  if (!drag) return;
  const moved = drag.snap;
  const wasText = drag.mode === 'text';
  drag = null;
  ghostFor = null;
  view?.svg.classList.remove('dragging');
  updateGhost();
  if (wasText && moved) renderStage();
  if (moved) scheduleSave();
}

let wheelTimer = null;
function onWheel(e) {
  if (!view) return;
  const pt = svgPoint(e);
  const side = sideFromPoint(pt);
  const slotId = slotOf(side);
  if (isEmpty(slotId)) return;
  e.preventDefault();
  if (!wheelTimer) snapshot();
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => { wheelTimer = null; scheduleSave(); ghostFor = null; updateGhost(); }, 500);
  if (S.side !== side) { S.side = side; renderEditor(); }
  const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
  zoomAt(slotId, factor, pt);
  ghostFor = slotId;
  updatePhotos();
}

function onKey(e) {
  if (S.view !== 'editor') return;
  if (e.target.closest('input, textarea, select, dialog[open]')) return;
  const slotId = currentSlot();
  const f = cropFrame(slotId);
  const step = (e.shiftKey ? 0.1 : 0.01);
  let handled = true;
  const nudge = (dx, dy) => {
    if (!f) return;
    snapshot();
    pan(slotId, dx * f.area.w, dy * f.area.h);
    updatePhotos();
    scheduleSave();
    
  };
  switch (e.key) {
    case 'ArrowLeft': nudge(step, 0); break;
    case 'ArrowRight': nudge(-step, 0); break;
    case 'ArrowUp': nudge(0, step); break;
    case 'ArrowDown': nudge(0, -step); break;
    case '+': case '=': if (f) { snapshot(); zoomAt(slotId, 1.1); updatePhotos(); scheduleSave(); } break;
    case '-': case '_': if (f) { snapshot(); zoomAt(slotId, 1 / 1.1); updatePhotos(); scheduleSave(); } break;
    case '[': case 'PageUp': go(-1); break;
    case ']': case 'PageDown': go(1); break;
    case 'Tab': select(S.side === 'L' ? 'R' : 'L'); break;
    case 'Escape': closeEditor(); break;
    case 'g': case 'G': $('#gridToggle').click(); break;
    case 'Delete': if (f) clearSlot(slotId); break;
    default: handled = false;
  }
  if (handled) e.preventDefault();
}

export function initEditor() {
  const stage = $('#stage');
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('dragover', (e) => {
    const types = [...e.dataTransfer.types];
    if (!(hasFiles(e.dataTransfer) || types.includes(DT_PHOTO) || types.includes('text/uri-list'))) return;
    e.preventDefault();
    const pt = view && svgPoint(e);
    if (pt) stage.dataset.hover = sideFromPoint(pt);
  });
  stage.addEventListener('dragleave', (e) => { if (!stage.contains(e.relatedTarget)) delete stage.dataset.hover; });
  stage.addEventListener('drop', (e) => {
    delete stage.dataset.hover;
    if (!view) return;
    const side = sideFromPoint(svgPoint(e));
    S.side = side;
    const pid = e.dataTransfer.getData(DT_PHOTO);
    if (pid) { e.preventDefault(); e.stopPropagation(); assignPhoto(slotOf(side), pid); return; }
    handleDrop(e, slotOf(side));
  });
  $('#backBtn').addEventListener('click', closeEditor);
  $('#prevBtn').addEventListener('click', () => go(-1));
  $('#nextBtn').addEventListener('click', () => go(1));
  $('#gridToggle').addEventListener('change', (e) => { S.showGrid = e.target.checked; renderStage(); });
  $('#fadeToggle').addEventListener('change', (e) => { S.showFade = e.target.checked; renderStage(); });
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => S.view === 'editor' && renderStage());

  on('slots', () => S.view === 'editor' && renderEditor());
  on('layout', () => S.view === 'editor' && renderEditor());
  on('photos', () => S.view === 'editor' && renderPanel());
  void DT_SLOT; void rotatedSize; void toast;
}
