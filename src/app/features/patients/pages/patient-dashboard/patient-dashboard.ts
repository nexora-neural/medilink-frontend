import { Component, inject, PendingTasks, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PatientDashboardApiService } from './patient-dashboard-api.service';
import { PatientOnboardingChecklist } from './components/patient-onboarding-checklist/patient-onboarding-checklist';
import { PatientScheduleQuickActions } from './components/patient-schedule-quick-actions/patient-schedule-quick-actions';
import { PatientQrGrantModal } from './components/patient-qr-grant-modal/patient-qr-grant-modal';

type DashboardState = 'ready' | 'loading' | 'expired' | 'denied' | 'error';

@Component({
  selector: 'app-patient-dashboard',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    RouterLink,
    UiState,
    PatientOnboardingChecklist,
    PatientScheduleQuickActions,
    PatientQrGrantModal,
  ],
  templateUrl: './patient-dashboard.html',
  styleUrl: './patient-dashboard.scss',
})
export class PatientDashboard {
  private readonly api = inject(PatientDashboardApiService);
  private readonly pendingTasks = inject(PendingTasks);
  private requestId = 0;
  readonly state = signal<DashboardState>('loading');
  readonly data = signal<Awaited<ReturnType<PatientDashboardApiService['load']>> | null>(null);
  readonly todayLabel = signal('');
  readonly onboardingDismissed = signal(false);
  readonly recordingDoseId = signal<string | null>(null);
  readonly doseError = signal<string | null>(null);
  readonly qrModalOpen = signal(false);

  constructor() {
    void this.refresh();
  }

  get showOnboardingChecklist(): boolean {
    const dashboard = this.data();
    if (!dashboard || this.onboardingDismissed()) return false;
    return (
      dashboard.medicines.length === 0 &&
      dashboard.notices.length === 0 &&
      dashboard.weekActivity.every((day) => day.total === 0)
    );
  }

  dismissOnboarding(): void {
    this.onboardingDismissed.set(true);
    const patientId = this.data()?.patientId;
    if (patientId && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`medilink_patient_onboarding_dismissed_${patientId}`, '1');
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  async recordDose(occurrenceId: string, response: 'taken' | 'skipped'): Promise<void> {
    if (this.recordingDoseId()) return;
    this.recordingDoseId.set(occurrenceId);
    this.doseError.set(null);
    try {
      await this.api.recordDoseResponse(occurrenceId, response);
      await this.refresh();
    } catch {
      this.doseError.set('Unable to record dose response. Please try again.');
    } finally {
      this.recordingDoseId.set(null);
    }
  }

  get responsePercent(): number {
    const data = this.data();
    return data?.medicines.length ? Math.round((data.takenCount / data.medicines.length) * 100) : 0;
  }

  get greetingPrefix(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  get remainingDosesCount(): number {
    const data = this.data();
    if (!data) return 0;
    return data.medicines.filter((m) => m.status === 'pending').length;
  }

  get nextDose() {
    const data = this.data();
    if (!data) return null;
    return data.medicines.find((m) => m.status === 'pending') ?? null;
  }

  openQrModal(): void {
    this.qrModalOpen.set(true);
  }

  closeQrModal(): void {
    this.qrModalOpen.set(false);
  }

  async refresh(): Promise<void> {
    const finish = this.pendingTasks.add();
    const requestId = ++this.requestId;
    this.data.set(null);
    this.state.set('loading');
    const now = new Date();
    try {
      const data = await this.api.load(now);
      if (requestId !== this.requestId) return;
      this.todayLabel.set(
        new Intl.DateTimeFormat('en', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }).format(now),
      );
      this.data.set(data);
      if (typeof localStorage !== 'undefined') {
        try {
          this.onboardingDismissed.set(
            localStorage.getItem(`medilink_patient_onboarding_dismissed_${data.patientId}`) === '1',
          );
        } catch {
          // Ignore storage restrictions
        }
      }
      this.state.set('ready');
    } catch (error) {
      if (requestId !== this.requestId) return;
      const { status, code, message } = (error ?? {}) as {
        status?: number;
        code?: string;
        message?: string;
      };
      if (
        status === 401 ||
        code === 'auth/user-token-expired' ||
        message === 'Please sign in to continue.'
      ) {
        this.state.set('expired');
      } else {
        this.state.set(status === 403 ? 'denied' : 'error');
      }
    } finally {
      finish();
    }
  }

  get timelineStartHour(): number {
    const currentHour = new Date().getHours();
    return Math.max(0, Math.min(12, currentHour - 6));
  }

  get timelineTicks(): string[] {
    const start = this.timelineStartHour;
    return Array.from({ length: 7 }, (_, i) => {
      const h = start + i * 2;
      return `${String(h).padStart(2, '0')}:00`;
    });
  }

  get nowTimelinePosition(): number {
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const startMin = this.timelineStartHour * 60;
    return Math.min(100, Math.max(0, ((minutes - startMin) / 720) * 100));
  }

  timelinePosition(time: string): number {
    const match = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return 0;
    const hours = (Number(match[1]) % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0);
    const minutes = hours * 60 + Number(match[2]);
    const startMin = this.timelineStartHour * 60;
    return Math.min(100, Math.max(0, ((minutes - startMin) / 720) * 100));
  }

  cardBeforeMarker(time: string): boolean {
    return this.timelinePosition(time) > 70;
  }
}
