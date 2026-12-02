import { DatePipe } from '@angular/common';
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
import { DoseOccurrences } from '../../../dose-occurrences/pages/dose-occurrences/dose-occurrences';
import { httpStatus } from '../../../medicine-schedule/services/medicine-schedule-api.service';
import {
  MedicationResponse,
  MedicationResponsesApiService,
  ResponseOccurrence,
  currentResponse,
  orderResponses,
} from './medication-responses-api.service';

@Component({
  selector: 'app-medication-responses',
  standalone: true,
  imports: [FormsModule, DatePipe, DoseOccurrences],
  templateUrl: './medication-responses.html',
  styleUrl: './medication-responses.scss',
})
export class MedicationResponses implements OnInit {
  private readonly api = inject(MedicationResponsesApiService);
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  @ViewChild(DoseOccurrences) reminders?: DoseOccurrences;
  @ViewChild('scheduleHeading') scheduleHeading?: ElementRef<HTMLElement>;
  @ViewChild('viewHeading') viewHeading?: ElementRef<HTMLElement>;
  @ViewChildren('scheduleAction') scheduleActions?: QueryList<ElementRef<HTMLButtonElement>>;

  private generation = 0;
  private patientId = '';
  private pendingFocus: 'view' | 'schedule' | 'schedule-heading' | null = null;
  private scheduleOrigin: 'response' | 'history' = 'response';
  state: 'loading' | 'ready' | 'empty' | 'error' = 'loading';
  view: 'schedule' | 'form' | 'history' = 'schedule';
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
      const target = this.scheduleActions?.find(
        ({ nativeElement }) =>
          nativeElement.dataset['occurrence'] === this.selected?.id &&
          nativeElement.dataset['action'] === this.scheduleOrigin,
      );
      if (target) {
        target.nativeElement.focus();
        this.pendingFocus = null;
      }
    }
  }

  get current(): MedicationResponse | undefined {
    return this.selected ? currentResponse(this.selected.versions) : undefined;
  }

  get reportedCount(): number {
    return this.occurrences.filter((item) => this.hasResponse(item)).length;
  }

  hasResponse(item: ResponseOccurrence): boolean {
    return item.status === 'taken' || item.status === 'skipped';
  }

  get awaitingCount(): number {
    return this.occurrences.filter((item) => item.status !== 'cancelled' && !this.hasResponse(item))
      .length;
  }

  async load(): Promise<void> {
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
      this.pendingFocus = 'schedule-heading';
      void this.reminders?.load();
    } catch (cause) {
      if (generation !== this.generation) return;
      this.state = 'error';
      this.handleError(cause, 'Unable to load responses. Check your connection and try again.');
    } finally {
      if (generation === this.generation) this.cdr.markForCheck();
    }
  }

  retry(): void {
    void this.load();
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

  private async open(item: ResponseOccurrence, view: 'form' | 'history'): Promise<void> {
    if (this.saving || this.opening || this.mustRefresh) return;
    if (this.view === 'schedule') this.scheduleOrigin = view === 'form' ? 'response' : 'history';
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
            : new Date(this.reportedAt).toISOString(),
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
      void this.reminders?.load();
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
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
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
