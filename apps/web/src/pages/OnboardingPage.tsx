import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Building2, LogOut, Mail } from 'lucide-react';
import { createOrganizationSchema, type CreateOrganizationInput } from '@timeos/validation';
import { Button, GlassCard, Input, Label } from '@timeos/ui';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

export interface OnboardingPageProps {
  onCreated: () => void;
  onNavigateAcceptInvite: () => void;
  onSignedOut: () => void;
}

function slugifyName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

export function OnboardingPage({
  onCreated,
  onNavigateAcceptInvite,
  onSignedOut,
}: OnboardingPageProps) {
  const { accessToken, authContext, refreshAuthContext, signOut } = useAuth();
  const [slugEdited, setSlugEdited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  const form = useForm<CreateOrganizationInput>({
    defaultValues: {
      name: '',
      slug: '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      plan: 'trial',
    },
  });

  const handleSubmit = async (values: CreateOrganizationInput) => {
    setErrorMsg(null);
    const parsed = createOrganizationSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof CreateOrganizationInput | undefined;
        if (field) form.setError(field, { message: issue.message });
      }
      return;
    }

    if (!accessToken) {
      setErrorMsg('Session expired. Please sign in again.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await timeosApi.createOrganization(accessToken, parsed.data);
      await refreshAuthContext(created.organizationId);
      onCreated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create organization');
    } finally {
      setSubmitting(false);
    }
  };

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
                Create Organization Workspace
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

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={form.handleSubmit(handleSubmit)} className="mt-6 space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="orgName">Organization Name</Label>
            <Input
              id="orgName"
              placeholder="Acme Logistics LLC"
              hasError={Boolean(form.formState.errors.name)}
              {...form.register('name', {
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  if (!slugEdited) {
                    form.setValue('slug', slugifyName(e.target.value));
                  }
                },
              })}
            />
            {form.formState.errors.name && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {form.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="orgSlug">Workspace Slug</Label>
            <Input
              id="orgSlug"
              placeholder="acme-logistics"
              hasError={Boolean(form.formState.errors.slug)}
              {...form.register('slug', {
                onChange: () => setSlugEdited(true),
              })}
            />
            {form.formState.errors.slug && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {form.formState.errors.slug.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="orgTimezone">Default Timezone</Label>
            <Input
              id="orgTimezone"
              placeholder="UTC"
              hasError={Boolean(form.formState.errors.timezone)}
              {...form.register('timezone')}
            />
            {form.formState.errors.timezone && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {form.formState.errors.timezone.message}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="submit" variant="primary" size="md" disabled={submitting}>
              {submitting ? 'Provisioning...' : 'Launch Organization'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={submitting}
              onClick={async () => {
                if (!accessToken) return;
                const values = form.getValues();
                setErrorMsg(null);
                setPendingNotice(null);
                setSubmitting(true);
                try {
                  const res = await timeosApi.registerOrganizationPending(accessToken, {
                    name: values.name,
                    slug: values.slug,
                    timezone: values.timezone || 'UTC',
                    planCode: values.plan || 'trial',
                    contactEmail: authContext?.user.email,
                  });
                  setPendingNotice(
                    `Workspace '${res.slug}' submitted (${res.status}) and queued for platform owner approval.`,
                  );
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Unable to register workspace');
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              Submit for Approval
            </Button>
            <Button type="button" variant="secondary" size="md" onClick={onNavigateAcceptInvite}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Accept an Invitation
            </Button>
          </div>
          {pendingNotice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
            >
              {pendingNotice}
            </div>
          )}
        </form>
      </GlassCard>
    </div>
  );
}
