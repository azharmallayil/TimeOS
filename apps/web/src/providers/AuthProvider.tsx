import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { AuthContext, Branch } from '@timeos/shared';
import { ApiClientError, timeosApi } from '@/lib/api';
import { getSupabaseClient } from '@/lib/supabase';
import { AuthReactContext, type AuthStatus } from '@/providers/auth-context';

const ACTIVE_ORG_STORAGE_KEY = 'timeos-active-org-id';
export const LAST_LOGIN_ORG_SLUG_KEY = 'timeos-last-org-slug';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [authContext, setAuthContext] = useState<AuthContext | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string | 'all'>('all');
  const [apiError, setApiError] = useState<string | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  const loadForSession = useCallback(
    async (nextSession: Session | null, preferredOrgId?: string | null): Promise<AuthContext | null> => {
      if (!nextSession?.access_token) {
        setSession(null);
        setAuthContext(null);
        setBranches([]);
        setSelectedBranchId('all');
        setApiError(null);
        setStatus('unauthenticated');
        return null;
      }

      setSession(nextSession);
      setApiError(null);

      const storedOrgId =
        preferredOrgId !== undefined
          ? preferredOrgId
          : localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);

      try {
        let resolved: AuthContext;
        try {
          resolved = await timeosApi.getMe(nextSession.access_token, storedOrgId);
        } catch (err) {
          if (err instanceof ApiClientError && err.statusCode === 403 && storedOrgId) {
            localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
            resolved = await timeosApi.getMe(nextSession.access_token, null);
          } else {
            throw err;
          }
        }

        setAuthContext(resolved);
        if (resolved.activeMembership?.organizationSlug) {
          localStorage.setItem(LAST_LOGIN_ORG_SLUG_KEY, resolved.activeMembership.organizationSlug);
        }
        if (resolved.activeOrganizationId) {
          localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, resolved.activeOrganizationId);
          const orgBranches = await timeosApi.listBranches(
            nextSession.access_token,
            resolved.activeOrganizationId,
          );
          setBranches(orgBranches);
          if (
            resolved.activeMembership?.branchScopeMode === 'assigned' &&
            orgBranches.length > 0
          ) {
            setSelectedBranchId(orgBranches[0].id);
          } else {
            setSelectedBranchId('all');
          }
        } else {
          setBranches([]);
          setSelectedBranchId('all');
        }
        setStatus('authenticated');
        return resolved;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to load organization context';
        setApiError(message);
        if (err instanceof ApiClientError && err.statusCode === 401) {
          setSession(null);
          setAuthContext(null);
          setStatus('unauthenticated');
          return null;
        }
        setStatus('authenticated');
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setStatus('unauthenticated');
      return;
    }

    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      void loadForSession(data.session ?? null);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'INITIAL_SESSION') {
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
        localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
      }
      void loadForSession(nextSession);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadForSession]);

  const refreshAuthContext = useCallback(
    async (preferredOrgId?: string | null): Promise<AuthContext | null> => {
      const supabase = getSupabaseClient();
      if (!supabase) return null;
      const { data } = await supabase.auth.getSession();
      return loadForSession(data.session ?? null, preferredOrgId);
    },
    [loadForSession],
  );

  const switchOrganization = useCallback(
    async (organizationId: string): Promise<void> => {
      if (!session?.access_token) {
        throw new Error('Authentication required');
      }
      await timeosApi.switchOrganization(session.access_token, organizationId);
      localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, organizationId);
      await loadForSession(session, organizationId);
    },
    [loadForSession, session],
  );

  const signOut = useCallback(async (): Promise<void> => {
    const supabase = getSupabaseClient();
    localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setAuthContext(null);
    setBranches([]);
    setSelectedBranchId('all');
    setIsPasswordRecovery(false);
    setStatus('unauthenticated');
  }, []);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      return Boolean(authContext?.permissions.includes(permission));
    },
    [authContext],
  );

  return (
    <AuthReactContext.Provider
      value={{
        status,
        session,
        accessToken: session?.access_token ?? null,
        authContext,
        branches,
        selectedBranchId,
        apiError,
        isPasswordRecovery,
        setSelectedBranchId,
        refreshAuthContext,
        switchOrganization,
        signOut,
        hasPermission,
      }}
    >
      {children}
    </AuthReactContext.Provider>
  );
}
