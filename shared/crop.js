// Non-destructive crop model, shared by the browser preview and the PDF renderer.
//
// A slot stores { photo, rot, crop: { cx, cy, zoom } } where
//   rot   – extra clockwise rotation (0/90/180/270) on top of EXIF orientation
//   zoom  – 1 = largest crop of the slot's aspect that fits in the photo
//   cx,cy – crop centre as a fraction of the (rotated) photo width/height
// With zoom 1 and centre 0.5/0.5 a 4:3 photo gets exactly the crop the old
// "convert -resize x757 -shave 39x0" produced.

import { SPREADS, SPREAD_OF_SLOT, SLOT_BY_ID } from './book.js';

export const PHOTO_W = 3.875; // inches, one page's photo area
export const PHOTO_H = 3.15;
export const PAGE_ASPECT = PHOTO_W / PHOTO_H;
export const SPREAD_ASPECT = (2 * PHOTO_W) / PHOTO_H;
export const MAX_ZOOM = 10;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function rotatedSize(w, h, rot = 0) {
  return ((rot || 0) / 90) % 2 ? [h, w] : [w, h];
}

// Crop rectangle in rotated-photo pixels.
export function cropRect(W, H, aspect, crop = {}) {
  const zoom = clamp(crop.zoom || 1, 1, MAX_ZOOM);
  const cw0 = Math.min(W, H * aspect);
  const w = cw0 / zoom;
  const h = cw0 / aspect / zoom;
  const cx = crop.cx ?? 0.5;
  const cy = crop.cy ?? 0.5;
  return {
    x: clamp(cx * W - w / 2, 0, W - w),
    y: clamp(cy * H - h / 2, 0, H - h),
    w,
    h,
  };
}

// Normalise crop params so the rectangle stays inside the photo.
export function clampCrop(W, H, aspect, crop = {}) {
  const r = cropRect(W, H, aspect, crop);
  return {
    zoom: clamp(crop.zoom || 1, 1, MAX_ZOOM),
    cx: (r.x + r.w / 2) / W,
    cy: (r.y + r.h / 2) / H,
  };
}

// The slot whose state controls a page: the spread's left page when it
// spans a single photo across both pages, otherwise the page itself.
export function controllingSlot(project, slotId) {
  const sp = SPREADS[SPREAD_OF_SLOT[slotId]];
  const left = project.slots?.[sp.left];
  if (left?.span && left.photo && project.photos?.[left.photo]) return sp.left;
  return slotId;
}

// Everything needed to draw/render the photo of one page, or null if empty.
// Returns { photo, rot, W, H, rect, span, half } with rect in rotated pixels.
export function resolveSlot(project, slotId) {
  const sp = SPREADS[SPREAD_OF_SLOT[slotId]];
  const left = project.slots?.[sp.left];
  if (left?.span && left.photo && project.photos?.[left.photo]) {
    const photo = project.photos[left.photo];
    const rot = left.rot || 0;
    const [W, H] = rotatedSize(photo.width, photo.height, rot);
    const r = cropRect(W, H, SPREAD_ASPECT, left.crop);
    const isLeft = slotId === sp.left;
    const rect = { x: isLeft ? r.x : r.x + r.w / 2, y: r.y, w: r.w / 2, h: r.h };
    return { photo, rot, W, H, rect, span: true, half: isLeft ? 'L' : 'R', full: r };
  }
  const st = project.slots?.[slotId];
  if (!st?.photo || !project.photos?.[st.photo]) return null;
  const photo = project.photos[st.photo];
  const rot = st.rot || 0;
  const [W, H] = rotatedSize(photo.width, photo.height, rot);
  return { photo, rot, W, H, rect: cropRect(W, H, PAGE_ASPECT, st.crop), span: false };
}

// Fade (0..1 blend with white) for a page. null/undefined = page default.
export function fadeFor(project, slotId) {
  const st = project.slots?.[slotId];
  if (st && typeof st.fade === 'number') return clamp(st.fade, 0, 100) / 100;
  if (!SLOT_BY_ID[slotId].faded) return 0;
  const f = project.settings?.fade;
  return clamp(typeof f === 'number' ? f : 50, 0, 100) / 100;
}

// Pixels of source photo per inch of print, for low-resolution warnings.
export function effectiveDpi(resolved) {
  return resolved ? resolved.rect.w / PHOTO_W : 0;
}
