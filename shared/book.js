// Structure of the 36-page saddle-stitched pocket calendar.
// Shared by the server (PDF) and the browser (preview), so both agree on
// page names, reading-order spreads and the print imposition.

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// Page codes in reading order (page 1 = front cover). These match the file
// names used by the original scripts (01-Frnt.jpg, 04-JanL.jpg, ...).
const CODES = ['Frnt', 'InfL', 'InfR',
  ...MONTHS.flatMap((m) => [m + 'L', m + 'R']),
  'Bk1L', 'Bk1R', 'Bk2L', 'Bk2R', 'Bk3L', 'Bk3R', 'InbL', 'InbR', 'Back'];

export const PAGE_COUNT = CODES.length; // 36

const OTHER_LABELS = {
  Frnt: 'Front cover',
  InfL: 'Inside front cover',
  InfR: 'Opening page',
  Bk1L: 'Extra page 1', Bk1R: 'Extra page 2',
  Bk2L: 'Extra page 3', Bk2R: 'Extra page 4',
  Bk3L: 'Extra page 5', Bk3R: 'Extra page 6',
  InbL: 'Closing page',
  InbR: 'Inside back cover',
  Back: 'Back cover',
};

// Pages printed on the laminated cover sheet: never faded by default.
const UNFADED = new Set([1, 2, 35, 36]);

export const SLOTS = CODES.map((code, i) => {
  const n = i + 1;
  const id = String(n).padStart(2, '0') + '-' + code;
  const side = n % 2 === 0 ? 'L' : 'R'; // even pages are left-hand pages
  const mi = MONTHS.indexOf(code.slice(0, 3));
  const month = mi >= 0 ? mi : null;
  const label = month !== null
    ? `${MONTH_NAMES[month]} – ${side === 'L' ? 'left (Sun–Wed)' : 'right (Thu–Sat)'}`
    : OTHER_LABELS[code];
  const short = month !== null ? `${MONTHS[month]} ${side}` : OTHER_LABELS[code];
  return { id, n, code, side, month, label, short, faded: !UNFADED.has(n) };
});

export const SLOT_BY_ID = Object.fromEntries(SLOTS.map((s) => [s.id, s]));
export const SLOT_BY_N = Object.fromEntries(SLOTS.map((s) => [s.n, s]));
const id = (n) => SLOT_BY_N[n].id;

// Spreads as the reader sees them when the booklet is open.
export const SPREADS = [
  { id: 'cover', label: 'Outside cover', sub: 'Back cover · Front cover', left: id(36), right: id(1) },
  { id: 'inside-front', label: 'Inside front cover', sub: 'Inside cover · Opening page', left: id(2), right: id(3) },
  ...MONTHS.map((m, i) => ({ id: 'm' + i, label: MONTH_NAMES[i], sub: '', month: i, left: id(4 + 2 * i), right: id(5 + 2 * i) })),
  { id: 'extra1', label: 'Extra pages 1–2', sub: '', left: id(28), right: id(29) },
  { id: 'extra2', label: 'Extra pages 3–4', sub: '', left: id(30), right: id(31) },
  { id: 'extra3', label: 'Extra pages 5–6', sub: '', left: id(32), right: id(33) },
  { id: 'inside-back', label: 'Inside back cover', sub: 'Closing page · Inside cover', left: id(34), right: id(35) },
];

export const SPREAD_OF_SLOT = {};
SPREADS.forEach((sp, i) => {
  SPREAD_OF_SLOT[sp.left] = i;
  SPREAD_OF_SLOT[sp.right] = i;
});

// Saddle-stitch imposition, identical to the @pages table in buildcal.pl:
// innermost sheet first, three strips per letter page, front then back.
// Each strip is [leftPageSlotId, rightPageSlotId].
export function imposition(perPage = 3) {
  const n = PAGE_COUNT;
  const sheets = n / 4;
  const sideA = (s) => [id(2 + 2 * s), id(n - 1 - 2 * s)];
  const sideB = (s) => [id(n - 2 * s), id(1 + 2 * s)];
  const order = [];
  for (let s = sheets - 1; s >= 0; s--) order.push(s);
  const pages = [];
  for (let i = 0; i < order.length; i += perPage) {
    const group = order.slice(i, i + perPage);
    pages.push({ side: 'front', strips: group.map(sideA) });
    pages.push({ side: 'back', strips: group.map(sideB) });
  }
  return pages;
}

// Recognise the original naming scheme ("04-JanL.jpg", "04-JanL (2).png")
// so last year's photo folders can be dropped in and auto-assigned.
export function slotFromFilename(name) {
  const m = /^(\d{2})-([A-Za-z0-9]{4})\b/.exec(name || '');
  if (!m) return null;
  const s = SLOT_BY_N[parseInt(m[1], 10)];
  return s && s.code.toLowerCase() === m[2].toLowerCase() ? s.id : null;
}
