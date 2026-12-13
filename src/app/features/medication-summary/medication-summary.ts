import { AppBadge } from '../../shared/components/badge/badge';
import { AppButton } from '../../shared/components/button/button';
import { AppCard } from '../../shared/components/card/card';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PageHeader } from '../../shared/components/page-header/page-header';
import {
  Adherence,
  Failure,
  MedicationSummaryApi,
  PatientChoice,
  Supply,
  summaryFailure,
} from './medication-summary-api.service';

type State<T> = { kind: 'loading' | 'idle' | Failure } | { kind: 'ready'; data: T };

function isValidAdherence(value: unknown): value is Adherence {
  if (!value || typeof value !== 'object') return false;

  const data = value as Record<string, unknown>;
  const isCount = (field: unknown): field is number =>
    typeof field === 'number' && Number.isSafeInteger(field) && field >= 0;

  if (
    !isCount(data['taken']) ||
    !isCount(data['skipped']) ||
    !isCount(data['unreported']) ||
    !isCount(data['eligible']) ||
    typeof data['label'] !== 'string' ||
    !data['label'].trim() ||
    !('percentage' in data) ||
    !(
      data['percentage'] === null ||
      (typeof data['percentage'] === 'number' &&
        Number.isFinite(data['percentage']) &&
        data['percentage'] >= 0 &&
        data['percentage'] <= 100)
    ) ||
    !(data['doses'] === null || Array.isArray(data['doses']))
  ) {
    return false;
  }

  const eligible = data['eligible'] as number;
  const taken = data['taken'] as number;
  const skipped = data['skipped'] as number;
  const unreported = data['unreported'] as number;
  const percentage = data['percentage'];

  // A zero-eligible period is valid only when all totals are zero and no
  // percentage is calculated. Non-zero periods require a numeric percentage.
  if (taken + skipped + unreported !== eligible) return false;
  if (eligible === 0) return percentage === null;
  return typeof percentage === 'number';
}
function dateOffset(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
@Component({
  selector: 'app-medication-summary',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe, PageHeader, AppButton, AppCard, AppBadge],
  templateUrl: './medication-summary.html',
  styleUrl: './medication-summary.scss',
})
export class MedicationSummary {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly roles = inject(ActiveRoleService);
  private readonly api = inject(MedicationSummaryApi);
  readonly doctor = this.route.snapshot.data['audience'] === 'doctor';
  readonly today = dateOffset(0);
  private readonly initialDates = this.readDates();
  start = this.initialDates.start;
  end = this.initialDates.end;
  validation = signal('');
  readonly period = signal({ start: this.start, end: this.end });
  readonly selected = signal(
    this.doctor ? (this.route.snapshot.queryParamMap.get('patient') ?? '') : '',
  );
  readonly account = computed(() => {
    const role = this.doctor ? 'Doctor' : 'Patient';
    return this.roles.activeRole() === role && this.roles.roles().includes(role)
      ? this.roles.activeAccountId()
      : null;
  });
  private readonly revision = signal(0);
  private readonly queueRevision = signal(0);
  private readonly queueResult = signal<{
    account: string;
    revision: number;
    state: State<PatientChoice[]>;
  } | null>(null);
  readonly queue = computed<State<PatientChoice[]>>(() => {
    const account = this.account(),
      revision = this.queueRevision(),
      result = this.queueResult();
    if (!account) return { kind: 'denied' };
    return result?.account === account && result.revision === revision
      ? result.state
      : { kind: 'loading' };
  });
  readonly patients = computed(() => {
    const queue = this.queue();
    return queue.kind === 'ready' ? queue.data : [];
  });
  private readonly request = computed(() => ({
    account: this.account(),
    period: this.period(),
    revision: this.revision(),
    patient: this.doctor ? this.patients().find((p) => p.id === this.selected()) : null,
  }));
  private readonly adherenceResult = signal<{
    request: ReturnType<MedicationSummary['request']>;
    state: State<Adherence>;
  } | null>(null);
  private readonly dispensingResult = signal<{
    request: ReturnType<MedicationSummary['request']>;
    state: State<{ count: number; supplies: Supply[] }>;
  } | null>(null);
  readonly adherence = computed<State<Adherence>>(() => {
    const request = this.request(),
      result = this.adherenceResult();
    if (!request.account) return { kind: 'denied' };
    if (this.doctor && !request.patient) return { kind: 'idle' };
    return result?.request === request ? result.state : { kind: 'loading' };
  });
  readonly dispensing = computed<State<{ count: number; supplies: Supply[] }>>(() => {
    const request = this.request(),
      result = this.dispensingResult();
    if (!request.account) return { kind: 'denied' };
    if (!request.patient) return { kind: 'idle' };
    return result?.request === request ? result.state : { kind: 'loading' };
  });
  constructor() {
    effect((cleanup) => {
      const account = this.account(),
        revision = this.queueRevision();
      if (!this.doctor || !account) return;
      let live = true;
      cleanup(() => {
        live = false;
      });
      const current = () => live && this.account() === account && this.queueRevision() === revision;
      void this.api.patients(current).then(
        (data) => {
          if (current())
            this.queueResult.set({ account, revision, state: { kind: 'ready', data } });
        },
        (error: unknown) => {
          if (current())
            this.queueResult.set({ account, revision, state: { kind: summaryFailure(error) } });
        },
      );
    });
    effect((cleanup) => {
      const request = this.request();
      const { account, patient, period, revision } = request;
      if (!account || (this.doctor && !patient)) return;
      let live = true;
      const timers: ReturnType<typeof setTimeout>[] = [];
      cleanup(() => {
        live = false;
        timers.forEach(clearTimeout);
      });
      const current = () =>
        live &&
        this.account() === account &&
        this.period() === period &&
        this.revision() === revision &&
        (!this.doctor ||
          (!!patient &&
            this.selected() === patient.id &&
            this.patients().some((p) => p.id === patient.id)));
      const id = patient?.id ?? account;
      const valid = (until: number) => current() && until > Date.now();
      const expire = (until: number) => {
        if (!valid(until)) return;
        // Recheck grants at expiry, including long grants beyond JS timer limits.
        timers.push(
          setTimeout(
            () => {
              if (current()) this.retry();
            },
            Math.min(until - Date.now(), 2147483647),
          ),
        );
      };
      if (patient && !valid(patient.medicationUntil)) {
        this.adherenceResult.set({ request, state: { kind: 'denied' } });
      } else {
        if (patient) expire(patient.medicationUntil);
        void this.api.adherence(id, period.start, period.end).then(
          (data) => {
            if (current() && (!patient || valid(patient.medicationUntil))) {
              this.adherenceResult.set({
                request,
                state: isValidAdherence(data) ? { kind: 'ready', data } : { kind: 'error' },
              });
            }
          },
          (error: unknown) => {
            if (current())
              this.adherenceResult.set({ request, state: { kind: summaryFailure(error) } });
          },
        );
      }
      if (patient) {
        if (!valid(patient.dispensingUntil))
          this.dispensingResult.set({ request, state: { kind: 'denied' } });
        else {
          expire(patient.dispensingUntil);
          void this.api
            .dispensing(id, period.start, period.end, () => valid(patient.dispensingUntil))
            .then(
              (data) => {
                if (valid(patient.dispensingUntil))
                  this.dispensingResult.set({ request, state: { kind: 'ready', data } });
              },
              (error: unknown) => {
                if (current())
                  this.dispensingResult.set({ request, state: { kind: summaryFailure(error) } });
              },
            );
        }
      }
    });
  }
  private readDates(): { start: string; end: string } {
    const start = this.route.snapshot.queryParamMap.get('from') ?? '';
    const end = this.route.snapshot.queryParamMap.get('to') ?? '';
    return this.validDates(start, end)
      ? { start, end }
      : { start: dateOffset(-6), end: this.today };
  }
  private validDates(start: string, end: string): boolean {
    const valid = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    return valid(start) && valid(end) && start <= end && end <= dateOffset(0);
  }
  selectPatient(id: string): void {
    this.selected.set(id);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { patient: id || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  apply(): void {
    if (!this.validDates(this.start, this.end)) {
      this.validation.set(
        'Enter a valid date range ending today or earlier. The start date must be on or before the end date.',
      );
      return;
    }
    this.validation.set('');
    this.period.set({ start: this.start, end: this.end });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { from: this.start, to: this.end },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.retry();
  }
  retry(): void {
    this.revision.update((value) => value + 1);
    if (this.doctor) this.queueRevision.update((value) => value + 1);
  }
}
