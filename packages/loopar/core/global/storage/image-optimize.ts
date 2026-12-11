'use strict';

import path from 'pathe';

/** Longest side, in pixels, an uploaded photo is kept at. */
const MAX_DIMENSION = 2560;
/**
 * Formats re-encoded when needed, with Bun.Image (gif, svg, ico… are stored as
 * they come; so are avif and tiff, which Bun can't re-encode on Linux).
 */
const FORMAT = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp' } as const;
const OPTIONS = {
  jpeg: { quality: 82 },
  png: { compressionLevel: 9 },
  webp: { quality: 82 },
};

/** Personal metadata (EXIF — orientation and GPS live there — and XMP) in any of the three containers. */
const METADATA_MARKS = ['Exif\0', 'http://ns.adobe.com/xap/', 'eXIf', 'EXIF', 'XMP '].map((m) => Buffer.from(m, 'latin1'));
/** Animated PNG (acTL) and WebP (ANIM): re-encoding would keep only the first frame. */
const ANIMATION_MARKS = ['acTL', 'ANIM'].map((m) => Buffer.from(m, 'latin1'));

const carries = (buffer: Buffer, marks: Buffer[]) => marks.some((m) => buffer.includes(m));

/**
 * Photos as they come from a phone, before ANY storage driver (local disk,
 * Cloudinary…) gets them: turned upright (EXIF orientation), stripped of
 * their metadata (EXIF, GPS location, XMP — the color profile stays) and,
 * when larger than MAX_DIMENSION, scaled down and recompressed in their own
 * format. An image that needs none of that is returned byte for byte;
 * animated images and other formats too. Never throws: on failure the
 * original bytes go on.
 */
export async function optimizeImage(buffer, name = '') {
  const ext = path.extname(String(name)).slice(1).toLowerCase();
  const format = FORMAT[ext];
  if (!Buffer.isBuffer(buffer) || !format || carries(buffer, ANIMATION_MARKS)) return buffer;

  try {
    const meta = await new Bun.Image(buffer).metadata();
    const oversized = Math.max(meta.width || 0, meta.height || 0) > MAX_DIMENSION;
    const personal = carries(buffer, METADATA_MARKS);
    if (!oversized && !personal) return buffer;

    // Bun.Image applies the EXIF orientation and writes no EXIF/XMP back.
    let image = new Bun.Image(buffer);
    if (oversized) image = image.resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true });
    // Taken even when slightly larger: the metadata (location) must not be stored.
    return await image[format](OPTIONS[format]).buffer();
  } catch (err) {
    console.warn('[storage] image optimization skipped:', err?.message || err);
    return buffer;
  }
}
