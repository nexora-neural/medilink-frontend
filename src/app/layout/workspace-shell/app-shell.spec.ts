import { provideRouter, Router } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { AppShell } from './app-shell';
import { AuthService } from '../../core/auth.service';
import { vi } from 'vitest';

describe('AppShell', () => {
  let fixture: ComponentFixture<AppShell>;
  let roles: ActiveRoleService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { logout: vi.fn().mockResolvedValue(undefined) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AppShell);
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('demo-patient', ['patient']);
    router = TestBed.inject(Router);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('links the Pharmacist overview to its dashboard', async () => {
    roles.setAccountRoles('sample-pharmacist', ['pharmacist']);
    fixture.detectChanges();
    await fixture.whenStable();
    const link = fixture.nativeElement.querySelector(
      '.sidebar a[href="/workspace/pharmacist/dashboard"]',
    ) as HTMLAnchorElement | null;
    expect(link?.textContent).toContain('Overview');
    expect(fixture.componentInstance.navigation()[0].path).toBe('/workspace/pharmacist/dashboard');
  });

  it('shows role-based navigation and passes the active role to the header', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.workspace-label')).toBeNull();
    expect(element.querySelector('.breadcrumb-home')?.textContent).toContain('Patient Workspace');
    expect(element.querySelector('.breadcrumb-home')?.getAttribute('href')).toBe('/workspace');
    expect(element.querySelector('.user-summary-trigger')?.textContent).toContain('Patient');
    const profileLink = element.querySelector('a[href="/workspace/patient/profile"]');

    expect(profileLink?.textContent).toContain('My profile');
    expect(
      element.querySelector('.sidebar a[href="/workspace/patient/notifications"]'),
    ).not.toBeNull();
    expect(element.querySelector('.sidebar a[href="/workspace/patient/settings"]')).not.toBeNull();
    expect(element.querySelector('button.patient-notifications-link')).not.toBeNull();
    expect(element.querySelector('a[href="/workspace/professional-verification"]')).not.toBeNull();
    expect(element.querySelector('nav[aria-label="Patient navigation"]')).not.toBeNull();
    expect(element.querySelector('nav a[href="/workspace/patient/medications"]')).not.toBeNull();
    expect(element.querySelector('nav a[href="/workspace/patient/history"]')).not.toBeNull();
    expect(element.querySelector('nav a[href="/workspace/fhir-exports"]')?.textContent).toContain(
      'Export health data (FHIR)',
    );
    expect(
      element.querySelector('a[href="/workspace/professional-verification"]')?.textContent,
    ).toContain('Apply as Healthcare Professional');
    expect(
      element.querySelector('.sidebar a[href="/workspace/patient/medicine-schedule"]'),
    ).not.toBeNull();

    const headings = Array.from(element.querySelectorAll('.nav-section-heading')).map((el) =>
      el.textContent?.trim(),
    );
    expect(headings).toEqual([
      'Daily Care',
      'Prescriptions',
      'Health Records',
      'Access & Requests',
    ]);

    const toggle = element.querySelector('.nav-section-toggle') as HTMLButtonElement | null;
    expect(toggle?.textContent).toContain('Account & Advanced');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    toggle?.click();
    fixture.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
  });

  it.each(['Doctor', 'Pharmacist', 'Lab Staff'] as const)(
    'links %s to the professional verification application',
    async (role) => {
      const roleCodes = {
        Doctor: 'doctor',
        Pharmacist: 'pharmacist',
        'Lab Staff': 'lab_staff',
      };

      roles.setAccountRoles('demo-professional', [roleCodes[role]]);
      fixture.detectChanges();
      await fixture.whenStable();
      const link = fixture.nativeElement.querySelector(
        'a[href="/workspace/professional-verification"]',
      ) as HTMLAnchorElement | null;
      expect(link).not.toBeNull();
      expect(link?.textContent).toContain('Verification');
      expect(
        fixture.nativeElement.querySelector('nav[aria-label="Patient navigation"]'),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector('a[href="/workspace/doctor/verification"]'),
      ).toBeNull();
    },
  );

  it('shows the vaccination entry link in the Doctor navigation', async () => {
    roles.setAccountRoles('demo-doctor', ['doctor']);
    fixture.detectChanges();
    await fixture.whenStable();

    const link = fixture.nativeElement.querySelector(
      'a[href="/workspace/doctor/vaccinations"]',
    ) as HTMLAnchorElement | null;

    expect(link).not.toBeNull();
    expect(link?.textContent).toContain('Vaccinations');
    expect(
      fixture.nativeElement.querySelector('nav a[href="/workspace/fhir-exports"]'),
    ).not.toBeNull();
  });

  it('keeps the mobile menu and role selection coordinated across child components', async () => {
    roles.setAccountRoles('demo-multi-role', ['patient', 'doctor']);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    (element.querySelector('.menu-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.menuOpen).toBe(true);
    expect(element.querySelector('.menu-button')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.sidebar')?.classList).toContain('open');

    (element.querySelector('.user-summary-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    (
      element.querySelector('.switch-profile-item[data-profile="Doctor"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(roles.activeRole()).toBe('Doctor');
    expect(fixture.componentInstance.menuOpen).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/workspace']);
    expect(element.querySelector('.user-summary')?.textContent).toContain('Doctor account');
  });

  it('closes the mobile navigation when the scrim is selected', () => {
    const element = fixture.nativeElement as HTMLElement;
    (element.querySelector('.menu-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (element.querySelector('.sidebar-scrim') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.menuOpen).toBe(false);
    expect(element.querySelector('.sidebar-scrim')).toBeNull();
    expect(element.querySelector('.menu-button')?.getAttribute('aria-expanded')).toBe('false');
  });
});
