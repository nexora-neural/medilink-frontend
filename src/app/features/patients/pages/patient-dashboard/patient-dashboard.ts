import {
  Component,
  ElementRef,
  inject,
  OnDestroy,
  PendingTasks,
  signal,
  ViewChild,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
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
    PageHeader,
    UiState,
    PatientOnboardingChecklist,
    PatientScheduleQuickActions,
    PatientQrGrantModal,
  ],
  templateUrl: './patient-dashboard.html',
  styleUrl: './patient-dashboard.scss',
})
export class PatientDashboard implements OnDestroy {
  private readonly api = inject(PatientDashboardApiService);
  private readonly pendingTasks = inject(PendingTasks);
  @ViewChild('timelineScroll') private timelineScrollRef?: ElementRef<HTMLElement>;
  private requestId = 0;
  private clockInterval: number | null = null;
  readonly state = signal<DashboardState>('loading');
  readonly data = signal<Awaited<ReturnType<PatientDashboardApiService['load']>> | null>(null);
  readonly currentTime = signal(Date.now());
  readonly todayLabel = signal('');
  readonly onboardingDismissed = signal(false);
  readonly recordingDoseId = signal<string | null>(null);
  readonly doseError = signal<string | null>(null);
  readonly qrModalOpen = signal(false);

  constructor() {
    void this.refresh();
    if (typeof window !== 'undefined') {
      this.clockInterval = window.setInterval(() => this.currentTime.set(Date.now()), 60_000);
    }
  }

  ngOnDestroy(): void {
    if (this.clockInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.clockInterval);
    }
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
    const dose = this.data()?.medicines.find((medicine) => medicine.id === occurrenceId);
    if (this.recordingDoseId() || !dose || !this.canRespond(dose)) return;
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
    const hour = Number(
      new Intl.DateTimeFormat('en', {
        hour: 'numeric',
        hourCycle: 'h23',
        timeZone: 'Asia/Colombo',
      }).format(new Date()),
    );
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  get remainingDosesCount(): number {
    const data = this.data();
    if (!data) return 0;
    return data.medicines.filter((m) => m.status !== 'taken' && m.status !== 'skipped').length;
  }

  get doseHeadline(): string {
    const medicines = this.data()?.medicines ?? [];
    if (medicines.length === 0) return 'No doses are scheduled for today.';

    const taken = medicines.filter((medicine) => medicine.status === 'taken').length;
    const responded = medicines.filter(
      (medicine) => medicine.status === 'taken' || medicine.status === 'skipped',
    ).length;

    if (taken === medicines.length) return `All ${medicines.length} doses reported taken.`;
    if (responded === medicines.length) return 'All doses are accounted for.';
    return `${taken} of ${medicines.length} doses reported taken.`;
  }

  get doseBreakdown(): string {
    const medicines = this.data()?.medicines ?? [];
    const now = this.currentTime();
    const skipped = medicines.filter((medicine) => medicine.status === 'skipped').length;
    const unanswered = medicines.filter(
      (medicine) => medicine.status !== 'taken' && medicine.status !== 'skipped',
    );
    const awaiting = unanswered.filter((medicine) => Date.parse(medicine.scheduledFor) <= now).length;
    const upcoming = unanswered.length - awaiting;
    const parts = [
      skipped ? `${skipped} skipped` : '',
      awaiting ? `${awaiting} awaiting response` : '',
      upcoming ? `${upcoming} upcoming` : '',
    ].filter(Boolean);

    if (parts.length) return parts.join(' · ');
    return medicines.length ? 'Every dose has a recorded response.' : '';
  }

  get nextDose() {
    const data = this.data();
    if (!data) return null;
    const now = this.currentTime();
    return (
      data.medicines
        .filter(
          (medicine) =>
            medicine.status !== 'taken' &&
            medicine.status !== 'skipped' &&
            medicine.status !== 'cancelled' &&
            Date.parse(medicine.scheduledFor) > now,
        )
        .sort((left, right) => Date.parse(left.scheduledFor) - Date.parse(right.scheduledFor))[0] ??
      null
    );
  }

  canRespond(dose: { status: string; scheduledFor: string }): boolean {
    const scheduledAt = Date.parse(dose.scheduledFor);
    return (
      dose.status !== 'taken' &&
      dose.status !== 'skipped' &&
      dose.status !== 'cancelled' &&
      Number.isFinite(scheduledAt) &&
      scheduledAt <= this.currentTime()
    );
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
          timeZone: 'Asia/Colombo',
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
      setTimeout(() => this.centerTimelineOnNow());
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

  private centerTimelineOnNow(): void {
    const el = this.timelineScrollRef?.nativeElement;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }

  private get nowMinutes(): number {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  get timelineTicks(): string[] {
    const baseHour = new Date().getHours();
    return Array.from({ length: 13 }, (_, i) => {
      const h = (((baseHour - 12 + i * 2) % 24) + 24) % 24;
      return `${String(h).padStart(2, '0')}:00`;
    });
  }

  get nowTimelinePosition(): number {
    return 50;
  }

  timelinePosition(time: string): number {
    const match = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return 0;
    const hours = (Number(match[1]) % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0);
    const medMinutes = hours * 60 + Number(match[2]);
    let diff = medMinutes - this.nowMinutes;
    if (diff > 720) diff -= 1440;
    if (diff < -720) diff += 1440;
    return Math.min(100, Math.max(0, ((diff + 720) / 1440) * 100));
  }

  cardBeforeMarker(time: string): boolean {
    return this.timelinePosition(time) > 70;
  }
}
