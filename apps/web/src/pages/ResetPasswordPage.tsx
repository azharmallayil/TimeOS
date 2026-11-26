import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { KeyRound } from 'lucide-react';
import { resetPasswordSchema, type ResetPasswordInput } from '@timeos/validation';
import { Button, GlassCard, Input, Label } from '@timeos/ui';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-context';

export interface ResetPasswordPageProps {
  onComplete: () => void;
  onNavigateLogin: () => void;
}

export function ResetPasswordPage({ onComplete, onNavigateLogin }: ResetPasswordPageProps) {
  const { status } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const form = useForm<ResetPasswordInput>({
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsed = resetPasswordSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof ResetPasswordInput | undefined;
        if (field) form.setError(field, { message: issue.message });
      }
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Supabase client is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: parsed.data.newPassword,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setSuccessMsg('Password updated cleanly.');
      setTimeout(() => onComplete(), 800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="timeos-canvas flex min-h-[100svh] items-center justify-center px-4 py-10">
      <GlassCard elevated padding="lg" className="w-full max-w-md">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
              Set New Password
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete password recovery for your TimeOS account.
            </p>
          </div>
        </div>

        {status === 'unauthenticated' && (
          <div className="mt-4 space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            <p>
              Open the password recovery link from your email inbox so Supabase activates your
              recovery session.
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={onNavigateLogin}>
              Return to Sign In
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

        <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="newPassword">New Password</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              hasError={Boolean(form.formState.errors.newPassword)}
              {...form.register('newPassword')}
            />
            {form.formState.errors.newPassword && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {form.formState.errors.newPassword.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">Confirm New Password</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              hasError={Boolean(form.formState.errors.confirmPassword)}
              {...form.register('confirmPassword')}
            />
            {form.formState.errors.confirmPassword && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {form.formState.errors.confirmPassword.message}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={submitting || status !== 'authenticated'}
          >
            {submitting ? 'Updating...' : 'Update Password'}
          </Button>
        </form>
      </GlassCard>
    </div>
  );
}
