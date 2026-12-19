// Project storage on disk (the /data volume):
//   projects/<id>/project.json      settings, page assignments, crops, dates
//   projects/<id>/photos/<pid>.<ext> original uploads, untouched
//   projects/<id>/cache/             thumbnails, previews, rendered pages
//   projects/<id>/output/            generated PDFs

import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SLOTS } from '../shared/book.js';

export const DEFAULT_SETTINGS = {
  fade: 50, // % blend with white for writable pages
  dpi: 300,
  jpegQuality: 95,
  iconSize: 0.15, // inches
  keySize: 6.5, // points
  keyPosition: 'top',
  showYears: true,
  print: { top: 0.25, gap: 0.166, frontX: 0, frontY: 0, backX: 0, backY: 0 },
};

const EXAMPLE_DATES = `# Special dates: one per line  ->  date, icon, label
# Dates: 03-14, 3/14, Mar 14, 1966-03-14 (a past year shows the count, e.g. "(60)"),
#        2nd Sun May, last Mon May, 4th Thu Nov, Easter
# Icons: birthday, anniversary, wedding, holiday, party, gift, memorial, trip,
#        school, graduation, baby, pet, doctor, heart, star ... or paste any emoji.
#
# 1966-03-14, birthday, Mom
# 1990-06-21, anniversary, Mom & Dad
# 2nd Sun May, 💐, Mother's Day
# 12-25, christmas, Christmas
`;

function newId(bytes = 5) {
  return crypto.randomBytes(bytes).toString('hex');
}

export class Store {
  constructor(dataDir) {
    this.root = path.join(dataDir, 'projects');
    fss.mkdirSync(this.root, { recursive: true });
    this.cache = new Map();
    this.locks = new Map();
  }

  dir(id, ...rest) {
    if (!/^[a-z0-9-]+$/i.test(id)) throw Object.assign(new Error('bad project id'), { status: 400 });
    return path.join(this.root, id, ...rest);
  }

  async withLock(id, fn) {
    const prev = this.locks.get(id) || Promise.resolve();
    let release;
    const p = new Promise((r) => { release = r; });
    this.locks.set(id, prev.then(() => p));
    await prev;
    try { return await fn(); } finally { release(); }
  }

  async list() {
    const ids = (await fs.readdir(this.root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    const out = [];
    for (const id of ids) {
      try {
        const p = await this.get(id);
        const assigned = SLOTS.filter((s) => p.slots[s.id]?.photo).length;
        out.push({ id, name: p.name, year: p.year, photos: Object.keys(p.photos).length, assigned, updated: p.updated });
      } catch { /* skip broken */ }
    }
    return out.sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  }

  async get(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const file = this.dir(id, 'project.json');
    let p;
    try { p = JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) {
      throw Object.assign(new Error('project not found'), { status: 404, cause: e });
    }
    p.settings = { ...DEFAULT_SETTINGS, ...p.settings, print: { ...DEFAULT_SETTINGS.print, ...(p.settings?.print || {}) } };
    p.slots ||= {};
    p.photos ||= {};
    this.cache.set(id, p);
    return p;
  }

  async write(p) {
    p.updated = new Date().toISOString();
    const file = this.dir(p.id, 'project.json');
    const tmp = file + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(p, null, 1));
    await fs.rename(tmp, file);
    this.cache.set(p.id, p);
  }

  async create({ name, year, copyFrom }) {
    year = parseInt(year, 10) || new Date().getFullYear() + 1;
    let base = String(name || year).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'calendar';
    let id = base;
    for (let i = 2; fss.existsSync(this.dir(id)); i++) id = `${base}-${i}`;
    const p = {
      id, name: name || `${year} calendar`, year,
      settings: structuredClone(DEFAULT_SETTINGS),
      slots: {}, photos: {}, specialDates: EXAMPLE_DATES,
      created: new Date().toISOString(),
    };
    if (copyFrom) {
      try {
        const src = await this.get(copyFrom);
        p.settings = structuredClone(src.settings);
        p.specialDates = src.specialDates;
        // Keep text overlays (e.g. the cover title) but not photos.
        for (const [sid, st] of Object.entries(src.slots)) if (st?.text) p.slots[sid] = { text: structuredClone(st.text) };
      } catch { /* ignore */ }
    }
    for (const sub of ['photos', 'cache', 'output']) await fs.mkdir(this.dir(id, sub), { recursive: true });
    await this.write(p);
    return p;
  }

  // Client-editable fields only; photos are managed by add/removePhoto.
  async update(id, patch) {
    return this.withLock(id, async () => {
      const p = await this.get(id);
      if (typeof patch.name === 'string') p.name = patch.name.slice(0, 200);
      if (patch.year) p.year = Math.min(2200, Math.max(1900, parseInt(patch.year, 10) || p.year));
      if (typeof patch.specialDates === 'string') p.specialDates = patch.specialDates;
      if (patch.settings && typeof patch.settings === 'object') {
        p.settings = { ...p.settings, ...patch.settings, print: { ...p.settings.print, ...(patch.settings.print || {}) } };
      }
      if (patch.slots && typeof patch.slots === 'object') {
        const slots = {};
        for (const s of SLOTS) {
          const st = patch.slots[s.id];
          if (st && typeof st === 'object') {
            if (st.photo && !p.photos[st.photo]) delete st.photo;
            slots[s.id] = st;
          }
        }
        p.slots = slots;
      }
      await this.write(p);
      return p;
    });
  }

  async remove(id) {
    this.cache.delete(id);
    await fs.rm(this.dir(id), { recursive: true, force: true });
  }

  async addPhoto(id, info) {
    return this.withLock(id, async () => {
      const p = await this.get(id);
      const dupe = Object.values(p.photos).find((ph) => ph.sha === info.sha);
      if (dupe) return { photo: dupe, duplicate: true };
      const pid = newId();
      const file = pid + info.ext;
      await fs.writeFile(this.dir(id, 'photos', file), info.buffer);
      const photo = {
        id: pid, file, name: info.name, width: info.width, height: info.height,
        sha: info.sha, size: info.buffer.length, added: new Date().toISOString(),
      };
      p.photos[pid] = photo;
      await this.write(p);
      return { photo, duplicate: false };
    });
  }

  async removePhoto(id, pid) {
    return this.withLock(id, async () => {
      const p = await this.get(id);
      const ph = p.photos[pid];
      if (!ph) return p;
      delete p.photos[pid];
      for (const st of Object.values(p.slots)) if (st?.photo === pid) { delete st.photo; delete st.crop; delete st.rot; delete st.span; }
      await this.write(p);
      await fs.rm(this.dir(id, 'photos', ph.file), { force: true });
      for (const suf of ['thumb', 'preview']) await fs.rm(this.dir(id, 'cache', `${pid}-${suf}.jpg`), { force: true });
      return p;
    });
  }

  photoPath(id, photo) { return this.dir(id, 'photos', photo.file); }
  thumbPath(id, pid) { return this.dir(id, 'cache', `${pid}-thumb.jpg`); }
  previewPath(id, pid) { return this.dir(id, 'cache', `${pid}-preview.jpg`); }
}
