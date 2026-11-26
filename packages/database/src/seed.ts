import { createSupabaseAdmin } from './client';

/**
 * Local-development-only seed helper for TimeOS.
 * Strictly blocked when NODE_ENV === 'production'.
 */
async function runLocalSeed(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run local seed script in production.');
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.log(
      'Local dev seed skipped: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to seed a demo user/organization.',
    );
    console.log(
      'System roles, permissions, and subscription plans are already seeded by SQL migrations.',
    );
    return;
  }

  const admin = createSupabaseAdmin(supabaseUrl, serviceRoleKey);

  const { data: plans, error: plansError } = await admin
    .from('subscription_plans')
    .select('id, code')
    .eq('is_active', true);

  if (plansError) {
    throw new Error(`Failed to verify subscription plans: ${plansError.message}`);
  }

  console.log(`Verified ${plans?.length ?? 0} active subscription plans.`);

  const demoEmail = process.env.SEED_DEMO_EMAIL ?? 'demo-admin@timeos.local';
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword) {
    console.log('Set SEED_DEMO_PASSWORD to optionally provision a local demo admin user.');
    return;
  }

  const { data: usersData, error: listUsersError } = await admin.auth.admin.listUsers();
  if (listUsersError) {
    throw new Error(`Failed to list auth users: ${listUsersError.message}`);
  }

  const existing = usersData.users.find(
    (u) => u.email?.toLowerCase() === demoEmail.toLowerCase(),
  );

  if (!existing) {
    const { data: created, error: createUserError } = await admin.auth.admin.createUser({
      email: demoEmail,
      password: demoPassword,
      email_confirm: true,
      user_metadata: {
        first_name: 'Demo',
        last_name: 'Admin',
      },
    });
    if (createUserError) {
      throw new Error(`Failed to create demo user: ${createUserError.message}`);
    }
    console.log(`Provisioned local demo user: ${created.user.id}`);
  } else {
    console.log(`Local demo user already exists: ${existing.id}`);
  }
}

runLocalSeed()
  .then(() => {
    process.exit(0);
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Seed failed: ${message}`);
    process.exit(1);
  });
