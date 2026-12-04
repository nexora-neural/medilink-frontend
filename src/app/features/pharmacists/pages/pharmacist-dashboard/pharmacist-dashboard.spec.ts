import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { roleGuard } from '../../../../core/guards/role.guard';
import { routes } from '../../../../app.routes';
import { serverRoutes } from '../../../../app.routes.server';
import { RenderMode } from '@angular/ssr';
import { PharmacistDashboard } from './pharmacist-dashboard';
import { RecentDispensingPanel } from './components/recent-dispensing-panel/recent-dispensing-panel';

describe('PharmacistDashboard', () => {
  let fixture: ComponentFixture<PharmacistDashboard>;
  let roles: ActiveRoleService;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    query = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [PharmacistDashboard],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: query } },
      ],
    }).compileComponents();
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('sample-pharmacist', ['pharmacist']);
    fixture = TestBed.createComponent(PharmacistDashboard);
    fixture.detectChanges();
  });

  function preview(state: string): void {
    query.next(convertToParamMap({ preview: state }));
    fixture.detectChanges();
  }

  it('renders the reference empty layout and labels its data as illustrative', () => {
    expect(element().querySelector('h1')?.textContent).toContain('Good morning, Kavindi');
    expect(element().textContent).toContain('No prescription shares claimed yet.');
    expect(element().textContent).toContain('No dispensing activity yet.');
    expect(element().textContent).toContain('No live prescription or dispensing data is shown.');
    expect(element().querySelector('.preview-tools')).toBeNull();
    expect(element().querySelectorAll('app-pharmacist-summary-cards .stat')).toHaveLength(4);
  });

  it('uses the real claim, dispensing and history destinations', () => {
    expect(
      element().querySelector('a[href="/workspace/pharmacist/prescription-shares"]'),
    ).not.toBeNull();
    expect(
      element().querySelector(
        'app-recent-dispensing-panel a[href="/workspace/pharmacist/prescription-shares"]',
      ),
    ).not.toBeNull();
    expect(
      element().querySelector('a[href="/workspace/pharmacist/dispensing#history"]'),
    ).not.toBeNull();
    expect(element().querySelector('a[href^="/pharmacist/"]')).toBeNull();
  });

  it('announces loading without displaying zero counts or empty messages', () => {
    preview('loading');
    expect(element().querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(element().querySelector('.stat strong')?.textContent?.trim()).toBe('—');
    expect(element().textContent).toContain('Loading prescription shares');
    expect(element().textContent).not.toContain('No dispensing activity yet.');
  });

  it('offers a native retry button and restores the empty sample layout', () => {
    preview('error');
    expect(element().querySelector('[role="alert"]')?.textContent).toContain(
      'Unable to load dashboard',
    );
    expect(element().querySelector('app-pharmacist-summary-cards')).toBeNull();
    element()
      .querySelector<HTMLButtonElement>('app-pharmacist-dashboard-status-panel button')!
      .click();
    fixture.detectChanges();
    expect(element().textContent).toContain('No prescription shares claimed yet.');
  });

  it('shows populated fixtures only in an explicit ready preview', () => {
    preview('ready');
    expect(element().textContent).toContain('Sample prescription');
    expect(element().textContent).toContain('Sample medicine');
    expect(element().querySelector('.preview-tools')).not.toBeNull();
    query.next(convertToParamMap({}));
    fixture.detectChanges();
    expect(element().textContent).not.toContain('Sample medicine');
  });

  it('removes sample pharmacy and activity data immediately on a role switch', () => {
    preview('ready');
    roles.setAccountRoles('sample-pharmacist', ['pharmacist', 'patient']);
    roles.setActiveRole('Patient');
    fixture.detectChanges();
    expect(element().textContent).toContain('Dashboard unavailable');
    expect(element().textContent).not.toContain('Lakeside Pharmacy');
    expect(element().textContent).not.toContain('Sample medicine');
    expect(element().textContent).not.toContain('Kavindi');
    expect(
      element().querySelector('a[href="/workspace/pharmacist/prescription-shares"]'),
    ).toBeNull();
    fixture.componentInstance.retry();
    fixture.detectChanges();
    expect(element().textContent).toContain('Dashboard unavailable');
  });

  it('removes dashboard cards after logout and links to sign in', () => {
    roles.clear();
    preview('ready');
    expect(element().textContent).toContain('Session expired');
    expect(element().querySelector('a[href="/login"]')).not.toBeNull();
    expect(element().querySelector('app-pharmacist-summary-cards')).toBeNull();
  });

  it.each(['denied', 'expired'])('supports the %s visual state without activity', (state) => {
    preview(state);
    expect(element().querySelector('[role="alert"]')).not.toBeNull();
    expect(element().querySelector('app-recent-dispensing-panel')).toBeNull();
  });

  it('falls back to the empty sample state for an unknown preview', () => {
    preview('invalid');
    expect(element().textContent).toContain('No dispensing activity yet.');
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
