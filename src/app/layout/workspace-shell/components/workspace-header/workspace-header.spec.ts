import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { of } from 'rxjs';
import { PatientNotificationStore } from '../../../../features/patients/pages/patient-notifications/patient-notification.store';
import { WorkspaceHeader } from './workspace-header';

describe('WorkspaceHeader', () => {
  it.each(['Patient', 'Doctor', 'Pharmacist', 'Lab Staff', 'Admin'] as const)(
    'shows an accessible logout option for the %s workspace',
    async (activeRole) => {
      await TestBed.configureTestingModule({
        imports: [WorkspaceHeader],
        providers: [
          provideRouter([]),
          {
            provide: PatientNotificationStore,
            useValue: { unreadCount: signal<number | null>(0) },
          },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(WorkspaceHeader);
      fixture.componentRef.setInput('activeRole', activeRole);
      fixture.detectChanges();

      const logout = fixture.nativeElement.querySelector('.logout-button') as HTMLButtonElement;
      expect(logout.getAttribute('aria-label')).toBe('Log out');
      expect(logout.querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe(
        'logout',
      );
    },
  );

  it('exposes the patient notification bell as a keyboard-accessible route link', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceHeader],
      providers: [
        provideRouter([]),
        {
          provide: PatientNotificationStore,
          useValue: { unreadCount: signal<number | null>(3) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.detectChanges();
    await fixture.whenStable();

    const link = fixture.nativeElement.querySelector(
      '.patient-notifications-link',
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/workspace/patient/notifications');
    expect(link.getAttribute('aria-label')).toBe('Notifications, 3 unread');
    expect(elementCount(link)).toBe('3');
    link.focus();
    expect(document.activeElement).toBe(link);
  });

  it('shows the signed-in doctor profile name and matching initials', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceHeader],
      providers: [
        provideRouter([]),
        { provide: PatientNotificationStore, useValue: { unreadCount: signal(0) } },
        {
          provide: AuthService,
          useValue: {
            getOwnProfile: vi.fn().mockResolvedValue({
              user: { id: 'doctor-b', display_name: 'Dr. Sam Silva' },
              roles: ['doctor'],
            }),
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(ActiveRoleService).setAccountRoles('doctor-b', ['doctor']);
    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Doctor');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('.doctor-account-name strong').textContent.trim(),
      ).toBe('Dr. Sam Silva');
      expect(fixture.nativeElement.querySelector('.avatar').textContent.trim()).toBe('SS');
    });
  });

  it('renders its content and controls', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const data = {
      page: 'home',
      title: 'Example title',
      description: 'Example description',
      code: '403',
    };
    await TestBed.configureTestingModule({
      imports: [WorkspaceHeader],
      providers: [
        provideRouter([]),
        {
          provide: PatientNotificationStore,
          useValue: { unreadCount: signal<number | null>(0) },
        },
        {
          provide: ActivatedRoute,
          useValue: { data: of(data), queryParams: of({}), snapshot: { data } },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Doctor');
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.user-summary')?.textContent).toContain('Doctor account');
    let toggled = false;
    fixture.componentInstance.menuToggle.subscribe(() => (toggled = true));
    (element.querySelector('.menu-button') as HTMLButtonElement).click();
    expect(toggled).toBe(true);
  });
});

function elementCount(link: HTMLAnchorElement): string {
  return link.querySelector('.notification-count')?.textContent?.trim() ?? '';
}
