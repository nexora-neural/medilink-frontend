import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { ActiveRoleService } from './context/active-role.service';

const workspaceByRole = {
  Patient: '/workspace',
  Doctor: '/workspace/doctor/dashboard',
  Pharmacist: '/workspace/pharmacist/dashboard',
  'Lab Staff': '/workspace/lab-staff/dashboard',
  Admin: '/workspace/admin/dashboard',
  'Super Admin': '/super-admin/dashboard',
} as const;

/** Keep an active account out of guest-only pages such as login. */
export const guestOnlyGuard: CanActivateFn = async () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;

  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = inject(ActiveRoleService);

  try {
    if (!(await auth.restoreSession())) return true;

    return router.parseUrl(workspaceByRole[roles.activeRole()] ?? '/workspace');
  } catch {
    // Let the user reach login if the current session cannot be verified.
    return true;
  }
};
