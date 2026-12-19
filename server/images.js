// Image handling: ingest uploads, make thumbnails/previews, and render the
// final cropped + faded page images for the PDF.

import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PHOTO_W, PHOTO_H } from '../shared/crop.js';

sharp.cache({ memory: 256, files: 0, items: 50 });

const HEIF_RE = /\.(heic|heif)$/i;

async function heicToJpeg(buf) {
  const { default: convert } = await import('heic-convert');
  return Buffer.from(await convert({ buffer: buf, format: 'JPEG', quality: 0.95 }));
}

// Normalise an uploaded file. Returns { buffer, ext, width, height, sha }
// where width/height are after EXIF orientation.
export async function ingest(buffer, originalName) {
  let buf = buffer;
  let meta;
  try {
    meta = await sharp(buf, { failOn: 'none' }).metadata();
    if (!meta.width) throw new Error('no size');
  } catch (err) {
    if (HEIF_RE.test(originalName) || /ftyp(heic|heix|mif1|msf1)/.test(buf.subarray(0, 32).toString('latin1'))) {
      buf = await heicToJpeg(buf);
      meta = await sharp(buf).metadata();
    } else {
      throw new Error(`Not a supported image (${err.message})`);
    }
  }
  if (meta.format === 'heif') {
    // sharp's prebuilt libvips reads AVIF but not HEVC-coded HEIC
    try { await sharp(buf).resize(8).toBuffer(); } catch {
      buf = await heicToJpeg(buf);
      meta = await sharp(buf).metadata();
    }
  }
  const ext = { jpeg: '.jpg', png: '.png', webp: '.webp', gif: '.gif', tiff: '.tif', avif: '.avif', heif: '.heic' }[meta.format] || '.img';
  const swap = (meta.orientation || 1) >= 5;
  const width = swap ? meta.height : meta.width;
  const height = swap ? meta.width : meta.height;
  const sha = crypto.createHash('sha1').update(buf).digest('hex');
  return { buffer: buf, ext, width, height, sha };
}

export async function makeDerivatives(src, thumbPath, previewPath) {
  const base = () => sharp(src, { failOn: 'none' }).autoOrient().flatten({ background: '#ffffff' });
  await base().resize(520, 520, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb').jpeg({ quality: 80 }).toFile(thumbPath);
  await base().resize(2200, 2200, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb').jpeg({ quality: 86 }).toFile(previewPath);
}

// Crop, resize (Lanczos) and fade one page image.
// fade f in 0..1: out = v*(1-f) + 255*f, done on the gamma-encoded sRGB values,
// exactly what "composite -blend 50 white.jpg" did for f = 0.5.
export async function renderPageImage({ src, rot, rect, W, H, dpi, fade, quality }) {
  const outW = Math.round(PHOTO_W * dpi);
  const outH = Math.round(PHOTO_H * dpi);
  let img = sharp(src, { failOn: 'none' }).autoOrient();
  if (rot) img = img.rotate(rot);
  // Integer crop window inside the (rotated) image.
  const left = Math.min(W - 1, Math.max(0, Math.round(rect.x)));
  const top = Math.min(H - 1, Math.max(0, Math.round(rect.y)));
  const width = Math.max(1, Math.min(W - left, Math.round(rect.w)));
  const height = Math.max(1, Math.min(H - top, Math.round(rect.h)));
  img = img.extract({ left, top, width, height })
    .resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb');
  if (fade > 0) img = img.linear(1 - fade, 255 * fade);
  return img.jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: false }).toBuffer();
}

export function renderKey(parts) {
  return crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 20);
}

const iconCache = new Map();
export async function iconPng(svgPath) {
  if (!iconCache.has(svgPath)) {
    const svg = await fs.readFile(svgPath);
    iconCache.set(svgPath, await sharp(svg, { density: 1200 }).resize(192, 192, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
  }
  return iconCache.get(svgPath);
}
