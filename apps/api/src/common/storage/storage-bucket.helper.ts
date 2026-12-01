import type { TypedSupabaseClient } from '@timeos/database';
import { NotFoundError, ValidationError } from '@timeos/shared';

/** Ensures the Supabase client exposes Storage APIs before attempting bucket operations. */
export function assertStorageAvailable(client: TypedSupabaseClient): void {
  if (!client.storage || typeof client.storage.from !== 'function') {
    throw new ValidationError('Supabase Storage client is unavailable in this environment');
  }
}

/** Downloads an object from Supabase Storage and returns its raw bytes as a Node Buffer. */
export async function downloadObjectFromStorageBucket(
  client: TypedSupabaseClient,
  params: {
    bucket: string;
    path: string;
    resourceName: string;
    resourceId: string;
  },
): Promise<Buffer> {
  assertStorageAvailable(client);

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

/** Best-effort object removal from Supabase Storage when replacing or clearing assets. */
export async function removeObjectFromStorageBucket(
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
