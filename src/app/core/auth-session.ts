import { HttpErrorResponse } from '@angular/common/http';

const EXPIRED_AUTH_CODES = new Set([
  'auth/id-token-expired',
  'auth/invalid-user-token',
  'auth/user-token-expired',
]);

export function isSessionExpiredError(error: unknown): boolean {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 401) return true;
    return isSessionExpiredError(error.error);
  }

  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return typeof error.code === 'string' && EXPIRED_AUTH_CODES.has(error.code);
}
