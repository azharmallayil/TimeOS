import { buildHealthPayload } from './server';

describe('ADMS Gateway', () => {
  it('returns healthy status payload', () => {
    const health = buildHealthPayload();
    expect(health.status).toBe('ok');
    expect(health.service).toBe('adms-gateway');
    expect(health.version).toBe('0.1.0');
    expect(health.uptime).toBeGreaterThanOrEqual(0);
  });
});
