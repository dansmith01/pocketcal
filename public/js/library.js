// Photo library: uploads (files, folders, URLs, clipboard), thumbnails, filters.

import { api, uploadFile, photoUrl } from './api.js';
import { S, $, emit, on, toast, snapshot, scheduleSave, assignPhoto, photoUsage, isEmpty, changeSlots } from './state.js';
import { SLOTS, SLOT_BY_ID } from '/shared/book.js';

const IMAGE_RE = /\.(jpe?g|png|webp|gif|tiff?|heic|heif|avif|bmp)$/i;
export const DT_PHOTO = 'application/x-pc-photo';
export const DT_SLOT = 'application/x-pc-slot';

// ---- reading drops -----------------------------------------------------------
function readEntry(entry, out) {
  return new Promise((resolve) => {
    if (entry.isFile) {
      entry.file((f) => { out.push(f); resolve(); }, () => resolve());
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      const all = [];
      const next = () => reader.readEntries(async (batch) => {
        if (!batch.length) {
          for (const e of all.sort((a, b) => a.name.localeCompare(b.name))) await readEntry(e, out);
          resolve();
        } else { all.push(...batch); next(); }
      }, () => resolve());
      next();
    } else resolve();
  });
}

// Must be called synchronously inside the drop handler (items expire after it).
export function collectDrop(dt) {
  const entries = [];
  const files = [];
  if (dt.items && dt.items.length && typeof dt.items[0].webkitGetAsEntry === 'function') {
    for (const it of dt.items) {
      if (it.kind !== 'file') continue;
      const en = it.webkitGetAsEntry();
      if (en) entries.push(en); else { const f = it.getAsFile(); if (f) files.push(f); }
    }
  } else {
    files.push(...dt.files);
  }
  let url = null;
  if (!entries.length && !files.length) {
    url = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#')) || null;
    const html = dt.getData('text/html');
    const m = html && /<img[^>]+src=["']([^"']+)["']/i.exec(html);
    if (m) url = m[1];
  }
  return async () => {
    for (const e of entries) await readEntry(e, files);
    return { files: files.filter((f) => f.type.startsWith('image/') || IMAGE_RE.test(f.name)), url };
  };
}

export function hasFiles(dt) {
  return [...(dt.types || [])].includes('Files');
}

// ---- uploading ---------------------------------------------------------------
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k], k); }
  }));
}

function addResults(results, targetSlot) {
  const ok = results.filter((r) => r && r.photo);
  if (!ok.length) return [];
  snapshot();
  let target = targetSlot;
  let autoAssigned = 0;
  for (const r of ok) {
    S.project.photos[r.photo.id] = r.photo;
    if (target) {
      assignPhoto(target, r.photo.id, { snap: false });
      target = null;
    } else if (r.suggestedSlot && isEmpty(r.suggestedSlot)) {
      assignPhoto(r.suggestedSlot, r.photo.id, { snap: false });
      autoAssigned++;
    }
  }
  if (autoAssigned) toast(`${autoAssigned} photo(s) placed on their pages by file name`);
  scheduleSave();
  emit('photos');
  emit('slots');
  return ok;
}

export async function uploadFiles(files, targetSlot = null) {
  if (!files.length) { toast('No image files found in that drop', { type: 'warn' }); return []; }
  const t = toast(`Uploading ${files.length} photo${files.length > 1 ? 's' : ''}…`, { timeout: 0 });
  const progress = new Array(files.length).fill(0);
  const results = new Array(files.length);
  const errors = [];
  await pool(files, 3, async (f, i) => {
    try {
      results[i] = await uploadFile(S.project.id, f, (p) => {
        progress[i] = p;
        t.progress(progress.reduce((a, b) => a + b, 0) / files.length);
      });
      if (results[i]?.error) errors.push(`${f.name}: ${results[i].error}`);
    } catch (e) {
      errors.push(`${f.name}: ${e.message}`);
    }
    progress[i] = 1;
  });
  t.close();
  const ok = addResults(results, targetSlot);
  const dupes = ok.filter((r) => r.duplicate).length;
  toast(`Added ${ok.length - dupes} photo${ok.length - dupes === 1 ? '' : 's'}${dupes ? ` (${dupes} already in library)` : ''}`);
  if (errors.length) toast(`Could not add ${errors.length}: ${errors.slice(0, 3).join('; ')}`, { type: 'error', timeout: 8000 });
  return ok;
}

export async function uploadUrl(url, targetSlot = null) {
  const t = toast('Fetching image…', { timeout: 0 });
  try {
    const r = await api.addUrl(S.project.id, url);
    addResults([r], targetSlot);
  } catch (e) {
    toast(`Could not add image: ${e.message}`, { type: 'error' });
  } finally { t.close(); }
}

export async function handleDrop(e, targetSlot = null) {
  e.preventDefault();
  e.stopPropagation();
  document.body.classList.remove('dragging-files');
  const dt = e.dataTransfer;
  const pid = dt.getData(DT_PHOTO);
  const fromSlot = dt.getData(DT_SLOT);
  if (pid && targetSlot) return assignPhoto(targetSlot, pid);
  if (pid || fromSlot) return null;
  const read = collectDrop(dt);
  const { files, url } = await read();
  if (files.length) return uploadFiles(files, targetSlot);
  if (url) return uploadUrl(url, targetSlot);
  return null;
}

// ---- rendering ---------------------------------------------------------------
export function renderLibrary() {
  const wrap = $('#thumbs');
  const usage = photoUsage();
  const photos = Object.values(S.project.photos).sort((a, b) => (a.added || '').localeCompare(b.added || '') || a.name.localeCompare(b.name));
  $('#photoCount').textContent = photos.length ? `${photos.length}` : '';
  const shown = photos.filter((p) => S.filter === 'all' || (S.filter === 'used') === !!usage[p.id]);
  const existing = new Map([...wrap.children].map((c) => [c.dataset.pid, c]));
  const frag = document.createDocumentFragment();
  for (const p of shown) {
    let div = existing.get(p.id);
    if (!div) {
      div = document.createElement('div');
      div.className = 'thumb';
      div.draggable = true;
      div.dataset.pid = p.id;
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = photoUrl(S.project.id, p.id, 'thumb');
      img.alt = p.name;
      img.draggable = false;
      const badge = document.createElement('span');
      badge.className = 'badge';
      const del = document.createElement('button');
      del.className = 'del';
      del.title = 'Remove from library';
      del.textContent = '×';
      div.append(img, badge, del);
    }
    const used = usage[p.id] || [];
    div.classList.toggle('used', used.length > 0);
    div.querySelector('.badge').textContent = used.map((s) => SLOT_BY_ID[s].short).join(', ');
    div.title = `${p.name}\n${p.width}×${p.height}${used.length ? `\nOn: ${used.map((s) => SLOT_BY_ID[s].label).join(', ')}` : '\nNot used yet'}`;
    frag.appendChild(div);
  }
  wrap.replaceChildren(frag);
  if (!photos.length) {
    wrap.innerHTML = '<div class="empty">Drop photos here<br><small>JPEG, PNG, HEIC, WebP…</small></div>';
  }
}

export async function deletePhoto(pid) {
  const p = S.project.photos[pid];
  const used = photoUsage()[pid];
  if (used && !confirm(`"${p.name}" is used on ${used.length} page(s). Remove it from the library and those pages?`)) return;
  try {
    const proj = await api.deletePhoto(S.project.id, pid);
    delete S.project.photos[pid];
    S.project.slots = proj.slots;
    emit('photos');
    emit('slots');
  } catch (e) { toast(e.message, { type: 'error' }); }
}

export function autoFill() {
  const usage = photoUsage();
  const unused = Object.values(S.project.photos).filter((p) => !usage[p.id])
    .sort((a, b) => (a.added || '').localeCompare(b.added || '') || a.name.localeCompare(b.name));
  const empty = SLOTS.filter((s) => isEmpty(s.id));
  const n = Math.min(unused.length, empty.length);
  if (!n) return toast(empty.length ? 'No unused photos left' : 'Every page already has a photo');
  changeSlots((slots) => {
    for (let i = 0; i < n; i++) slots[empty[i].id] = { ...(slots[empty[i].id] || {}), photo: unused[i].id, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, rot: 0 };
  });
  toast(`Placed ${n} photo${n > 1 ? 's' : ''} on empty pages`);
}

export function initLibrary() {
  const lib = $('#library');
  const thumbs = $('#thumbs');
  thumbs.addEventListener('dragstart', (e) => {
    const t = e.target.closest('.thumb');
    if (!t) return;
    e.dataTransfer.setData(DT_PHOTO, t.dataset.pid);
    e.dataTransfer.effectAllowed = 'copyMove';
    const img = t.querySelector('img');
    if (img) e.dataTransfer.setDragImage(img, 40, 30);
    document.body.classList.add('dragging-photo');
  });
  thumbs.addEventListener('dragend', () => document.body.classList.remove('dragging-photo'));
  thumbs.addEventListener('click', (e) => {
    if (e.target.matches('.del')) deletePhoto(e.target.closest('.thumb').dataset.pid);
  });
  lib.addEventListener('dragover', (e) => {
    if (hasFiles(e.dataTransfer) || e.dataTransfer.types.includes('text/uri-list')) {
      e.preventDefault();
      lib.classList.add('drop-hover');
    }
  });
  lib.addEventListener('dragleave', (e) => { if (!lib.contains(e.relatedTarget)) lib.classList.remove('drop-hover'); });
  lib.addEventListener('drop', (e) => { lib.classList.remove('drop-hover'); handleDrop(e, null); });

  $('#fileInput').addEventListener('change', (e) => { uploadFiles([...e.target.files]); e.target.value = ''; });
  $('#folderInput').addEventListener('change', (e) => {
    const files = [...e.target.files].filter((f) => f.type.startsWith('image/') || IMAGE_RE.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name));
    uploadFiles(files);
    e.target.value = '';
  });
  document.querySelectorAll('.lib-filter [data-filter]').forEach((b) => b.addEventListener('click', () => {
    S.filter = b.dataset.filter;
    document.querySelectorAll('.lib-filter [data-filter]').forEach((x) => x.classList.toggle('on', x === b));
    renderLibrary();
  }));
  $('#autoFillBtn').addEventListener('click', autoFill);

  // Files dropped anywhere else land in the library.
  let dragTimer = null;
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    document.body.classList.add('dragging-files');
    clearTimeout(dragTimer);
    dragTimer = setTimeout(() => document.body.classList.remove('dragging-files'), 200);
  });
  window.addEventListener('drop', (e) => {
    if (e.defaultPrevented) return;
    if (hasFiles(e.dataTransfer)) handleDrop(e, null);
  });

  // Paste an image from the clipboard.
  document.addEventListener('paste', (e) => {
    if (e.target.closest('input, textarea, [contenteditable]')) return;
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    const slot = S.view === 'editor' ? currentEditorSlot() : null;
    uploadFiles(files.map((f, i) => new File([f], f.name && f.name !== 'image.png' ? f.name : `pasted-${Date.now()}-${i}.png`, { type: f.type })), slot);
  });

  on('photos', renderLibrary);
  on('slots', renderLibrary);
}

let currentEditorSlot = () => null;
export function setEditorSlotGetter(fn) { currentEditorSlot = fn; }
