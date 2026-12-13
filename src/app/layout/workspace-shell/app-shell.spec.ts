import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { AppShell } from './app-shell';
import { AuthService } from '../../core/auth.service';
import { vi } from 'vitest';

@Component({ template: '<h1>Workspace test page</h1>' })
class WorkspaceTestPage {}

describe('AppShell', () => {
  let fixture: ComponentFixture<AppShell>;
  let roles: ActiveRoleService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([
          { path: 'workspace/doctor/patients', component: WorkspaceTestPage },
          { path: 'workspace/doctor/medicines', component: WorkspaceTestPage },
        ]),
        {
          provide: AuthService,
          useValue: {
            logout: vi.fn().mockResolvedValue(undefined),
            getOwnProfile: vi.fn().mockRejectedValue(new Error('No signed-in fixture')),
          },
        },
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
    expect(
      element.querySelector('.sidebar-bottom a[href="/workspace/patient/profile"]')?.textContent,
    ).toContain('My profile');
    expect(
      element.querySelector('.sidebar a[href="/workspace/patient/notifications"]'),
    ).not.toBeNull();
    expect(
      element.querySelector('.sidebar-bottom a[href="/workspace/patient/settings"]')?.textContent,
    ).toContain('Settings');
    expect(element.querySelector('button.patient-notifications-link')).not.toBeNull();
    expect(element.querySelector('nav[aria-label="Patient navigation"]')).not.toBeNull();
    expect(element.querySelector('nav a[href="/workspace/patient/medications"]')).not.toBeNull();
    expect(element.querySelector('nav a[href="/workspace/patient/history"]')).not.toBeNull();

    const headings = Array.from(element.querySelectorAll('.nav-section-heading')).map((el) =>
      el.textContent?.trim(),
    );
    expect(headings).toEqual([
      'Daily Care',
      'Prescriptions',
      'Health Records',
      'Access & Requests',
    ]);
    expect(element.querySelector('.nav-section-toggle')).toBeNull();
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

  it('scopes the workspace theme to the Doctor role and exposes every doctor destination', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.doctor-workspace')).toBeNull();
    roles.setAccountRoles('demo-multi-role', ['doctor', 'patient']);
    roles.setActiveRole('Doctor');
    fixture.detectChanges();

    expect(element.querySelector('.doctor-workspace main.doctor-workspace-content')).toBeTruthy();
    const labels = Array.from(
      element.querySelectorAll('.primary-navigation a span:last-child'),
      (label) => label.textContent?.trim().replace(/\s+/g, ' '),
    );
    expect(labels).toEqual([
      'Overview',
      'Patients',
      'Patient records',
      'Medication summary',
      'Prescriptions',
      'Issue prescription (preview)',
      'Evidence review',
      'Medicine catalogue',
      'Correction requests',
      'Vaccinations',
      'FHIR exports',
      'My QR code',
      'Verification',
      'Notifications',
    ]);

    roles.setActiveRole('Patient');
    fixture.detectChanges();
    expect(element.querySelector('.doctor-workspace-content')).toBeNull();
  });

  it('keeps the Doctor workspace shell and animates only when the route path changes', async () => {
    roles.setAccountRoles('demo-doctor', ['doctor']);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const content = element.querySelector<HTMLElement>('main.doctor-workspace-content')!;
    const cancel = vi.fn();
    const animate = vi.fn().mockReturnValue({ cancel });
    Object.defineProperty(content, 'animate', { value: animate });

    content.scrollTop = 120;
    await router.navigateByUrl('/workspace/doctor/patients');
    expect(content.scrollTop).toBe(0);
    expect(animate).toHaveBeenCalledTimes(1);

    content.scrollTop = 80;
    await router.navigateByUrl('/workspace/doctor/patients?view=active');
    expect(content.scrollTop).toBe(80);
    expect(animate).toHaveBeenCalledTimes(1);

    await router.navigateByUrl('/workspace/doctor/medicines');
    expect(content.scrollTop).toBe(0);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(element.querySelector('main.doctor-workspace-content')).toBe(content);
  });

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
