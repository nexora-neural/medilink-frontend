import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { fromEvent, merge, timer } from 'rxjs';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import {
  PatientNotification,
  PatientNotificationCategory,
  PatientNotificationStore,
} from './patient-notification.store';

const NOTIFICATION_REFRESH_INTERVAL_MS = 15_000;

type NotificationPageState = 'loading' | 'ready' | 'error' | 'expired' | 'denied';
type NotificationReadFilter = 'all' | 'unread' | 'read';
type NotificationCategoryFilter = 'all' | PatientNotificationCategory;

@Component({
  selector: 'app-patient-notifications',
  standalone: true,
  imports: [RouterLink, UiState, PageHeader, AppButton, AppCard, AppBadge, AppSelect, AppPagination],
  templateUrl: './patient-notifications.html',
  styleUrl: './patient-notifications.scss',
})
export class PatientNotifications implements OnInit {
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  readonly store = inject(PatientNotificationStore);

  readonly state = signal<NotificationPageState>('loading');
  readonly notifications = signal<PatientNotification[]>([]);
  readonly unreadCount = computed(
    () => this.notifications().filter((notification) => !notification.read).length,
  );
  readonly searchText = signal('');
  readonly readFilter = signal<NotificationReadFilter>('all');
  readonly categoryFilter = signal<NotificationCategoryFilter>('all');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly pageSizeOptions: readonly number[] = [10, 20, 50];
  readonly readFilterOptions: readonly SelectOption[] = [
    { value: 'all', label: 'All notifications' },
    { value: 'unread', label: 'Unread' },
    { value: 'read', label: 'Read' },
  ];
  readonly categoryFilterOptions: readonly SelectOption[] = [
    { value: 'all', label: 'All types' },
    { value: 'medication', label: 'Medication' },
    { value: 'reports', label: 'Reports' },
    { value: 'account', label: 'Account' },
  ];
  readonly filteredNotifications = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase();
    const readFilter = this.readFilter();
    const categoryFilter = this.categoryFilter();
    return this.notifications().filter((notification) => {
      const matchesSearch =
        !query || `${notification.title} ${notification.body}`.toLocaleLowerCase().includes(query);
      const matchesRead =
        readFilter === 'all' || (readFilter === 'unread' ? !notification.read : notification.read);
      const matchesCategory = categoryFilter === 'all' || notification.category === categoryFilter;
      return matchesSearch && matchesRead && matchesCategory;
    });
  });
  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredNotifications().length / this.pageSize())),
  );
  readonly currentPage = computed(() => Math.min(this.page(), this.totalPages()));
  readonly pagedNotifications = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    return this.filteredNotifications().slice(start, start + this.pageSize());
  });
  readonly showingStart = computed(() =>
    this.filteredNotifications().length ? (this.currentPage() - 1) * this.pageSize() + 1 : 0,
  );
  readonly showingEnd = computed(() =>
    Math.min(this.currentPage() * this.pageSize(), this.filteredNotifications().length),
  );
  readonly filtersActive = computed(
    () =>
      !!this.searchText().trim() ||
      this.readFilter() !== 'all' ||
      this.categoryFilter() !== 'all',
  );
  readonly refreshing = signal(false);
  readonly markingAll = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private refreshRequestVersion = 0;

  setSearchText(value: string): void {
    this.searchText.set(value);
    this.page.set(1);
  }

  setReadFilter(value: string): void {
    if (this.readFilterOptions.some((option) => option.value === value)) {
      this.readFilter.set(value as NotificationReadFilter);
      this.page.set(1);
    }
  }

  setCategoryFilter(value: string): void {
    if (this.categoryFilterOptions.some((option) => option.value === value)) {
      this.categoryFilter.set(value as NotificationCategoryFilter);
      this.page.set(1);
    }
  }

  resetFilters(): void {
    this.searchText.set('');
    this.readFilter.set('all');
    this.categoryFilter.set('all');
    this.page.set(1);
  }

  setPage(value: number): void {
    this.page.set(Math.min(Math.max(Math.trunc(value), 1), this.totalPages()));
  }

  setPageSize(value: number): void {
    if (!this.pageSizeOptions.includes(value)) return;
    this.pageSize.set(value);
    this.page.set(1);
  }

  constructor() {
    this.roles.accountChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.resetForAccountChange());
  }

  ngOnInit(): void {
    void this.refresh();
    if (!isPlatformBrowser(this.platformId)) return;

    merge(
      timer(NOTIFICATION_REFRESH_INTERVAL_MS, NOTIFICATION_REFRESH_INTERVAL_MS),
      fromEvent(this.document, 'visibilitychange'),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (
          this.document.visibilityState === 'visible' &&
          !this.refreshing() &&
          (this.roles.activeRole() === 'Patient' || this.roles.activeRole() === 'Doctor') &&
          (this.state() === 'ready' || this.state() === 'error')
        ) {
          void this.refresh(true);
        }
      });
  }

  async refresh(background = false): Promise<void> {
    const accountId = this.roles.activeAccountId();
    if (!accountId) {
      this.notifications.set([]);
      this.state.set('expired');
      this.error.set('Please sign in to view your notifications.');
      return;
    }

    const requestVersion = ++this.refreshRequestVersion;
    const initialLoad = this.state() === 'loading' || this.state() === 'error';
    this.refreshing.set(true);
    if (!background) {
      this.error.set('');
      this.message.set('');
    }
    if (initialLoad && !background) this.state.set('loading');

    try {
      const result = await this.store.listFor(accountId);
      if (
        requestVersion !== this.refreshRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
        return;
      }
      this.error.set('');
      this.notifications.set(result);
      this.state.set('ready');
      if (!background) this.message.set('Notifications refreshed.');
    } catch (error: unknown) {
      if (
        requestVersion !== this.refreshRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
        return;
      }
      const accessState = this.accessFailureState(error);
      if (accessState) {
        this.notifications.set([]);
        this.message.set('');
        this.error.set('');
        this.state.set(accessState);
        return;
      }
      this.error.set('Notifications could not be loaded. Please try again.');
      if (initialLoad) this.state.set('error');
    } finally {
      if (requestVersion === this.refreshRequestVersion) this.refreshing.set(false);
    }
  }

  async markRead(notification: PatientNotification): Promise<void> {
    if (notification.read || this.store.isMarking(notification.id) || this.markingAll()) return;
    const accountId = this.roles.activeAccountId();
    if (!accountId) return;

    this.error.set('');
    try {
      await this.store.markRead(accountId, notification.id);
      if (accountId !== this.roles.activeAccountId()) return;
      this.notifications.update((items) =>
        items.map((item) => (item.id === notification.id ? { ...item, read: true } : item)),
      );
      this.message.set(notification.title + ' marked as read.');
    } catch (error: unknown) {
      if (accountId === this.roles.activeAccountId()) {
        const accessState = this.accessFailureState(error);
        if (accessState) {
          this.notifications.set([]);
          this.message.set('');
          this.error.set('');
          this.state.set(accessState);
        } else {
          this.error.set('This notification could not be marked as read. Please try again.');
        }
      }
    }
  }

  async markAllAsRead(): Promise<void> {
    const accountId = this.roles.activeAccountId();
    const unread = this.notifications().filter((item) => !item.read);
    if (!accountId || !unread.length || this.markingAll()) return;

    this.markingAll.set(true);
    this.error.set('');
    const results = await Promise.allSettled(
      unread.map((item) => this.store.markRead(accountId, item.id)),
    );
    if (accountId !== this.roles.activeAccountId()) {
      this.markingAll.set(false);
      return;
    }
    this.notifications.set([...this.store.notifications()]);
    const failed = results.filter((result) => result.status === 'rejected');
    const succeeded = results.length - failed.length;
    this.markingAll.set(false);
    if (!failed.length) {
      this.message.set(`${succeeded} notification${succeeded === 1 ? '' : 's'} marked as read.`);
      return;
    }
    const accessError = failed.find(
      (result): result is PromiseRejectedResult =>
        result.status === 'rejected' && !!this.accessFailureState(result.reason),
    );
    if (accessError) {
      this.state.set(this.accessFailureState(accessError.reason) ?? 'error');
      this.notifications.set([]);
      return;
    }
    this.error.set('Some notifications could not be marked as read. Please try again.');
    if (succeeded) this.message.set(`${succeeded} notification${succeeded === 1 ? '' : 's'} marked as read.`);
  }

  private resetForAccountChange(): void {
    this.refreshRequestVersion += 1;
    this.notifications.set([]);
    this.error.set('');
    this.message.set('');
    this.refreshing.set(false);
    if (this.roles.activeAccountId()) {
      this.state.set('loading');
      void this.refresh();
    } else {
      this.state.set('expired');
      this.error.set('Please sign in to view your notifications.');
    }
  }

  private accessFailureState(error: unknown): 'expired' | 'denied' | null {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'expired';
      if (error.status === 403) return 'denied';
    }
    if (error instanceof Error && error.message.startsWith('Please sign in')) return 'expired';
    return null;
  }
}
