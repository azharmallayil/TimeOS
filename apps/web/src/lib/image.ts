import type { UploadOrganizationLogoInput } from '@timeos/validation';
import { readFileAsBase64Chunked } from './file-upload';

/** Max client-side raster company logo file size before base64 encoding (2 MiB). */
export const MAX_UI_LOGO_BYTES = 2 * 1024 * 1024;

type LogoMimeType = UploadOrganizationLogoInput['mimeType'];

/** Normalizes browser file MIME / extension strictly to supported PNG, JPEG, or WebP types. */
export function resolveSupportedLogoMimeType(file: File): LogoMimeType | null {
  const lowerType = (file.type || '').toLowerCase();
  if (lowerType === 'image/png') return 'image/png';
  if (lowerType === 'image/jpeg' || lowerType === 'image/jpg') return 'image/jpeg';
  if (lowerType === 'image/webp') return 'image/webp';

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return null;
}

/** Validates a selected image file and returns a typed upload payload for organization logos. */
export async function readLogoImageAsUploadPayload(
  file: File,
): Promise<UploadOrganizationLogoInput> {
  const mimeType = resolveSupportedLogoMimeType(file);
  if (!mimeType) {
    throw new Error(`"${file.name}" must be a PNG, JPG/JPEG, or WebP image.`);
  }
  if (file.size < 12 || file.size > MAX_UI_LOGO_BYTES) {
    throw new Error(`"${file.name}" must be smaller than 2 MiB.`);
  }

  return {
    fileName: file.name,
    mimeType,
    contentBase64: await readFileAsBase64Chunked(file),
  };
}
