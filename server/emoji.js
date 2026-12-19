// Icons for special dates: keywords or any emoji, drawn with Twemoji artwork
// (graphics © Twitter/X and contributors, CC-BY 4.0, https://github.com/jdecked/twemoji).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));

function findTwemoji() {
  for (const spec of ['@twemoji/svg/1f382.svg', '@twemoji/svg/package.json']) {
    try { return path.dirname(require.resolve(spec)); } catch { /* try next */ }
  }
  for (const d of [path.resolve(HERE, '../node_modules/@twemoji/svg'), path.resolve(HERE, '../../node_modules/@twemoji/svg')]) {
    if (fs.existsSync(path.join(d, '1f382.svg'))) return d;
  }
  console.warn('WARNING: @twemoji/svg not found; special-date icons will be missing');
  return null;
}
const TWEMOJI_DIR = findTwemoji();

export const KEYWORDS = {
  birthday: '🎂', bday: '🎂', cake: '🎂',
  anniversary: '💍', anniv: '💍', ring: '💍',
  wedding: '💒',
  love: '❤️', heart: '❤️', valentine: '❤️',
  holiday: '⭐', star: '⭐',
  party: '🎉', celebration: '🎉',
  gift: '🎁', present: '🎁',
  christmas: '🎄', xmas: '🎄', tree: '🎄',
  halloween: '🎃', pumpkin: '🎃',
  easter: '🐣',
  thanksgiving: '🦃', turkey: '🦃',
  memorial: '🕯️', candle: '🕯️', remembrance: '🕯️', death: '🕯️',
  flag: '🇺🇸', usa: '🇺🇸', july4: '🎆', fireworks: '🎆',
  trip: '✈️', travel: '✈️', flight: '✈️', vacation: '🏖️', beach: '🏖️', camping: '🏕️',
  school: '🏫', graduation: '🎓', grad: '🎓',
  baby: '👶', pet: '🐾', dog: '🐕', cat: '🐈',
  doctor: '🩺', medical: '🩺', dentist: '🦷',
  sports: '⚽', soccer: '⚽', baseball: '⚾', music: '🎵', concert: '🎵',
  church: '⛪', home: '🏠', house: '🏠', work: '💼', car: '🚗',
  money: '💵', bill: '💵', taxes: '🧾',
  flower: '🌸', spring: '🌷', summer: '☀️', sun: '☀️', fall: '🍂', autumn: '🍂', winter: '❄️', snow: '❄️',
  moon: '🌙', clover: '☘️', stpatrick: '☘️',
};

const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

function toCodePoints(str) {
  const out = [];
  for (const ch of str) out.push(ch.codePointAt(0).toString(16));
  return out.join('-');
}

// Twemoji file names drop U+FE0F unless the sequence contains a ZWJ.
function twemojiName(emoji) {
  const s = emoji.includes('\u200d') ? emoji : emoji.replace(/\ufe0f/g, '');
  return toCodePoints(s);
}

function exists(name) {
  return !!TWEMOJI_DIR && fs.existsSync(path.join(TWEMOJI_DIR, name + '.svg'));
}

// Resolve an icon token (keyword, emoji or hex code point) to a Twemoji asset.
// Returns { emoji, code, known } where code is the asset name (no extension).
export function resolveIcon(token) {
  const t = (token || '').trim();
  let emoji = null;
  let known = true;
  if (!t) emoji = KEYWORDS.star;
  else if (PICTO.test(t)) emoji = t;
  else if (/^[0-9a-f]{4,5}(-[0-9a-f]{4,5})*$/i.test(t)) {
    const code = t.toLowerCase();
    if (exists(code)) return { emoji: String.fromCodePoint(...code.split('-').map((h) => parseInt(h, 16))), code, known: true };
    emoji = KEYWORDS.star; known = false;
  } else {
    const k = t.toLowerCase().replace(/[^a-z0-9]/g, '');
    emoji = KEYWORDS[k] || KEYWORDS[k.replace(/s$/, '')] || null;
    if (!emoji) { emoji = KEYWORDS.star; known = false; }
  }
  let code = twemojiName(emoji);
  if (!exists(code)) code = toCodePoints(emoji);
  if (!exists(code)) { code = '2b50'; known = false; }
  return { emoji, code, known };
}

export function isIconToken(token) {
  const t = (token || '').trim();
  if (!t) return false;
  if (PICTO.test(t)) return true;
  const k = t.toLowerCase().replace(/[^a-z0-9]/g, '');
  return !!(KEYWORDS[k] || KEYWORDS[k.replace(/s$/, '')]);
}

export function emojiFile(code) {
  if (!TWEMOJI_DIR || !/^[0-9a-f-]+$/.test(code)) return null;
  const p = path.join(TWEMOJI_DIR, code + '.svg');
  return fs.existsSync(p) ? p : null;
}
