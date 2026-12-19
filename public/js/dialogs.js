// Settings, special dates, new calendar and PDF dialogs.

import { api } from './api.js';
import { S, $, emit, toast, saveNow, scheduleSave, refreshLayout, isEmpty } from './state.js';
import { SLOTS, MONTH_NAMES } from '/shared/book.js';

let switchProject = async () => {};
export function setSwitchProject(fn) { switchProject = fn; }

const MON = MONTH_NAMES.map((m) => m.slice(0, 3));

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// ---- special dates ------------------------------------------------------------
let previewTimer = null;
let iconsLoaded = false;

async function updateDatesPreview() {
  const text = $('#datesText').value;
  try {
    const lay = await api.layout(S.project.id, { year: S.project.year, settings: S.project.settings, specialDates: text });
    const rows = lay.special;
    const ok = rows.filter((r) => !r.error && !r.skip).length;
    const bad = rows.filter((r) => r.error).length;
    $('#datesSummary').textContent = `${ok} date${ok === 1 ? '' : 's'}${bad ? ` · ${bad} problem${bad === 1 ? '' : 's'}` : ''}`;
    const sorted = [...rows].sort((a, b) => (a.error ? -1 : 0) - (b.error ? -1 : 0) || (a.month ?? 99) - (b.month ?? 99) || (a.day ?? 0) - (b.day ?? 0));
    $('#datesPreview').innerHTML = sorted.length ? sorted.map((r) => {
      if (r.error) return `<div class="drow err"><span class="dl">line ${r.line}</span><span class="dt">${esc(r.error)}</span></div>`;
      const years = r.years && S.project.settings.showYears !== false ? ` <span class="yrs">(${r.years})</span>` : '';
      return `<div class="drow${r.skip ? ' skip' : ''}" title="line ${r.line}: ${esc(r.source)}">
        <span class="dd">${MON[r.month]} ${r.day}</span>
        <img src="/api/emoji/${r.code}.svg" alt="">
        <span class="dt">${esc(r.label) || '<i>no label</i>'}${years}${r.skip ? ` <i>(${esc(r.skip)})</i>` : ''}${r.warning ? ` <span class="w">⚠ ${esc(r.warning)}</span>` : ''}</span>
      </div>`;
    }).join('') : '<p class="hint">No dates yet.</p>';
  } catch (e) {
    $('#datesPreview').textContent = e.message;
  }
}

async function loadIconRef() {
  if (iconsLoaded) return;
  iconsLoaded = true;
  const list = await api.icons();
  $('#iconRef').innerHTML = list.map((i) => `<span class="iref" title="${esc(i.emoji)}"><img src="/api/emoji/${i.code}.svg" alt="">${esc(i.keyword)}</span>`).join('');
}

function openDates() {
  $('#datesText').value = S.project.specialDates || '';
  updateDatesPreview();
  loadIconRef();
  $('#datesDialog').returnValue = '';
  $('#datesDialog').showModal();
}

function readTextFile(file) {
  file.text().then((t) => {
    const ta = $('#datesText');
    const cur = ta.value.trim();
    const onlyComments = cur.split('\n').every((l) => !l.trim() || l.trim().startsWith('#'));
    ta.value = onlyComments ? t : `${cur}\n${t}`;
    updateDatesPreview();
  });
}

// ---- settings -----------------------------------------------------------------
function openSettings() {
  const p = S.project;
  const s = p.settings;
  $('#setName').value = p.name;
  $('#setYear').value = p.year;
  $('#setFade').value = s.fade;
  $('#setFadeOut').textContent = `${s.fade}%`;
  $('#setDpi').value = String(s.dpi);
  $('#setQuality').value = s.jpegQuality;
  $('#setIconSize').value = String(s.iconSize);
  $('#setKeySize').value = s.keySize;
  $('#setKeyPos').value = s.keyPosition;
  $('#setShowYears').checked = s.showYears !== false;
  $('#setFX').value = s.print.frontX;
  $('#setFY').value = s.print.frontY;
  $('#setBX').value = s.print.backX;
  $('#setBY').value = s.print.backY;
  $('#setTop').value = s.print.top;
  $('#setGap').value = s.print.gap;
  $('#settingsDialog').returnValue = '';
  $('#settingsDialog').showModal();
}

function saveSettings() {
  const p = S.project;
  const num = (id, d) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : d; };
  p.name = $('#setName').value.trim() || p.name;
  p.year = Math.round(num('#setYear', p.year));
  Object.assign(p.settings, {
    fade: num('#setFade', 50),
    dpi: num('#setDpi', 300),
    jpegQuality: num('#setQuality', 95),
    iconSize: num('#setIconSize', 0.15),
    keySize: num('#setKeySize', 6.5),
    keyPosition: $('#setKeyPos').value,
    showYears: $('#setShowYears').checked,
  });
  Object.assign(p.settings.print, {
    frontX: num('#setFX', 0), frontY: num('#setFY', 0), backX: num('#setBX', 0), backY: num('#setBY', 0),
    top: num('#setTop', 0.25), gap: num('#setGap', 0.166),
  });
  scheduleSave(0);
  refreshLayout();
  emit('project-meta');
}

// ---- new project --------------------------------------------------------------
function openNew() {
  const now = new Date();
  $('#newYear').value = now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();
  $('#newName').value = '';
  $('#newCopy').checked = !!S.project;
  $('#newDialog').returnValue = '';
  $('#newDialog').showModal();
}

async function createNew() {
  const year = parseInt($('#newYear').value, 10);
  const name = $('#newName').value.trim() || `${year} calendar`;
  try {
    await saveNow();
    const p = await api.createProject({ name, year, copyFrom: $('#newCopy').checked && S.project ? S.project.id : undefined });
    await switchProject(p.id);
    toast(`Created “${p.name}”`);
  } catch (e) { toast(e.message, { type: 'error' }); }
}

// ---- PDF ----------------------------------------------------------------------
async function makePdf() {
  const empty = SLOTS.filter((s) => isEmpty(s.id));
  if (empty.length && !confirm(`${empty.length} page${empty.length > 1 ? 's have' : ' has'} no photo (${empty.slice(0, 6).map((s) => s.short).join(', ')}${empty.length > 6 ? '…' : ''}). They will print blank. Continue?`)) return;
  const dlg = $('#pdfDialog');
  $('#pdfStage').textContent = 'Saving…';
  $('#pdfProgress').value = 0;
  $('#pdfProgress').hidden = false;
  $('#pdfDone').hidden = true;
  $('#pdfError').hidden = true;
  dlg.showModal();
  try {
    await saveNow();
    let job = await api.render(S.project.id);
    while (job.status === 'running') {
      $('#pdfStage').textContent = `${job.stage}… (${job.done}/${job.total})`;
      $('#pdfProgress').value = job.total ? job.done / job.total : 0;
      await new Promise((r) => setTimeout(r, 350));
      job = await api.job(job.id);
    }
    if (job.status === 'error') throw new Error(job.error);
    const url = `/api/projects/${S.project.id}/output/${encodeURIComponent(job.file)}`;
    $('#pdfStage').textContent = 'Done!';
    $('#pdfProgress').hidden = true;
    $('#pdfInfo').textContent = `${job.file} is ready (${job.seconds.toFixed(1)} s).`;
    $('#pdfOpen').href = `${url}?t=${Date.now()}`;
    $('#pdfDownload').href = `${url}?download=1&t=${Date.now()}`;
    $('#pdfDownload').setAttribute('download', job.file);
    $('#pdfDone').hidden = false;
  } catch (e) {
    $('#pdfError').textContent = `Failed: ${e.message}`;
    $('#pdfError').hidden = false;
    $('#pdfProgress').hidden = true;
  }
}

export function initDialogs() {
  document.querySelectorAll('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close('cancel')));
  $('#datesBtn').addEventListener('click', openDates);
  $('#datesText').addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(updateDatesPreview, 300); });
  $('#datesFile').addEventListener('change', (e) => { if (e.target.files[0]) readTextFile(e.target.files[0]); e.target.value = ''; });
  const ta = $('#datesText');
  ta.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); } });
  ta.addEventListener('drop', (e) => {
    const f = e.dataTransfer.files[0];
    if (f) { e.preventDefault(); e.stopPropagation(); readTextFile(f); }
  });
  $('#datesExport').addEventListener('click', () => {
    const blob = new Blob([$('#datesText').value], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'special-dates.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#datesDialog').addEventListener('close', () => {
    if ($('#datesDialog').returnValue !== 'save') return;
    S.project.specialDates = $('#datesText').value;
    scheduleSave(0);
    refreshLayout();
    toast('Special dates saved');
  });

  $('#settingsBtn').addEventListener('click', openSettings);
  $('#setFade').addEventListener('input', (e) => { $('#setFadeOut').textContent = `${e.target.value}%`; });
  $('#settingsDialog').addEventListener('close', () => { if ($('#settingsDialog').returnValue === 'save') saveSettings(); });
  $('#deleteProjectBtn').addEventListener('click', async () => {
    const p = S.project;
    if (!confirm(`Delete “${p.name}” with all its ${Object.keys(p.photos).length} uploaded photos? This cannot be undone.`)) return;
    await api.deleteProject(p.id);
    $('#settingsDialog').close();
    S.project = null;
    await switchProject(null);
  });

  $('#newProjectBtn').addEventListener('click', openNew);
  $('#newDialog').addEventListener('close', () => { if ($('#newDialog').returnValue === 'create') createNew(); });

  $('#pdfBtn').addEventListener('click', makePdf);
  $('#pdfClose').addEventListener('click', () => $('#pdfDialog').close());
}
