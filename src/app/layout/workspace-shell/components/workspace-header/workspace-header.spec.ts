import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PatientNotificationStore } from '../../../../features/patients/pages/patient-notifications/patient-notification.store';
import { WorkspaceHeader } from './workspace-header';

describe('WorkspaceHeader', () => {
  it.each(['Patient', 'Doctor', 'Pharmacist', 'Lab Staff', 'Admin'] as const)(
    'shows the workspace breadcrumb without a header logout button for the %s workspace',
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

      expect(fixture.nativeElement.querySelector('.logout-button')).toBeNull();
      expect(fixture.nativeElement.querySelector('.breadcrumb')?.textContent).toContain(
        `${activeRole} Workspace`,
      );
    },
  );

  it('shows the doctor unread badge, caps large counts and hides it when all are read', async () => {
    const unreadCount = signal<number | null>(2);
    await TestBed.configureTestingModule({
      imports: [WorkspaceHeader],
      providers: [
        provideRouter([]),
        { provide: PatientNotificationStore, useValue: { unreadCount } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Doctor');
    fixture.detectChanges();
    const bell = fixture.nativeElement.querySelector('.notification-link') as HTMLAnchorElement;
    expect(bell.getAttribute('href')).toBe('/workspace/doctor/notifications');
    expect(bell.getAttribute('aria-label')).toBe('Notifications, 2 unread');
    expect(elementCount(bell)).toBe('2');
    unreadCount.set(120);
    fixture.detectChanges();
    expect(elementCount(bell)).toBe('99+');
    expect(bell.getAttribute('aria-label')).toBe('Notifications, 120 unread');
    unreadCount.set(0);
    fixture.detectChanges();
    expect(bell.querySelector('.notification-count')).toBeNull();
    expect(bell.getAttribute('aria-label')).toBe('Notifications');
    unreadCount.set(null);
    fixture.detectChanges();
    expect(bell.querySelector('.notification-count')).toBeNull();
  });

  it('opens a recent notifications popover with a View all link when clicking the patient bell', async () => {
    const notifications = signal([
      {
        id: 'notif-1',
        category: 'reports' as const,
        icon: 'description',
        title: 'Report available',
        body: 'Your blood test report is ready to view.',
        time: '2m ago',
        createdAt: '2026-12-11T08:00:00Z',
        path: '/workspace/patient/reports',
        read: false,
      },
    ]);
    await TestBed.configureTestingModule({
      imports: [WorkspaceHeader],
      providers: [
        provideRouter([]),
        {
          provide: PatientNotificationStore,
          useValue: {
            unreadCount: signal<number | null>(3),
            notifications,
            listFor: vi.fn().mockResolvedValue(notifications()),
            markRead: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.detectChanges();
    await fixture.whenStable();

    const trigger = fixture.nativeElement.querySelector(
      '.patient-notifications-link',
    ) as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).toBe('Notifications, 3 unread');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(elementCount(trigger)).toBe('3');
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const popover = fixture.nativeElement.querySelector('.notifications-popover') as HTMLElement;
    expect(popover).not.toBeNull();
    expect(popover.textContent).toContain('Report available');
    const viewAll = popover.querySelector(
      'a.notifications-view-all[href="/workspace/patient/notifications"]',
    ) as HTMLAnchorElement | null;
    expect(viewAll?.textContent).toContain('View all notifications');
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

  it('shows the signed-in display name, clickable breadcrumb link, and profile dropdown menu', async () => {
    const logout = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [WorkspaceHeader],
      providers: [
        provideRouter([]),
        {
          provide: PatientNotificationStore,
          useValue: { unreadCount: signal<number | null>(0) },
        },
        {
          provide: AuthService,
          useValue: {
            getOwnProfile: vi.fn().mockResolvedValue({
              user: { display_name: 'Synthetic Patient', email: 'patient@medilink.lk' },
            }),
            logout,
          },
        },
      ],
    }).compileComponents();
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('patient-1', ['patient']);

    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const breadcrumbHome = element.querySelector('.breadcrumb-home') as HTMLAnchorElement;
    expect(breadcrumbHome.getAttribute('href')).toBe('/workspace');

    const profileTrigger = element.querySelector('.user-summary-trigger') as HTMLButtonElement;
    expect(profileTrigger.textContent).toContain('SP');
    expect(profileTrigger.textContent).toContain('Synthetic Patient');
    expect(profileTrigger.textContent).toContain('Patient');
    expect(element.querySelector('.role-chip')).toBeNull();

    profileTrigger.click();
    fixture.detectChanges();

    const dropdown = element.querySelector('.profile-dropdown') as HTMLElement;
    expect(dropdown).not.toBeNull();
    expect(dropdown.querySelector('.switch-profile-heading')?.textContent).toContain(
      'Switch profile',
    );
    expect(
      dropdown.querySelector('.switch-profile-item[data-profile="Patient"]')?.classList,
    ).toContain('active');
    expect(dropdown.querySelector('.profile-dropdown-header')?.textContent).toContain(
      'patient@medilink.lk',
    );
    expect(dropdown.querySelector('a[href="/workspace/profile"]')?.textContent).toContain(
      'My profile',
    );
    expect(
      dropdown.querySelector('a[href="/workspace/patient/notifications"]')?.textContent,
    ).toContain('Notifications');
    expect(dropdown.querySelector('a[href="/workspace/settings"]')?.textContent).toContain(
      'Settings',
    );
    expect(dropdown.querySelector('button.danger')?.textContent).toContain('Sign out');
  });

  it('switches profiles from the header Switch profile menu', async () => {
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
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('multi-1', ['patient', 'doctor']);

    const fixture = TestBed.createComponent(WorkspaceHeader);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.componentRef.setInput('roles', ['Patient', 'Doctor']);
    let selected: string | null = null;
    fixture.componentInstance.roleChange.subscribe((role) => (selected = role));
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.user-summary-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector(
        '.switch-profile-item[data-profile="Doctor"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(selected).toBe('Doctor');
    expect(fixture.componentInstance.profileMenuOpen()).toBe(false);
  });
});

function elementCount(trigger: HTMLElement): string {
  return trigger.querySelector('.notification-count')?.textContent?.trim() ?? '';
}
