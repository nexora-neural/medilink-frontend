import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import {
  Component,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  PendingTasks,
  signal,
  ViewChild,
} from '@angular/core';
import { NgIf } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PatientDashboardApiService } from './patient-dashboard-api.service';
import { PatientOnboardingChecklist } from './components/patient-onboarding-checklist/patient-onboarding-checklist';
import { PatientScheduleQuickActions } from './components/patient-schedule-quick-actions/patient-schedule-quick-actions';
import { PatientQrGrantModal } from './components/patient-qr-grant-modal/patient-qr-grant-modal';
import {
  patientDateKey,
  patientMidnight,
  PATIENT_TIME_ZONE,
} from '../../../../shared/utils/patient-time';

type DashboardState = 'ready' | 'loading' | 'expired' | 'denied' | 'error';
type DashboardMedicine = Awaited<
  ReturnType<PatientDashboardApiService['load']>
>['medicines'][number];

interface TimelineTick {
  label: string;
  position: number;
}

interface TimelineEvent {
  medicine: DashboardMedicine;
  position: number;
  lane: number;
  beforeMarker: boolean;
}

const TIMELINE_DAY_MS = 24 * 60 * 60 * 1000;
const TIMELINE_CARD_WIDTH = 250;

@Component({
  selector: 'app-patient-dashboard',
  standalone: true,
  imports: [
    NgIf,
    RouterLink,
    PageHeader,
    UiState,
    PatientOnboardingChecklist,
    PatientScheduleQuickActions,
    PatientQrGrantModal,
    AppButton,
    AppCard,
  ],
  templateUrl: './patient-dashboard.html',
  styleUrls: ['./patient-dashboard.scss', './patient-dashboard-timeline.scss'],
})
export class PatientDashboard implements OnDestroy {
  private readonly router = inject(Router);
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
  readonly dismissedNextDoseId = signal<string | null>(null);
  readonly timelineViewportWidth = signal(700);

  constructor() {
    void this.refresh();
    if (typeof window !== 'undefined') {
      this.clockInterval = window.setInterval(() => {
        const now = Date.now();
        const dayChanged =
          patientDateKey(new Date(now)) !== patientDateKey(new Date(this.currentTime()));
        this.currentTime.set(now);
        if (dayChanged) void this.refresh();
      }, 60_000);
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
    const awaiting = unanswered.filter(
      (medicine) => Date.parse(medicine.scheduledFor) <= now,
    ).length;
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

  openMedications(): void {
    void this.router.navigateByUrl('/workspace/patient/medications');
  }

  dismissNextDose(occurrenceId: string): void {
    this.dismissedNextDoseId.set(occurrenceId);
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
    this.currentTime.set(now.getTime());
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
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => this.centerTimelineOnNow());
      }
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
    if (!el) return;
    if (el.clientWidth > 0 && el.clientWidth !== this.timelineViewportWidth()) {
      this.timelineViewportWidth.set(el.clientWidth);
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) return;
    const markerPosition = (el.scrollWidth * this.nowTimelinePosition) / 100;
    el.scrollLeft = Math.min(maxScroll, Math.max(0, markerPosition - el.clientWidth / 2));
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => this.centerTimelineOnNow());
    }
  }

  private get timelineStartTimestamp(): number {
    return patientMidnight(patientDateKey(new Date(this.currentTime()))).getTime();
  }

  private formatTimelineTime(timestamp: number): string {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: PATIENT_TIME_ZONE,
    }).format(new Date(timestamp));
  }

  get timelineCurrentTimeLabel(): string {
    return this.formatTimelineTime(this.currentTime());
  }

  get timelineTicks(): TimelineTick[] {
    return Array.from({ length: 13 }, (_, i) => {
      const hours = i * 2;
      return {
        label:
          hours === 24
            ? '24:00'
            : this.formatTimelineTime(this.timelineStartTimestamp + hours * 60 * 60 * 1000),
        position: (hours / 24) * 100,
      };
    });
  }

  get nowTimelinePosition(): number {
    const elapsed = this.currentTime() - this.timelineStartTimestamp;
    return Math.min(100, Math.max(0, (elapsed / TIMELINE_DAY_MS) * 100));
  }

  timelinePosition(scheduledFor: string): number {
    const scheduledAt = Date.parse(scheduledFor);
    if (!Number.isFinite(scheduledAt)) return 0;
    const elapsed = scheduledAt - this.timelineStartTimestamp;
    return Math.min(100, Math.max(0, (elapsed / TIMELINE_DAY_MS) * 100));
  }

  timelineStatusLabel(medicine: DashboardMedicine): string {
    if (medicine.status === 'taken') return 'Taken';
    if (medicine.status === 'skipped') return 'Skipped';
    if (medicine.status === 'cancelled') return 'Cancelled';
    return Date.parse(medicine.scheduledFor) > this.currentTime()
      ? 'Upcoming'
      : 'Awaiting response';
  }

  timelineMedicineLabel(medicine: DashboardMedicine): string {
    return [medicine.name, medicine.dose, medicine.time, this.timelineStatusLabel(medicine)]
      .filter(Boolean)
      .join(', ');
  }

  get timelineEvents(): TimelineEvent[] {
    const start = this.timelineStartTimestamp;
    const end = start + TIMELINE_DAY_MS;
    const width = this.timelineCanvasWidth;
    const laneIntervals: Array<Array<{ start: number; end: number }>> = [];
    const medicines = [...(this.data()?.medicines ?? [])]
      .filter((medicine) => {
        const timestamp = Date.parse(medicine.scheduledFor);
        return Number.isFinite(timestamp) && timestamp >= start && timestamp < end;
      })
      .sort((left, right) => Date.parse(left.scheduledFor) - Date.parse(right.scheduledFor));

    return medicines.map((medicine) => {
      const position = this.timelinePosition(medicine.scheduledFor);
      const markerX = (position / 100) * width;
      const beforeMarker = position > 70;
      const intervalStart = beforeMarker ? markerX - TIMELINE_CARD_WIDTH - 10 : markerX + 10;
      const intervalEnd = intervalStart + TIMELINE_CARD_WIDTH;
      let lane = laneIntervals.findIndex((intervals) =>
        intervals.every(
          (interval) => intervalEnd + 8 <= interval.start || intervalStart >= interval.end + 8,
        ),
      );
      if (lane < 0) {
        lane = laneIntervals.length;
        laneIntervals.push([]);
      }
      laneIntervals[lane].push({ start: intervalStart, end: intervalEnd });
      return { medicine, position, lane, beforeMarker };
    });
  }

  get timelineCanvasWidth(): number {
    return Math.max(1400, this.timelineViewportWidth() * 2);
  }

  get timelineCanvasHeight(): number {
    const laneCount = this.timelineEvents.reduce(
      (count, event) => Math.max(count, event.lane + 1),
      0,
    );
    return Math.max(190, 100 + laneCount * 54);
  }
}
