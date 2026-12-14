import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppSelect, type SelectOption } from '../../../../shared/components/select/app-select';
import { A11yModule } from '@angular/cdk/a11y';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
  inject,
  afterEveryRender,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { ActivatedRoute, Router } from '@angular/router';
import { MedicineSchedule } from '../../../medicine-schedule/pages/medicine-schedule/medicine-schedule';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppTabs } from '../../../../shared/components/tabs/tabs';
import { MedicationHistory } from './medication-history';
import {
  PATIENT_TIME_ZONE,
  patientDateKey,
  patientLocalInputDateTime,
  patientLocalDateTimeToIso,
  patientMidnight,
} from '../../../../shared/utils/patient-time';
import { httpStatus } from '../../../medicine-schedule/services/medicine-schedule-api.service';
import {
  MedicationResponse,
  MedicationResponsesApiService,
  ResponseOccurrence,
  currentResponse,
  orderResponses,
} from './medication-responses-api.service';

type TodayFilter = 'all' | 'awaiting' | 'taken' | 'skipped' | 'upcoming';

@Component({
  selector: 'app-medication-responses',
  standalone: true,
  imports: [
    A11yModule,
    FormsModule,
    MedicineSchedule,
    MedicationHistory,
    PageHeader,
    AppButton,
    AppCard,
    AppBadge,
    AppSelect,
    AppTabs,
  ],
  templateUrl: './medication-responses.html',
  styleUrls: ['./medication-responses.scss', './medication-response-detail.scss'],
})
export class MedicationResponses implements OnInit {
  private readonly api = inject(MedicationResponsesApiService);
  private readonly roles = inject(ActiveRoleService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  @ViewChild(AppTabs) medicationTabsComponent?: AppTabs;
  @ViewChild('todaySearchInput') todaySearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('scheduleHeading') scheduleHeading?: ElementRef<HTMLElement>;
  @ViewChild('viewHeading') viewHeading?: ElementRef<HTMLElement>;
  @ViewChildren('scheduleAction', { read: ElementRef })
  scheduleActions?: QueryList<ElementRef<HTMLElement>>;

  private generation = 0;
  private patientId = '';
  private routeResponseId: string | null = null;
  private openerElement: HTMLElement | null = null;
  private pendingFocus: 'view' | 'schedule' | 'schedule-heading' | null = null;
  private clearRestoredSearchFocus = false;
  private initialLoad = true;
  private scheduleOrigin: 'response' | 'history' = 'response';
  state: 'loading' | 'ready' | 'empty' | 'error' = 'loading';
  view: 'schedule' | 'form' | 'history' = 'schedule';
  activeTab: 'today' | 'history' | 'active-schedules' = 'today';
  readonly medicationTabs = [
    { id: 'today', label: 'Today' },
    { id: 'history', label: 'History' },
    { id: 'active-schedules', label: 'Active Schedules' },
  ];
  historyRange: '30days' | 'all' = 'all';
  todaySearch = '';
  todayFilter: TodayFilter = 'all';
  readonly todayFilterOptions: readonly SelectOption[] = [
    { value: 'all', label: 'All doses' },
    { value: 'awaiting', label: 'Awaiting response' },
    { value: 'taken', label: 'Taken' },
    { value: 'skipped', label: 'Skipped' },
    { value: 'upcoming', label: 'Upcoming' },
  ];
  selectedSnoozeId: string | null = null;
  snoozeBusyId: string | null = null;
  snoozeMessage = '';
  snoozeError = false;
  occurrences: ResponseOccurrence[] = [];
  selected: ResponseOccurrence | null = null;
  choice: 'taken' | 'skipped' | '' = '';
  reportedAt = '';
  reason = '';
  submitted = false;
  saving = false;
  opening = false;
  mustRefresh = false;
  denied = false;
  notice = '';
  error = '';

  constructor() {
    afterEveryRender({ write: () => this.focusPending() });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const tab = params.get('tab');
      this.activeTab = tab === 'active-schedules' || tab === 'history' ? tab : 'today';
      const responseId = params.get('responseId');
      const responseChanged = responseId !== this.routeResponseId;
      this.routeResponseId = responseId;
      if (responseChanged) {
        if (responseId) {
          void this.openFromRoute(responseId);
        } else if (this.view !== 'schedule') {
          this.closeFromNavigation();
        }
      }
    });
    this.roles.workspaceChanges$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.generation++;
      this.clear();
      this.state = 'error';
      this.denied = true;
      this.error = 'Your account or workspace changed. Refresh with your patient account.';
      this.cdr.markForCheck();
    });
    this.destroyRef.onDestroy(() => this.generation++);
  }

  ngOnInit(): void {
    void this.load();
  }

  private focusPending(): void {
    if (this.pendingFocus === 'schedule-heading' && this.scheduleHeading) {
      this.scheduleHeading.nativeElement.focus();
      this.pendingFocus = null;
    } else if (this.pendingFocus === 'view' && this.viewHeading) {
      this.viewHeading.nativeElement.focus();
      this.pendingFocus = null;
    } else if (this.pendingFocus === 'schedule' && this.selected) {
      const opener = this.openerElement?.isConnected ? this.openerElement : null;
      const action = this.scheduleActions?.find(({ nativeElement }) => {
        const button = nativeElement.querySelector<HTMLButtonElement>('button') ?? nativeElement;
        return (
          button.dataset['occurrence'] === this.selected?.id &&
          button.dataset['action'] === this.scheduleOrigin
        );
      });
      const actionButton = action?.nativeElement.querySelector<HTMLButtonElement>('button');
      const target =
        opener ??
        actionButton ??
        (this.activeTab === 'history' ? this.medicationTabsComponent : undefined) ??
        this.scheduleHeading?.nativeElement;
      if (target) {
        if (target instanceof AppTabs) target.focusTab('history');
        else target.focus();
        this.pendingFocus = null;
        this.openerElement = null;
      }
    }

    if (this.clearRestoredSearchFocus) {
      this.clearRestoredSearchFocus = false;
      const searchInput = this.todaySearchInput?.nativeElement;
      if (searchInput && searchInput.ownerDocument.activeElement === searchInput) {
        searchInput.blur();
      }
    }
  }

  get isDetailOpen(): boolean {
    return this.selected !== null && this.view !== 'schedule';
  }

  isCurrentVersion(version: MedicationResponse): boolean {
    return this.current?.id === version.id;
  }

  responseVersionLabel(version: MedicationResponse): string {
    if (this.isCurrentVersion(version)) {
      return version.correction_of_id ? 'Current correction' : 'Current response';
    }
    return version.correction_of_id ? 'Superseded correction' : 'Original response';
  }

  get current(): MedicationResponse | undefined {
    return this.selected ? currentResponse(this.selected.versions) : undefined;
  }

  get reportedCount(): number {
    return this.todayOccurrences.filter((item) => this.hasResponse(item)).length;
  }

  setTodayFilter(value: string): void {
    if (this.todayFilterOptions.some((option) => option.value === value)) {
      this.todayFilter = value as TodayFilter;
    }
  }

  get todayOccurrences(): ResponseOccurrence[] {
    const today = patientDateKey(new Date());
    return this.occurrences
      .filter((item) => patientDateKey(item.scheduledFor) === today)
      .sort((left, right) => Date.parse(left.scheduledFor) - Date.parse(right.scheduledFor));
  }

  get todayEligibleCount(): number {
    return this.todayOccurrences.filter((item) => item.status !== 'cancelled').length;
  }

  get todayCompletionPercentage(): number {
    if (this.todayEligibleCount === 0) return 0;
    return Math.round((this.reportedCount / this.todayEligibleCount) * 100);
  }

  get reportedTakenCount(): number {
    return this.todayOccurrences.filter((item) => item.status === 'taken').length;
  }

  get reportedSkippedCount(): number {
    return this.todayOccurrences.filter((item) => item.status === 'skipped').length;
  }

  get nextUpcomingDose(): ResponseOccurrence | undefined {
    const now = Date.now();
    return this.todayOccurrences.find(
      (item) =>
        item.status === 'upcoming' &&
        item.scheduleStatus === 'active' &&
        Date.parse(item.scheduledFor) > now &&
        (!item.startsAt || Date.parse(item.startsAt) <= Date.parse(item.scheduledFor)) &&
        (!item.endsAt || Date.parse(item.endsAt) > now),
    );
  }

  get filteredTodayOccurrences(): ResponseOccurrence[] {
    const query = this.todaySearch.trim().toLocaleLowerCase();
    return this.todayOccurrences.filter((item) => {
      const matchesText =
        !query || `${item.medicineName} ${item.dosage}`.toLocaleLowerCase().includes(query);
      const matchesStatus =
        this.todayFilter === 'all' ||
        (this.todayFilter === 'taken' && item.status === 'taken') ||
        (this.todayFilter === 'skipped' && item.status === 'skipped') ||
        (this.todayFilter === 'upcoming' && this.statusLabel(item) === 'Upcoming') ||
        (this.todayFilter === 'awaiting' &&
          item.status !== 'cancelled' &&
          !this.hasResponse(item) &&
          Date.parse(item.scheduledFor) <= Date.now());
      return matchesText && matchesStatus;
    });
  }

  get historyOccurrences(): ResponseOccurrence[] {
    const today = patientDateKey(new Date());
    const todayStart = patientMidnight(today).getTime();
    const cutoff = patientMidnight(today, -30).getTime();
    return this.occurrences
      .filter((item) => {
        const scheduled = Date.parse(item.scheduledFor);
        return scheduled < todayStart && (this.historyRange === 'all' || scheduled >= cutoff);
      })
      .sort((left, right) => Date.parse(right.scheduledFor) - Date.parse(left.scheduledFor));
  }

  get historyReportedCount(): number {
    return this.historyOccurrences.filter((item) => this.hasResponse(item)).length;
  }

  todayDateLabel(): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: PATIENT_TIME_ZONE,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date());
  }

  formatDoseDateTime(item: ResponseOccurrence): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: item.timezone || PATIENT_TIME_ZONE,
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(item.scheduledFor));
  }

  formatSelectedTimestamp(value: string): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: this.selected?.timezone || PATIENT_TIME_ZONE,
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(value));
  }

  formatDoseTime(item: ResponseOccurrence): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: item.timezone || PATIENT_TIME_ZONE,
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(item.scheduledFor));
  }

  responseIcon(item: ResponseOccurrence): string {
    if (item.status === 'taken') return 'check_circle';
    if (item.status === 'skipped') return 'do_not_disturb_on';
    if (item.status === 'cancelled') return 'cancel';
    return this.statusLabel(item) === 'Upcoming' ? 'schedule' : 'pending';
  }

  isNextDose(item: ResponseOccurrence): boolean {
    return this.nextUpcomingDose?.id === item.id;
  }

  hasResponse(item: ResponseOccurrence): boolean {
    return item.status === 'taken' || item.status === 'skipped';
  }

  get awaitingCount(): number {
    return this.todayOccurrences.filter(
      (item) => item.status !== 'cancelled' && !this.hasResponse(item),
    ).length;
  }

  statusLabel(item: ResponseOccurrence): string {
    if (this.hasResponse(item)) {
      const response = item.versions[0]?.response ?? item.status;
      return response.charAt(0).toUpperCase() + response.slice(1);
    }
    if (item.status === 'cancelled') return 'Cancelled';
    return Date.parse(item.scheduledFor) <= Date.now() ? 'Overdue' : 'Upcoming';
  }

  selectTab(tab: string): void {
    if (tab !== 'today' && tab !== 'history' && tab !== 'active-schedules') return;
    this.activeTab = tab;
    this.selectedSnoozeId = null;
    this.snoozeMessage = '';
    this.snoozeError = false;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'today' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setHistoryRange(value: '30days' | 'all'): void {
    this.historyRange = value;
  }

  snoozeEligible(item: ResponseOccurrence): boolean {
    const now = Date.now();
    return (
      item.scheduleStatus === 'active' &&
      (item.status === 'due' || item.status === 'unreported') &&
      Date.parse(item.scheduledFor) <= now &&
      !!item.startsAt &&
      Date.parse(item.startsAt) <= Date.parse(item.scheduledFor) &&
      (!item.endsAt || Date.parse(item.endsAt) > now)
    );
  }

  toggleSnooze(item: ResponseOccurrence): void {
    this.selectedSnoozeId = this.selectedSnoozeId === item.id ? null : item.id;
    this.snoozeMessage = '';
  }

  async snooze(item: ResponseOccurrence, minutes: number): Promise<void> {
    if (this.snoozeBusyId || !this.patientId || !this.snoozeEligible(item)) return;
    const snoozedUntil = new Date(Date.now() + minutes * 60_000).toISOString();
    if (item.endsAt && Date.parse(snoozedUntil) >= Date.parse(item.endsAt)) {
      this.snoozeError = true;
      this.snoozeMessage = 'The snooze time must be before this reminder schedule ends.';
      return;
    }
    this.snoozeBusyId = item.id;
    this.snoozeMessage = '';
    try {
      const saved = await this.api.snooze(this.patientId, item.id, snoozedUntil);
      item.scheduledFor = saved.scheduled_for;
      item.snoozedUntil = saved.snoozed_until;
      item.status = saved.status;
      this.selectedSnoozeId = null;
      this.snoozeError = false;
      this.snoozeMessage = `Reminder snoozed for ${minutes} minutes.`;
    } catch (cause) {
      const status = httpStatus(cause);
      this.snoozeError = true;
      this.snoozeMessage =
        status === 409
          ? 'This reminder changed. Refresh the page before trying again.'
          : status === 422
            ? 'The server rejected this snooze time. Refresh and choose another duration.'
            : 'The reminder could not be snoozed. Refresh to check the latest state.';
    } finally {
      this.snoozeBusyId = null;
    }
  }

  async load(focusHeading = false): Promise<void> {
    if (this.saving || this.opening) return;
    const generation = ++this.generation;
    this.clear();
    this.state = 'loading';
    this.cdr.markForCheck();
    try {
      const snapshot = await this.api.load();
      if (generation !== this.generation) return;
      this.patientId = snapshot.patientId;
      this.occurrences = snapshot.occurrences;
      this.state = this.occurrences.length ? 'ready' : 'empty';
      if (focusHeading) this.pendingFocus = 'schedule-heading';
      if (this.initialLoad) {
        this.initialLoad = false;
        this.clearRestoredSearchFocus = !focusHeading;
      }
      if (this.routeResponseId) void this.openFromRoute(this.routeResponseId);
    } catch (cause) {
      if (generation !== this.generation) return;
      this.state = 'error';
      this.handleError(cause, 'Unable to load responses. Check your connection and try again.');
    } finally {
      if (generation === this.generation) this.cdr.markForCheck();
    }
  }

  retry(): void {
    void this.load(true);
  }

  canRespond(item: ResponseOccurrence): boolean {
    return item.status !== 'cancelled' && Date.parse(item.scheduledFor) <= Date.now();
  }

  async start(item: ResponseOccurrence): Promise<void> {
    if (!this.canRespond(item)) return;
    await this.open(item, 'form');
  }

  async history(item: ResponseOccurrence): Promise<void> {
    await this.open(item, 'history');
  }

  private async open(
    item: ResponseOccurrence,
    view: 'form' | 'history',
    updateRoute = true,
  ): Promise<void> {
    if (this.saving || this.opening || this.mustRefresh) return;
    if (this.view === 'schedule') {
      this.scheduleOrigin = view === 'form' ? 'response' : 'history';
      const activeElement = document.activeElement;
      this.openerElement =
        updateRoute &&
        activeElement instanceof HTMLElement &&
        activeElement.closest('.page-content')
          ? activeElement
          : null;
    }
    const generation = this.generation;
    this.opening = true;
    this.cdr.markForCheck();
    this.error = '';
    this.notice = '';
    try {
      const versions = await this.api.history(this.patientId, item.id);
      if (generation !== this.generation) return;
      item.versions = versions;
      const head = currentResponse(versions);
      if (head) item.status = head.response;
      this.selected = item;
      this.choice = this.current?.response ?? '';
      this.reportedAt = this.localTime(this.current?.reported_taken_at ?? new Date().toISOString());
      this.reason = '';
      this.submitted = false;
      this.view = view;
      this.pendingFocus = 'view';
      if (updateRoute && this.route.snapshot.queryParamMap.get('responseId') !== item.id) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { responseId: item.id },
          queryParamsHandling: 'merge',
        });
      }
    } catch (cause) {
      if (generation === this.generation) {
        this.handleError(cause, 'Unable to load response history. Please try again.');
      }
    } finally {
      if (generation === this.generation) {
        this.opening = false;
        this.cdr.markForCheck();
      }
    }
  }

  async save(): Promise<void> {
    if (this.saving || this.mustRefresh || !this.selected) return;
    this.submitted = true;
    if (
      !this.choice ||
      (this.choice === 'taken' && this.invalidDateMarker()) ||
      (this.current && (!this.reason.trim() || this.reason.trim().length > 1000))
    )
      return;
    if (!this.canRespond(this.selected)) return;
    const generation = this.generation;
    const item = this.selected;
    const current = this.current;
    const payload = {
      response: this.choice,
      reported_taken_at:
        this.choice !== 'taken'
          ? null
          : current?.reported_taken_at &&
              this.reportedAt === this.localTime(current.reported_taken_at)
            ? current.reported_taken_at
            : patientLocalDateTimeToIso(this.reportedAt),
      ...(current ? { correction_reason: this.reason.trim() } : {}),
    };
    this.saving = true;
    this.cdr.markForCheck();
    this.error = '';
    try {
      const saved = await this.api.save(
        this.patientId,
        item.id,
        current?.id ?? null,
        payload,
        crypto.randomUUID(),
      );
      if (generation !== this.generation) return;
      item.versions = orderResponses([saved, ...item.versions]);
      item.status = saved.response;
      item.snoozedUntil = null;
      this.notice = current ? 'Correction saved.' : 'Response saved.';
      this.view = 'history';
      this.pendingFocus = 'view';
    } catch (cause) {
      if (generation !== this.generation) return;
      const status = httpStatus(cause);
      this.handleError(
        cause,
        status === 409
          ? 'This response changed. Refresh before recording a correction.'
          : status === 422
            ? 'Check the response, reported time and correction reason.'
            : status === 429
              ? 'Too many requests. Wait a moment, then refresh.'
              : 'The save could not be confirmed. Refresh to check the saved response before trying again.',
      );
      // A timeout can occur after the server committed. Reconcile before another write.
      this.mustRefresh = status !== 422 && status !== 401 && status !== 403;
    } finally {
      if (generation === this.generation) {
        this.saving = false;
        this.cdr.markForCheck();
      }
    }
  }

  back(): void {
    if (this.saving || this.opening || this.mustRefresh) return;
    this.closeFromNavigation();
    if (this.route.snapshot.queryParamMap.has('responseId')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { responseId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  showHistory(): void {
    if (this.saving || this.opening || this.mustRefresh || !this.selected) return;
    this.view = 'history';
    this.notice = '';
    this.error = '';
    this.pendingFocus = 'view';
    this.cdr.markForCheck();
  }

  private async openFromRoute(responseId: string): Promise<void> {
    if (this.state !== 'ready' && this.state !== 'empty') return;
    const occurrence = this.occurrences.find(({ id }) => id === responseId);
    if (!occurrence) {
      this.error = 'This scheduled dose is not available in the current medication history.';
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { responseId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      this.cdr.markForCheck();
      return;
    }
    if (this.selected?.id === responseId && this.view !== 'schedule') return;
    await this.open(occurrence, 'history', false);
  }

  private closeFromNavigation(): void {
    if (this.view === 'schedule') return;
    this.view = 'schedule';
    this.pendingFocus = 'schedule';
    this.notice = '';
    this.error = '';
    this.cdr.markForCheck();
  }

  invalidDateMarker(): boolean {
    return (
      !this.reportedAt ||
      Number.isNaN(Date.parse(this.reportedAt)) ||
      Date.parse(this.reportedAt) > Date.now()
    );
  }

  private localTime(value: string): string {
    return patientLocalInputDateTime(value);
  }

  private clear(): void {
    this.patientId = '';
    this.occurrences = [];
    this.selected = null;
    this.choice = '';
    this.reportedAt = '';
    this.reason = '';
    this.notice = '';
    this.error = '';
    this.saving = false;
    this.opening = false;
    this.mustRefresh = false;
    this.denied = false;
    this.submitted = false;
    this.view = 'schedule';
    this.pendingFocus = null;
    this.selectedSnoozeId = null;
    this.snoozeBusyId = null;
    this.snoozeMessage = '';
    this.snoozeError = false;
  }

  private handleError(cause: unknown, fallback: string): void {
    const status = httpStatus(cause);
    if (status === 401 || status === 403) {
      this.clear();
      this.denied = true;
      this.state = 'error';
      this.error = 'Patient access is required. Sign in with your active patient account.';
    } else {
      this.error = fallback;
    }
  }
}
