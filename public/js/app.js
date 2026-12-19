// Bootstrap: load fonts and projects, wire up the views.

import { api } from './api.js';
import { S, $, on, emit, toast, saveNow, refreshLayout, resetHistory, undo, redo, isEmpty } from './state.js';
import { SLOTS, SPREADS } from '/shared/book.js';
import { initLibrary, renderLibrary } from './library.js';
import { initBook, renderBook, setOpenEditor } from './book.js';
import { initEditor, openEditor, closeEditor } from './editor.js';
import { initDialogs, setSwitchProject } from './dialogs.js';

// Each face is its own CSS family ("pc-<key>"), so the preview draws with the
// exact file the PDF uses. Layout faces load first; overlay faces load lazily.
async function loadFonts() {
  const { faces, families } = await api.fonts();
  S.fonts = faces;
  S.fontFamilies = families;
  await Promise.all(faces.map(async (f) => {
    const face = new FontFace(`pc-${f.key}`, `url(/api/fonts/${f.key})`);
    document.fonts.add(face);
    if (f.layout) { try { await face.load(); } catch { /* preview falls back */ } } else face.load().catch(() => {});
  }));
}

function renderProjectPicker() {
  const sel = $('#projectSelect');
  sel.innerHTML = S.projects.map((p) => `<option value="${p.id}">${p.name.replace(/</g, '&lt;')}</option>`).join('');
  if (S.project) sel.value = S.project.id;
}

function renderStatus() {
  if (!S.project) return;
  const filled = SLOTS.filter((s) => !isEmpty(s.id)).length;
  const el = $('#fillStatus');
  el.textContent = `${S.project.year} · ${filled}/${SLOTS.length} pages have photos`;
  el.classList.toggle('complete', filled === SLOTS.length);
  document.title = `${S.project.name} – PocketCal`;
}

async function switchProject(id) {
  await saveNow();
  S.projects = await api.projects();
  if (!id) id = S.projects[0]?.id;
  if (!id) {
    const now = new Date();
    const year = now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();
    const p = await api.createProject({ name: `${year} calendar`, year });
    S.projects = await api.projects();
    id = p.id;
  }
  S.project = await api.project(id);
  localStorage.setItem('pocketcal.project', id);
  resetHistory();
  await refreshLayout();
  renderProjectPicker();
  renderLibrary();
  if (S.view === 'editor') closeEditor();
  renderBook(true);
  renderStatus();
}

function routeFromHash() {
  const m = /spread=([\w-]+)/.exec(location.hash);
  if (!m) return;
  const i = SPREADS.findIndex((s) => s.id === m[1]);
  if (i >= 0) openEditor(i, 'L');
}

// ---- light/dark theme -------------------------------------------------------
const THEME_KEY = 'pocketcal.theme';
const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = $('#themeBtn');
  const next = theme === 'dark' ? 'light' : 'dark';
  btn.textContent = theme === 'dark' ? '☀' : '☾';
  btn.title = `Switch to ${next} theme`;
  btn.setAttribute('aria-label', btn.title);
}

function initTheme() {
  applyTheme(localStorage.getItem(THEME_KEY) || (systemDark.matches ? 'dark' : 'light'));
  $('#themeBtn').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, theme);
    applyTheme(theme);
  });
  // Follow the OS setting until the user picks a theme themselves.
  systemDark.addEventListener('change', (e) => {
    if (!localStorage.getItem(THEME_KEY)) applyTheme(e.matches ? 'dark' : 'light');
  });
}

async function main() {
  initTheme();
  initLibrary();
  initBook();
  initEditor();
  initDialogs();
  setOpenEditor(openEditor);
  setSwitchProject(switchProject);

  on('slots', renderStatus);
  on('photos', renderStatus);
  on('project-meta', async () => {
    renderStatus();
    S.projects = await api.projects();
    renderProjectPicker();
  });
  on('show-book', () => renderBook());

  $('#projectSelect').addEventListener('change', (e) => switchProject(e.target.value));
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  });

  try {
    await loadFonts();
    await switchProject(localStorage.getItem('pocketcal.project'));
  } catch (e) {
    // Remembered project may have been deleted.
    try { await switchProject(null); } catch (e2) { toast(`Could not load: ${e2.message}`, { type: 'error', timeout: 0 }); return; }
  }
  routeFromHash();
  emit('ready');
}

main();
