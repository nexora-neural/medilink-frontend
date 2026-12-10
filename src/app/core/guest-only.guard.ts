import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { ActiveRoleService, workspaceRouteByRole } from './context/active-role.service';

/** Keep an active account out of guest-only pages such as login. */
export const guestOnlyGuard: CanActivateFn = async () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;

  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = inject(ActiveRoleService);

  const keepActiveSessionOutOfLogin = async () => {
    try {
      return (await auth.hasCurrentFirebaseUser()) ? router.parseUrl('/access-denied') : true;
    } catch {
      return true;
    }
  };

  try {
    if (!(await auth.restoreSession())) return keepActiveSessionOutOfLogin();

    const role = roles.activeRole();
    return router.parseUrl(
      roles.roles().includes(role) ? workspaceRouteByRole[role] : '/access-denied',
    );
  } catch {
    // Do not show the login form over an existing Firebase session if profile restore fails.
    return keepActiveSessionOutOfLogin();
  }
};
