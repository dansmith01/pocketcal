// Calendar grid layout – a port of buildcal.pl.
//
// Produces, for every page, a list of drawing primitives in inches with the
// origin at the page's top-left corner (y grows downward). Each page is
// 4in x 3.4in: a left-hand page is the left half of a printed strip, a
// right-hand page the right half. The browser draws these as SVG and the PDF
// renderer draws the very same list, so the preview matches the print.

import { SLOTS, SLOT_BY_ID, MONTH_NAMES } from '../shared/book.js';
import { textWidth, inkBounds } from './fonts.js';
import { parseSpecialDates } from './specialdates.js';

export const PAGE_W = 4;
export const PAGE_H = 3.4;
export const BORDER = 0.125;
const PT = 1 / 72.27; // TeX point in inches
const RULE = 0.5 * PT; // \linethickness{.5pt}

// Strip coordinates from buildcal.pl (x from the strip's left edge, y up).
const TD = [0.125, 1.09375, 2.0625, 3.03125, 4, 4.96875, 5.9375, 6.90625, 7.875];
const TD_W = 0.96875;
const TR = [3.125, 2.525, 1.925, 1.325, 0.725, 0.125];
const DAY_X = 0.02;
const DAY_Y = -0.12;
const Y = (up) => PAGE_H - up; // y-up -> y-down
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const FONT_DAYNAME = { font: 'lmssbx10', size: 8 * PT };
const FONT_NUMBER = { font: 'lmss8', size: 8 * PT };
const FONT_TITLE = { font: 'lmti12', size: 24.88 * PT };

// grid[row][col] = [days]; weeks past the fifth fold into row 4 (e.g. "23/30").
export function monthGrid(year, m) {
  const grid = Array.from({ length: 5 }, () => Array.from({ length: 7 }, () => []));
  const days = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
  let row = 0;
  for (let d = 1; d <= days; d++) {
    const col = new Date(Date.UTC(year, m, d)).getUTCDay();
    grid[row][col].push(d);
    if (col === 6 && row < 4) row++;
  }
  return grid;
}

// Month title goes in the empty cells top-left, else bottom-right.
// buildcal.pl used fixed baselines (2.75in / 0.4in up). Here the title's actual
// ink is centred in its row instead, so names with descenders (January, July,
// May, September, February) sit a little higher than ones without (March,
// November), and bottom-row titles no longer ride high above the border.
function titlePlacement(grid, name) {
  let ul = 0;
  let br = 0;
  for (let c = 0; c <= 3; c++) if (!grid[0][c].length) ul++;
  for (let c = 4; c <= 6; c++) if (!grid[4][c].length) br++;
  if (br < 2 && ul < 2) return null;
  const ink = inkBounds(FONT_TITLE.font, name, FONT_TITLE.size);
  const centre = (top, bottom) => (Y(top) + Y(bottom)) / 2 + (ink.top + ink.bottom) / 2;
  if (ul >= br) return { side: 'L', x0: TD[0], x1: TD[ul], y: centre(TR[0], TR[1]) };
  return { side: 'R', x0: TD[7 - br], x1: TD[7], y: centre(TR[4], TR[5]) };
}

function findCell(grid, day) {
  for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) if (grid[r][c].includes(day)) return [r, c];
  return null;
}

// Greedy word wrap with real font metrics.
function wrap(words, font, size, firstWidth, width) {
  const lines = [];
  let cur = '';
  let w = firstWidth;
  for (const word of words) {
    const test = cur ? cur + ' ' + word : word;
    if (!cur || textWidth(font, test, size) <= w) cur = test;
    else { lines.push(cur); cur = word; w = width; }
  }
  if (cur) lines.push(cur);
  return lines;
}

function buildKey(events, s) {
  // Margin column of the right-hand page: x 6.90625..7.875 in strip coords.
  const pad = 0.045;
  const x0 = TD[7] + pad;
  const colW = TD[8] - TD[7] - 2 * pad;
  const top = BORDER + 0.06;
  const avail = PAGE_H - 2 * BORDER - 0.12;
  let size = (s.keySize || 6.5) * PT;
  let laid;
  for (;;) {
    laid = [];
    const icon = size * 1.3;
    const lineH = size * 1.28;
    let h = 0;
    for (const e of events) {
      const day = String(e.day);
      const textX = icon + 0.025;
      const dayW = textWidth('lmssbx10', day + ' ', size);
      const words = (e.text || '').split(/\s+/).filter(Boolean);
      const lines = words.length ? wrap(words, 'lmss8', size, colW - textX - dayW, colW - textX) : [];
      const n = Math.max(1, lines.length);
      laid.push({ e, day, dayW, lines, textX, icon, lineH, y: h });
      h += n * lineH + size * 0.45;
    }
    if (h <= avail || size <= 4.2 * PT) { laid.h = h; break; }
    size -= 0.25 * PT;
  }
  const items = [];
  const startY = s.keyPosition === 'bottom' ? PAGE_H - BORDER - 0.06 - laid.h : top;
  for (const L of laid) {
    const base = startY + L.y + size; // baseline of the first line
    items.push({ t: 'icon', code: L.e.code, x: x0, y: base - L.icon * 0.84, size: L.icon });
    items.push({ t: 'text', x: x0 + L.textX, y: base, text: L.day, font: 'lmssbx10', size });
    L.lines.forEach((line, i) => {
      items.push({
        t: 'text', x: x0 + L.textX + (i === 0 ? L.dayW : 0), y: base + i * L.lineH, text: line, font: 'lmss8', size,
      });
    });
  }
  return items;
}

export function buildLayout(project) {
  const year = project.year;
  const s = project.settings || {};
  const special = parseSpecialDates(project.specialDates || '', year, { showYears: s.showYears !== false });
  const byMonth = Array.from({ length: 12 }, () => []);
  special.entries.forEach((e) => byMonth[e.month].push(e));
  const iconSize = (s.iconSize || 0.15);

  const pages = {};
  for (const slot of SLOTS) {
    const isL = slot.side === 'L';
    const ox = isL ? 0 : 4; // strip x of this page's origin
    const items = [];
    const rect = (x, y, w, h) => items.push({ t: 'rect', x: x - ox, y, w, h });
    const hline = (x1, x2, yUp) => rect(x1, Y(yUp) - RULE / 2, x2 - x1, RULE);
    const vline = (x, y1Up, y2Up) => rect(x - RULE / 2, Y(y2Up), RULE, y2Up - y1Up);
    const text = (x, yDown, str, f, anchor = 'start') => items.push({ t: 'text', x: x - ox, y: yDown, text: str, font: f.font, size: f.size, anchor });

    // Thick black border (\linethickness{.125in})
    if (isL) rect(0, 0, BORDER, PAGE_H); else rect(8 - BORDER, 0, BORDER, PAGE_H);
    rect(ox, 0, PAGE_W, BORDER);
    rect(ox, PAGE_H - BORDER, PAGE_W, BORDER);

    if (slot.month !== null) {
      const g = monthGrid(year, slot.month);
      const has = (r, c) => g[r][c] && g[r][c].length > 0;
      const cols = isL ? [0, 1, 2, 3] : [4, 5, 6];
      // Horizontal lines
      for (let r = 0; r <= 4; r++) hline(isL ? TD[0] : TD[4], isL ? TD[4] : TD[7], TR[r]);
      // Vertical lines, shortened where the first/last row is empty
      const vcols = isL ? [1, 2, 3, 4] : [4, 5, 6];
      for (const c of vcols) {
        const start = has(0, c - 1) || has(0, c) ? TR[0] : TR[1];
        const end = has(4, c - 1) || has(4, c) ? TR[5] : TR[4];
        vline(TD[c], end, start);
      }
      if (!isL) vline(TD[7], 0, PAGE_H);
      // Day-of-week dividers
      for (const c of vcols) vline(TD[c], 3.125, 3.275);
      // Day names
      for (const c of cols) text(TD[c] + TD_W / 2, Y(3.17), DOW[c], FONT_DAYNAME, 'middle');
      // Day numbers
      for (let r = 0; r <= 4; r++) {
        for (const c of cols) {
          if (has(r, c)) text(TD[c] + DAY_X, Y(TR[r] + DAY_Y), g[r][c].join('/'), FONT_NUMBER);
        }
      }
      // Month title
      const tp = titlePlacement(g, MONTH_NAMES[slot.month]);
      if (tp && tp.side === slot.side) text((tp.x0 + tp.x1) / 2, tp.y, MONTH_NAMES[slot.month], FONT_TITLE, 'middle');

      // Special-date icons, top-right of each day's cell
      const events = byMonth[slot.month];
      const perCell = new Map();
      for (const e of events) {
        const cell = findCell(g, e.day);
        if (!cell || !cols.includes(cell[1])) continue;
        const key = cell.join(',');
        const k = perCell.get(key) || 0;
        perCell.set(key, k + 1);
        const [r, c] = cell;
        const inset = 0.025;
        const x = TD[c + 1] - inset - iconSize - k * (iconSize + 0.012);
        const y = Y(TR[r]) + inset;
        items.push({ t: 'icon', code: e.code, x: x - ox, y, size: iconSize });
      }
      // Key in the margin column of the right-hand page
      if (!isL && events.length) buildKey(events, s).forEach((it) => items.push({ ...it, x: it.x - ox }));
    }

    pages[slot.id] = {
      side: slot.side,
      photo: { x: isL ? BORDER : 0, y: BORDER, w: 3.875, h: 3.15 },
      items,
    };
  }
  return { pageW: PAGE_W, pageH: PAGE_H, pages, special: special.all };
}

export { SLOT_BY_ID };
