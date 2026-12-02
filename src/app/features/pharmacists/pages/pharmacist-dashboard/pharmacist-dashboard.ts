import { PharmacistDashboardHeading } from './components/dashboard-heading/dashboard-heading';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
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

@Component({
  selector: 'app-pharmacist-dashboard',
  standalone: true,
  imports: [
    RouterLink,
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
  private readonly route = inject(ActivatedRoute);
  private readonly roles = inject(ActiveRoleService);
  private readonly previewState = signal<PharmacistDashboardState>('empty');

  // ML-236 is a UI deliverable. These fixtures never represent live authorization,
  // verification or clinical data. ML-242 replaces them with server-scoped data.
  readonly pharmacistName = 'Kavindi';
  readonly showPreviewTools = signal(false);
  readonly state = computed<PharmacistDashboardState>(() => {
    if (!this.roles.activeAccountId()) return 'expired';
    if (this.roles.activeRole() !== 'Pharmacist' || !this.roles.roles().includes('Pharmacist'))
      return 'denied';
    return this.previewState();
  });
  readonly blockedState = computed(() => {
    const state = this.state();
    return state === 'error' || state === 'denied' || state === 'expired' ? state : null;
  });
  readonly summary = computed<PharmacistDashboardSummary>(() => ({
    claimedShares: this.state() === 'ready' ? 1 : 0,
    dispensingEvents: this.state() === 'ready' ? 1 : 0,
    pharmacy: 'Lakeside Pharmacy',
    verification: 'Verified',
  }));
  readonly shares = computed<PharmacistDashboardShare[]>(() =>
    this.state() === 'ready'
      ? [
          {
            id: 'sample-share',
            reference: 'Sample prescription',
            detail: 'Illustrative claimed share',
            status: 'Claimed',
          },
        ]
      : [],
  );
  readonly events = computed<PharmacistDashboardEvent[]>(() =>
    this.state() === 'ready'
      ? [
          {
            id: 'sample-event',
            item: 'Sample medicine',
            quantity: 10,
            unit: 'tablets',
            date: '2026-12-01',
            status: 'Recorded',
          },
        ]
      : [],
  );

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const preview = params.get('preview');
      this.showPreviewTools.set(params.has('preview'));
      const states: PharmacistDashboardState[] = [
        'ready',
        'loading',
        'empty',
        'error',
        'denied',
        'expired',
      ];
      this.previewState.set(states.find((state) => state === preview) ?? 'empty');
    });
  }

  retry(): void {
    this.previewState.set('empty');
  }
}
