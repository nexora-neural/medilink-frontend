import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RenderMode } from '@angular/ssr';
import { routes } from '../../../app.routes';
import { serverRoutes } from '../../../app.routes.server';
import { AuthService } from '../../../core/auth.service';
import { ActiveRoleService } from '../../../core/context/active-role.service';
import { OrganizationsService } from '../organizations/organizations.service';

const cases = [
  { path: '/workspace/admin/reminder-health', role: 'admin', otherRole: 'super_admin' },
  { path: '/super-admin/reminder-health', role: 'super_admin', otherRole: 'admin' },
];

function configure(role: string | null) {
  const auth = {
    restoreSession: vi.fn(async () => {
      await Promise.resolve();
      if (role) TestBed.inject(ActiveRoleService).setAccountRoles('health-routing-test', [role]);
      return role !== null;
    }),
    getAuthorized: vi.fn().mockResolvedValue({
      doses: { status: 'healthy', last_completed_at: null },
      vaccinations: { status: 'unknown', last_completed_at: null },
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: AuthService, useValue: auth },
      {
        provide: OrganizationsService,
        useValue: { listPublicOrganizations: vi.fn().mockResolvedValue([]) },
      },
    ],
  });
  TestBed.inject(ActiveRoleService).clear();
  return auth;
}

describe('reminder health direct navigation and refresh', () => {
  beforeEach(() => vi.spyOn(window, 'scrollTo').mockImplementation(() => {}));

  for (const { path, role, otherRole } of cases) {
    it(`uses client rendering before the prerender fallback for ${path}`, () => {
      const match = serverRoutes.find(
        (route) => route.path === path.slice(1) || route.path === '**',
      );
      expect(match?.path).toBe(path.slice(1));
      expect(match?.renderMode).toBe(RenderMode.Client);
    });

    it(`restores ${role} before direct navigation and after a fresh application reload`, async () => {
      const firstAuth = configure(role);
      const first = await RouterTestingHarness.create(path);
      await first.fixture.whenStable();
      first.detectChanges();
      expect(TestBed.inject(Router).url).toBe(path);
      expect(firstAuth.restoreSession).toHaveBeenCalled();
      expect(first.routeNativeElement?.textContent).toContain('Dose reminders');
      expect(firstAuth.getAuthorized).toHaveBeenCalledWith('admin/operations/reminder-health');

      TestBed.resetTestingModule();
      const refreshedAuth = configure(role);
      expect(TestBed.inject(ActiveRoleService).roles()).toEqual([]);
      const refreshed = await RouterTestingHarness.create(path);
      await refreshed.fixture.whenStable();
      refreshed.detectChanges();
      expect(TestBed.inject(Router).url).toBe(path);
      expect(refreshedAuth.restoreSession).toHaveBeenCalled();
      expect(refreshed.routeNativeElement?.textContent).toContain('Dose reminders');
      expect(refreshed.routeNativeElement?.textContent).toContain('healthy');
    });

    it(`waits for ${role} session restoration before requesting health`, async () => {
      const auth = configure(role);
      let finishRestore: (() => void) | undefined;
      auth.restoreSession.mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            finishRestore = () => {
              TestBed.inject(ActiveRoleService).setAccountRoles('health-routing-test', [role]);
              resolve(true);
            };
          }),
      );
      const harness = await RouterTestingHarness.create();
      const navigation = harness.navigateByUrl(path);
      await vi.waitFor(() => expect(finishRestore).toBeDefined());
      expect(auth.getAuthorized).not.toHaveBeenCalled();
      finishRestore!();
      await navigation;
      await harness.fixture.whenStable();
      harness.detectChanges();
      expect(TestBed.inject(Router).url).toBe(path);
      expect(auth.getAuthorized).toHaveBeenCalledWith('admin/operations/reminder-health');
    });

    it(`redirects signed-out visitors from ${path} to login`, async () => {
      const auth = configure(null);
      const harness = await RouterTestingHarness.create(path);
      expect(TestBed.inject(Router).url).toBe('/login');
      expect(harness.routeNativeElement?.querySelector('app-reminder-health')).toBeFalsy();
      expect(auth.getAuthorized).not.toHaveBeenCalled();
    });

    it.each(['patient', otherRole])(`rejects a %s account at ${path}`, async (wrongRole) => {
      const auth = configure(wrongRole);
      const harness = await RouterTestingHarness.create(path);
      expect(TestBed.inject(Router).url).toBe('/access-denied');
      expect(harness.routeNativeElement?.querySelector('app-reminder-health')).toBeFalsy();
      expect(auth.getAuthorized).not.toHaveBeenCalled();
    });
  }
});
