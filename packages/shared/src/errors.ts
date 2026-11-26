export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 500,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    super(
      id ? `${resource} with id '${id}' not found` : `${resource} not found`,
      'NOT_FOUND',
      404,
    );
    this.name = 'NotFoundError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 'UNAUTHORIZED', 401);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(message, 'FORBIDDEN', 403);
    this.name = 'ForbiddenError';
  }
}

export class OrganizationIsolationError extends AppError {
  constructor() {
    super('Cross-organization access denied', 'ORGANIZATION_ISOLATION', 403);
    this.name = 'OrganizationIsolationError';
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', 400, details);
    this.name = 'ValidationError';
  }
}

export class DuplicateError extends AppError {
  constructor(resource: string, field: string) {
    super(`${resource} with this ${field} already exists`, 'DUPLICATE', 409);
    this.name = 'DuplicateError';
  }
}

export class DeviceAuthError extends AppError {
  constructor(message = 'Device authentication failed') {
    super(message, 'DEVICE_AUTH_ERROR', 401);
    this.name = 'DeviceAuthError';
  }
}
