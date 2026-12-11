import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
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

function elementCount(trigger: HTMLElement): string {
  return trigger.querySelector('.notification-count')?.textContent?.trim() ?? '';
}
