import { useEffect } from 'react';
import { Outlet, useRouter, useRouterState } from '@tanstack/react-router';
import { Button, GlassCard } from '@timeos/ui';
import { AppShell } from '@/components/layout/AppShell';
import { AcceptInvitePage } from '@/pages/AcceptInvitePage';
import { DashboardPage } from '@/pages/DashboardPage';
import { LoginPage } from '@/pages/LoginPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { useAuth } from '@/providers/auth-context';

const PUBLIC_PATHS = ['/login', '/reset-password', '/accept-invite'];

export function RootLayout() {
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { status, authContext, apiError, isPasswordRecovery, refreshAuthContext, signOut } =
    useAuth();

  const isPublicPath = PUBLIC_PATHS.includes(pathname) || pathname.startsWith('/login/');
  const isPlatformAdmin = Boolean(authContext?.user?.isPlatformAdmin);
  const needsOnboarding =
    status === 'authenticated' &&
    !apiError &&
    authContext !== null &&
    authContext.memberships.length === 0 &&
    !isPlatformAdmin;

  useEffect(() => {
    if (isPasswordRecovery && pathname !== '/reset-password') {
      void router.navigate({ to: '/reset-password', replace: true });
      return;
    }

    if (status === 'unauthenticated' && !isPublicPath) {
      if (pathname === '/mobile' && typeof window !== 'undefined') {
        sessionStorage.setItem('timeos_post_login_path', '/mobile');
      }
      void router.navigate({ to: '/login', replace: true });
      return;
    }

    if (needsOnboarding && !isPublicPath && pathname !== '/onboarding') {
      void router.navigate({ to: '/onboarding', replace: true });
      return;
    }

    if (
      status === 'authenticated' &&
      isPlatformAdmin &&
      authContext?.memberships.length === 0 &&
      (pathname === '/' || pathname === '/dashboard' || pathname === '/onboarding')
    ) {
      void router.navigate({ to: '/platform', replace: true });
    }
  }, [isPlatformAdmin, isPasswordRecovery, isPublicPath, needsOnboarding, pathname, router, status, authContext?.memberships.length]);

  if (isPublicPath) {
    return <Outlet />;
  }

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <div className="timeos-canvas flex min-h-[100svh] items-center justify-center px-4">
        <GlassCard padding="lg" className="text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {status === 'loading' ? 'Verifying session...' : 'Redirecting to sign in...'}
          </p>
        </GlassCard>
      </div>
    );
  }

  if (apiError && !authContext) {
    return (
      <div className="timeos-canvas flex min-h-[100svh] items-center justify-center px-4">
        <GlassCard elevated padding="lg" className="w-full max-w-md space-y-4">
          <h1 className="text-base font-semibold text-slate-900 dark:text-white">
            Unable to Connect to TimeOS API
          </h1>
          <p className="text-xs text-red-600 dark:text-red-400">{apiError}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void refreshAuthContext()}
            >
              Retry Connection
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void signOut().then(() => router.navigate({ to: '/login' }))}
            >
              Sign Out
            </Button>
          </div>
        </GlassCard>
      </div>
    );
  }

  if (pathname === '/onboarding' || needsOnboarding) {
    return <Outlet />;
  }

  return (
    <AppShell
      activePath={pathname}
      onNavigate={(to) => {
        void router.navigate({ to });
      }}
    >
      <Outlet />
    </AppShell>
  );
}

export function LoginRouteView() {
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const { authContext } = useAuth();

  const pathSlug = pathname.startsWith('/login/')
    ? decodeURIComponent(pathname.slice('/login/'.length).split('/')[0] ?? '').trim()
    : '';
  const querySlug = new URLSearchParams(searchStr || '').get('org')?.trim() ?? '';
  const initialOrgSlug = (pathSlug || querySlug).toLowerCase() || undefined;

  return (
    <LoginPage
      initialOrgSlug={initialOrgSlug}
      onNavigateDashboard={() => {
        const intended =
          typeof window !== 'undefined' ? sessionStorage.getItem('timeos_post_login_path') : null;
        if (intended === '/mobile') {
          sessionStorage.removeItem('timeos_post_login_path');
          void router.navigate({ to: '/mobile' });
        } else if (authContext?.user?.isPlatformAdmin && authContext.memberships.length === 0) {
          void router.navigate({ to: '/platform' });
        } else {
          void router.navigate({ to: '/dashboard' });
        }
      }}
      onNavigateAcceptInvite={() => {
        void router.navigate({ to: '/accept-invite' });
      }}
    />
  );
}

export function ResetPasswordRouteView() {
  const router = useRouter();
  return (
    <ResetPasswordPage
      onComplete={() => {
        void router.navigate({ to: '/dashboard' });
      }}
      onNavigateLogin={() => {
        void router.navigate({ to: '/login' });
      }}
    />
  );
}

export function AcceptInviteRouteView() {
  const router = useRouter();
  return (
    <AcceptInvitePage
      onAccepted={() => {
        void router.navigate({ to: '/dashboard' });
      }}
      onNavigateLogin={() => {
        void router.navigate({ to: '/login' });
      }}
    />
  );
}

export function OnboardingRouteView() {
  const router = useRouter();
  return (
    <OnboardingPage
      onCreated={() => {
        void router.navigate({ to: '/dashboard' });
      }}
      onNavigateAcceptInvite={() => {
        void router.navigate({ to: '/accept-invite' });
      }}
      onSignedOut={() => {
        void router.navigate({ to: '/login' });
      }}
    />
  );
}

export function DashboardRouteView() {
  const router = useRouter();
  return (
    <DashboardPage
      onNavigate={(to) => {
        void router.navigate({ to });
      }}
    />
  );
}
