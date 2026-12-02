import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PatientNotificationStore } from './patient-notification.store';

const records = [
  {
    id: 'notice-dose-1',
    user_id: 'patient-a',
    notification_type: 'dose_reminder',
    title: 'Medication reminder',
    body: 'A scheduled medicine dose is due.',
    related_type: 'dose_occurrence',
    related_id: 'dose-1',
    created_at: '2026-12-02T10:00:00Z',
    read_at: null,
  },
  {
    id: 'notice-report-1',
    user_id: 'patient-a',
    notification_type: 'report_accepted',
    title: 'Report available',
    body: 'A report is available.',
    related_type: 'report',
    related_id: 'report-1',
    created_at: '2026-12-02T09:00:00Z',
    read_at: '2026-12-02T09:10:00Z',
  },
];

describe('PatientNotificationStore', () => {
  let getAuthorized: ReturnType<typeof vi.fn>;
  let postAuthorizedWithoutBody: ReturnType<typeof vi.fn>;
  let roles: ActiveRoleService;
  let store: PatientNotificationStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    getAuthorized = vi.fn().mockImplementation(async (path: string) => {
      if (path.includes('unread=true')) {
        return { items: [records[0]], page: 1, page_size: 1, total: 1 };
      }
      return { items: records, page: 1, page_size: 100, total: records.length };
    });
    postAuthorizedWithoutBody = vi.fn().mockResolvedValue({
      ...records[0],
      read_at: '2026-12-02T10:05:00Z',
    });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { getAuthorized, postAuthorizedWithoutBody },
        },
      ],
    });
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('patient-a', ['patient']);
    store = TestBed.inject(PatientNotificationStore);
  });

  it('loads every page from the authenticated API and maps contract records to the patient list', async () => {
    getAuthorized.mockImplementation(async (path: string) => {
      if (path.includes('unread=true')) {
        return { items: [records[0]], page: 1, page_size: 1, total: 1 };
      }
      if (path.includes('page=1')) {
        return { items: [records[0]], page: 1, page_size: 1, total: 2 };
      }
      return { items: [records[1]], page: 2, page_size: 1, total: 2 };
    });

    const items = await store.listFor('patient-a');

    expect(getAuthorized).toHaveBeenCalledWith('me/notifications?page=1&page_size=100');
    expect(getAuthorized).toHaveBeenCalledWith('me/notifications?page=2&page_size=100');
    expect(items.map((item) => item.id)).toEqual(['notice-dose-1', 'notice-report-1']);
    expect(items[0]).toMatchObject({
      category: 'medication',
      icon: 'medication',
      path: '/workspace/patient/medications',
      read: false,
    });
    expect(items[1]).toMatchObject({
      category: 'reports',
      icon: 'description',
      path: '/workspace/patient/reports',
      read: true,
    });
    expect(store.unreadCount()).toBe(1);
  });

  it('uses the unread filter total for the header and refreshes it after a single successful read', async () => {
    await store.listFor('patient-a');
    expect(store.unreadCount()).toBe(1);

    await Promise.all([
      store.markRead('patient-a', 'notice-dose-1'),
      store.markRead('patient-a', 'notice-dose-1'),
    ]);

    expect(postAuthorizedWithoutBody).toHaveBeenCalledTimes(1);
    expect(postAuthorizedWithoutBody).toHaveBeenCalledWith('notifications/notice-dose-1/read');
    expect(store.notifications().find((item) => item.id === 'notice-dose-1')?.read).toBe(true);
    expect(store.unreadCount()).toBe(0);
    await store.markRead('patient-a', 'notice-dose-1');
    expect(postAuthorizedWithoutBody).toHaveBeenCalledTimes(1);
  });

  it('keeps confirmed reads and new notifications when refresh finishes after a successful read', async () => {
    await store.listFor('patient-a');
    let resolveStaleList!: (value: unknown) => void;
    getAuthorized.mockImplementationOnce(
      () => new Promise((resolve) => (resolveStaleList = resolve)),
    );
    const staleRefresh = store.listFor('patient-a');
    const newRecord = {
      ...records[0],
      id: 'notice-dose-2',
      title: 'New medication reminder',
      related_id: 'dose-2',
      created_at: '2026-12-02T10:10:00Z',
    };

    await store.markRead('patient-a', 'notice-dose-1');
    resolveStaleList({
      items: [...records, newRecord],
      page: 1,
      page_size: 100,
      total: records.length + 1,
    });
    const refreshedItems = await staleRefresh;

    expect(refreshedItems.find((item) => item.id === 'notice-dose-1')?.read).toBe(true);
    expect(refreshedItems.find((item) => item.id === 'notice-dose-2')).toMatchObject({
      title: 'New medication reminder',
      read: false,
    });
    expect(store.notifications().find((item) => item.id === 'notice-dose-1')?.read).toBe(true);
    expect(store.notifications().map((item) => item.id)).toEqual([
      'notice-dose-1',
      'notice-report-1',
      'notice-dose-2',
    ]);
    expect(store.unreadCount()).toBe(1);
  });

  it('keeps the unread badge after an older unread-count response arrives later', async () => {
    await store.listFor('patient-a');
    let resolveStaleCount!: (value: unknown) => void;
    getAuthorized.mockImplementationOnce(
      () => new Promise((resolve) => (resolveStaleCount = resolve)),
    );
    const refreshUnread = (
      store as unknown as { refreshUnreadFor: (accountId: string) => Promise<void> }
    ).refreshUnreadFor.bind(store);
    const staleRefresh = refreshUnread('patient-a');

    await store.markRead('patient-a', 'notice-dose-1');
    resolveStaleCount({ items: [records[0]], page: 1, page_size: 1, total: 1 });
    await staleRefresh;

    expect(store.unreadCount()).toBe(0);
  });

  it('clears the previous account immediately and ignores a stale list response after switching accounts', async () => {
    let resolveOldList!: (value: unknown) => void;
    getAuthorized.mockImplementation((path: string) => {
      if (path.includes('unread=true')) {
        return Promise.resolve({ items: [], page: 1, page_size: 1, total: 0 });
      }
      return new Promise((resolve) => (resolveOldList = resolve));
    });
    const oldRequest = store.listFor('patient-a');

    roles.setAccountRoles('patient-b', ['patient']);
    expect(store.notifications()).toEqual([]);
    expect(store.unreadCount()).toBeNull();

    resolveOldList({ items: records, page: 1, page_size: 100, total: records.length });
    expect(await oldRequest).toEqual([]);
    expect(store.notifications()).toEqual([]);
    expect(store.unreadCount()).toBe(0);
  });

  it('rejects requests for an account other than the active patient', async () => {
    await expect(store.listFor('patient-b')).rejects.toThrow('Please sign in');
    await expect(store.markRead('patient-b', 'notice-dose-1')).rejects.toThrow('Please sign in');
  });

  it('does not replace the last confirmed unread count when a refresh fails', async () => {
    await store.listFor('patient-a');
    expect(store.unreadCount()).toBe(1);
    getAuthorized.mockRejectedValueOnce(new Error('service unavailable'));
    await expect(store.listFor('patient-a')).rejects.toThrow('service unavailable');
    expect(store.unreadCount()).toBe(1);
  });
});
