import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { AuthContext, Branch } from '@timeos/shared';

export type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated';

export interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  accessToken: string | null;
  authContext: AuthContext | null;
  branches: Branch[];
  selectedBranchId: string | 'all';
  apiError: string | null;
  isPasswordRecovery: boolean;
  setSelectedBranchId: (branchId: string | 'all') => void;
  refreshAuthContext: (preferredOrgId?: string | null) => Promise<AuthContext | null>;
  switchOrganization: (organizationId: string) => Promise<void>;
  signOut: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

export const AuthReactContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthReactContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
