import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { acceptInvitationSchema } from '@timeos/validation';
import { Button, GlassCard, Input, Label } from '@timeos/ui';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

export interface AcceptInvitePageProps {
  onAccepted: () => void;
  onNavigateLogin: () => void;
}

function getInitialToken(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('token') ?? '';
}

export function AcceptInvitePage({ onAccepted, onNavigateLogin }: AcceptInvitePageProps) {
  const { status, accessToken, authContext, refreshAuthContext } = useAuth();
  const [token, setToken] = useState<string>(getInitialToken);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleAccept = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!accessToken) {
      setErrorMsg('Please sign in or register with the invited email before accepting.');
      return;
    }

    const parsed = acceptInvitationSchema.safeParse({ token });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid invitation token');
      return;
    }

    setSubmitting(true);
    try {
      const result = await timeosApi.acceptInvitation(accessToken, parsed.data.token);
      await refreshAuthContext(result.organizationId);
      setSuccessMsg('Invitation accepted. Redirecting to workspace...');
      setTimeout(() => onAccepted(), 500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to accept invitation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="timeos-canvas flex min-h-[100svh] items-center justify-center px-4 py-10">
      <GlassCard elevated padding="lg" className="w-full max-w-md">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
            <MailCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
              Accept Organization Invitation
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Join an existing TimeOS organization using your single-use invite token.
            </p>
          </div>
        </div>

        {status === 'authenticated' && authContext && (
          <div className="mt-4 rounded-xl border border-slate-200/80 bg-white/60 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-slate-900/50 dark:text-slate-300">
            Signed in as <span className="font-semibold">{authContext.user.email}</span>
          </div>
        )}

        {status === 'unauthenticated' && (
          <div className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            <p>Sign in with the email address that received this invitation.</p>
            <Button type="button" variant="secondary" size="sm" onClick={onNavigateLogin}>
              Sign In or Register
            </Button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
          >
            {successMsg}
          </div>
        )}

        <form onSubmit={handleAccept} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="inviteToken">Invitation Token</Label>
            <Input
              id="inviteToken"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste token from invitation link"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={submitting || status !== 'authenticated'}
            >
              {submitting ? 'Accepting...' : 'Join Organization'}
            </Button>
            <Button type="button" variant="outline" size="md" onClick={onNavigateLogin}>
              Back to Login
            </Button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
