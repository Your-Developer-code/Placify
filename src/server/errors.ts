import type { ApiErrorResponse } from '../contracts/index.ts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errorLabel: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    errorLabel: string,
    message: string,
    options?: { cause?: unknown; details?: Record<string, unknown> },
  ) {
    super(message, options);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.errorLabel = errorLabel;
    this.details = options?.details;
  }

  public toEnvelope(path: string): ApiErrorResponse & { details?: Record<string, unknown> } {
    return {
      statusCode: this.statusCode,
      message: this.message,
      error: this.errorLabel,
      timestamp: new Date().toISOString(),
      path,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, options?: { cause?: unknown; details?: Record<string, unknown> }) {
    super(400, 'Bad Request', message, options);
  }
}

export class UnauthorizedError extends AppError {
  constructor(
    message = 'Authentication is required',
    options?: { cause?: unknown; details?: Record<string, unknown> },
  ) {
    super(401, 'Unauthorized', message, options);
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action',
    options?: { cause?: unknown; details?: Record<string, unknown> },
  ) {
    super(403, 'Forbidden', message, options);
  }
}

export class NotFoundError extends AppError {
  constructor(
    message = 'Requested resource was not found',
    options?: { cause?: unknown; details?: Record<string, unknown> },
  ) {
    super(404, 'Not Found', message, options);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, options?: { cause?: unknown; details?: Record<string, unknown> }) {
    super(409, 'Conflict', message, options);
  }
}

export class InternalServerError extends AppError {
  constructor(
    message = 'An unexpected server error occurred. Please try again.',
    options?: { cause?: unknown },
  ) {
    super(500, 'Internal Server Error', message, options);
  }
}
