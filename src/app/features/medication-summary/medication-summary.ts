import { AppBadge } from '../../shared/components/badge/badge';
import { AppButton } from '../../shared/components/button/button';
import { AppCard } from '../../shared/components/card/card';
import { DatePipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { AppPagination } from '../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../shared/components/select/app-select';
import { AppDatePicker } from '../../shared/components/date-picker/date-picker';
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

function colomboDateKey(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

type DoseResponse = 'taken' | 'skipped' | 'unreported' | '';
type DoseFilters = { start: string; end: string; response: DoseResponse; medicine: string };

@Component({
  selector: 'app-medication-summary',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe, TitleCasePipe, PageHeader, AppButton, AppCard, AppBadge, AppSelect, AppDatePicker, AppPagination],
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
  readonly period = { start: dateOffset(-364), end: this.today };
  private readonly initialFilters = this.readFilters();
  filterStart = this.initialFilters.start;
  filterEnd = this.initialFilters.end;
  filterResponse: DoseResponse = this.initialFilters.response;
  filterMedicine = this.initialFilters.medicine;
  validation = signal('');
  readonly appliedFilters = signal<DoseFilters>(this.initialFilters);
  readonly dosePage = signal(1);
  readonly dosePageSize = signal(10);
  readonly dosePageSizeOptions: readonly number[] = [10, 20, 50];
  readonly filtersActive = computed(() => {
    const filters = this.appliedFilters();
    return !!(filters.start || filters.end || filters.response || filters.medicine);
  });
  readonly responseOptions: SelectOption[] = [
    { value: '', label: 'All responses' },
    { value: 'taken', label: 'Taken' },
    { value: 'skipped', label: 'Skipped' },
    { value: 'unreported', label: 'Unreported' },
  ];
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
  readonly patientOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'Select a patient' },
    ...this.patients().map((patient) => ({
      value: patient.id,
      label: patient.name,
      description: `Reference ${patient.id.slice(0, 8).toUpperCase()}`,
    })),
  ]);
  private readonly request = computed(() => ({
    account: this.account(),
    period: this.period,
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
  readonly medicineOptions = computed<SelectOption[]>(() => {
    const state = this.adherence();
    const medicines = state.kind === 'ready' ? (state.data.doses ?? []).map((dose) => dose.medicine) : [];
    return [
      { value: '', label: 'All medications' },
      ...[...new Set(medicines)].sort((a, b) => a.localeCompare(b)).map((medicine) => ({
        value: medicine,
        label: medicine,
      })),
    ];
  });
  readonly filteredDoses = computed(() => {
    const state = this.adherence();
    if (state.kind !== 'ready' || !state.data.doses) return [];
    const filters = this.appliedFilters();
    return state.data.doses
      .filter((dose) => {
        const date = colomboDateKey(dose.scheduled_for);
        return (
          (!filters.start || date >= filters.start) &&
          (!filters.end || date <= filters.end) &&
          (!filters.response || dose.response === filters.response) &&
          (!filters.medicine || dose.medicine === filters.medicine)
        );
      })
      .sort((a, b) => Date.parse(b.scheduled_for) - Date.parse(a.scheduled_for));
  });
  readonly doseTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredDoses().length / this.dosePageSize())),
  );
  readonly pagedDoses = computed(() => {
    const start = (this.dosePage() - 1) * this.dosePageSize();
    return this.filteredDoses().slice(start, start + this.dosePageSize());
  });
  readonly visibleCounts = computed(() => {
    const state = this.adherence();
    if (state.kind !== 'ready') return null;
    if (!this.filtersActive()) return state.data;
    const doses = this.filteredDoses();
    const taken = doses.filter((dose) => dose.response === 'taken').length;
    const skipped = doses.filter((dose) => dose.response === 'skipped').length;
    const unreported = doses.filter((dose) => dose.response === 'unreported').length;
    const eligible = doses.length;
    return {
      taken,
      skipped,
      unreported,
      eligible,
      percentage: eligible ? (taken / eligible) * 100 : null,
      label: 'Matching loaded dose records',
      doses,
    } satisfies Adherence;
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
        this.period === period &&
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
  private readFilters(): DoseFilters {
    const start = this.route.snapshot.queryParamMap.get('from') ?? '';
    const end = this.route.snapshot.queryParamMap.get('to') ?? '';
    return this.validFilterDates(start, end)
      ? { start, end, response: '', medicine: '' }
      : { start: '', end: '', response: '', medicine: '' };
  }
  private isDate(value: string): boolean {
    const valid = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    return valid(value);
  }
  private validFilterDates(start: string, end: string): boolean {
    return (
      (!start || (this.isDate(start) && start >= this.period.start && start <= this.today)) &&
      (!end || (this.isDate(end) && end >= this.period.start && end <= this.today)) &&
      (!start || !end || start <= end)
    );
  }
  selectPatient(id: string): void {
    this.resetFilters(false);
    this.selected.set(id);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { patient: id || null, from: null, to: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  setFilterStart(value: string): void {
    this.filterStart = value;
    this.apply();
  }
  setFilterEnd(value: string): void {
    this.filterEnd = value;
    this.apply();
  }
  setFilterMedicine(value: string): void {
    this.filterMedicine = value;
    this.apply();
  }
  setFilterResponse(value: string): void {
    this.filterResponse = value as DoseResponse;
    this.apply();
  }
  setDosePage(page: number): void {
    this.dosePage.set(Math.min(Math.max(1, page), this.doseTotalPages()));
  }
  setDosePageSize(size: number): void {
    if (!this.dosePageSizeOptions.includes(size)) return;
    this.dosePageSize.set(size);
    this.dosePage.set(1);
  }
  apply(): void {
    if (!this.validFilterDates(this.filterStart, this.filterEnd)) {
      this.validation.set(
        'Choose dates within the loaded history. The start date must be on or before the end date.',
      );
      return;
    }
    this.validation.set('');
    this.dosePage.set(1);
    this.appliedFilters.set({
      start: this.filterStart,
      end: this.filterEnd,
      response: this.filterResponse,
      medicine: this.filterMedicine,
    });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { from: this.filterStart || null, to: this.filterEnd || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  resetFilters(updateUrl = true): void {
    this.filterStart = '';
    this.filterEnd = '';
    this.filterResponse = '';
    this.filterMedicine = '';
    this.validation.set('');
    this.dosePage.set(1);
    this.appliedFilters.set({ start: '', end: '', response: '', medicine: '' });
    if (updateUrl) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { from: null, to: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }
  exportPdf(): void {
    window.print();
  }
  retry(): void {
    this.revision.update((value) => value + 1);
    if (this.doctor) this.queueRevision.update((value) => value + 1);
  }
}
