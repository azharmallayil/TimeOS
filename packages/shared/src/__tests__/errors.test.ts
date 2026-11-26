import { describe, it, expect } from 'vitest';
import {
  AppError,
  NotFoundError,
  OrganizationIsolationError,
  UnauthorizedError,
  DeviceAuthError,
  ROLE_HIERARCHY,
  UserRole,
} from '../index';

describe('@timeos/shared', () => {
  it('enforces role hierarchy ordering', () => {
    expect(ROLE_HIERARCHY[UserRole.PLATFORM_OWNER]).toBeGreaterThan(
      ROLE_HIERARCHY[UserRole.SAAS_ADMIN],
    );
    expect(ROLE_HIERARCHY[UserRole.COMPANY_ADMIN]).toBeGreaterThan(
      ROLE_HIERARCHY[UserRole.HR_MANAGER],
    );
    expect(ROLE_HIERARCHY[UserRole.EMPLOYEE]).toBeGreaterThan(ROLE_HIERARCHY[UserRole.AUDITOR]);
  });

  it('creates typed domain errors with expected status codes', () => {
    const notFound = new NotFoundError('Employee', 'emp-1');
    expect(notFound).toBeInstanceOf(AppError);
    expect(notFound.statusCode).toBe(404);
    expect(notFound.code).toBe('NOT_FOUND');

    const isolation = new OrganizationIsolationError();
    expect(isolation.statusCode).toBe(403);
    expect(isolation.code).toBe('ORGANIZATION_ISOLATION');

    const unauth = new UnauthorizedError();
    expect(unauth.statusCode).toBe(401);

    const devAuth = new DeviceAuthError();
    expect(devAuth.statusCode).toBe(401);
    expect(devAuth.code).toBe('DEVICE_AUTH_ERROR');
  });
});
