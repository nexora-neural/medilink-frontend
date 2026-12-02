import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PatientNotification, PatientNotificationStore } from './patient-notification.store';

type NotificationPageState = 'loading' | 'ready' | 'error';

@Component({
  selector: 'app-patient-notifications',
  standalone: true,
  imports: [RouterLink, UiState],
  templateUrl: './patient-notifications.html',
  styleUrl: './patient-notifications.scss',
})
export class PatientNotifications implements OnInit {
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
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
  }

  async refresh(): Promise<void> {
    const accountId = this.roles.activeAccountId();
    if (!accountId) {
      this.notifications.set([]);
      this.state.set('error');
      this.error.set('Please sign in to view your notifications.');
      return;
    }

    const requestVersion = ++this.refreshRequestVersion;
    const initialLoad = this.state() === 'loading' || this.state() === 'error';
    this.refreshing.set(true);
    this.error.set('');
    this.message.set('');
    if (initialLoad) this.state.set('loading');

    try {
      const result = await this.store.listFor(accountId);
      if (
        requestVersion !== this.refreshRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
        return;
      }
      this.notifications.set(result);
      this.state.set('ready');
      this.message.set('Notifications refreshed.');
    } catch {
      if (
        requestVersion !== this.refreshRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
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
    } catch {
      if (accountId === this.roles.activeAccountId()) {
        this.error.set('This notification could not be marked as read. Please try again.');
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
      this.state.set('error');
      this.error.set('Please sign in to view your notifications.');
    }
  }
}
