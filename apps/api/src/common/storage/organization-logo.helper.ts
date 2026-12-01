import type { TypedSupabaseClient } from '@timeos/database';
import {
  NotFoundError,
  ValidationError,
  type OrganizationLogoUpdateResultDto,
} from '@timeos/shared';
import type { UploadOrganizationLogoInput } from '@timeos/validation';
import { uploadLogoToStorageBucket } from './image-storage.helper';
import { removeObjectFromStorageBucket } from './storage-bucket.helper';

/**
 * Shared transactional-like helper used by both Platform Owner onboarding/management and
 * Company Admin settings to upload or replace a client organization's company logo.
 */
export async function upsertOrganizationLogo(
  client: TypedSupabaseClient,
  organizationId: string,
  input: UploadOrganizationLogoInput,
): Promise<OrganizationLogoUpdateResultDto> {
  const { data: org, error: lookupErr } = await client
    .from('organizations')
    .select('id, name, slug, logo_bucket, logo_path')
    .eq('id', organizationId)
    .maybeSingle();

  if (lookupErr) throw new ValidationError(lookupErr.message);
  if (!org) throw new NotFoundError('Organization', organizationId);

  const uploaded = await uploadLogoToStorageBucket(client, {
    organizationId: org.id,
    organizationSlug: org.slug,
    mimeType: input.mimeType,
    contentBase64: input.contentBase64,
    previousBucket: org.logo_bucket,
    previousPath: org.logo_path,
  });

  const { data: updated, error: updateErr } = await client
    .from('organizations')
    .update({
      logo_bucket: uploaded.bucket,
      logo_path: uploaded.path,
      logo_mime_type: uploaded.mimeType,
      logo_url: uploaded.publicUrl,
      logo_updated_at: uploaded.updatedAtIso,
    })
    .eq('id', organizationId)
    .select('id, name, slug, logo_url, logo_mime_type, logo_updated_at')
    .maybeSingle();

  if (updateErr || !updated) {
    await removeObjectFromStorageBucket(client, uploaded.bucket, uploaded.path);
    throw new ValidationError(updateErr?.message ?? 'Failed to save organization logo metadata');
  }

  return {
    organizationId: updated.id,
    name: updated.name,
    slug: updated.slug,
    logoUrl: updated.logo_url ?? uploaded.publicUrl,
    logoMimeType: uploaded.mimeType,
    logoUpdatedAt: new Date(updated.logo_updated_at ?? uploaded.updatedAtIso),
  };
}

/**
 * Shared helper to clear a client organization's company logo and best-effort remove
 * its stored image from Supabase Storage.
 */
export async function clearOrganizationLogo(
  client: TypedSupabaseClient,
  organizationId: string,
): Promise<OrganizationLogoUpdateResultDto> {
  const { data: org, error: lookupErr } = await client
    .from('organizations')
    .select('id, name, slug, logo_bucket, logo_path')
    .eq('id', organizationId)
    .maybeSingle();

  if (lookupErr) throw new ValidationError(lookupErr.message);
  if (!org) throw new NotFoundError('Organization', organizationId);

  const nowIso = new Date().toISOString();
  const { data: updated, error: updateErr } = await client
    .from('organizations')
    .update({
      logo_bucket: null,
      logo_path: null,
      logo_mime_type: null,
      logo_url: null,
      logo_updated_at: nowIso,
    })
    .eq('id', organizationId)
    .select('id, name, slug, logo_updated_at')
    .maybeSingle();

  if (updateErr || !updated) {
    throw new ValidationError(updateErr?.message ?? 'Failed to remove organization logo');
  }

  if (org.logo_path && org.logo_bucket) {
    await removeObjectFromStorageBucket(client, org.logo_bucket, org.logo_path);
  }

  return {
    organizationId: updated.id,
    name: updated.name,
    slug: updated.slug,
    logoUrl: null,
    logoMimeType: null,
    logoUpdatedAt: new Date(updated.logo_updated_at ?? nowIso),
  };
}
