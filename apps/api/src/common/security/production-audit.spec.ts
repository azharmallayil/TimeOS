import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function findRepoRoot(): string {
  const candidates = [resolve(__dirname, '../../../..'), resolve(process.cwd(), '../..'), process.cwd()];
  for (const dir of candidates) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      return dir;
    }
  }
  throw new Error('Could not resolve TimeOS monorepo root');
}

function collectTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 10 Production & Migration Security Audit', () => {
  const rootDir = findRepoRoot();

  it('orders all 21 Supabase SQL migrations sequentially with balanced syntax and RLS hardening', () => {
    const migrationsDir = join(rootDir, 'packages/database/supabase/migrations');
    const files = readdirSync(migrationsDir)
      .filter((name) => name.endsWith('.sql'))
      .sort();

    expect(files.length).toBe(21);
    files.forEach((file, index) => {
      const expectedPrefix = `2026112500${String(index + 1).padStart(2, '0')}_`;
      expect(file.startsWith(expectedPrefix)).toBe(true);

      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      expect(sql.trim().length).toBeGreaterThan(50);

      // Basic parenthesis balance sanity outside SQL single-quoted string literals and '--' comments
      const stripped = sql
        .replace(/--.*$/gm, '')
        .replace(/'(?:''|[^'])*'/g, "''");
      let balance = 0;
      for (const ch of stripped) {
        if (ch === '(') balance += 1;
        if (ch === ')') balance -= 1;
        expect(balance).toBeGreaterThanOrEqual(0);
      }
      expect(balance).toBe(0);
    });

    const combinedSql = files.map((f) => readFileSync(join(migrationsDir, f), 'utf8')).join('\n');
    expect(combinedSql.toUpperCase()).toContain('ENABLE ROW LEVEL SECURITY');
    expect(combinedSql).toContain('register_organization_pending');
  });

  it('prevents hardcoded development fallback encryption keys outside encryption-key.helper.ts', () => {
    const allowedFile = join(rootDir, 'apps/api/src/common/security/encryption-key.helper.ts');
    const forbiddenLiteral = ['timeos-dev-fallback', 'secret-key'].join('-');
    const scanDirs = [
      join(rootDir, 'apps/api/src'),
      join(rootDir, 'apps/adms-gateway/src'),
      join(rootDir, 'apps/worker/src'),
    ];

    for (const dir of scanDirs) {
      for (const file of collectTsFiles(dir)) {
        if (file === allowedFile) continue;
        const content = readFileSync(file, 'utf8');
        expect(content).not.toContain(forbiddenLiteral);
      }
    }
  });

  it('ships complete hardened Docker, Nginx TLS, Hostinger .htaccess, env templates, and ops scripts without secrets', () => {
    const requiredFiles = [
      'docker/api.Dockerfile',
      'docker/adms-gateway.Dockerfile',
      'docker/worker.Dockerfile',
      'docker/docker-compose.prod.yml',
      'docker/nginx/adms-gateway.prod.conf',
      'docker/.env.prod.example',
      '.env.example',
      'apps/web/public/.htaccess',
      'scripts/backup-supabase.sh',
      'scripts/restore-supabase.sh',
      'scripts/migrate-supabase.sh',
      'scripts/rollback-release.sh',
      'scripts/smoke-test-deployed.mjs',
    ];

    for (const rel of requiredFiles) {
      const fullPath = join(rootDir, rel);
      expect(existsSync(fullPath)).toBe(true);
    }

    for (const df of ['docker/api.Dockerfile', 'docker/adms-gateway.Dockerfile', 'docker/worker.Dockerfile']) {
      const content = readFileSync(join(rootDir, df), 'utf8');
      expect(content).toContain('USER timeos');
      expect(content).toContain('HEALTHCHECK');
    }

    const composeProd = readFileSync(join(rootDir, 'docker/docker-compose.prod.yml'), 'utf8');
    expect(composeProd).toContain('restart: unless-stopped');
    expect(composeProd).toContain('json-file');
    expect(composeProd).toContain('--requirepass');
    expect(composeProd).not.toContain('timeos-dev-fallback-secret-key');

    const nginxProd = readFileSync(join(rootDir, 'docker/nginx/adms-gateway.prod.conf'), 'utf8');
    expect(nginxProd).toContain('TLSv1.2 TLSv1.3');
    expect(nginxProd).toContain('limit_req_zone');
    expect(nginxProd).toContain('Strict-Transport-Security');
  });
});
