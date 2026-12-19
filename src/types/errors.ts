export type ErrorCode =
  | 'ERR_API'
  | 'ERR_FIREBASE'
  | 'ERR_VALIDATION'
  | 'ERR_PERMISSION'
  | 'ERR_AUTHENTICATION'
  | 'ERR_CONFIGURATION'
  | 'ERR_TENANT_NOT_FOUND'
  | 'ERR_NOT_FOUND'
  | 'ERR_INTERNAL';

export interface AppErrorDetails {
  code: ErrorCode;
  message: string;
  userMessage: string;
  statusCode?: number;
  tenantId?: string;
  fieldErrors?: Record<string, string>;
  rawError?: any;
  timestamp: string;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly userMessage: string;
  public readonly statusCode: number;
  public readonly tenantId?: string;
  public readonly fieldErrors?: Record<string, string>;
  public readonly rawError?: any;
  public readonly timestamp: string;

  constructor(details: {
    code: ErrorCode;
    message: string;
    userMessage?: string;
    statusCode?: number;
    tenantId?: string;
    fieldErrors?: Record<string, string>;
    rawError?: any;
  }) {
    super(details.message);
    this.name = this.constructor.name;
    this.code = details.code;
    this.userMessage = details.userMessage || details.message;
    this.statusCode = details.statusCode || 500;
    this.tenantId = details.tenantId;
    this.fieldErrors = details.fieldErrors;
    this.rawError = details.rawError;
    this.timestamp = new Date().toISOString();

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ApiError extends AppError {
  constructor(message: string, statusCode: number = 500, rawError?: any) {
    super({
      code: 'ERR_API',
      message,
      userMessage: 'A network or service communication error occurred. Please try again.',
      statusCode,
      rawError,
    });
  }
}

export class FirebaseErrorWrapper extends AppError {
  constructor(message: string, rawError?: any) {
    super({
      code: 'ERR_FIREBASE',
      message: `Firebase Database Error: ${message}`,
      userMessage: 'A database synchronization error occurred. Please verify your connection.',
      statusCode: 502,
      rawError,
    });
  }
}

export class ValidationError extends AppError {
  constructor(message: string, fieldErrors?: Record<string, string>) {
    super({
      code: 'ERR_VALIDATION',
      message,
      userMessage: message,
      statusCode: 400,
      fieldErrors,
    });
  }
}

export class PermissionError extends AppError {
  constructor(message: string = 'You do not have permission to perform this action.', tenantId?: string) {
    super({
      code: 'ERR_PERMISSION',
      message,
      userMessage: 'Access denied. Your user role does not possess the required permissions for this action.',
      statusCode: 403,
      tenantId,
    });
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication credentials invalid or expired.') {
    super({
      code: 'ERR_AUTHENTICATION',
      message,
      userMessage: 'Please sign in again to continue.',
      statusCode: 401,
    });
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string, tenantId?: string) {
    super({
      code: 'ERR_CONFIGURATION',
      message,
      userMessage: 'School configuration setting error. Please contact your school administrator.',
      statusCode: 422,
      tenantId,
    });
  }
}

export class TenantNotFoundError extends AppError {
  constructor(tenantId: string) {
    super({
      code: 'ERR_TENANT_NOT_FOUND',
      message: `School tenant '${tenantId}' was not found.`,
      userMessage: 'The requested school instance could not be found.',
      statusCode: 404,
      tenantId,
    });
  }
}
