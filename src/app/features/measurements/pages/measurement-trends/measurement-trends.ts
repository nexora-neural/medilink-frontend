import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { MeasurementKind } from '../../models/measurement.model';
import { MeasurementApiService } from '../../services/measurement-api.service';
import { formatPatientTimestamp } from '../../../../shared/utils/patient-time';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { buildCharts, Chart, Point, selectPoints } from './measurement-trend-series';

type PageState = 'ready' | 'loading' | 'empty' | 'denied' | 'expired' | 'error';

import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppDatePicker } from '../../../../shared/components/date-picker/date-picker';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
@Component({
  selector: 'app-measurement-trends',
  standalone: true,
  imports: [FormsModule, RouterLink, PageHeader, AppButton, AppCard, AppDatePicker, AppSelect],
  providers: [MeasurementApiService],
  templateUrl: './measurement-trends.html',
  styleUrl: './measurement-trends.scss',
})
export class MeasurementTrends {
  private readonly api = inject(MeasurementApiService);
  private readonly roles = inject(ActiveRoleService);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  readonly doctor = this.route.snapshot.data['audience'] === 'doctor';
  readonly kind = signal<MeasurementKind>('weight');
  readonly measurementOptions: SelectOption[] = [
    { value: 'weight', label: 'Weight' },
    { value: 'blood_pressure', label: 'Blood pressure' },
    { value: 'glucose', label: 'Blood glucose' },
  ];
  setKind(value: string): void {
    if (value === 'weight' || value === 'blood_pressure' || value === 'glucose') this.kind.set(value);
  }
  from = '';
  to = '';
  private readonly applied = signal({ from: '', to: '' });
  private readonly revision = signal(0);
  validation = '';

  private readonly request = computed(() => {
    const role = this.doctor ? 'Doctor' : 'Patient';
    const account =
      this.roles.activeRole() === role && this.roles.roles().includes(role)
        ? this.roles.activeAccountId()
        : null;
    return {
      account,
      patient: this.doctor ? (this.params()?.get('id') ?? '') : account,
      kind: this.kind(),
      dates: this.applied(),
      revision: this.revision(),
    };
  });
  private readonly result = signal<{
    request: ReturnType<MeasurementTrends['request']>;
    state: PageState;
    points: Point[];
  } | null>(null);
  readonly view = computed<{ state: PageState; points: Point[] }>(() => {
    const request = this.request();
    if (!request.account || !request.patient) return { state: 'denied' as const, points: [] };
    const result = this.result();
    return result?.request === request ? result : { state: 'loading' as const, points: [] };
  });

  constructor() {
    effect((cleanup) => {
      const request = this.request();
      // Clear old results whenever the account, patient, kind, dates or refresh changes.
      this.result.set(null);
      if (!request.account || !request.patient) return;
      const requestedPatient = request.patient;
      let current = true;
      cleanup(() => {
        current = false;
      });
      const stillCurrent = () => current && this.request() === request;
      void (async () => {
        try {
          const patient = this.doctor ? requestedPatient : await this.api.getPatientId();
          if (!stillCurrent()) return;
          if (patient !== requestedPatient) {
            this.result.set({ request, state: 'denied', points: [] });
            return;
          }
          const records = await this.api.loadTrendRecords(patient, request.kind);
          if (!stillCurrent()) return;
          const { from, to } = request.dates;
          const points = selectPoints(records, request.kind, from, to);
          this.result.set({ request, state: points.length ? 'ready' : 'empty', points });
        } catch (error) {
          if (stillCurrent()) this.result.set({ request, state: this.failure(error), points: [] });
        }
      })();
    });
  }

  private failure(error: unknown): PageState {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'expired';
      if (error.status === 403 || error.status === 404) return 'denied';
    }
    if (error instanceof Error && error.message.startsWith('Please sign in')) return 'expired';
    if (error instanceof Error && error.message.startsWith('A patient profile is required')) {
      return 'denied';
    }
    return 'error';
  }

  refresh(): void {
    this.revision.update((value) => value + 1);
  }

  applyDates(): void {
    if (this.from && this.to && this.from > this.to) {
      this.validation = 'The start date must be on or before the end date.';
      return;
    }
    this.validation = '';
    this.applied.set({ from: this.from, to: this.to });
  }

  clearDates(): void {
    this.from = '';
    this.to = '';
    this.applyDates();
  }

  resetFilters(): void {
    this.kind.set('weight');
    this.clearDates();
  }

  get records(): Point[] {
    return this.view().points;
  }

  formatTimestamp(value: string): string {
    return formatPatientTimestamp(value);
  }

  private readonly chartSeries = computed(() => buildCharts(this.view().points));

  get charts(): Chart[] {
    return this.chartSeries();
  }
}
