import { isPlatformBrowser } from '@angular/common';
import { Component, ElementRef, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { DashboardAccessError, DoctorDashboardApi } from './doctor-dashboard-api.service';
import {
  DashboardStatus,
  DoctorDashboardData,
  DoctorDashboardSummary,
} from './models/doctor-dashboard.models';
import { DashboardSummaryCards } from './components/dashboard-summary-cards/dashboard-summary-cards';
import { PatientQueue } from './components/patient-queue/patient-queue';
import { RecentActivityPanel } from './components/recent-activity-panel/recent-activity-panel';
import { DashboardStatusPanel } from './components/dashboard-status-panel/dashboard-status-panel';
import { AppButton } from '../../../../shared/components/button/button';

const emptySummary: DoctorDashboardSummary = {
  patientsWithAccess: 0,
  patientRecords: 0,
  reviewNeeded: 0,
  verification: 'Unknown',
};
type Result = { status: DashboardStatus; data?: DoctorDashboardData; message?: string };

import { PageHeader } from '../../../../shared/components/page-header/page-header';
@Component({
  selector: 'app-doctor-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    DashboardSummaryCards,
    PatientQueue,
    RecentActivityPanel,
    DashboardStatusPanel,
    AppButton,
  PageHeader],
  templateUrl: './doctor-dashboard.html',
  styleUrl: './doctor-dashboard.scss',
  host: { '(window:focus)': 'refreshOnFocus()' },
})
export class DoctorDashboard {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(DoctorDashboardApi);
  private readonly roles = inject(ActiveRoleService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly revision = signal(0);
  readonly hasLoaded = signal(false);
  private readonly request = computed(() => ({
    account:
      this.roles.activeRole() === 'Doctor' && this.roles.roles().includes('Doctor')
        ? this.roles.activeAccountId()
        : null,
    revision: this.revision(),
  }));
  private readonly result = signal<{
    request: ReturnType<DoctorDashboard['request']>;
    value: Result;
  } | null>(null);
  private readonly view = computed<Result>(() => {
    const request = this.request();
    if (!this.browser) return { status: 'loading' };
    if (!request.account) return { status: this.roles.activeAccountId() ? 'denied' : 'expired' };
    const result = this.result();
    return result?.request === request ? result.value : { status: 'loading' };
  });
  readonly state = computed(() => this.view().status);
  readonly message = computed(() => this.view().message ?? '');
  readonly doctorName = computed(() => this.view().data?.doctorName ?? 'Doctor');
  readonly summary = computed(() => this.view().data?.summary ?? emptySummary);
  readonly patients = computed(() => this.view().data?.patients ?? []);
  readonly activities = computed(() => this.view().data?.activities ?? []);

  constructor() {
    this.roles.workspaceChanges$.pipe(takeUntilDestroyed()).subscribe(() => this.refresh());
    effect((cleanup) => {
      const request = this.request();
      if (!this.browser || !request.account) return;
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const current = () => active && this.request() === request;
      cleanup(() => {
        active = false;
        if (timer !== undefined) clearTimeout(timer);
      });
      void this.api.load(request.account, current).then(
        (data) => {
          if (!current()) return;
          if (data.expiresAt !== null && data.expiresAt <= Date.now()) {
            this.refresh();
            return;
          }
          this.hasLoaded.set(true);
          this.result.set({
            request,
            value: { status: data.patients.length ? 'ready' : 'empty', data },
          });
          if (data.expiresAt !== null) {
            timer = setTimeout(
              () => {
                if (current()) this.refresh();
              },
              Math.min(data.expiresAt - Date.now(), 2_147_483_647),
            );
          }
        },
        (error: unknown) => {
          if (current()) {
            this.hasLoaded.set(true);
            this.result.set({ request, value: this.failure(error) });
          }
        },
      );
    });
  }

  refreshOnFocus(): void {
    if (this.browser && this.request().account && this.state() !== 'loading') this.refresh();
  }

  refresh(): void {
    this.result.set(null);
    this.revision.update((value) => value + 1);
  }

  retryFromStatus(): void {
    this.host.nativeElement.querySelector<HTMLElement>('#doctor-dashboard-heading')?.focus();
    this.refresh();
  }

  private failure(error: unknown): Result {
    const e = error as { status?: number; code?: string; message?: string } | null;
    if (
      e?.status === 401 ||
      e?.message?.startsWith('Please sign in') ||
      ['auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-disabled'].includes(
        e?.code ?? '',
      )
    ) {
      return { status: 'expired' };
    }
    if (error instanceof DashboardAccessError || e?.status === 403 || e?.status === 404) {
      return {
        status: 'denied',
        message:
          error instanceof DashboardAccessError && error.verification
            ? `Doctor verification: ${error.verification}.`
            : undefined,
      };
    }
    return { status: 'error' };
  }
}
