import type { PdfFilePayloadInput } from '@timeos/validation';
import { readFileAsBase64Chunked } from './file-upload';

/** Max client-side PDF attachment size per file before base64 encoding. */
export const MAX_UI_PDF_BYTES = 5 * 1024 * 1024;

/**
 * Validates a selected `.pdf` File and encodes its bytes to base64 cleanly.
 */
export async function readPdfFileAsUploadPayload(file: File): Promise<PdfFilePayloadInput> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error(`"${file.name}" must be a PDF document (.pdf).`);
  }
  if (file.size > MAX_UI_PDF_BYTES) {
    throw new Error(`"${file.name}" exceeds the 5 MiB upload limit per PDF document.`);
  }

  return {
    fileName: file.name,
    mimeType: 'application/pdf',
    contentBase64: await readFileAsBase64Chunked(file),
  };
}

/** Triggers an immediate browser file download for a fetched PDF Blob. */
export function triggerPdfBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Formats byte count neatly in kilobytes for UI badges. */
export function formatPdfSizeKb(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
