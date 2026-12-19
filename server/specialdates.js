// Parser for the special-dates list (birthdays, anniversaries, holidays, ...).
//
// One entry per line:   date , icon , label
//   date  : 03-14 | 3/14 | Mar 14 | 14 March | 1966-03-14 | 3/14/1966 | March 14 1966
//           2nd Sun May | last Mon of May | 4th Thu Nov | Easter
//   icon  : a keyword (birthday, anniversary, holiday, ...) or any emoji
//   label : free text shown in the month's key
// Separators: comma, tab, semicolon or "|". Lines starting with # are comments.
// A year earlier than the calendar year means "since": the entry repeats every
// year and the key shows the count, e.g. "Mom (60)". A year equal to the
// calendar year is a one-off; later years are ignored.

import { resolveIcon, isIconToken } from './emoji.js';

const MONTH_RE = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DOW_RE = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const ORD = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, last: -1 };

function monthIndex(word) {
  const w = word.toLowerCase().replace(/\.$/, '');
  if (w.length < 3) return -1;
  const i = MONTH_RE.indexOf(w.slice(0, 3));
  if (i < 0) return -1;
  // reject things like "marsh" while accepting "sept", "march", "mar."
  const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'][i];
  return full.startsWith(w) || w === 'sept' ? i : -1;
}

const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

function easter(y) {
  // Anonymous Gregorian algorithm
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

// Returns { month, day, year|null } (month 0-based) for the given calendar year,
// or { error }.
export function parseDate(text, calYear) {
  const s = text.trim().replace(/\s+/g, ' ');
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return fixed(+m[2] - 1, +m[3], +m[1]);
  if ((m = /^(\d{1,2})[-/.](\d{1,2})$/.exec(s))) return fixed(+m[1] - 1, +m[2], null);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s))) {
    let y = +m[3];
    if (m[3].length === 2) y += y > (calYear % 100) ? 1900 : 2000;
    return fixed(+m[1] - 1, +m[2], y);
  }
  if ((m = /^([A-Za-z]+\.?) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(s))) {
    const mi = monthIndex(m[1]);
    if (mi >= 0) return fixed(mi, +m[2], m[3] ? +m[3] : null);
  }
  if ((m = /^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]+\.?)(?:,? (\d{4}))?$/.exec(s))) {
    const mi = monthIndex(m[2]);
    if (mi >= 0) return fixed(mi, +m[1], m[3] ? +m[3] : null);
  }
  if ((m = /^(first|second|third|fourth|fifth|last|[1-5](?:st|nd|rd|th)) ([A-Za-z]+\.?) (?:of |in )?([A-Za-z]+\.?)$/i.exec(s))) {
    const n = ORD[m[1].toLowerCase()];
    const dow = DOW_RE.indexOf(m[2].slice(0, 3).toLowerCase());
    const mi = monthIndex(m[3]);
    if (n && dow >= 0 && mi >= 0) {
      let day;
      if (n > 0) {
        const first = new Date(Date.UTC(calYear, mi, 1)).getUTCDay();
        day = 1 + ((dow - first + 7) % 7) + 7 * (n - 1);
        if (day > daysIn(calYear, mi)) return { error: `there is no ${m[1]} ${m[2]} in ${m[3]} ${calYear}` };
      } else {
        const last = daysIn(calYear, mi);
        const lastDow = new Date(Date.UTC(calYear, mi, last)).getUTCDay();
        day = last - ((lastDow - dow + 7) % 7);
      }
      return { month: mi, day, year: null, rule: true };
    }
  }
  if ((m = /^easter(?: ?([+-]) ?(\d{1,2}))?$/i.exec(s))) {
    const e = easter(calYear);
    const d = new Date(Date.UTC(calYear, e.month, e.day + (m[1] ? (m[1] === '-' ? -1 : 1) * +m[2] : 0)));
    return { month: d.getUTCMonth(), day: d.getUTCDate(), year: null, rule: true };
  }
  return { error: `can't read the date "${text.trim()}"` };

  function fixed(month, day, year) {
    if (!(month >= 0 && month < 12)) return { error: `bad month in "${text.trim()}"` };
    const max = month === 1 ? 29 : daysIn(2001, month);
    if (!(day >= 1 && day <= max)) return { error: `bad day in "${text.trim()}"` };
    let note = null;
    if (month === 1 && day === 29 && daysIn(calYear, 1) === 28) { day = 28; note = 'shown on Feb 28 (not a leap year)'; }
    return { month, day, year, note };
  }
}

function splitLine(line) {
  const sep = ['\t', '|', ';', ','].find((c) => line.includes(c));
  if (!sep) {
    // No separator: try "<date> <label>" by peeling a date off the front.
    return [line];
  }
  return line.split(sep).map((p) => p.trim());
}

export function parseSpecialDates(text, calYear, opts = {}) {
  const lines = (text || '').split(/\r?\n/);
  const all = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) return;
    let parts = splitLine(line);
    // "March 14, 1966, birthday, Mom" – re-attach a year split off by the comma.
    if (parts.length > 1 && /^\d{4}$/.test(parts[1])) parts = [parts[0] + ' ' + parts[1], ...parts.slice(2)];
    let dateText = parts[0];
    let iconText = '';
    let label = '';
    if (parts.length === 1) {
      // Allow "03-14 Mom's birthday" (date first, then text)
      const words = line.split(' ');
      for (let n = Math.min(4, words.length - 1); n >= 1; n--) {
        const d = parseDate(words.slice(0, n).join(' '), calYear);
        if (!d.error) {
          dateText = words.slice(0, n).join(' ');
          const rest = words.slice(n);
          if (rest.length > 1 && isIconToken(rest[0])) iconText = rest.shift();
          label = rest.join(' ');
          break;
        }
      }
    } else if (parts.length === 2) {
      if (isIconToken(parts[1])) iconText = parts[1];
      else label = parts[1];
    } else {
      iconText = parts[1];
      label = parts.slice(2).join(', ');
    }
    const d = parseDate(dateText, calYear);
    const entry = { line: i + 1, source: line, label };
    if (d.error) { all.push({ ...entry, error: d.error }); return; }
    const icon = resolveIcon(iconText);
    Object.assign(entry, { month: d.month, day: d.day, icon: icon.emoji, code: icon.code });
    const warnings = [];
    if (iconText && !icon.known) warnings.push(`unknown icon "${iconText}", using ⭐`);
    if (d.note) warnings.push(d.note);
    if (d.year && d.year > calYear) {
      entry.skip = `only in ${d.year}`;
    } else if (d.year && d.year < calYear) {
      entry.years = calYear - d.year;
    }
    if (warnings.length) entry.warning = warnings.join('; ');
    all.push(entry);
  });
  const entries = all.filter((e) => !e.error && !e.skip)
    .sort((a, b) => a.month - b.month || a.day - b.day || a.line - b.line);
  const showYears = opts.showYears !== false;
  entries.forEach((e) => {
    e.text = e.label + (showYears && e.years ? ` (${e.years})` : '');
  });
  return { entries, all };
}
