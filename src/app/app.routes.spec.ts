import { ActiveOrganizationService } from './core/context/active-organization.service';
import { ReportCorrectionStore } from './features/report-corrections/services/report-correction.store';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ActiveRoleService } from './core/context/active-role.service';
import { routes } from './app.routes';
import { serverRoutes } from './app.routes.server';
import { RenderMode } from '@angular/ssr';
import { AuthService } from './core/auth.service';
import { OrganizationsService } from './features/administration/organizations/organizations.service';

describe('workspace routing', () => {
  it('opens the live doctor inbox and loads notifications from the API', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('doctor-notification-test', ['doctor']);
    const auth = TestBed.inject(AuthService);
    vi.mocked(auth.getAuthorized).mockResolvedValue({ items: [], page: 1, page_size: 100, total: 0 });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/doctor/notifications');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/workspace/doctor/notifications');
    expect(auth.getAuthorized).toHaveBeenCalledWith('me/notifications?page=1&page_size=100');
    expect(harness.routeNativeElement?.textContent).toContain('No notifications yet');
    expect(harness.routeNativeElement?.textContent).not.toContain('Preview only');
    expect(serverRoutes.find((route) => route.path === 'workspace/doctor/notifications')?.renderMode).toBe(RenderMode.Client);
  });

  it('denies patient access to the doctor inbox', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/doctor/notifications');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('requires sign-in to open the doctor inbox', async () => {
    TestBed.inject(ActiveRoleService).clear();
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/doctor/notifications');
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('redirects the obsolete app reset route to the Firebase reset request flow', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/reset');

    expect(TestBed.inject(Router).url).toBe('/forgot');
    expect(harness.routeNativeElement?.textContent).toContain('Forgot your password?');
  });

  it.each([
    ['', 'app-report-list-page'],
    ['/LR-1', 'app-report-detail-page'],
    ['/LR-1/correct', 'app-report-correction-page'],
    ['/LR-1/withdraw', 'app-report-withdrawal-page'],
  ])('opens the Patient report screen through application routes: %s', async (suffix, selector) => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-patient', ['patient']);

    const harness = await RouterTestingHarness.create();
    const path = '/workspace/patient/reports' + suffix;

    await harness.navigateByUrl(path);

    expect(TestBed.inject(Router).url).toBe(path);
    expect(harness.routeNativeElement?.querySelector(selector)).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('app-reports-live')).toBeNull();
    expect(TestBed.inject(ReportCorrectionStore).base).toBe('/workspace/patient/reports');

    if (!suffix) {
      expect(harness.routeNativeElement?.textContent).toContain('Medical reports');
      expect(harness.routeNativeElement?.textContent).not.toContain('Central Laboratory');
      expect(
        harness.routeNativeElement?.querySelector('a[href="/workspace/lab-staff/upload-requests"]'),
      ).toBeNull();
    }
  });

  it('opens live Patient uploads from the new report list', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-patient', ['patient']);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/patient/reports');

    const link = harness.routeNativeElement?.querySelector<HTMLAnchorElement>(
      'a[href="/workspace/patient/report-uploads"]',
    );
    expect(link).toBeTruthy();

    link!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/workspace/patient/report-uploads');
    expect(harness.routeNativeElement?.querySelector('app-reports-live')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('My reports');
    expect(harness.routeNativeElement?.textContent).toContain('Upload report');
    expect(harness.routeNativeElement?.textContent).toContain('Saved reports');
    expect(harness.routeNativeElement?.textContent).not.toContain('Patient request token');
  });

  it('supports direct navigation to live Patient uploads', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-patient', ['patient']);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/patient/report-uploads');

    expect(TestBed.inject(Router).url).toBe('/workspace/patient/report-uploads');
    expect(harness.routeNativeElement?.querySelector('app-reports-live')).not.toBeNull();
    expect(
      serverRoutes.find((route) => route.path === 'workspace/patient/report-uploads')?.renderMode,
    ).toBe(RenderMode.Client);
  });

  it.each(['/workspace/patient/reports', '/workspace/patient/report-uploads'])(
    'denies Lab Staff access to the Patient route: %s',
    async (path) => {
      TestBed.inject(ActiveRoleService).setAccountRoles('routing-lab-user', ['lab_staff']);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe('/access-denied');
    },
  );

  it.each(['/workspace/patient/reports', '/workspace/patient/report-uploads'])(
    'redirects signed-out Patient report visitors to login: %s',
    async (path) => {
      TestBed.inject(ActiveRoleService).clear();
      vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe('/login');
    },
  );

  it('opens live lab upload and download from the ML-128 report list', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-lab-user', ['lab_staff']);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/lab-staff/reports');

    expect(harness.routeNativeElement?.querySelector('app-report-list-page')).not.toBeNull();

    const link = harness.routeNativeElement?.querySelector<HTMLAnchorElement>(
      'a[href="/workspace/lab-staff/report-uploads"]',
    );
    expect(link).toBeTruthy();

    link!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/workspace/lab-staff/report-uploads');
    expect(harness.routeNativeElement?.querySelector('app-reports-live')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Laboratory reports',
    );
    expect(harness.routeNativeElement?.textContent).toContain('Patient request token');
    expect(harness.routeNativeElement?.textContent).toContain('Upload report');
    expect(harness.routeNativeElement?.textContent).toContain('Saved reports');
  });

  it('supports direct navigation to live lab report uploads', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-lab-user', ['lab_staff']);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/lab-staff/report-uploads');

    expect(TestBed.inject(Router).url).toBe('/workspace/lab-staff/report-uploads');
    expect(harness.routeNativeElement?.querySelector('app-reports-live')).not.toBeNull();
    expect(
      serverRoutes.find((route) => route.path === 'workspace/lab-staff/report-uploads')?.renderMode,
    ).toBe(RenderMode.Client);
  });

  it('denies Patient access to live lab report uploads', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-patient', ['patient']);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/lab-staff/report-uploads');

    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('redirects signed-out lab upload visitors to login', async () => {
    TestBed.inject(ActiveRoleService).clear();
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/lab-staff/report-uploads');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it.each([
    ['', 'app-report-list-page'],
    ['/LR-1', 'app-report-detail-page'],
    ['/LR-1/correct', 'app-report-correction-page'],
    ['/LR-1/withdraw', 'app-report-withdrawal-page'],
  ])(
    'opens ML-128 lab report screens through the application routes: %s',
    async (suffix, selector) => {
      const roles = TestBed.inject(ActiveRoleService);
      roles.setAccountRoles('routing-lab-user', ['lab_staff']);

      const store = TestBed.inject(ReportCorrectionStore);
      const member = {
        id: 'm',
        user_id: 'routing-lab-user',
        organization_id: 'lab',
        role: 'lab_staff',
        status: 'approved',
        verified_at: null,
        created_at: '',
      };
      const organizations = TestBed.inject(ActiveOrganizationService);
      organizations.setAccountMemberships('routing-lab-user', [member]);
      organizations.selectOrganization('lab');
      const report = {
        id: 'LR-1',
        patient_user_id: 'patient',
        laboratory_id: 'lab',
        document_id: 'file',
        report_type: 'FBC',
        report_date: null,
        lab_reference: 'REF',
        notes: null,
        source: 'lab_staff',
        status: 'active',
        created_at: '',
        upload_request_id: 'request',
        supersedes_id: null,
        correction_reason: null,
        withdrawal_reason: null,
      };
      vi.mocked(TestBed.inject(AuthService).getAuthorized).mockImplementation(
        async (path: string) => {
          if (path === 'me')
            return {
              user: { id: 'routing-lab-user', status: 'active' },
              roles: ['lab_staff'],
              memberships: [member],
              professional_profile: { role: 'lab_staff', verification_status: 'approved' },
            } as never;
          if (path === 'reports/LR-1') return report as never;
          return { items: [report], total: 1, page: 1 } as never;
        },
      );

      const harness = await RouterTestingHarness.create();
      const path = '/workspace/lab-staff/reports' + suffix;
      await harness.navigateByUrl(path);
      await harness.fixture.whenStable();
      harness.detectChanges();

      expect(TestBed.inject(Router).url).toBe(path);
      expect(harness.routeNativeElement?.querySelector(selector)).not.toBeNull();
      expect(harness.routeNativeElement?.querySelector('app-reports-live')).toBeNull();
      expect(store.base).toBe('/workspace/lab-staff/reports');

      if (suffix) {
        expect(store.selectedId).toBe('LR-1');
        expect(store.canCorrect).toBe(true);
        expect(store.canWithdraw).toBe(true);
      }
    },
  );

  it('opens the ML-128 empty lab list through the application routes', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('routing-lab-user', ['lab_staff']);

    const harness = await RouterTestingHarness.create();
    vi.mocked(TestBed.inject(AuthService).getAuthorized).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
    } as never);
    await harness.navigateByUrl('/workspace/lab-staff/reports');
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/workspace/lab-staff/reports');
    expect(harness.routeNativeElement?.querySelector('app-report-list-page')).not.toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain(
      'No reports have been published yet.',
    );
  });

  it.each(['', '/LR-1', '/LR-1/correct', '/LR-1/withdraw'])(
    'denies a Patient access to the lab report route: %s',
    async (suffix) => {
      TestBed.inject(ActiveRoleService).setAccountRoles('routing-patient', ['patient']);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/workspace/lab-staff/reports' + suffix);

      expect(TestBed.inject(Router).url).toBe('/access-denied');
    },
  );

  it('keeps patient notifications and redirects legacy settings routes', async () => {
    const workspaceRoutes = routes.find((route) => route.path === 'workspace')?.children ?? [];
    const notifications = workspaceRoutes.find((route) => route.path === 'patient/notifications');
    const profile = workspaceRoutes.find((route) => route.path === 'patient/profile');
    const settings = workspaceRoutes.find((route) => route.path === 'patient/settings');

    expect(notifications?.data?.['allowedRoles']).toEqual(['Patient']);
    expect(await notifications?.loadComponent?.()).toBeTypeOf('function');
    expect(profile?.redirectTo).toBe('/workspace/profile');
    expect(profile?.pathMatch).toBe('full');
    expect(settings?.redirectTo).toBe('/workspace/settings');
    expect(settings?.pathMatch).toBe('full');

    for (const path of ['workspace/patient/notifications', 'workspace/patient/settings']) {
      expect(serverRoutes.find((route) => route.path === path)?.renderMode).toBe(RenderMode.Client);
    }
  });

  it.each([
    ['Patient', 'patient'],
    ['Doctor', 'doctor'],
    ['Pharmacist', 'pharmacist'],
    ['Lab Staff', 'lab_staff'],
    ['Admin', 'admin'],
  ] as const)('opens shared profile and settings for %s', async (role, roleCode) => {
    TestBed.inject(ActiveRoleService).setAccountRoles(`shared-account-${roleCode}`, [roleCode]);
    const harness = await RouterTestingHarness.create();

    for (const [path, heading] of [
      ['/workspace/profile', 'My profile'],
      ['/workspace/settings', 'Settings'],
    ]) {
      await harness.navigateByUrl(path);
      await harness.fixture.whenStable();
      harness.detectChanges();
      expect(TestBed.inject(Router).url).toBe(path);
      expect(harness.routeNativeElement?.querySelector('.account-page h1')?.textContent).toContain(
        heading,
      );
    }

    expect(serverRoutes.find((route) => route.path === 'workspace/profile')?.renderMode).toBe(
      RenderMode.Client,
    );
    expect(serverRoutes.find((route) => route.path === 'workspace/settings')?.renderMode).toBe(
      RenderMode.Client,
    );
  });

  it('renders admin application review routes on the client', () => {
    for (const path of ['workspace/admin/applications', 'workspace/admin/applications/:id']) {
      expect(serverRoutes.find((route) => route.path === path)?.renderMode).toBe(RenderMode.Client);
    }
  });

  it('renders professional verification on the client for direct navigation and refresh', () => {
    expect(
      serverRoutes.find((route) => route.path === 'workspace/professional-verification')
        ?.renderMode,
    ).toBe(RenderMode.Client);
  });

  it('renders the doctor QR page on the client for direct navigation and refresh', () => {
    expect(serverRoutes.find((route) => route.path === 'workspace/doctor/qr')?.renderMode).toBe(
      RenderMode.Client,
    );
  });

  it('renders patient and lab staff reports on the client for direct navigation and refresh', () => {
    const reportPaths = ['workspace/patient/reports', 'workspace/lab-staff/reports'];

    for (const path of reportPaths) {
      expect(serverRoutes.find((route) => route.path === path)?.renderMode).toBe(RenderMode.Client);
    }
  });

  it('opens the limited FHIR exports workflow for patients and doctors', async () => {
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('fhir-patient', ['patient']);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/fhir-exports');
    expect(TestBed.inject(Router).url).toBe('/workspace/fhir-exports');
    expect(harness.routeNativeElement?.querySelector('app-fhir-exports')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('.doctor-workspace-content')).toBeNull();

    roles.setAccountRoles('fhir-doctor', ['doctor']);
    await harness.navigateByUrl('/workspace');
    await harness.navigateByUrl('/workspace/fhir-exports');
    expect(TestBed.inject(Router).url).toBe('/workspace/fhir-exports');
    expect(
      harness.routeNativeElement?.querySelector('.doctor-workspace-content app-fhir-exports'),
    ).toBeTruthy();
  });

  it('denies the limited FHIR exports workflow to roles outside Patient and Doctor', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('fhir-lab-user', ['lab_staff']);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/fhir-exports');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('renders the limited FHIR exports workflow on the client after refresh', () => {
    expect(serverRoutes.find((route) => route.path === 'workspace/fhir-exports')?.renderMode).toBe(
      RenderMode.Client,
    );
  });

  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            restoreSession: vi.fn().mockResolvedValue(true),
            hasCurrentFirebaseUser: vi.fn().mockResolvedValue(false),
            logout: vi.fn().mockResolvedValue(undefined),
            getOwnProfile: vi.fn().mockRejectedValue(new Error('Profile unavailable')),
            getAuthorized: vi.fn().mockRejectedValue(new Error('API unavailable')),
            getAuthorizedBlob: vi.fn(),
            postAuthorized: vi.fn().mockRejectedValue(new Error('API unavailable')),
          },
        },
        {
          provide: OrganizationsService,
          useValue: {
            listPublicOrganizations: vi.fn().mockResolvedValue([]),
            requestMembership: vi.fn(),
          },
        },
      ],
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('demo-patient', ['patient']);
  });

  it.each([
    ['super_admin', 'admin', '/access-denied'],
    ['admin', 'super_admin', '/super-admin/dashboard'],
  ])(
    'uses the restored role for dashboard access when %s changes to %s',
    async (previous, current, expected) => {
      const roles = TestBed.inject(ActiveRoleService);
      roles.setAccountRoles('previous-account', [previous]);
      const auth = TestBed.inject(AuthService);
      vi.mocked(auth.restoreSession).mockImplementation(async () => {
        await Promise.resolve();
        roles.setAccountRoles('restored-account', [current]);
        return true;
      });

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/super-admin/dashboard');
      expect(TestBed.inject(Router).url).toBe(expected);
      if (current === 'admin') expect(auth.getAuthorized).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'patient',
      'Medical history',
      '/workspace/patient/history',
      '/workspace/patient/correction-request',
    ],
    [
      'doctor',
      'Patient clinical records',
      '/workspace/doctor/records',
      '/workspace/doctor/correction-requests',
    ],
  ])(
    'opens corrections from the %s record workflow',
    async (role, heading, entryPath, targetPath) => {
      TestBed.inject(ActiveRoleService).setAccountRoles('navigation-test', [role]);
      const harness = await RouterTestingHarness.create(entryPath);
      expect(harness.routeNativeElement?.textContent).toContain(heading);
      const link = harness.routeNativeElement?.querySelector<HTMLAnchorElement>(
        'main a[href="' + targetPath + '"]',
      );
      expect(link).toBeTruthy();
      link!.click();
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe(targetPath);
    },
  );

  it('redirects an unauthenticated session to login', async () => {
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace');
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it.each([
    ['Patient', 'patient', '/workspace'],
    ['Doctor', 'doctor', '/workspace/doctor/dashboard'],
    ['Pharmacist', 'pharmacist', '/workspace/pharmacist/dashboard'],
    ['Lab Staff', 'lab_staff', '/workspace/lab-staff/dashboard'],
    ['Admin', 'admin', '/workspace/admin/dashboard'],
    ['Super Admin', 'super_admin', '/super-admin/dashboard'],
  ])('redirects a signed-in %s away from login', async (_role, roleCode, expectedPath) => {
    TestBed.inject(ActiveRoleService).setAccountRoles('signed-in-account', [roleCode]);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/login');

    expect(TestBed.inject(Router).url).toBe(expectedPath);
  });

  it('keeps login accessible after a successful logout', async () => {
    const auth = TestBed.inject(AuthService);
    const roles = TestBed.inject(ActiveRoleService);
    let signedIn = true;
    vi.mocked(auth.restoreSession).mockImplementation(async () => signedIn);
    vi.mocked(auth.logout).mockImplementation(async () => {
      signedIn = false;
      roles.clear();
    });

    const harness = await RouterTestingHarness.create('/workspace');
    const profileTrigger =
      harness.routeNativeElement?.querySelector<HTMLButtonElement>('.user-summary-trigger');
    expect(profileTrigger).not.toBeNull();
    profileTrigger!.click();
    harness.fixture.detectChanges();

    const logoutButton = harness.routeNativeElement?.querySelector<HTMLButtonElement>(
      'button[aria-label="Sign out"]',
    );

    expect(logoutButton).not.toBeNull();
    logoutButton!.click();
    await harness.fixture.whenStable();

    expect(auth.logout).toHaveBeenCalledOnce();
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('logs out a Super Admin through the Super Admin navigation', async () => {
    const auth = TestBed.inject(AuthService);
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('signed-in-super-admin', ['super_admin']);
    vi.mocked(auth.logout).mockImplementation(async () => roles.clear());
    vi.mocked(auth.restoreSession).mockImplementation(async () => roles.roles().length > 0);

    const harness = await RouterTestingHarness.create('/super-admin/dashboard');
    const profile = harness.routeNativeElement?.querySelector<HTMLButtonElement>('.profile-button');
    expect(profile).not.toBeNull();
    profile!.click();
    harness.fixture.detectChanges();
    const logoutButton = harness.routeNativeElement?.querySelector<HTMLButtonElement>(
      'button[aria-label="Log out"]',
    );

    expect(logoutButton).not.toBeNull();
    logoutButton!.click();
    await harness.fixture.whenStable();

    expect(auth.logout).toHaveBeenCalledOnce();
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('keeps login accessible when no authenticated session exists', async () => {
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/login');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('does not open the workspace if session verification fails', async () => {
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockRejectedValue(
      new Error('unavailable'),
    );
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace');
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('opens an allowed role page and redirects a different role', async () => {
    const dashboardSubtitle = 'Here’s your care overview for today.';
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace');
    expect(harness.routeNativeElement?.textContent).toContain(dashboardSubtitle);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain(
      'Dashboard information is unavailable',
    );

    await harness.navigateByUrl('/workspace/patient/medications');
    expect(harness.routeNativeElement?.textContent).toContain('Medications');
    expect(harness.routeNativeElement?.textContent).not.toContain(dashboardSubtitle);

    for (const [path, heading] of [
      ['/workspace/patient/prescriptions', 'Prescriptions'],
      ['/workspace/patient/history', 'Medical history'],
      ['/workspace/patient/reports', 'Reports'],
      ['/workspace/patient/measurements', 'Measurements'],
      ['/workspace/patient/vaccinations', 'Vaccinations'],
      ['/workspace/patient/access', 'Doctor access'],
      ['/workspace/patient/notifications', 'Notifications'],
      ['/workspace/patient/settings', 'Settings'],
    ]) {
      await harness.navigateByUrl(path);
      expect(harness.routeNativeElement?.textContent).toContain(heading);
      expect(harness.routeNativeElement?.textContent).not.toContain(dashboardSubtitle);
    }

    TestBed.inject(ActiveRoleService).setAccountRoles('demo-doctor', ['doctor']);

    await harness.navigateByUrl('/workspace/patient/medications');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
    expect(harness.routeNativeElement?.textContent).toContain('Access denied');

    await harness.navigateByUrl('/workspace/patient/reports');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
    expect(harness.routeNativeElement?.textContent).toContain('Access denied');
  });

  it('allows professional accounts to request membership and blocks Super Admin', async () => {
    const harness = await RouterTestingHarness.create();
    const roles = TestBed.inject(ActiveRoleService);

    roles.setAccountRoles('demo-doctor', ['doctor']);
    await harness.navigateByUrl('/workspace/professional-verification/membership-request');
    expect(TestBed.inject(Router).url).toBe(
      '/workspace/professional-verification/membership-request',
    );
    expect(harness.routeNativeElement?.textContent).toContain('Request organization membership');

    roles.setAccountRoles('demo-super-admin', ['super_admin']);
    await harness.navigateByUrl('/workspace');
    await harness.navigateByUrl('/workspace/professional-verification/membership-request');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('sends the unimplemented verification documents route to not found', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/verification-documents');
    expect(TestBed.inject(Router).url).toBe('/not-found');
  });

  it('restricts the super admin preview to the selected admin role', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/super-admin/organizations');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
    TestBed.inject(ActiveRoleService).setAccountRoles('demo-super-admin', ['super_admin']);
    await harness.navigateByUrl('/super-admin/organizations');
    expect(harness.routeNativeElement?.textContent).toContain('Organizations and memberships');
  });

  it('allows admins to access the review queue and denies patients', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/admin/applications');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
    TestBed.inject(ActiveRoleService).setAccountRoles('demo-admin', ['admin']);
    await harness.navigateByUrl('/workspace/admin/applications');
    expect(TestBed.inject(Router).url).toBe('/workspace/admin/applications');
    expect(harness.routeNativeElement?.textContent).toContain('Professional applications');
  });

  it('reviews an application and keeps the decision in its history when reopened', async () => {
    const applicationId = 'a87d99f1-652c-4c0e-85b7-50a863f1f2b1';
    let application = {
      id: applicationId,
      user_id: '1838c503-08f3-49a1-a512-212d24eb67b0',
      organization_id: 'b2f189a7-b5d7-4f6b-a0cf-ab88fb9c788e',
      role: 'doctor',
      registration_number: 'SLMC-12345',
      workplace: 'Lakeside Clinic',
      status: 'pending',
      submitted_at: '2026-11-21T08:00:00Z',
      reviewed_by: null as string | null,
      reviewed_at: null as string | null,
      review_reason: null as string | null,
      evidence_document_ids: ['604c84a0-152e-46ec-b77e-6ca8202924ab'],
      applicant_display_name: 'Dr. Maya Perera',
      organization_name: 'Lakeside Clinic',
    };
    let history: Array<Record<string, string>> = [];
    const auth = TestBed.inject(AuthService);
    vi.mocked(auth.getAuthorized).mockImplementation(async (path: string) => {
      if (path === 'admin/verification-applications?page=1&page_size=100') {
        return { items: [application], page: 1, page_size: 100, total: 1 };
      }
      if (path === `admin/verification-applications/${applicationId}`) return application;
      if (path.includes('/decisions?')) {
        return { items: history, page: 1, page_size: 100, total: history.length };
      }
      if (path.startsWith('documents/')) {
        return {
          id: application.evidence_document_ids[0],
          document_type: 'verification_evidence',
          original_filename: 'sample-slmc.pdf',
          created_at: application.submitted_at,
        };
      }
      if (path.startsWith('admin/organizations/')) {
        return { id: application.organization_id, name: application.organization_name };
      }
      throw new Error(`Unexpected API path: ${path}`);
    });
    vi.mocked(auth.postAuthorized).mockImplementation(async (_path: string, body: unknown) => {
      const input = body as { status: string; reason: string };
      const reviewerId = '1838c503-08f3-49a1-a512-212d24eb67b0';
      application = {
        ...application,
        status: input.status,
        reviewed_by: reviewerId,
        reviewed_at: '2026-11-21T09:00:00Z',
        review_reason: input.reason,
      };
      history = [
        {
          id: '7aa55a27-2446-4bdb-929e-6ccaf0c164f2',
          application_id: applicationId,
          reviewer_user_id: reviewerId,
          reviewer_display_name: 'Demo reviewer',
          decision: input.status,
          reason: input.reason,
          decided_at: application.reviewed_at!,
        },
      ];
      return application;
    });

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/super-admin/applications');
    expect(TestBed.inject(Router).url).toBe('/access-denied');

    TestBed.inject(ActiveRoleService).setAccountRoles('demo-super-admin', ['super_admin']);
    await harness.navigateByUrl('/super-admin/applications');
    expect(harness.routeNativeElement?.textContent).toContain('Loading applications');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain('Dr. Maya Perera');
    });

    await harness.navigateByUrl(`/super-admin/applications/${applicationId}`);
    const detail = harness.routeNativeElement!;
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(detail.textContent).toContain('Manual SLMC comparison');
    });

    const form = detail.querySelector('form')!;
    const decision = form.querySelector<HTMLButtonElement>('#decision .select-trigger')!;
    const reason = form.querySelector('textarea')!;
    const submit = () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      harness.detectChanges();
    };

    decision.click();
    harness.detectChanges();
    Array.from(form.querySelectorAll<HTMLButtonElement>('#decision [role="option"]'))
      .find((option) => option.textContent?.includes('Approve'))!
      .click();
    harness.detectChanges();
    reason.value = '   ';
    reason.dispatchEvent(new Event('input'));
    submit();
    expect(reason.getAttribute('aria-invalid')).toBe('true');
    expect(detail.textContent).toContain('No decisions recorded yet.');

    reason.value = '  Compared the submitted SLMC number.\nReviewed identity evidence.  ';
    reason.dispatchEvent(new Event('input'));
    submit();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(detail.textContent).toContain('Decision recorded.');
    });

    await harness.navigateByUrl('/super-admin/applications');
    await vi.waitFor(() => {
      harness.detectChanges();
      const row = harness.routeNativeElement?.querySelector(`a[href$="${applicationId}"]`);
      expect(row?.textContent).toContain('Approved');
    });

    await harness.navigateByUrl(`/super-admin/applications/${applicationId}`);
    await vi.waitFor(() => {
      harness.detectChanges();
      const history = harness.routeNativeElement?.querySelector('.history');
      expect(history?.textContent).toContain('Demo reviewer');
      expect(history?.textContent).toContain('Compared the submitted SLMC number.');
      expect(history?.querySelector('time')?.getAttribute('datetime')).toBeTruthy();
    });
  });

  it('shows the detail error and a return link for an unknown application', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('demo-super-admin', ['super_admin']);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/super-admin/applications/missing');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain('Unable to open this application');
    });
    expect(harness.routeNativeElement?.querySelector('a.back')?.getAttribute('href')).toBe(
      '/super-admin/applications',
    );
  });

  it('restores a Patient session before opening the profile directly', async () => {
    const roleContext = TestBed.inject(ActiveRoleService);
    const auth = TestBed.inject(AuthService);

    // Start with no roles, as on a fresh browser load.
    roleContext.clear();

    vi.mocked(auth.restoreSession).mockImplementation(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 10));

      roleContext.setAccountRoles('demo-patient', ['patient']);
      return true;
    });

    vi.mocked(auth.getOwnProfile).mockResolvedValue({
      user: {
        id: 'demo-patient',
        email: 'patient@example.com',
        display_name: 'Demo Patient',
        phone: null,
        status: 'active',
      },
      roles: ['patient'],
      memberships: [],
      patient_profile: null,
      professional_profile: null,
    });

    const harness = await RouterTestingHarness.create();

    // Navigate directly without visiting /workspace first.
    await harness.navigateByUrl('/workspace/patient/profile');

    expect(TestBed.inject(Router).url).toBe('/workspace/profile');
    expect(auth.restoreSession).toHaveBeenCalled();

    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain('Demo Patient');
    });

    expect(harness.routeNativeElement?.textContent).not.toContain('Access denied');
  });

  it('restores an Admin session before opening the dashboard directly', async () => {
    const roleContext = TestBed.inject(ActiveRoleService);
    const auth = TestBed.inject(AuthService);

    roleContext.setAccountRoles('demo-admin', ['admin']);

    vi.mocked(auth.restoreSession).mockImplementation(async () => {
      await Promise.resolve();
      roleContext.setAccountRoles('demo-admin', ['admin']);
      return true;
    });

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/admin/dashboard');

    expect(auth.restoreSession).toHaveBeenCalled();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain('Dashboard unavailable');
    });
    expect(TestBed.inject(Router).url).toBe('/workspace/admin/dashboard');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Admin dashboard',
    );

    const supportLink = harness.routeNativeElement?.querySelector(
      '.admin-dashboard a[href="/workspace/admin/account-support"]',
    ) as HTMLAnchorElement | null;

    expect(supportLink).toBeNull();
    await vi.waitFor(() =>
      expect(harness.routeNativeElement?.textContent).toContain('Dashboard unavailable'),
    );
  });

  it.each(['patient', 'doctor', 'pharmacist', 'lab_staff', 'super_admin'])(
    'denies the Admin dashboard to an account with only the %s role',
    async (role) => {
      TestBed.inject(ActiveRoleService).setAccountRoles('demo-other-account', [role]);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/workspace/admin/dashboard');

      expect(TestBed.inject(Router).url).toBe('/access-denied');
      expect(harness.routeNativeElement?.textContent).toContain('Access denied');
    },
  );

  it('redirects a signed-out dashboard visitor to login', async () => {
    TestBed.inject(ActiveRoleService).clear();
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/admin/dashboard');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('allows a pending professional applicant to request membership without granting a role', async () => {
    vi.mocked(TestBed.inject(AuthService).getOwnProfile).mockResolvedValue({
      user: {
        id: 'pending-applicant',
        email: null,
        display_name: 'Pending',
        phone: null,
        status: 'active',
      },
      roles: [],
      memberships: [],
      patient_profile: null,
      professional_profile: {
        user_id: 'pending-applicant',
        role: 'doctor',
        doctor_reference: null,
        registration_number: null,
        workplace: null,
        qualifications: null,
        specialty: null,
        verification_status: 'not_submitted',
        created_at: '',
        updated_at: '',
      },
    });
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('pending-applicant', []);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/professional-verification/membership-request');

    expect(TestBed.inject(Router).url).toBe(
      '/workspace/professional-verification/membership-request',
    );
    expect(harness.routeNativeElement?.textContent).toContain('Request organization membership');
    expect(roles.roles()).toEqual([]);
  });

  it.each(['pending', 'rejected', 'more_info_requested'] as const)(
    'allows a roleless professional with %s verification to reach membership request',
    async (verificationStatus) => {
      vi.mocked(TestBed.inject(AuthService).getOwnProfile).mockResolvedValue({
        user: {
          id: 'roleless-professional',
          email: null,
          display_name: 'Roleless professional',
          phone: null,
          status: 'active',
        },
        roles: [],
        memberships: [],
        patient_profile: null,
        professional_profile: {
          user_id: 'roleless-professional',
          role: 'doctor',
          doctor_reference: null,
          registration_number: null,
          workplace: null,
          qualifications: null,
          specialty: null,
          verification_status: verificationStatus,
          created_at: '',
          updated_at: '',
        },
      });
      TestBed.inject(ActiveRoleService).setAccountRoles('roleless-professional', []);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/workspace/professional-verification/membership-request');

      expect(TestBed.inject(Router).url).toBe(
        '/workspace/professional-verification/membership-request',
      );
      expect(TestBed.inject(ActiveRoleService).roles()).toEqual([]);
    },
  );

  it('denies a roleless professional after approval until a role is assigned', async () => {
    vi.mocked(TestBed.inject(AuthService).getOwnProfile).mockResolvedValue({
      user: {
        id: 'approved-roleless-professional',
        email: null,
        display_name: 'Approved professional',
        phone: null,
        status: 'active',
      },
      roles: [],
      memberships: [],
      patient_profile: null,
      professional_profile: {
        user_id: 'approved-roleless-professional',
        role: 'doctor',
        doctor_reference: null,
        registration_number: 'D123',
        workplace: null,
        qualifications: null,
        specialty: null,
        verification_status: 'approved',
        created_at: '',
        updated_at: '',
      },
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('approved-roleless-professional', []);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/professional-verification/membership-request');

    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('denies membership requests for non-professional profiles', async () => {
    vi.mocked(TestBed.inject(AuthService).getOwnProfile).mockResolvedValue({
      user: {
        id: 'patient-account',
        email: null,
        display_name: 'Patient',
        phone: null,
        status: 'active',
      },
      roles: ['patient'],
      memberships: [],
      patient_profile: null,
      professional_profile: null,
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('patient-account', ['patient']);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/professional-verification/membership-request');
    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });
  it('restores a Doctor session before opening the patient queue directly', async () => {
    const roleContext = TestBed.inject(ActiveRoleService);
    const auth = TestBed.inject(AuthService);

    roleContext.clear();

    vi.mocked(auth.restoreSession).mockImplementation(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 10));

      roleContext.setAccountRoles('demo-doctor', ['doctor']);
      return true;
    });

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/doctor/patients');

    expect(auth.restoreSession).toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/workspace/doctor/patients');
    const queue = harness.routeNativeElement?.querySelector(
      '.doctor-workspace-content app-doctor-patient-queue',
    );
    expect(queue?.querySelector('h1')?.textContent).toBe('Patients');
    expect(queue?.querySelector('#patient-queue-heading')?.textContent).toBe('Patient queue');
    expect(harness.routeNativeElement?.textContent).not.toContain('Nadeesha Perera');
    expect(harness.routeNativeElement?.textContent).not.toContain('Access denied');
  });

  it('restores a Doctor session before opening the QR page directly', async () => {
    const roleContext = TestBed.inject(ActiveRoleService);
    const auth = TestBed.inject(AuthService);

    roleContext.clear();
    vi.mocked(auth.restoreSession).mockImplementation(async () => {
      roleContext.setAccountRoles('demo-doctor', ['doctor']);
      return true;
    });

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/doctor/qr');

    expect(auth.restoreSession).toHaveBeenCalledOnce();
    expect(TestBed.inject(Router).url).toBe('/workspace/doctor/qr');
    expect(harness.routeNativeElement?.textContent).toContain('My QR code');
  });

  it('denies the Doctor QR page to a signed-in non-doctor', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('demo-patient', ['patient']);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/doctor/qr');

    expect(TestBed.inject(Router).url).toBe('/access-denied');
    expect(harness.routeNativeElement?.textContent).toContain('Access denied');
  });

  it('redirects a signed-out QR page visitor to login', async () => {
    TestBed.inject(ActiveRoleService).clear();
    vi.mocked(TestBed.inject(AuthService).restoreSession).mockResolvedValue(false);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/doctor/qr');

    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
