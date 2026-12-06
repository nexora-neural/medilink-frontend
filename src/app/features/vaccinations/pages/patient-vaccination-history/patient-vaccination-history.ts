import { Component, computed, inject, OnInit, signal } from '@angular/core';

import { AuthService } from '../../../../core/auth.service';
import { UiState } from '../../../../shared/components/ui-state/ui-state';

import { VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';

type PageState = 'ready' | 'loading' | 'empty' | 'error';

@Component({
  selector: 'app-patient-vaccination-history',
  standalone: true,
  imports: [UiState],
  templateUrl: './patient-vaccination-history.html',
  styleUrl: './patient-vaccination-history.scss',
})
export class PatientVaccinationHistory implements OnInit {
  private readonly store = inject(VaccinationStore);
  private readonly auth = inject(AuthService);

  readonly vaccinations = this.store.current;

  readonly pageState = signal<PageState>('loading');
  readonly error = signal('');

  readonly total = computed(() => this.store.totalCount());

  readonly sortedVaccinations = computed(() =>
    [...this.vaccinations()].sort((a, b) => b.administeredOn.localeCompare(a.administeredOn)),
  );

  readonly vaccinationGroups = computed(() =>
    this.sortedVaccinations().map((record) => ({
      record,
      previousVersions: this.store.previousVersionsFor(record.id),
    })),
  );

  ngOnInit(): void {
    void this.retry();
  }

  async retry(): Promise<void> {
    this.pageState.set('loading');
    this.error.set('');

    try {
      const profile = await this.auth.getOwnProfile();
      const patientUserId = profile.user.id;

      if (!patientUserId) {
        throw new Error('Unable to identify your MediLink patient account.');
      }

      await this.store.load(patientUserId);

      this.pageState.set(this.vaccinations().length > 0 ? 'ready' : 'empty');
    } catch (error) {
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
    return source.replaceAll('_', ' ');
  }
}
