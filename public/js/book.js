// Overview of all spreads in reading order. Each half is a drop target.

import { S, $, on, ctx, swapSlots, isEmpty } from './state.js';
import { SPREADS, SLOT_BY_ID } from '/shared/book.js';
import { resolveSlot, effectiveDpi, fadeFor } from '/shared/crop.js';
import { spreadSvg } from './render.js';
import { handleDrop, hasFiles, DT_PHOTO, DT_SLOT } from './library.js';

const sigs = new Map();
let openEditor = () => {};
export function setOpenEditor(fn) { openEditor = fn; }

function sideAt(el, clientX) {
  const r = el.getBoundingClientRect();
  return clientX - r.left < r.width / 2 ? 'L' : 'R';
}

function signature(sp) {
  const p = S.project;
  const parts = [sp.left, sp.right].map((id) => {
    const r = resolveSlot(p, id);
    return [r ? [r.photo.id, r.rot, Math.round(r.rect.x), Math.round(r.rect.y), Math.round(r.rect.w)] : null,
      fadeFor(p, id), JSON.stringify(p.slots[id]?.text || null)];
  });
  return JSON.stringify([parts, S.layoutVersion]);
}

function lowRes(id) {
  const r = resolveSlot(S.project, id);
  return r && effectiveDpi(r) < 150 ? Math.round(effectiveDpi(r)) : 0;
}

function makeCard(sp, i) {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.i = i;
  card.innerHTML = `
    <div class="card-head"><b></b><span class="sub"></span><span class="warn"></span></div>
    <div class="card-svg" draggable="true"></div>
    <div class="card-foot"><span class="l"></span><span class="r"></span></div>`;
  card.querySelector('b').textContent = sp.label;
  card.querySelector('.sub').textContent = sp.month !== undefined ? '' : sp.sub;
  card.querySelector('.l').textContent = SLOT_BY_ID[sp.left].label.replace(/^.* – /, '');
  card.querySelector('.r').textContent = SLOT_BY_ID[sp.right].label.replace(/^.* – /, '');
  const area = card.querySelector('.card-svg');

  area.addEventListener('click', (e) => openEditor(i, sideAt(area, e.clientX)));
  area.addEventListener('dragstart', (e) => {
    const side = sideAt(area, e.clientX);
    const slot = side === 'L' ? sp.left : sp.right;
    if (isEmpty(slot)) { e.preventDefault(); return; }
    e.dataTransfer.setData(DT_SLOT, slot);
    e.dataTransfer.effectAllowed = 'move';
    document.body.classList.add('dragging-photo');
  });
  area.addEventListener('dragend', () => document.body.classList.remove('dragging-photo'));
  area.addEventListener('dragover', (e) => {
    const types = [...e.dataTransfer.types];
    if (!(hasFiles(e.dataTransfer) || types.includes(DT_PHOTO) || types.includes(DT_SLOT) || types.includes('text/uri-list'))) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = types.includes(DT_SLOT) ? 'move' : 'copy';
    area.dataset.hover = sideAt(area, e.clientX);
  });
  area.addEventListener('dragleave', (e) => { if (!area.contains(e.relatedTarget)) delete area.dataset.hover; });
  area.addEventListener('drop', (e) => {
    delete area.dataset.hover;
    const slot = sideAt(area, e.clientX) === 'L' ? sp.left : sp.right;
    const from = e.dataTransfer.getData(DT_SLOT);
    if (from) {
      e.preventDefault();
      e.stopPropagation();
      document.body.classList.remove('dragging-photo');
      swapSlots(from, slot);
      return;
    }
    handleDrop(e, slot);
  });
  return card;
}

function updateCard(card, sp) {
  const { svg } = spreadSvg(ctx(), sp, { kind: 'thumb' });
  const area = card.querySelector('.card-svg');
  area.replaceChildren(svg);
  const lo = [sp.left, sp.right].map(lowRes).filter(Boolean);
  const warn = card.querySelector('.warn');
  warn.textContent = lo.length ? `⚠ low resolution (${Math.min(...lo)} dpi)` : '';
  card.classList.toggle('incomplete', isEmpty(sp.left) || isEmpty(sp.right));
}

export function renderBook(force = false) {
  if (!S.project || !S.layout) return;
  const wrap = $('#spreads');
  if (force || wrap.children.length !== SPREADS.length) {
    wrap.replaceChildren(...SPREADS.map(makeCard));
    sigs.clear();
  }
  SPREADS.forEach((sp, i) => {
    const sig = signature(sp);
    if (sigs.get(sp.id) === sig) return;
    sigs.set(sp.id, sig);
    updateCard(wrap.children[i], sp);
  });
  $('#bookTitle').textContent = `${S.project.year} pages`;
}

export function initBook() {
  on('slots', () => S.view === 'book' && renderBook());
  on('layout', () => S.view === 'book' && renderBook());
  on('photos', () => S.view === 'book' && renderBook());
}
