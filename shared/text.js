// Text overlays: font family + real bold/italic faces, and opacity.
// Shared by the PDF renderer and the browser preview so both pick the same face.

export const DEFAULT_TEXT = {
  text: '{year}', font: 'bookman', bold: true, italic: false, size: 54, opacity: 100,
  color: '#a7c4a0', outline: '#2b3a2a', outlineWidth: 1.5, shadow: true, x: 0.5, y: 0.9,
};

// Overlays saved before families existed stored a single face key.
const LEGACY = {
  bookman: ['bookman', true, false], bookmani: ['bookman', true, true],
  gothic: ['gothic', true, false], schoolbook: ['schoolbook', true, false], palatino: ['palladio', true, false],
  comfortaa: ['comfortaa', true, false], dejavusans: ['dejavusans', true, false], dejavuserif: ['dejavuserif', true, false],
  lmrb: ['lmroman', true, false], lmrbi: ['lmroman', true, true], lmssbx10: ['lmsans', true, false],
  lmti12: ['lmroman', false, true], chancery: ['chancery', false, false], lobster: ['lobster', false, false],
};

// { family, bold, italic } as the user chose them.
export function textStyle(t = {}) {
  if (t.bold === undefined && t.italic === undefined && LEGACY[t.font]) {
    const [family, bold, italic] = LEGACY[t.font];
    return { family, bold, italic };
  }
  return { family: t.font || 'bookman', bold: !!t.bold, italic: !!t.italic };
}

const styleName = (bold, italic) => (bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'regular');

// Which styles a family can show, given the other toggle's state.
export function styleAvailability(family, { bold, italic }) {
  const s = family?.styles || {};
  return { bold: !!s[styleName(true, italic)], italic: !!s[styleName(bold, true)] };
}

// The face key to draw with. Falls back to the nearest real face if the
// stored combination doesn't exist in this family (never synthesises one).
export function overlayFace(families, t) {
  const list = Array.isArray(families) ? families : Object.values(families || {});
  const st = textStyle(t);
  const fam = list.find((f) => f.key === st.family) || list.find((f) => f.key === 'bookman') || list[0];
  if (!fam) return { face: null, ...st };
  const s = fam.styles;
  const order = st.bold && st.italic ? ['bolditalic', 'bold', 'italic', 'regular']
    : st.bold ? ['bold', 'regular'] : st.italic ? ['italic', 'regular'] : ['regular'];
  const name = order.find((n) => s[n]);
  return { face: s[name], family: fam.key, bold: /bold/.test(name), italic: /italic/.test(name) };
}

export function overlayOpacity(t = {}) {
  const v = Number(t.opacity ?? 100);
  return Math.min(100, Math.max(5, Number.isFinite(v) ? v : 100)) / 100;
}
