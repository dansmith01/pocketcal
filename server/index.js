import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { Store } from './store.js';
import { ingest, makeDerivatives } from './images.js';
import { buildLayout } from './layout.js';
import { renderPdf } from './pdf.js';
import { FONT_BY_KEY, publicFontList } from './fonts.js';
import { emojiFile, resolveIcon, KEYWORDS } from './emoji.js';
import { slotFromFilename } from '../shared/book.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = parseInt(process.env.PORT || '8080', 10);

const store = new Store(DATA_DIR);
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024, files: 50 } });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---- static -------------------------------------------------------------
app.use('/shared', express.static(path.join(ROOT, 'shared'), { maxAge: 0 }));
app.use(express.static(path.join(ROOT, 'public'), { maxAge: 0 }));

// ---- fonts & icons ------------------------------------------------------
app.get('/api/fonts', (req, res) => res.json(publicFontList()));
app.get('/api/fonts/:key', (req, res) => {
  const f = FONT_BY_KEY[req.params.key];
  if (!f) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=86400');
  res.sendFile(f.path);
});
app.get('/api/emoji/:code.svg', (req, res) => {
  const f = emojiFile(req.params.code);
  if (!f) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=86400');
  res.type('image/svg+xml').sendFile(f);
});
app.get('/api/icons', (req, res) => {
  const seen = new Set();
  const list = [];
  for (const [k, e] of Object.entries(KEYWORDS)) {
    if (seen.has(e)) continue;
    seen.add(e);
    list.push({ keyword: k, ...resolveIcon(k) });
  }
  res.json(list);
});

// ---- projects -----------------------------------------------------------
app.get('/api/projects', wrap(async (req, res) => res.json(await store.list())));
app.post('/api/projects', wrap(async (req, res) => res.json(await store.create(req.body || {}))));
app.get('/api/projects/:id', wrap(async (req, res) => res.json(await store.get(req.params.id))));
app.put('/api/projects/:id', wrap(async (req, res) => res.json(await store.update(req.params.id, req.body || {}))));
app.delete('/api/projects/:id', wrap(async (req, res) => {
  await store.remove(req.params.id);
  res.json({ ok: true });
}));

app.get('/api/projects/:id/layout', wrap(async (req, res) => {
  const p = await store.get(req.params.id);
  res.json(buildLayout(p));
}));

// Layout for unsaved edits (special dates typed in the dialog, settings).
app.post('/api/projects/:id/layout', wrap(async (req, res) => {
  const p = await store.get(req.params.id);
  const q = { ...p, ...req.body, settings: { ...p.settings, ...(req.body?.settings || {}) } };
  res.json(buildLayout(q));
}));

// ---- photos -------------------------------------------------------------
// Multipart file names may arrive as UTF-8 bytes read as latin1.
function fixName(name) {
  if (/[^\u0000-\u00ff]/.test(name)) return name;
  const u = Buffer.from(name, 'latin1').toString('utf8');
  return u.includes('\ufffd') ? name : u;
}

async function addPhoto(id, buffer, name) {
  const info = await ingest(buffer, name);
  const { photo, duplicate } = await store.addPhoto(id, { ...info, name });
  const thumb = store.thumbPath(id, photo.id);
  if (!fs.existsSync(thumb)) await makeDerivatives(store.photoPath(id, photo), thumb, store.previewPath(id, photo.id));
  return { photo, duplicate, suggestedSlot: slotFromFilename(name) };
}

app.post('/api/projects/:id/photos', upload.array('files'), wrap(async (req, res) => {
  await store.get(req.params.id);
  const results = [];
  for (const f of req.files || []) {
    const name = fixName(f.originalname);
    try {
      results.push(await addPhoto(req.params.id, f.buffer, name));
    } catch (e) {
      results.push({ error: e.message, name });
    }
  }
  res.json(results);
}));

// Images dragged from another web page arrive as URLs.
app.post('/api/projects/:id/photos/url', wrap(async (req, res) => {
  await store.get(req.params.id);
  const url = String(req.body?.url || '');
  let buffer;
  let name = 'image';
  if (url.startsWith('data:image/')) {
    const m = /^data:image\/([a-z+]+);base64,(.*)$/s.exec(url);
    if (!m) return res.status(400).json({ error: 'bad data URL' });
    buffer = Buffer.from(m[2], 'base64');
    name = `pasted.${m[1].replace('jpeg', 'jpg')}`;
  } else if (/^https?:\/\//i.test(url)) {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (!r.ok) return res.status(400).json({ error: `download failed (${r.status})` });
    const len = +r.headers.get('content-length') || 0;
    if (len > 100 * 1024 * 1024) return res.status(400).json({ error: 'image too large' });
    buffer = Buffer.from(await r.arrayBuffer());
    name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'image') || 'image';
  } else {
    return res.status(400).json({ error: 'not an image URL' });
  }
  try {
    res.json(await addPhoto(req.params.id, buffer, name));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
}));

app.delete('/api/projects/:id/photos/:pid', wrap(async (req, res) => {
  res.json(await store.removePhoto(req.params.id, req.params.pid));
}));

async function sendPhotoFile(req, res, kind) {
  const p = await store.get(req.params.id);
  const ph = p.photos[req.params.pid];
  if (!ph) return res.sendStatus(404);
  let file = kind === 'original' ? store.photoPath(p.id, ph) : kind === 'thumb' ? store.thumbPath(p.id, ph.id) : store.previewPath(p.id, ph.id);
  if (kind !== 'original' && !fs.existsSync(file)) {
    await makeDerivatives(store.photoPath(p.id, ph), store.thumbPath(p.id, ph.id), store.previewPath(p.id, ph.id));
  }
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.sendFile(file);
}
app.get('/api/projects/:id/photos/:pid/thumb', wrap((req, res) => sendPhotoFile(req, res, 'thumb')));
app.get('/api/projects/:id/photos/:pid/preview', wrap((req, res) => sendPhotoFile(req, res, 'preview')));
app.get('/api/projects/:id/photos/:pid/original', wrap((req, res) => sendPhotoFile(req, res, 'original')));

// ---- PDF jobs -----------------------------------------------------------
const jobs = new Map();

app.post('/api/projects/:id/render', wrap(async (req, res) => {
  const p = await store.get(req.params.id);
  const snapshot = structuredClone(p);
  const jobId = crypto.randomBytes(6).toString('hex');
  const fileName = `calendar_${p.year}.pdf`;
  const job = { id: jobId, project: p.id, status: 'running', done: 0, total: 1, stage: 'Starting', file: fileName, started: Date.now() };
  jobs.set(jobId, job);
  res.json(job);
  const outFile = store.dir(p.id, 'output', fileName);
  await fsp.mkdir(path.dirname(outFile), { recursive: true });
  renderPdf(store, snapshot, outFile, (done, total, stage) => Object.assign(job, { done, total, stage }))
    .then(() => Object.assign(job, { status: 'done', seconds: (Date.now() - job.started) / 1000 }))
    .catch((e) => {
      console.error(e);
      Object.assign(job, { status: 'error', error: e.message });
    });
}));

app.get('/api/jobs/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.sendStatus(404);
  res.json(job);
});

app.get('/api/projects/:id/output/:file', wrap(async (req, res) => {
  const file = path.basename(req.params.file);
  const full = store.dir(req.params.id, 'output', file);
  if (!fs.existsSync(full)) return res.sendStatus(404);
  res.set('Cache-Control', 'no-store');
  if (req.query.download) res.attachment(file);
  res.type('application/pdf').sendFile(full);
}));

// ---- errors -------------------------------------------------------------
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || String(err) });
});

app.listen(PORT, () => {
  console.log(`PocketCal listening on http://localhost:${PORT}  (data: ${DATA_DIR})`);
});
