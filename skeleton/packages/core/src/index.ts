/**
 * @kongmy-stack/core — pure domain layer, zero I/O.
 *
 * Exports:
 * - AppError classes (ValidationError, UnauthorizedError, ForbiddenError, NotFoundError, ConflictError, InternalError)
 * - Error utilities (isAppError, httpStatusFromError)
 *
 * No deps beyond TypeScript. Used by apps/api errorHandler and domain services.
 */

export {
  AppError,
  ConflictError,
  type ErrorDetails,
  type ErrorEnvelope,
  ForbiddenError,
  httpStatusFromError,
  InternalError,
  isAppError,
  NotFoundError,
  UnauthorizedError,
  type ValidationDetails,
  ValidationError
} from './app-error.ts';
