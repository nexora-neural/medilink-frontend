import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/auth.service';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppTabs } from '../../../../shared/components/tabs/tabs';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { AppDatePicker } from '../../../../shared/components/date-picker/date-picker';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppButton } from '../../../../shared/components/button/button';

import { VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';

type PageState = 'ready' | 'loading' | 'empty' | 'error';

@Component({
  selector: 'app-patient-vaccination-history',
  standalone: true,
  imports: [FormsModule, UiState, PageHeader, AppCard, AppBadge, AppTabs, AppSelect, AppDatePicker, AppPagination, AppButton],
  templateUrl: './patient-vaccination-history.html',
  styleUrl: './patient-vaccination-history.scss',
})
export class PatientVaccinationHistory implements OnInit, OnDestroy {
  private readonly store = inject(VaccinationStore);
  private readonly auth = inject(AuthService);

  private requestSequence = 0;

  private readonly unsubscribeAuthSession =
    typeof this.auth.onAuthSessionChanged === 'function'
      ? this.auth.onAuthSessionChanged(() => {
          this.requestSequence += 1;

          this.patientUserId.set(null);
          this.error.set('');
          this.pageState.set('loading');

          void this.retry();
        })
      : () => {};

  readonly patientUserId = signal<string | null>(null);

  readonly vaccinations = computed(() => {
    const patientId = this.patientUserId();

    return patientId ? this.store.recordsForPatient(patientId) : [];
  });

  readonly previousRecords = computed(() => {
    const patientId = this.patientUserId();

    return patientId ? this.store.historyForPatient(patientId) : [];
  });

  readonly pageState = signal<PageState>('loading');
  readonly error = signal('');
  readonly activeTab = signal<'current' | 'history'>('current');
  readonly searchText = signal('');
  readonly sourceFilter = signal('all');
  readonly administeredDate = signal('');
  readonly currentPage = signal(1);
  readonly pageSize = 10;
  readonly tabs = computed(() => [
    { id: 'current', label: `Current records (${this.vaccinations().length})` },
    { id: 'history', label: `Correction history (${this.previousRecords().length})` },
  ]);
  readonly sourceOptions: SelectOption[] = [
    { value: 'all', label: 'All sources' },
    { value: 'patient', label: 'Patient-added' },
    { value: 'doctor', label: 'Doctor-entered' },
    { value: 'pharmacist', label: 'Pharmacist-entered' },
    { value: 'lab_staff', label: 'Lab staff' },
    { value: 'approved_external_system', label: 'External system' },
  ];

  readonly total = computed(() => this.vaccinations().length + this.previousRecords().length);

  readonly sortedVaccinations = computed(() =>
    [...this.vaccinations()].sort((a, b) => b.administeredOn.localeCompare(a.administeredOn)),
  );

  readonly vaccinationGroups = computed(() =>
    this.sortedVaccinations().map((record) => ({
      record,
      previousVersions: this.store.previousVersionsFor(record.id),
    })),
  );
  readonly filteredVaccinationGroups = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase();
    return this.vaccinationGroups().filter(({ record }) =>
      (!query || `${record.vaccineName} ${record.doseDetails ?? ''} ${record.notes ?? ''}`.toLocaleLowerCase().includes(query)) &&
      (this.sourceFilter() === 'all' || record.source === this.sourceFilter()) &&
      (!this.administeredDate() || record.administeredOn === this.administeredDate()),
    );
  });
  readonly filteredPreviousRecords = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase();
    return this.previousRecords().filter((record) =>
      (!query || `${record.vaccineName} ${record.doseDetails ?? ''} ${record.notes ?? ''}`.toLocaleLowerCase().includes(query)) &&
      (this.sourceFilter() === 'all' || record.source === this.sourceFilter()) &&
      (!this.administeredDate() || record.administeredOn === this.administeredDate()),
    );
  });
  readonly visibleCount = computed(() => this.activeTab() === 'current' ? this.filteredVaccinationGroups().length : this.filteredPreviousRecords().length);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.visibleCount() / this.pageSize)));
  readonly pagedVaccinationGroups = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.filteredVaccinationGroups().slice(start, start + this.pageSize);
  });
  readonly pagedPreviousRecords = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.filteredPreviousRecords().slice(start, start + this.pageSize);
  });

  ngOnInit(): void {
    void this.retry();
  }

  ngOnDestroy(): void {
    // Prevent pending profile/history requests from updating this component.
    this.requestSequence += 1;
    this.unsubscribeAuthSession();
    this.patientUserId.set(null);
  }

  async retry(): Promise<void> {
    const requestId = ++this.requestSequence;

    this.pageState.set('loading');
    this.error.set('');
    this.patientUserId.set(null);

    try {
      const profile = await this.auth.getOwnProfile();

      if (requestId !== this.requestSequence) {
        return;
      }

      if (profile.user.status !== 'active' || !profile.user.id) {
        throw new Error('An active patient account is required to view vaccination history.');
      }

      const patientId = profile.user.id;

      this.patientUserId.set(patientId);

      await this.store.load(patientId);

      // A session change or newer retry may have happened during the load.
      if (requestId !== this.requestSequence || this.patientUserId() !== patientId) {
        return;
      }

      this.pageState.set(this.total() > 0 ? 'ready' : 'empty');
    } catch (error) {
      if (requestId !== this.requestSequence) {
        return;
      }

      this.patientUserId.set(null);

      this.error.set(
        error instanceof Error ? error.message : 'Unable to load vaccination history.',
      );

      this.pageState.set('error');
    }
  }

  trackById(_index: number, record: VaccinationRecord): string {
    return record.id;
  }

  formatDate(value: string): string {
    return new Intl.DateTimeFormat('en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  }

  sourceLabel(source: string): string {
    if (source === 'patient') return 'Patient-added';
    return source.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  clearFilters(): void {
    this.searchText.set('');
    this.sourceFilter.set('all');
    this.administeredDate.set('');
    this.currentPage.set(1);
  }
}
