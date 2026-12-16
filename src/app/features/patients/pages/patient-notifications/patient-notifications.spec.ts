import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PatientNotification, PatientNotificationStore } from './patient-notification.store';
import { PatientNotifications } from './patient-notifications';

const doseNotification = {
  id: 'dose-notice',
  category: 'medication' as const,
  icon: 'medication',
  title: 'Medication reminder',
  body: 'A scheduled medicine dose is due.',
  time: 'Dec 2, 2026, 3:30 PM',
  createdAt: '2026-12-02T10:00:00Z',
  path: '/workspace/patient/medications',
  read: false,
};

const accountNotification = {
  id: 'account-notice',
  category: 'account' as const,
  icon: 'notifications',
  title: 'Account update',
  body: 'Your account was updated.',
  time: 'Dec 2, 2026, 2:30 PM',
  createdAt: '2026-12-02T09:00:00Z',
  path: null,
  read: true,
};

const reportNotification = {
  id: 'report-notice',
  category: 'reports' as const,
  icon: 'description',
  title: 'Report ready',
  body: 'Your laboratory report is ready to view.',
  time: 'Dec 1, 2026, 2:30 PM',
  createdAt: '2026-12-01T09:00:00Z',
  path: '/workspace/patient/reports',
  read: true,
};

describe('PatientNotifications', () => {
  let listFor: ReturnType<typeof vi.fn>;
  let markRead: ReturnType<typeof vi.fn>;
  let isMarking: ReturnType<typeof vi.fn>;
  let roles: ActiveRoleService;
  let store: {
    unreadCount: ReturnType<typeof signal<number | null>>;
    notifications: ReturnType<typeof signal<PatientNotification[]>>;
  };

  async function setup(
    list = vi.fn().mockResolvedValue([doseNotification, accountNotification]),
    fakeTimers = false,
    role = 'patient',
  ) {
    listFor = list;
    store = {
      unreadCount: signal<number | null>(1),
      notifications: signal([doseNotification, accountNotification]),
    };
    markRead = vi.fn().mockImplementation(async (_accountId: string, notificationId: string) => {
      store.notifications.update((items) =>
        items.map((item) => item.id === notificationId ? { ...item, read: true } : item),
      );
    });
    isMarking = vi.fn().mockReturnValue(false);

    await TestBed.configureTestingModule({
      imports: [PatientNotifications],
      providers: [
        provideRouter([]),
        {
          provide: PatientNotificationStore,
          useValue: { ...store, listFor, markRead, isMarking },
        },
      ],
    }).compileComponents();
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('patient-test-a', [role]);
    const fixture = TestBed.createComponent(PatientNotifications);
    if (fakeTimers) vi.useFakeTimers();
    fixture.detectChanges();
    if (fakeTimers) await Promise.resolve();
    else await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('automatically refreshes the doctor inbox while visible', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const fixture = await setup(vi.fn().mockResolvedValue([accountNotification]), true, 'doctor');
    try {
      expect(fixture.componentInstance.state()).toBe('ready');
      expect(listFor).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(listFor).toHaveBeenCalledTimes(2);
    } finally {
      fixture.destroy();
      visibility.mockRestore();
      vi.useRealTimers();
    }
  });

  it('loads account notifications and presents unread state and refresh controls', async () => {
    const fixture = await setup();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).not.toContain('Sample notifications');
    expect(element.textContent).not.toContain('This list shows notifications saved for your account');
    expect(element.querySelector('.preview-note')).toBeNull();
    expect(element.textContent).toContain('1 unread');
    expect(element.querySelector('.notification-row.unread')).not.toBeNull();
    expect(element.querySelector('[aria-label="Notification pages"]')).not.toBeNull();
    expect(
      element.querySelector('button[aria-label="Mark Medication reminder as read"]'),
    ).not.toBeNull();
    expect(listFor).toHaveBeenCalledWith('patient-test-a');
  });

  it('filters notifications by text, read state and type, and clears them', async () => {
    const fixture = await setup(vi.fn().mockResolvedValue([
      doseNotification,
      accountNotification,
      reportNotification,
    ]));
    const component = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.notification-filters')).not.toBeNull();
    component.setReadFilter('unread');
    expect(component.filteredNotifications().map((item) => item.id)).toEqual(['dose-notice']);

    component.setReadFilter('all');
    component.setCategoryFilter('reports');
    expect(component.filteredNotifications().map((item) => item.id)).toEqual(['report-notice']);
    component.searchText.set('laboratory');
    expect(component.filteredNotifications().map((item) => item.id)).toEqual(['report-notice']);
    component.searchText.set('missing');
    expect(component.filteredNotifications()).toHaveLength(0);

    component.resetFilters();
    fixture.detectChanges();
    expect(component.filtersActive()).toBe(false);
    expect(component.filteredNotifications()).toHaveLength(3);
    expect(element.querySelector('.clear-filter-inactive')).not.toBeNull();
  });

  it('paginates the filtered notification list and resets to the first page after filtering', async () => {
    const rows = Array.from({ length: 23 }, (_, index) => ({
      ...doseNotification,
      id: `notification-${index}`,
      title: `Reminder ${index}`,
      body: `Scheduled dose message ${index}`,
      time: `Dec ${index + 1}, 2026, 3:30 PM`,
      createdAt: `2026-12-${String(index + 1).padStart(2, '0')}T10:00:00Z`,
      read: index % 3 === 0,
    }));
    const fixture = await setup(vi.fn().mockResolvedValue(rows));
    const component = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('.notification-row')).toHaveLength(10);
    expect(element.querySelector('[aria-label="Notification pages"]')).not.toBeNull();
    element.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.currentPage()).toBe(2);
    expect(element.querySelectorAll('.notification-row')).toHaveLength(10);

    component.setReadFilter('unread');
    fixture.detectChanges();
    expect(component.currentPage()).toBe(1);
    expect(element.querySelectorAll('.notification-row')).toHaveLength(10);
    expect(component.filteredNotifications()).toHaveLength(15);
  });

  it('refreshes every 15 seconds while visible, pauses while hidden, and refreshes on return', async () => {
    const fixture = await setup(undefined, true);
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    listFor.mockClear();

    await vi.advanceTimersByTimeAsync(14_999);
    expect(listFor).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(listFor).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(listFor).toHaveBeenCalledTimes(2);

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(listFor).toHaveBeenCalledTimes(2);

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(listFor).toHaveBeenCalledTimes(3);
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(listFor).toHaveBeenCalledTimes(3);
    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('marks an unread item read only after the API action succeeds', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    const unread = component.notifications().find((item) => !item.read)!;

    await component.markRead(unread);
    fixture.detectChanges();
    expect(markRead).toHaveBeenCalledWith('patient-test-a', 'dose-notice');
    expect(component.unreadCount()).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('You’re all caught up');
    expect(fixture.nativeElement.textContent).toContain('marked as read');
  });

  it('marks all loaded notifications as read and synchronizes their state', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    await component.markAllAsRead();
    fixture.detectChanges();

    expect(markRead).toHaveBeenCalledWith('patient-test-a', 'dose-notice');
    expect(component.unreadCount()).toBe(0);
    expect(component.message()).toContain('1 notification marked as read');
  });

  it('keeps an item unread and reports an error when marking it as read fails', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    const unread = component.notifications().find((item) => !item.read)!;
    markRead
      .mockRejectedValueOnce(new Error('service unavailable'))
      .mockResolvedValueOnce(undefined);

    await component.markRead(unread);
    fixture.detectChanges();

    expect(component.notifications().find((item) => item.id === unread.id)?.read).toBe(false);
    expect(component.unreadCount()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('could not be marked as read');
    expect(component.message()).toBe('Notifications refreshed.');

    await component.markRead(unread);
    fixture.detectChanges();
    expect(component.notifications().find((item) => item.id === unread.id)?.read).toBe(true);
    expect(component.unreadCount()).toBe(0);
    expect(component.message()).toContain('marked as read');
  });

  it('shows an empty state only after the API returns an empty page', async () => {
    const fixture = await setup();
    listFor.mockResolvedValueOnce([]);
    await fixture.componentInstance.refresh();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No notifications yet');
    expect(fixture.nativeElement.querySelector('.notification-list')).toBeNull();
  });

  it('shows a service error separately from an empty inbox and retries successfully', async () => {
    const failingList = vi
      .fn()
      .mockRejectedValueOnce(new Error('service unavailable'))
      .mockResolvedValueOnce([doseNotification]);
    const fixture = await setup(failingList);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Notifications are unavailable');
    const retry = fixture.nativeElement.querySelector('app-ui-state button') as HTMLButtonElement;
    retry.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(listFor).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('Medication reminder');
  });

  it.each([
    [401, 'expired', 'Your session has expired'],
    [403, 'denied', 'Access denied'],
  ] as const)(
    'shows the correct authorization state for HTTP %s',
    async (status, state, message) => {
      const fixture = await setup(vi.fn().mockRejectedValue(new HttpErrorResponse({ status })));
      const element = fixture.nativeElement as HTMLElement;

      expect(fixture.componentInstance.state()).toBe(state);
      expect(element.textContent).toContain(message);
      expect(element.textContent).not.toContain('service could not be reached');
      expect(element.querySelector('.notification-list')).toBeNull();
      expect(element.querySelector('a[href="/login"]') !== null).toBe(status === 401);
    },
  );

  it('clears the previous account list immediately when the account changes', async () => {
    const fixture = await setup();
    let resolveAccountB!: (value: unknown) => void;
    listFor.mockImplementationOnce(() => new Promise((resolve) => (resolveAccountB = resolve)));

    roles.setAccountRoles('patient-test-b', ['patient']);
    expect(fixture.componentInstance.notifications()).toEqual([]);
    expect(fixture.componentInstance.state()).toBe('loading');

    resolveAccountB([accountNotification]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(listFor).toHaveBeenLastCalledWith('patient-test-b');
    expect(fixture.componentInstance.notifications()).toEqual([accountNotification]);
  });

  it('keeps controls keyboard focusable with descriptive accessible names', async () => {
    const fixture = await setup();
    const element = fixture.nativeElement as HTMLElement;
    const refresh = element.querySelector<HTMLButtonElement>('app-button button[aria-busy]')!;
    const firstLink = element.querySelector<HTMLAnchorElement>('.notification-copy a')!;

    refresh.focus();
    expect(document.activeElement).toBe(refresh);
    firstLink.focus();
    expect(document.activeElement).toBe(firstLink);
    expect(firstLink.getAttribute('aria-label')).toContain('Medication reminder');
  });
});
