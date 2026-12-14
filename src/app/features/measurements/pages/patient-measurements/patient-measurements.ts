import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { UiState } from '../../../../shared/components/ui-state/ui-state';

import { CorrectionHistory } from '../../components/correction-history/correction-history';
import { MeasurementForm } from '../../components/measurement-form/measurement-form';
import { MeasurementList } from '../../components/measurement-list/measurement-list';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppTabs } from '../../../../shared/components/tabs/tabs';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { AppDatePicker } from '../../../../shared/components/date-picker/date-picker';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';

import { MeasurementDraft, MeasurementRecord } from '../../models/measurement.model';
import { MeasurementApiService } from '../../services/measurement-api.service';
import { MeasurementStore } from '../../services/measurement-store';
import { patientDateKey } from '../../../../shared/utils/patient-time';

type PageState = 'ready' | 'loading' | 'empty' | 'error';

@Component({
  selector: 'app-patient-measurements',
  standalone: true,
  imports: [FormsModule, RouterLink, UiState, CorrectionHistory, MeasurementForm, MeasurementList, PageHeader, AppButton, AppCard, AppTabs, AppSelect, AppDatePicker, AppPagination],
  providers: [MeasurementApiService, MeasurementStore],
  templateUrl: './patient-measurements.html',
  styleUrl: './patient-measurements.scss',
})
export class PatientMeasurements implements OnInit {
  private readonly store = inject(MeasurementStore);

  readonly measurements = this.store.current;

  readonly pageState = signal<PageState>('loading');

  readonly saving = signal(false);

  readonly formMode = signal<'add' | 'correct' | null>(null);

  readonly correcting = signal<MeasurementRecord | null>(null);

  readonly showHistory = signal(false);
  readonly activeTab = signal<'records' | 'trends' | 'history'>('records');
  readonly metricFilter = signal('all');
  readonly recordedDate = signal('');
  readonly currentPage = signal(1);
  readonly pageSize = 10;
  readonly tabs = [
    { id: 'records', label: 'Records' },
    { id: 'trends', label: 'Trends' },
    { id: 'history', label: 'History' },
  ];
  readonly metricOptions: SelectOption[] = [
    { value: 'all', label: 'All metrics' },
    { value: 'weight', label: 'Weight' },
    { value: 'glucose', label: 'Blood glucose' },
    { value: 'blood_pressure', label: 'Blood pressure' },
  ];
  readonly filteredMeasurements = computed(() => this.measurements().filter((record) =>
    (this.metricFilter() === 'all' || record.reading.kind === this.metricFilter()) &&
    (!this.recordedDate() || patientDateKey(record.recordedAt) === this.recordedDate()),
  ));
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredMeasurements().length / this.pageSize)));
  readonly pagedMeasurements = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.filteredMeasurements().slice(start, start + this.pageSize);
  });
  readonly latestEntry = computed(() => {
    const value = [...this.measurements()].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0]?.recordedAt;
    if (!value) return '—';
    return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Colombo', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
  });

  readonly message = signal('');
  readonly error = signal('');

  readonly total = computed(() => {
    const state = this.pageState();

    if (state === 'loading' || state === 'error') return null;

    return this.measurements().length;
  });

  readonly patientAdded = computed(() => {
    const state = this.pageState();

    if (state === 'loading' || state === 'error') return null;

    return this.store.patientAdded();
  });

  readonly allHistory = computed(() =>
    [...this.store.history()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );

  ngOnInit(): void {
    void this.retry();
  }

  async retry(): Promise<void> {
    this.pageState.set('loading');
    this.error.set('');
    this.message.set('');

    try {
      await this.store.load();

      this.pageState.set(this.measurements().length > 0 ? 'ready' : 'empty');

      if (this.store.historyUnavailable()) {
        this.message.set('Measurements loaded. Correction history is temporarily unavailable.');
      }
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load measurements.');

      this.pageState.set('error');
    }
  }

  add(): void {
    if (this.saving()) return;

    this.formMode.set('add');
    this.correcting.set(null);
    this.message.set('');
    this.error.set('');
  }

  correct(record: MeasurementRecord): void {
    if (this.saving() || record.source !== 'patient') return;

    this.correcting.set(record);
    this.formMode.set('correct');
    this.message.set('');
    this.error.set('');
  }

  closeForm(): void {
    if (this.saving()) return;

    this.formMode.set(null);
    this.correcting.set(null);
    this.error.set('');
  }

  async save(payload: { draft: MeasurementDraft; reason: string }): Promise<void> {
    if (this.saving()) return;

    this.saving.set(true);
    this.error.set('');

    const target = this.correcting();

    try {
      const result = target
        ? await this.store.correct(target.id, payload.draft, payload.reason)
        : await this.store.add(payload.draft);

      // Save succeeded. Close the form so it cannot be
      // submitted again accidentally.
      this.saving.set(false);
      this.closeForm();

      if (result?.refreshed === false) {
        this.message.set(
          'Measurement saved successfully, but the latest records could not be refreshed. Refresh the page to view the updated data.',
        );
        return;
      }

      this.message.set(
        target
          ? 'Correction saved. The original record remains in history.'
          : 'Measurement added successfully.',
      );

      if (this.store.historyUnavailable()) {
        this.message.set(
          'Measurement saved successfully. Correction history is temporarily unavailable.',
        );
      }

      this.pageState.set(this.measurements().length > 0 ? 'ready' : 'empty');
    } catch (error) {
      this.error.set(
        error instanceof Error
          ? error.message
          : 'Unable to confirm the save. Refresh the page to check before trying again.',
      );

      this.saving.set(false);
    }
  }

  toggleHistory(): void {
    this.showHistory.update((value) => !value);
  }

  clearHistory(): void {
    this.showHistory.set(false);
  }

  clearFilters(): void {
    this.metricFilter.set('all');
    this.recordedDate.set('');
    this.currentPage.set(1);
  }
}
