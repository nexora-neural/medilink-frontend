import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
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
import { PatientNotification, PatientNotificationStore } from './patient-notification.store';

const NOTIFICATION_REFRESH_INTERVAL_MS = 15_000;

type NotificationPageState = 'loading' | 'ready' | 'error' | 'expired' | 'denied';

@Component({
  selector: 'app-patient-notifications',
  standalone: true,
  imports: [RouterLink, UiState, PageHeader, AppButton, AppCard],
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
  readonly refreshing = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private refreshRequestVersion = 0;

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
          this.roles.activeRole() === 'Patient' &&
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
    if (notification.read || this.store.isMarking(notification.id)) return;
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
