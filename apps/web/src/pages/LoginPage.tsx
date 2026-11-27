import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowRight, Clock, KeyRound, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { APP_NAME, APP_VERSION } from '@timeos/shared';
import {
  forgotPasswordSchema,
  loginSchema,
  type ForgotPasswordInput,
  type LoginInput,
} from '@timeos/validation';
import { Badge, Button, GlassCard, Input, Label, StatusIndicator } from '@timeos/ui';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-context';
import { useTheme } from '@/providers/theme-context';

export interface LoginPageProps {
  onNavigateDashboard: () => void;
  onNavigateAcceptInvite?: () => void;
}

type AuthMode = 'signin' | 'forgot';

function formatAuthErrorMessage(err: unknown, fallback: string): string {
  const raw =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message: unknown }).message)
      : fallback;
  if (/failed to fetch|networkerror|load failed|fetch/i.test(raw)) {
    return `Cannot reach TimeOS authentication or API service (${raw}). Check internet connectivity, Supabase project status, and API server availability.`;
  }
  return raw || fallback;
}

export function LoginPage({ onNavigateDashboard, onNavigateAcceptInvite }: LoginPageProps) {
  const { refreshAuthContext, switchOrganization } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  const loginForm = useForm<LoginInput>({
    defaultValues: { email: '', password: '', organizationSlug: '' },
  });

  const forgotForm = useForm<ForgotPasswordInput>({
    defaultValues: { email: '' },
  });

  const supabaseReady = isSupabaseConfigured();

  const onSignIn = async (values: LoginInput) => {
    setAuthError(null);
    setAuthSuccess(null);

    const cleaned: LoginInput = {
      ...values,
      organizationSlug: values.organizationSlug?.trim() || undefined,
    };
    const parsed = loginSchema.safeParse(cleaned);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof LoginInput | undefined;
        if (field) {
          loginForm.setError(field, { message: issue.message });
        }
      }
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthError('Supabase client environment is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (error) {
        setAuthError(formatAuthErrorMessage(error, 'Unable to sign in'));
        return;
      }

      const ctx = await refreshAuthContext();
      if (parsed.data.organizationSlug && ctx) {
        const target = ctx.memberships.find(
          (m) => m.organizationSlug === parsed.data.organizationSlug?.toLowerCase(),
        );
        if (target && target.organizationId !== ctx.activeOrganizationId) {
          await switchOrganization(target.organizationId);
        }
      }

      onNavigateDashboard();
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err, 'Unable to sign in'));
    } finally {
      setSubmitting(false);
    }
  };

  const onForgotPassword = async (values: ForgotPasswordInput) => {
    setAuthError(null);
    setAuthSuccess(null);

    const parsed = forgotPasswordSchema.safeParse(values);
    if (!parsed.success) {
      forgotForm.setError('email', {
        message: parsed.error.issues[0]?.message ?? 'Invalid email address',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthError('Supabase client environment is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setAuthError(formatAuthErrorMessage(error, 'Failed to send recovery email'));
        return;
      }
      setAuthSuccess(
        'Password recovery link dispatched. Check your email to set a new password.',
      );
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err, 'Failed to send recovery email'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="timeos-canvas flex min-h-[100svh] items-center justify-center px-4 py-10">
      <div className="grid w-full max-w-4xl grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        <GlassCard padding="lg" className="flex flex-col justify-between lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-[0_4px_16px_rgba(16,185,129,0.26)]">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <span className="block text-base font-bold tracking-tight text-slate-900 dark:text-white">
                    {APP_NAME}
                  </span>
                  <span className="block font-mono text-[11px] text-slate-400">v{APP_VERSION}</span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Toggle theme"
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </Button>
            </div>

            <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Multi-Tenant Workforce &amp; Biometric Cloud
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Centralized attendance operations across Hostinger Business web services, AWS EC2
              ADMS terminal gateways, and Supabase PostgreSQL RLS.
            </p>
          </div>

          <div className="mt-8 space-y-3 border-t border-slate-200/70 pt-5 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <ShieldCheck className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                Tenant Isolation
              </span>
              <Badge variant="emerald">Organization RLS</Badge>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Lock className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                Authentication Service
              </span>
              <StatusIndicator
                status={supabaseReady ? 'online' : 'offline'}
                label={supabaseReady ? 'Supabase Auth' : 'Not Configured'}
                size="sm"
              />
            </div>
          </div>
        </GlassCard>

        <GlassCard elevated padding="lg" className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {mode === 'signin' ? 'Sign in' : 'Recover password'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {mode === 'signin'
                  ? 'Enter credentials provisioned by your company or TimeOS Platform Administration.'
                  : 'Request a password reset email via Supabase Auth.'}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Authentication modes"
              className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/70 p-1 dark:border-white/10 dark:bg-slate-900/70"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => {
                  setMode('signin');
                  setAuthError(null);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  mode === 'signin'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'forgot'}
                onClick={() => {
                  setMode('forgot');
                  setAuthError(null);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  mode === 'forgot'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Reset
              </button>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {authError}
            </div>
          )}

          {authSuccess && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300"
            >
              {authSuccess}
            </div>
          )}

          {mode === 'signin' && (
            <form onSubmit={loginForm.handleSubmit(onSignIn)} className="mt-5 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="organizationSlug">Organization Slug (Optional)</Label>
                <Input
                  id="organizationSlug"
                  placeholder="e.g. al-madina-logistics"
                  hasError={Boolean(loginForm.formState.errors.organizationSlug)}
                  {...loginForm.register('organizationSlug')}
                />
                {loginForm.formState.errors.organizationSlug && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {loginForm.formState.errors.organizationSlug.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email">Work Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  hasError={Boolean(loginForm.formState.errors.email)}
                  {...loginForm.register('email')}
                />
                {loginForm.formState.errors.email && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Minimum 8 characters"
                  hasError={Boolean(loginForm.formState.errors.password)}
                  {...loginForm.register('password')}
                />
                {loginForm.formState.errors.password && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                <Button type="submit" variant="primary" size="md" disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Sign In'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                {onNavigateAcceptInvite && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={onNavigateAcceptInvite}
                  >
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    Have an Invite?
                  </Button>
                )}
              </div>

              <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                New client organizations are provisioned solely through the TimeOS Platform Admin Console.
              </p>
            </form>
          )}

          {mode === 'forgot' && (
            <form
              onSubmit={forgotForm.handleSubmit(onForgotPassword)}
              className="mt-5 space-y-4"
              noValidate
            >
              <div className="space-y-1.5">
                <Label htmlFor="forgotEmail">Account Email</Label>
                <Input
                  id="forgotEmail"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  hasError={Boolean(forgotForm.formState.errors.email)}
                  {...forgotForm.register('email')}
                />
                {forgotForm.formState.errors.email && (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {forgotForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div className="pt-2">
                <Button type="submit" variant="primary" size="md" disabled={submitting}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Sending link...' : 'Send Recovery Email'}
                </Button>
              </div>
            </form>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
