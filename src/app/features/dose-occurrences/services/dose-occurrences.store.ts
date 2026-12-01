import { Injectable, computed, inject, signal } from '@angular/core';
import { httpStatus } from '../../medicine-schedule/services/medicine-schedule-api.service';
import {
  DoseOccurrence,
  DoseOccurrenceFilter,
  SnoozeResult,
} from '../models/dose-occurrence.model';
import { DoseOccurrencesApiService } from './dose-occurrences-api.service';

// Provided by the component: another patient cannot inherit a previous page's state.
@Injectable()
export class DoseOccurrencesStore {
  private readonly api = inject(DoseOccurrencesApiService);
  private readonly occurrencesState = signal<DoseOccurrence[]>([]);
  private readonly loadingState = signal(false);
  private readonly errorState = signal('');
  private readonly patientId = signal('');
  private requestVersion = 0;

  readonly savingId = signal<string | null>(null);
  readonly denied = signal(false);
  readonly occurrences = this.occurrencesState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly upcomingCount = computed(
    () => this.occurrences().filter((row) => row.status === 'upcoming').length,
  );
  readonly dueCount = computed(
    () => this.occurrences().filter((row) => row.status === 'due').length,
  );
  readonly unreportedCount = computed(
    () => this.occurrences().filter((row) => row.status === 'unreported').length,
  );

  async load(): Promise<void> {
    if (this.savingId()) return;
    const version = ++this.requestVersion;
    this.loadingState.set(true);
    this.errorState.set('');
    this.denied.set(false);
    this.patientId.set('');
    this.occurrencesState.set([]);
    try {
      const snapshot = await this.api.load();
      if (version !== this.requestVersion) return;
      this.patientId.set(snapshot.patientId);
      this.occurrencesState.set(snapshot.occurrences);
    } catch (cause) {
      if (version !== this.requestVersion) return;
      const status = httpStatus(cause);
      this.denied.set(status === 401 || status === 403);
      this.errorState.set(
        this.denied()
          ? 'Sign in with your active patient account to view dose reminders.'
          : 'Unable to load dose reminders. Check your connection and try again.',
      );
    } finally {
      if (version === this.requestVersion) this.loadingState.set(false);
    }
  }

  getFilteredOccurrences(filter: DoseOccurrenceFilter): DoseOccurrence[] {
    return filter === 'all'
      ? this.occurrences()
      : this.occurrences().filter((row) => row.status === filter);
  }

  canSnooze(occurrence: DoseOccurrence, now = new Date()): boolean {
    return (
      occurrence.scheduleStatus === 'active' &&
      (occurrence.status === 'due' || occurrence.status === 'unreported') &&
      Date.parse(occurrence.scheduledFor) <= now.getTime() &&
      occurrence.startsAt !== null &&
      Date.parse(occurrence.startsAt) <= Date.parse(occurrence.scheduledFor) &&
      (!occurrence.endsAt || Date.parse(occurrence.endsAt) > now.getTime())
    );
  }

  async snoozeOccurrence(
    occurrenceId: string,
    minutes: number,
    now = new Date(),
  ): Promise<SnoozeResult> {
    if (this.loading() || this.savingId())
      return { success: false, message: 'Please wait for the current request.' };
    const occurrence = this.occurrences().find((row) => row.id === occurrenceId);
    if (!occurrence || !this.patientId())
      return { success: false, message: 'Dose occurrence was not found. Refresh and try again.' };
    if (!this.canSnooze(occurrence, now))
      return {
        success: false,
        message: 'Only unanswered past doses on an active schedule can be snoozed.',
      };
    if (![10, 15, 30, 60].includes(minutes))
      return { success: false, message: 'Select a valid snooze duration.' };
    const target = new Date(now.getTime() + minutes * 60_000).toISOString();
    if (occurrence.endsAt && Date.parse(target) >= Date.parse(occurrence.endsAt)) {
      return {
        success: false,
        message: 'The snooze time must be before this reminder schedule ends.',
      };
    }
    this.savingId.set(occurrenceId);
    try {
      const saved = await this.api.snooze(this.patientId(), occurrenceId, target);
      const updated: DoseOccurrence = {
        ...occurrence,
        scheduledFor: saved.scheduled_for,
        status: saved.status,
        snoozedUntil: saved.snoozed_until,
      };
      this.occurrencesState.update((rows) =>
        rows.map((row) => (row.id === occurrenceId ? updated : row)),
      );
      return {
        success: true,
        message: `Reminder snoozed for ${minutes} minutes.`,
        occurrence: updated,
      };
    } catch (cause) {
      const status = httpStatus(cause);
      if (status === 401 || status === 403) {
        this.denied.set(true);
        this.patientId.set('');
        this.occurrencesState.set([]);
        this.errorState.set('Your patient session or access is no longer valid. Sign in again.');
      }
      return {
        success: false,
        message:
          status === 401 || status === 403
            ? 'Patient access is required to snooze this reminder.'
            : status === 404
              ? 'This dose is no longer available. Refresh your reminders.'
              : status === 409
                ? 'This dose or schedule changed. Refresh before trying again.'
                : status === 422
                  ? 'The server rejected this snooze time. Refresh and choose another duration.'
                  : status === 429
                    ? 'Too many requests. Wait a moment, then refresh before retrying.'
                    : 'The snooze could not be confirmed. Refresh to check the saved state before trying again.',
      };
    } finally {
      this.savingId.set(null);
    }
  }
}
