import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { isSessionExpiredError } from './auth-session';

describe('isSessionExpiredError', () => {
  it('recognizes an API authentication rejection', () => {
    expect(isSessionExpiredError(new HttpErrorResponse({ status: 401 }))).toBe(true);
  });

  it.each(['auth/id-token-expired', 'auth/invalid-user-token', 'auth/user-token-expired'])(
    'recognizes Firebase error %s',
    (code) => {
      expect(isSessionExpiredError({ code })).toBe(true);
    },
  );

  it('does not treat missing or unrelated auth state as expired', () => {
    expect(isSessionExpiredError(new HttpErrorResponse({ status: 0 }))).toBe(false);
    expect(isSessionExpiredError({ code: 'auth/network-request-failed' })).toBe(false);
    expect(isSessionExpiredError(null)).toBe(false);
  });
});
