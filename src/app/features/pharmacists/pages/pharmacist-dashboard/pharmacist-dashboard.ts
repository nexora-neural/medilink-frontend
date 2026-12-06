import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PharmacistDashboardHeading } from './components/dashboard-heading/dashboard-heading';
import { PharmacistSummaryCards } from './components/pharmacist-summary-cards/pharmacist-summary-cards';
import { PrescriptionSharesPanel } from './components/prescription-shares-panel/prescription-shares-panel';
import { RecentDispensingPanel } from './components/recent-dispensing-panel/recent-dispensing-panel';
import { PharmacistDashboardStatusPanel } from './components/dashboard-status-panel/dashboard-status-panel';
import {
  PharmacistDashboardEvent,
  PharmacistDashboardShare,
  PharmacistDashboardState,
  PharmacistDashboardSummary,
} from './models/pharmacist-dashboard.models';
import {
  DashboardPermissionError,
  PharmacistDashboardApiService,
} from './pharmacist-dashboard-api.service';

@Component({
  selector: 'app-pharmacist-dashboard',
  standalone: true,
  imports: [
    PharmacistDashboardHeading,
    PharmacistSummaryCards,
    PrescriptionSharesPanel,
    RecentDispensingPanel,
    PharmacistDashboardStatusPanel,
  ],
  templateUrl: './pharmacist-dashboard.html',
  styleUrl: './pharmacist-dashboard.scss',
})
export class PharmacistDashboard {
  private readonly roles = inject(ActiveRoleService);
  private readonly api = inject(PharmacistDashboardApiService);
  private readonly destroyRef = inject(DestroyRef);
  private generation = 0;

  readonly pharmacistName = signal('Pharmacist');
  readonly state = signal<PharmacistDashboardState>('loading');

  readonly summary = signal<PharmacistDashboardSummary>({
    claimedShares: 0,
    dispensingEvents: 0,
    pharmacy: '—',
    verification: '—',
  });

  readonly shares = signal<PharmacistDashboardShare[]>([]);
  readonly events = signal<PharmacistDashboardEvent[]>([]);

  readonly blockedState = computed(() => {
    const state = this.state();

    return state === 'error' || state === 'denied' || state === 'expired' ? state : null;
  });

  constructor() {
    this.roles.workspaceChanges$.pipe(takeUntilDestroyed()).subscribe(() => void this.refresh());

    void this.refresh();
  }

  async refresh(): Promise<void> {
    const request = ++this.generation;

    this.pharmacistName.set('Pharmacist');
    this.summary.set({
      claimedShares: 0,
      dispensingEvents: 0,
      pharmacy: '-',
      verification: '-',
    });
    this.shares.set([]);
    this.events.set([]);

    const account = this.roles.activeAccountId();

    if (!account) {
      this.state.set('expired');
      return;
    }

    if (this.roles.activeRole() !== 'Pharmacist' || !this.roles.roles().includes('Pharmacist')) {
      this.state.set('denied');
      return;
    }

    this.state.set('loading');

    try {
      const data = await this.api.load(account, () => this.isCurrent(request, account));

      if (!this.isCurrent(request, account)) {
        return;
      }

      this.pharmacistName.set(data.pharmacistName);
      this.summary.set(data.summary);
      this.shares.set(data.shares);
      this.events.set(data.events);
      this.state.set(data.shares.length || data.events.length ? 'ready' : 'empty');
    } catch (error) {
      if (!this.isCurrent(request, account)) {
        return;
      }

      this.state.set(
        error instanceof DashboardPermissionError ||
          (error instanceof HttpErrorResponse && error.status === 403)
          ? 'denied'
          : (error instanceof HttpErrorResponse && error.status === 401) ||
              (error instanceof Error &&
                (('code' in error &&
                  (error.code === 'auth/user-token-expired' ||
                    error.code === 'auth/invalid-user-token')) ||
                  error.message === 'Please sign in to continue.' ||
                  error.message === 'Please sign in to view your profile.'))
            ? 'expired'
            : 'error',
      );
    }
  }

  retry(): void {
    void this.refresh();
  }

  private isCurrent(request: number, account: string): boolean {
    return (
      !this.destroyRef.destroyed &&
      request === this.generation &&
      this.roles.activeAccountId() === account &&
      this.roles.activeRole() === 'Pharmacist'
    );
  }
}
