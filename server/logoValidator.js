export const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB max raw image size
export const LOGO_CHUNK_CHARS = 700_000; // Keeps each Firestore doc well under the 1 MiB hard limit

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

/**
 * Splits a base64 string into fixed-size chunks safely below Firestore's 1 MiB document limit.
 */
export function splitBase64Chunks(base64Str, chunkSize = LOGO_CHUNK_CHARS) {
  if (!base64Str) return [];
  const chunks = [];
  for (let i = 0; i < base64Str.length; i += chunkSize) {
    chunks.push(base64Str.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Inspects leading magic bytes of a binary buffer to detect real image format.
 * Explicitly excludes SVG (XML/script risk) and any non-image payload.
 */
export function detectImageMimeFromBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Validates raw uploaded image bytes on the server.
 * Returns { ok: true, mimeType, sizeBytes, base64, dataUrl, chunks } or { ok: false, status, error }.
 */
export function validateStoreLogoBuffer(buf, declaredContentType = '') {
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    return { ok: false, status: 400, error: 'Image file is empty.' };
  }

  if (buf.length > MAX_LOGO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Image exceeds maximum size of 1 MB.',
    };
  }

  const normalizedDeclared = String(declaredContentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (normalizedDeclared === 'image/svg+xml') {
    return {
      ok: false,
      status: 415,
      error: 'SVG images are not supported for security reasons. Use PNG, JPEG, WebP, or GIF.',
    };
  }

  const detectedMime = detectImageMimeFromBytes(buf);
  if (!detectedMime || !ALLOWED_IMAGE_MIME_TYPES.has(detectedMime)) {
    return {
      ok: false,
      status: 415,
      error: 'Unsupported file format. Only PNG, JPEG, WebP, and GIF images are allowed.',
    };
  }

  if (
    normalizedDeclared &&
    normalizedDeclared !== 'application/octet-stream' &&
    normalizedDeclared !== detectedMime &&
    !(normalizedDeclared === 'image/jpg' && detectedMime === 'image/jpeg')
  ) {
    return {
      ok: false,
      status: 415,
      error: 'File content does not match the declared image type.',
    };
  }

  const base64 = buf.toString('base64');
  const dataUrl = `data:${detectedMime};base64,${base64}`;
  const chunks = splitBase64Chunks(base64);
  return {
    ok: true,
    mimeType: detectedMime,
    sizeBytes: buf.length,
    base64,
    dataUrl,
    chunks,
  };
}
