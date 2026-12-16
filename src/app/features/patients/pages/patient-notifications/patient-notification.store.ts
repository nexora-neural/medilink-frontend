import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { exhaustMap, filter, fromEvent, merge, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';

export type PatientNotificationCategory = 'medication' | 'reports' | 'account';

export interface PatientNotification {
  id: string;
  category: PatientNotificationCategory;
  icon: string;
  title: string;
  body: string;
  time: string;
  createdAt: string;
  path: string | null;
  read: boolean;
}

interface NotificationRecord {
  id: string;
  user_id: string;
  notification_type: string;
  title: string;
  body: string;
  related_type: string | null;
  related_id: string | null;
  created_at: string;
  read_at: string | null;
}

interface NotificationPage {
  items: NotificationRecord[];
  page: number;
  page_size: number;
  total: number;
}

@Injectable({ providedIn: 'root' })
export class PatientNotificationStore {
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auth = inject(AuthService);
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
  private activeAccountId: string | null = null;
  private listRequestVersion = 0;
  private unreadRequestVersion = 0;
  private readonly readsInFlight = new Set<string>();
  private readonly confirmedReadIds = new Map<string, Set<string>>();

  readonly notifications = signal<PatientNotification[]>([]);
  readonly unreadCount = signal<number | null>(null);
  readonly markingIds = signal<ReadonlySet<string>>(new Set());

  constructor() {
    this.roles.accountChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clear());
    this.roles.workspaceChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncActiveAccount());
    this.syncActiveAccount();
    if (isPlatformBrowser(this.platformId)) {
      merge(timer(15_000, 15_000), fromEvent(this.document, 'visibilitychange'))
        .pipe(
          filter(() => this.document.visibilityState === 'visible' && this.supportsActiveRole()),
          exhaustMap(async () => {
            const accountId = this.roles.activeAccountId();
            if (accountId) await this.refreshUnreadFor(accountId);
          }),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe();
    }
  }

  async listFor(accountId: string | null): Promise<PatientNotification[]> {
    const ownerId = this.requireNotificationAccount(accountId);
    this.activeAccountId = ownerId;
    const version = ++this.listRequestVersion;
    const records = await this.fetchAllNotifications();

    if (!this.isCurrent(ownerId)) return [];
    if (version !== this.listRequestVersion) return this.notifications();

    const confirmedReadIds = this.confirmedReadIds.get(ownerId);
    const items = records.map((record) => {
      const item = this.toPatientNotification(record);
      return confirmedReadIds?.has(item.id) && !item.read ? { ...item, read: true } : item;
    });
    this.notifications.set(items);
    this.unreadRequestVersion += 1;
    this.unreadCount.set(items.filter((item) => !item.read).length);
    return items;
  }

  async markRead(accountId: string | null, notificationId: string): Promise<void> {
    const ownerId = this.requireNotificationAccount(accountId);
    const inFlightKey = ownerId + ':' + notificationId;
    if (this.readsInFlight.has(inFlightKey)) return;
    if (this.notifications().some((item) => item.id === notificationId && item.read)) return;

    this.readsInFlight.add(inFlightKey);
    this.markingIds.update((ids) => new Set(ids).add(notificationId));
    try {
      const result = await this.auth.postAuthorizedWithoutBody<NotificationRecord>(
        'notifications/' + encodeURIComponent(notificationId) + '/read',
      );
      if (!this.isCurrent(ownerId)) return;
      if (!result || result.read_at === null) {
        throw new Error('The read response did not confirm the state change.');
      }

      // A late list response may be stale for this item, but can still contain new notifications.
      // Keep its new records and overlay the read state confirmed by this successful mutation.
      const confirmedReadIds = this.confirmedReadIds.get(ownerId) ?? new Set<string>();
      confirmedReadIds.add(notificationId);
      this.confirmedReadIds.set(ownerId, confirmedReadIds);
      this.unreadRequestVersion += 1;

      let changedUnread = false;
      this.notifications.update((items) =>
        items.map((item) => {
          if (item.id !== notificationId) return item;
          changedUnread = !item.read;
          return { ...item, read: result.read_at !== null };
        }),
      );
      if (changedUnread && this.unreadCount() !== null) {
        this.unreadCount.update((count) => (count === null ? null : Math.max(0, count - 1)));
      }
    } finally {
      this.readsInFlight.delete(inFlightKey);
      this.markingIds.update((ids) => {
        const next = new Set(ids);
        next.delete(notificationId);
        return next;
      });
    }
  }

  isMarking(notificationId: string): boolean {
    return this.markingIds().has(notificationId);
  }

  private async fetchAllNotifications(): Promise<NotificationRecord[]> {
    const items: NotificationRecord[] = [];
    const pageSize = 100;
    let total = Number.POSITIVE_INFINITY;

    for (let page = 1; items.length < total; page += 1) {
      const response = await this.auth.getAuthorized<NotificationPage>(
        'me/notifications?page=' + page + '&page_size=' + pageSize,
      );
      if (
        !response ||
        !Array.isArray(response.items) ||
        !Number.isInteger(response.total) ||
        !Number.isInteger(response.page_size) ||
        response.page_size < 1
      ) {
        throw new Error('The notification response did not match the API contract.');
      }
      items.push(...response.items);
      total = response.total;
      if (response.items.length === 0) break;
    }
    return items;
  }

  private async refreshUnreadFor(accountId: string): Promise<void> {
    if (!this.isCurrent(accountId)) return;
    const version = ++this.unreadRequestVersion;
    try {
      const response = await this.auth.getAuthorized<NotificationPage>(
        'me/notifications?page=1&page_size=1&unread=true',
      );
      if (!this.isCurrent(accountId) || version !== this.unreadRequestVersion) return;
      if (!Number.isInteger(response.total) || response.total < 0) {
        throw new Error('The unread notification count did not match the API contract.');
      }
      this.unreadCount.set(response.total);
    } catch {
      // Keep the last confirmed badge count. The full list reports load failures explicitly.
    }
  }

  private syncActiveAccount(): void {
    const accountId = this.roles.activeAccountId();
    if (accountId && this.supportsActiveRole()) {
      this.activeAccountId = accountId;
      void this.refreshUnreadFor(accountId);
      return;
    }
    this.clear();
  }

  private clear(): void {
    this.activeAccountId = null;
    this.listRequestVersion += 1;
    this.unreadRequestVersion += 1;
    this.confirmedReadIds.clear();
    this.notifications.set([]);
    this.unreadCount.set(null);
    this.markingIds.set(new Set());
  }

  private supportsActiveRole(): boolean {
    return this.roles.activeRole() === 'Patient' || this.roles.activeRole() === 'Doctor';
  }

  private requireNotificationAccount(accountId: string | null): string {
    if (
      !accountId?.trim() ||
      accountId !== this.roles.activeAccountId() ||
      !this.supportsActiveRole()
    ) {
      throw new Error('Please sign in to view your notifications.');
    }
    return accountId;
  }

  private isCurrent(accountId: string): boolean {
    return (
      this.activeAccountId === accountId &&
      this.roles.activeAccountId() === accountId &&
      this.supportsActiveRole()
    );
  }

  private toPatientNotification(record: NotificationRecord): PatientNotification {
    const type = record.notification_type.toLowerCase();
    const medication = type === 'dose_reminder' || record.related_type === 'dose_occurrence';
    const report = type.startsWith('report') || record.related_type === 'report';
    const createdAt = new Date(record.created_at);
    const time = Number.isNaN(createdAt.getTime())
      ? 'Date unavailable'
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
          createdAt,
        );

    return {
      id: record.id,
      category: medication ? 'medication' : report ? 'reports' : 'account',
      icon: medication ? 'medication' : report ? 'description' : 'notifications',
      title: record.title,
      body: record.body,
      time,
      createdAt: record.created_at,
      path:
        this.roles.activeRole() !== 'Patient'
          ? null
          : medication
            ? '/workspace/patient/medications'
            : report
              ? '/workspace/patient/reports'
              : null,
      read: record.read_at !== null,
    };
  }
}
