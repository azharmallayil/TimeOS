import type { TypedSupabaseClient } from '@timeos/database';
import { ValidationError } from '@timeos/shared';
import type { Response } from 'express';
import {
  assertStorageAvailable,
  downloadObjectFromStorageBucket,
  removeObjectFromStorageBucket,
} from './storage-bucket.helper';

export type SupportedLogoMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

/** Maximum raw logo payload size accepted for organization branding (2 MiB). */
export const MAX_LOGO_IMAGE_BYTES = 2 * 1024 * 1024;

export const ORGANIZATION_LOGOS_BUCKET = 'organization-logos';

const EXTENSION_BY_MIME: Record<SupportedLogoMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * Inspects image magic header bytes so spoofed MIME types or script-bearing files (e.g. SVG/HTML)
 * are always rejected before reaching storage.
 */
export function detectImageMimeFromMagicBytes(buffer: Buffer): SupportedLogoMimeType | null {
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/** Decodes a base64 raster logo image, checks byte bounds, and enforces magic-byte consistency. */
export function parseAndValidateLogoBase64(
  rawBase64: string,
  declaredMimeType: SupportedLogoMimeType,
): { buffer: Buffer; mimeType: SupportedLogoMimeType } {
  const cleaned = rawBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/i, '').trim();
  const buffer = Buffer.from(cleaned, 'base64');

  if (buffer.byteLength < 12 || buffer.byteLength > MAX_LOGO_IMAGE_BYTES) {
    throw new ValidationError('Company logo image size must be between 12 bytes and 2 MiB');
  }

  const detected = detectImageMimeFromMagicBytes(buffer);
  if (!detected) {
    throw new ValidationError('Company logo must be a valid PNG, JPEG, or WebP image');
  }
  if (detected !== declaredMimeType) {
    throw new ValidationError(
      `Logo file bytes (${detected}) do not match declared MIME type (${declaredMimeType})`,
    );
  }

  return { buffer, mimeType: detected };
}

/**
 * Validates and uploads a client company logo to the public `organization-logos` Storage bucket,
 * removes any previous versioned logo object, and resolves its browser-loadable URL.
 */
export async function uploadLogoToStorageBucket(
  client: TypedSupabaseClient,
  params: {
    organizationId: string;
    organizationSlug: string;
    mimeType: SupportedLogoMimeType;
    contentBase64: string;
    previousBucket?: string | null;
    previousPath?: string | null;
  },
): Promise<{
  bucket: string;
  path: string;
  mimeType: SupportedLogoMimeType;
  publicUrl: string;
  updatedAtIso: string;
}> {
  const { buffer, mimeType } = parseAndValidateLogoBase64(params.contentBase64, params.mimeType);
  assertStorageAvailable(client);

  const nowMs = Date.now();
  const ext = EXTENSION_BY_MIME[mimeType];
  const path = `${params.organizationId}/logo-${nowMs}.${ext}`;
  const bucketClient = client.storage.from(ORGANIZATION_LOGOS_BUCKET);

  const { error: uploadErr } = await bucketClient.upload(path, buffer, {
    contentType: mimeType,
    cacheControl: '3600',
    upsert: true,
  });
  if (uploadErr) {
    throw new ValidationError(`Failed to store company logo: ${uploadErr.message}`);
  }

  if (params.previousPath && params.previousPath !== path) {
    await removeObjectFromStorageBucket(
      client,
      params.previousBucket ?? ORGANIZATION_LOGOS_BUCKET,
      params.previousPath,
    );
  }

  const publicUrlCandidate =
    typeof bucketClient.getPublicUrl === 'function'
      ? bucketClient.getPublicUrl(path)?.data?.publicUrl
      : undefined;

  const publicUrl =
    publicUrlCandidate && /^https?:\/\//i.test(publicUrlCandidate)
      ? publicUrlCandidate
      : `/api/v1/auth/branding/logo/${params.organizationSlug}?v=${nowMs}`;

  return {
    bucket: ORGANIZATION_LOGOS_BUCKET,
    path,
    mimeType,
    publicUrl,
    updatedAtIso: new Date(nowMs).toISOString(),
  };
}

/** Downloads an organization's stored logo image bytes from Supabase Storage. */
export async function downloadLogoFromStorageBucket(
  client: TypedSupabaseClient,
  params: {
    bucket: string;
    path: string;
    resourceId: string;
  },
): Promise<Buffer> {
  return downloadObjectFromStorageBucket(client, {
    bucket: params.bucket,
    path: params.path,
    resourceName: 'OrganizationLogo',
    resourceId: params.resourceId,
  });
}

/** Sets safe cross-origin image headers for company logos loaded from split web/API hosts. */
export function sendImageResponse(
  res: Response,
  file: { buffer: Buffer; mimeType: string },
): void {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(file.buffer);
}
