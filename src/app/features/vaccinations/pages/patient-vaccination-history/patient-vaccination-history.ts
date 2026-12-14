import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';

import { AuthService } from '../../../../core/auth.service';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';

import { VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';

type PageState = 'ready' | 'loading' | 'empty' | 'error';

@Component({
  selector: 'app-patient-vaccination-history',
  standalone: true,
  imports: [UiState, PageHeader, AppCard, AppBadge],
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

      this.pageState.set(this.vaccinations().length > 0 ? 'ready' : 'empty');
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
    return source.replaceAll('_', ' ');
  }
}
