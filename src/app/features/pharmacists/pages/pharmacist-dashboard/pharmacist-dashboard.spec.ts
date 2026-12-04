import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  provideRouter,
} from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { roleGuard } from '../../../../core/guards/role.guard';
import { routes } from '../../../../app.routes';
import { serverRoutes } from '../../../../app.routes.server';
import { RenderMode } from '@angular/ssr';
import { PharmacistDashboard } from './pharmacist-dashboard';
import { RecentDispensingPanel } from './components/recent-dispensing-panel/recent-dispensing-panel';
import {
  PharmacistDashboardApiService,
  PharmacistDashboardData,
} from './pharmacist-dashboard-api.service';

describe('PharmacistDashboard', () => {
  let fixture: ComponentFixture<PharmacistDashboard>;
  let roles: ActiveRoleService;
  const load = vi.fn<PharmacistDashboardApiService['load']>();
  const empty: PharmacistDashboardData = {
    pharmacistName: 'Kavindi',
    summary: {
      claimedShares: 0,
      dispensingEvents: 0,
      pharmacy: 'Test Pharmacy',
      verification: 'Verified',
    },
    shares: [],
    events: [],
  };

  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    load.mockReset().mockResolvedValue(empty);
    await TestBed.configureTestingModule({
      imports: [PharmacistDashboard],
      providers: [
        provideRouter([]),
        { provide: PharmacistDashboardApiService, useValue: { load } },
      ],
    }).compileComponents();
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('pharmacist-a', ['pharmacist']);
  });

  async function start(): Promise<void> {
    fixture = TestBed.createComponent(PharmacistDashboard);
    await render();
  }

  async function render(): Promise<void> {
    await Promise.resolve();
    fixture.detectChanges();
  }

  it('renders empty API results and links to the claim and dispensing workflows', async () => {
    await start();
    expect(element().textContent).toContain('No prescription shares claimed yet.');
    expect(element().textContent).toContain('No dispensing activity yet.');
    for (const href of [
      '/workspace/pharmacist/prescription-shares',
      '/workspace/pharmacist/dispensing#history',
    ]) {
      expect(element().querySelector('a[href="' + href + '"]')).not.toBeNull();
    }
    const chooseShare = element().querySelector(
      'app-recent-dispensing-panel a[href="/workspace/pharmacist/prescription-shares"]',
    );
    expect(chooseShare?.textContent).toContain('Choose prescription share');
  });

  it('shows loading and then replaces the displayed data after refresh', async () => {
    let resolve!: (data: PharmacistDashboardData) => void;
    load.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    await start();
    expect(element().textContent).toContain('Loading prescription shares');
    expect(element().textContent).not.toContain('No dispensing activity yet.');
    resolve({
      ...empty,
      summary: { ...empty.summary, claimedShares: 1 },
      shares: [
        {
          id: 'one',
          reference: 'Prescription #one',
          detail: 'Confirmed access',
          status: 'Confirmed',
        },
      ],
    });
    await render();
    expect(element().textContent).toContain('Prescription #one');
    const button = element().querySelector<HTMLButtonElement>('button')!;
    button.click();
    await render();
    expect(element().textContent).toContain('No prescription shares claimed yet.');
    expect(element().textContent).not.toContain('Prescription #one');
  });

  it.each([
    [401, 'Session expired'],
    [403, 'Dashboard unavailable'],
    [503, 'Unable to load dashboard'],
  ])('handles HTTP %i and clears the cards', async (status, message) => {
    load.mockRejectedValueOnce(new HttpErrorResponse({ status }));
    await start();
    expect(element().querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(element().querySelector('app-pharmacist-summary-cards')).toBeNull();
    if (status === 503) {
      element().querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
      await render();
      expect(element().textContent).toContain('No dispensing activity yet.');
    }
  });

  it('discards a response from the previous account and clears data on logout', async () => {
    let resolve!: (data: PharmacistDashboardData) => void;
    load.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    await start();
    roles.setAccountRoles('pharmacist-b', ['pharmacist']);
    resolve({ ...empty, pharmacistName: 'Old account' });
    await render();
    expect(element().textContent).not.toContain('Old account');
    expect(element().textContent).toContain('Kavindi');
    roles.clear();
    await render();
    expect(element().textContent).toContain('Session expired');
    expect(element().textContent).not.toContain('Kavindi');
  });
});

describe('Pharmacist dashboard routing', () => {
  it('lazy loads the dashboard behind the existing pharmacist guard and uses client rendering', async () => {
    const route = routes
      .find((entry) => entry.path === 'workspace')
      ?.children?.find((entry) => entry.path === 'pharmacist/dashboard');
    expect(route?.canActivate).toContain(roleGuard);
    expect(route?.data?.['allowedRoles']).toEqual(['Pharmacist']);
    const load = route!.loadComponent as () => Promise<unknown>;
    expect(await load()).toBe(PharmacistDashboard);
    expect(
      serverRoutes.find((entry) => entry.path === 'workspace/pharmacist/dashboard')?.renderMode,
    ).toBe(RenderMode.Client);
  });

  it('allows a pharmacist role and rejects a patient role through the actual guard', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { restoreSession: vi.fn() } },
      ],
    });
    const roles = TestBed.inject(ActiveRoleService);
    const route = { data: { allowedRoles: ['Pharmacist'] } } as unknown as ActivatedRouteSnapshot;
    const check = () =>
      TestBed.runInInjectionContext(() => roleGuard(route, {} as RouterStateSnapshot));
    roles.setAccountRoles('pharmacist', ['pharmacist']);
    expect(await check()).toBe(true);
    roles.setAccountRoles('patient', ['patient']);
    expect(
      TestBed.inject(Router).serializeUrl((await check()) as ReturnType<Router['createUrlTree']>),
    ).toBe('/access-denied');
  });
});

describe('RecentDispensingPanel', () => {
  it('limits the recent list to three entries', async () => {
    await TestBed.configureTestingModule({
      imports: [RecentDispensingPanel],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecentDispensingPanel);
    fixture.componentRef.setInput(
      'events',
      Array.from({ length: 4 }, (_, index) => ({
        id: String(index),
        item: `Sample ${index}`,
        quantity: 1,
        unit: 'tablet',
        date: '2026-12-01',
        status: 'Recorded',
      })),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.record')).toHaveLength(3);
  });
});
