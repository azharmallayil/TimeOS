import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import type { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  accessToken: string;
  supabase: TypedSupabaseClient;
  authContext: AuthContext;
}
