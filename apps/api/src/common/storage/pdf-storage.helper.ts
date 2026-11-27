import type { TypedSupabaseClient } from '@timeos/database';
import { NotFoundError, ValidationError } from '@timeos/shared';
import type { Response } from 'express';

/** Maximum raw PDF payload size accepted by private compliance/document buckets (10 MiB). */
export const MAX_STORED_PDF_BYTES = 10 * 1024 * 1024;

/**
 * Decodes a base64 PDF payload (with or without data-URI prefix), verifies size bounds,
 * and asserts the mandatory `%PDF-` magic header bytes before storing.
 */
export function parseAndValidatePdfBase64(rawBase64: string): Buffer {
  const cleaned = rawBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.byteLength < 8 || buffer.byteLength > MAX_STORED_PDF_BYTES) {
    throw new ValidationError('Uploaded PDF size must be between 8 bytes and 10 MiB');
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new ValidationError('Uploaded file must be a valid PDF (%PDF- signature missing)');
  }
  return buffer;
}

/**
 * Sanitizes an incoming filename into a safe ASCII storage leaf name ending in `.pdf`.
 */
export function sanitizePdfFileName(fileName: string): string {
  const sanitized = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return sanitized.toLowerCase().endsWith('.pdf') ? sanitized : `${sanitized}.pdf`;
}

/**
 * Validates and uploads a PDF buffer into a private Supabase Storage bucket, returning
 * storage coordinates and byte size. Removes any superseded path on replacement.
 */
export async function uploadPdfToStorageBucket(
  client: TypedSupabaseClient,
  params: {
    bucket: string;
    pathPrefix: string;
    fileName: string;
    contentBase64: string;
    previousBucket?: string | null;
    previousPath?: string | null;
  },
): Promise<{
  bucket: string;
  path: string;
  safeFileName: string;
  sizeBytes: number;
}> {
  const buffer = parseAndValidatePdfBase64(params.contentBase64);
  if (!client.storage || typeof client.storage.from !== 'function') {
    throw new ValidationError('Supabase Storage client is unavailable in this environment');
  }

  const safeFileName = sanitizePdfFileName(params.fileName);
  const path = `${params.pathPrefix}/${Date.now()}-${safeFileName}`;

  const { error: uploadErr } = await client.storage.from(params.bucket).upload(path, buffer, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (uploadErr) {
    throw new ValidationError(`Failed to store PDF document: ${uploadErr.message}`);
  }

  if (params.previousPath && params.previousPath !== path) {
    await removePdfFromStorageBucket(client, params.previousBucket ?? params.bucket, params.previousPath);
  }

  return {
    bucket: params.bucket,
    path,
    safeFileName,
    sizeBytes: buffer.byteLength,
  };
}

/**
 * Downloads a stored PDF object from a private Supabase Storage bucket as a Node Buffer.
 */
export async function downloadPdfFromStorageBucket(
  client: TypedSupabaseClient,
  params: {
    bucket: string;
    path: string;
    resourceName: string;
    resourceId: string;
  },
): Promise<Buffer> {
  if (!client.storage || typeof client.storage.from !== 'function') {
    throw new ValidationError('Supabase Storage client is unavailable in this environment');
  }

  const { data: fileBlob, error: downloadErr } = await client.storage
    .from(params.bucket)
    .download(params.path);
  if (downloadErr || !fileBlob) {
    throw new NotFoundError(params.resourceName, params.resourceId);
  }

  if (Buffer.isBuffer(fileBlob)) {
    return fileBlob;
  }
  if (fileBlob instanceof Uint8Array) {
    return Buffer.from(fileBlob);
  }
  return Buffer.from(await (fileBlob as Blob).arrayBuffer());
}

/**
 * Best-effort cleanup helper when replacing or deleting a stored PDF object.
 */
export async function removePdfFromStorageBucket(
  client: TypedSupabaseClient,
  bucket: string,
  path: string | null | undefined,
): Promise<void> {
  if (!path || !client.storage || typeof client.storage.from !== 'function') {
    return;
  }
  try {
    await client.storage.from(bucket).remove([path]);
  } catch {
    // Best-effort cleanup only
  }
}

/**
 * Sets secure PDF HTTP headers and writes buffer bytes to Express response.
 */
export function sendPdfResponse(
  res: Response,
  file: { buffer: Buffer; fileName: string; mimeType?: string },
  downloadFlag?: string,
): void {
  const disposition = downloadFlag === '1' || downloadFlag === 'true' ? 'attachment' : 'inline';
  const safeName = file.fileName.replace(/["\\r\\n]/g, '_');
  res.setHeader('Content-Type', file.mimeType ?? 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.buffer);
}
