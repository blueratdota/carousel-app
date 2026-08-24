// Shared "read a picked file into a usable image source" step for every
// upload path (regular slot photos, bridge photos, replace-photo). Detects
// HEIC/HEIF by extension AND mime type (browsers often report an empty or
// generic mime for HEIC), converts it once to a full-resolution PNG (lossless
// — a HEIC->JPEG conversion followed by a JPEG export would compound two
// rounds of lossy compression) via heic2any, and returns a data URL — the
// same storage shape every other format already uses, so it flows through
// crop/export/persistence untouched.

export const ACCEPTED_IMAGE_TYPES =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';

export function isHeicFile(file) {
  return /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]$/i.test(file.type || '');
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(blob);
  });
}

// Returns { url, fileName, fileType }. Throws a user-facing Error message on
// HEIC decode failure — callers should catch and surface it, not crash.
export async function readImageFile(file) {
  if (!isHeicFile(file)) {
    return { url: await blobToDataURL(file), fileName: file.name, fileType: file.type };
  }
  let converted;
  try {
    const heic2any = (await import('heic2any')).default;
    converted = await heic2any({ blob: file, toType: 'image/png' });
  } catch {
    throw new Error('This HEIC photo could not be processed. Try exporting it as JPEG or PNG and uploading it again.');
  }
  // A multi-image HEIC container converts to an array — use the primary image.
  const blob = Array.isArray(converted) ? converted[0] : converted;
  return { url: await blobToDataURL(blob), fileName: file.name, fileType: 'image/png' };
}
