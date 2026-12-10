import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ActiveRole, ActiveRoleService } from '../context/active-role.service';

const workspaceHomeByRole: Record<ActiveRole, string> = {
  Patient: '/workspace',
  Doctor: '/workspace/doctor/dashboard',
  Pharmacist: '/workspace/pharmacist/dashboard',
  'Lab Staff': '/workspace/lab-staff/dashboard',
  Admin: '/workspace/admin/dashboard',
  'Super Admin': '/super-admin/dashboard',
};

export const workspaceHomeGuard: CanActivateFn = () => {
  const roleContext = inject(ActiveRoleService);
  const router = inject(Router);

  if (roleContext.roles().length === 0) return true;

  const destination = workspaceHomeByRole[roleContext.activeRole()];
  return destination === '/workspace' ? true : router.createUrlTree([destination]);
};
