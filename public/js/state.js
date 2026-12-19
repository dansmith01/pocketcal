// Shared client state, persistence, undo and page-assignment helpers.

import { api, photoUrl } from './api.js';
import { SLOTS, SPREADS, SPREAD_OF_SLOT } from '/shared/book.js';
import { controllingSlot, resolveSlot } from '/shared/crop.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const S = {
  projects: [],
  project: null,
  layout: null,
  layoutVersion: 0,
  fonts: [],
  fontFamilies: [],
  view: 'book',
  spread: 0,
  side: 'L',
  filter: 'all',
  showGrid: true,
  showFade: true,
};

// ---- events ---------------------------------------------------------------
const listeners = {};
export const on = (ev, fn) => (listeners[ev] ||= []).push(fn);
export const emit = (ev, data) => (listeners[ev] || []).forEach((fn) => fn(data));

export function ctx() {
  return { project: S.project, layout: S.layout, families: S.fontFamilies, photoUrl: (pid, kind) => photoUrl(S.project.id, pid, kind) };
}

// ---- toasts ---------------------------------------------------------------
export function toast(msg, { type = 'info', timeout = 3500 } = {}) {
  const box = document.createElement('div');
  box.className = `toast ${type}`;
  const text = document.createElement('div');
  text.textContent = msg;
  box.appendChild(text);
  document.getElementById('toasts').appendChild(box);
  const api = {
    set(m) { text.textContent = m; return api; },
    close() { box.classList.add('out'); setTimeout(() => box.remove(), 250); },
    progress(f) {
      let bar = box.querySelector('progress');
      if (!bar) { bar = document.createElement('progress'); bar.max = 1; box.appendChild(bar); }
      bar.value = f;
      return api;
    },
  };
  if (timeout) setTimeout(api.close, timeout);
  return api;
}

// ---- saving ---------------------------------------------------------------
let saveTimer = null;
let saving = null;
let again = false;

function setSaveStatus(s) {
  const el = document.getElementById('saveStatus');
  el.textContent = s;
  el.dataset.state = s;
}

export function scheduleSave(delay = 500) {
  setSaveStatus('Unsaved');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, delay);
}

export async function saveNow() {
  clearTimeout(saveTimer);
  if (!S.project) return;
  if (saving) { again = true; return saving; }
  const p = S.project;
  setSaveStatus('Saving…');
  saving = api.saveProject(p.id, {
    name: p.name, year: p.year, settings: p.settings, slots: p.slots, specialDates: p.specialDates,
  }).then(() => setSaveStatus('Saved'))
    .catch((e) => { setSaveStatus('Save failed'); toast(`Could not save: ${e.message}`, { type: 'error' }); })
    .finally(() => { saving = null; if (again) { again = false; saveNow(); } });
  return saving;
}

window.addEventListener('beforeunload', (e) => {
  if (saveTimer || saving) { saveNow(); e.preventDefault(); }
});

// ---- layout ---------------------------------------------------------------
let layoutTimer = null;
export async function refreshLayout() {
  const p = S.project;
  S.layout = await api.layout(p.id, { year: p.year, settings: p.settings, specialDates: p.specialDates });
  S.layoutVersion++;
  emit('layout');
}
export function scheduleLayout() {
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => refreshLayout().catch((e) => toast(e.message, { type: 'error' })), 250);
}

// ---- undo -----------------------------------------------------------------
let undoStack = [];
let redoStack = [];
export function resetHistory() { undoStack = []; redoStack = []; }
export function snapshot() {
  undoStack.push(JSON.stringify(S.project.slots));
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
}
export function undo() {
  if (!undoStack.length) return toast('Nothing to undo', { timeout: 1200 });
  redoStack.push(JSON.stringify(S.project.slots));
  S.project.slots = JSON.parse(undoStack.pop());
  scheduleSave();
  emit('slots');
}
export function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(S.project.slots));
  S.project.slots = JSON.parse(redoStack.pop());
  scheduleSave();
  emit('slots');
}

export function changeSlots(fn, { snap = true } = {}) {
  if (snap) snapshot();
  fn(S.project.slots);
  scheduleSave();
  emit('slots');
}

// ---- assignment -----------------------------------------------------------
const PHOTO_KEYS = ['photo', 'crop', 'rot'];

export function slotState(id) {
  return (S.project.slots[id] ||= {});
}

export function isEmpty(slotId) {
  return !resolveSlot(S.project, slotId);
}

export function assignPhoto(slotId, pid, { snap = true } = {}) {
  changeSlots((slots) => {
    const ctl = controllingSlot(S.project, slotId);
    if (ctl !== slotId) slots[ctl].span = false; // dropping on the right half of a spanned spread splits it
    const st = (slots[slotId] ||= {});
    st.photo = pid;
    st.crop = { cx: 0.5, cy: 0.5, zoom: 1 };
    st.rot = 0;
  }, { snap });
}

export function clearSlot(slotId) {
  changeSlots((slots) => {
    const ctl = controllingSlot(S.project, slotId);
    const st = slots[ctl];
    if (!st) return;
    PHOTO_KEYS.forEach((k) => delete st[k]);
    delete st.span;
  });
}

// Move/swap the photos of two pages (page-bound things like text stay put).
export function swapSlots(a, b) {
  if (a === b) return;
  changeSlots((slots) => {
    // Effective photo of each page (a spanned spread's photo lives on its left page).
    const take = (id) => {
      const ctl = controllingSlot(S.project, id);
      const src = slots[ctl] || {};
      const spanned = !!src.span;
      const data = {};
      PHOTO_KEYS.forEach((k) => { if (src[k] !== undefined) data[k] = structuredClone(src[k]); });
      if (spanned) { delete data.crop; src.span = false; }
      return data;
    };
    const da = take(a);
    const db = take(b);
    const put = (id, data) => {
      const st = (slots[id] ||= {});
      PHOTO_KEYS.forEach((k) => delete st[k]);
      Object.assign(st, data);
    };
    put(a, db);
    put(b, da);
  });
}

// pid -> list of slot ids showing it
export function photoUsage() {
  const use = {};
  for (const s of SLOTS) {
    const r = resolveSlot(S.project, s.id);
    if (r) (use[r.photo.id] ||= []).push(s.id);
  }
  return use;
}

export function spreadIndexOf(slotId) { return SPREAD_OF_SLOT[slotId]; }
export { SPREADS };
