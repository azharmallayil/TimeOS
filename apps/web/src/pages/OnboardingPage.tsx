import { Building2, LogOut, Mail } from 'lucide-react';
import { Button, GlassCard } from '@timeos/ui';
import { useAuth } from '@/providers/auth-context';

export interface OnboardingPageProps {
  onCreated?: () => void;
  onNavigateAcceptInvite: () => void;
  onSignedOut: () => void;
}

export function OnboardingPage({
  onNavigateAcceptInvite,
  onSignedOut,
}: OnboardingPageProps) {
  const { authContext, signOut } = useAuth();

  return (
    <div className="timeos-canvas flex min-h-[100svh] items-center justify-center px-4 py-10">
      <GlassCard elevated padding="lg" className="w-full max-w-lg">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
                Workspace Provisioning Required
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Signed in as {authContext?.user.email ?? 'authenticated user'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void signOut().then(onSignedOut)}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </Button>
        </div>

        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
            <p className="font-semibold">
              Client registration is restricted to TimeOS Platform Administrators
            </p>
            <p className="mt-1 leading-relaxed">
              New client organizations, subscription time periods, and compliance documents (CR,
              VAT, National Address) are provisioned exclusively via the TimeOS Platform Admin
              Console. If your employer already has a workspace, accept an invitation link below.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="primary" size="md" onClick={onNavigateAcceptInvite}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Accept an Invitation
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => void signOut().then(onSignedOut)}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Switch Account
            </Button>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
