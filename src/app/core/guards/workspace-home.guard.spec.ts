import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { ActiveRoleService } from '../context/active-role.service';
import { workspaceHomeGuard } from './workspace-home.guard';

describe('workspaceHomeGuard', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it.each([
    ['Doctor', '/workspace/doctor/dashboard'],
    ['Pharmacist', '/workspace/pharmacist/dashboard'],
    ['Lab Staff', '/workspace/lab-staff/dashboard'],
    ['Admin', '/workspace/admin/dashboard'],
    ['Super Admin', '/super-admin/dashboard'],
  ] as const)('routes %s to its dashboard', async (role, expectedPath) => {
    const roleCodes = {
      Doctor: 'doctor',
      Pharmacist: 'pharmacist',
      'Lab Staff': 'lab_staff',
      Admin: 'admin',
      'Super Admin': 'super_admin',
    } as const;
    TestBed.inject(ActiveRoleService).setAccountRoles('test-account', [roleCodes[role]]);

    const result = TestBed.runInInjectionContext(() =>
      workspaceHomeGuard({} as never, {} as RouterStateSnapshot),
    );

    expect(TestBed.inject(Router).serializeUrl((await result) as UrlTree)).toBe(expectedPath);
  });

  it('keeps the Patient workspace overview as its dashboard', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('patient-account', ['patient']);

    const result = TestBed.runInInjectionContext(() =>
      workspaceHomeGuard({} as never, {} as RouterStateSnapshot),
    );

    expect(result).toBe(true);
  });

  it('keeps the existing fallback when the account has no resolved role', async () => {
    const result = TestBed.runInInjectionContext(() =>
      workspaceHomeGuard({} as never, {} as RouterStateSnapshot),
    );

    expect(result).toBe(true);
  });
});
