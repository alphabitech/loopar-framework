'use strict';

import path from 'pathe';

/** Longest side, in pixels, an uploaded photo is kept at. */
const MAX_DIMENSION = 2560;
/** Formats re-encoded when needed (gif, svg, ico… are stored as they come). */
const OPTIMIZABLE = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif', 'tif', 'tiff']);
const FORMAT = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', avif: 'avif', tif: 'tiff', tiff: 'tiff' };
const OPTIONS = {
  jpeg: { quality: 82, mozjpeg: true },
  png: { compressionLevel: 9 },
  webp: { quality: 82 },
  avif: { quality: 55 },
  tiff: { quality: 85 },
};

let sharp = null;
let sharpTried = false;
async function getSharp() {
  if (sharp || sharpTried) return sharp;
  sharpTried = true;
  try {
    const mod = await import('sharp');
    sharp = mod.default || mod;
  } catch (err) {
    console.warn('[storage] sharp not available; images are stored as uploaded.', err?.message || err);
  }
  return sharp;
}

/**
 * Photos as they come from a phone, before ANY storage driver (local disk,
 * Cloudinary…) gets them: turned upright (EXIF orientation), stripped of
 * their metadata (EXIF, GPS location, XMP, IPTC — the color profile stays)
 * and, when larger than MAX_DIMENSION, scaled down and recompressed in their
 * own format. An image that needs none of that is returned byte for byte;
 * animated images and other formats too. Never throws: on failure the
 * original bytes go on.
 */
export async function optimizeImage(buffer, name = '') {
  const ext = path.extname(String(name)).slice(1).toLowerCase();
  if (!Buffer.isBuffer(buffer) || !OPTIMIZABLE.has(ext)) return buffer;
  const lib = await getSharp();
  if (!lib) return buffer;

  try {
    const meta = await lib(buffer, { failOn: 'none' }).metadata();
    if ((meta.pages || 1) > 1) return buffer;
    const oversized = Math.max(meta.width || 0, meta.height || 0) > MAX_DIMENSION;
    const turned = !!meta.orientation && meta.orientation !== 1;
    const personal = !!(meta.exif || meta.xmp || meta.iptc);
    if (!oversized && !turned && !personal) return buffer;

    let image = lib(buffer, { failOn: 'none' }).rotate();
    if (typeof image.keepIccProfile === 'function') image = image.keepIccProfile();
    if (oversized) image = image.resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true });

    const format = FORMAT[ext];
    // Taken even when slightly larger: the metadata (location) must not be stored.
    return await image.toFormat(format, OPTIONS[format]).toBuffer();
  } catch (err) {
    console.warn('[storage] image optimization skipped:', err?.message || err);
    return buffer;
  }
}
