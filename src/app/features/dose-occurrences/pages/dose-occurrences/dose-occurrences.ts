import { CommonModule } from '@angular/common';
import {
  AfterViewChecked,
  Component,
  ElementRef,
  QueryList,
  ViewChildren,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { DoseOccurrence, DoseOccurrenceFilter } from '../../models/dose-occurrence.model';
import { DoseOccurrencesStore } from '../../services/dose-occurrences.store';

@Component({
  selector: 'app-dose-occurrences',
  standalone: true,
  imports: [CommonModule, UiState],
  templateUrl: './dose-occurrences.html',
  styleUrl: './dose-occurrences.scss',
  providers: [DoseOccurrencesStore],
})
export class DoseOccurrences implements AfterViewChecked {
  readonly store = inject(DoseOccurrencesStore);

  @ViewChildren('snoozeAction')
  snoozeActions?: QueryList<ElementRef<HTMLButtonElement>>;

  private pendingSnoozeFocusOccurrenceId: string | null = null;

  readonly activeFilter = signal<DoseOccurrenceFilter>('all');
  readonly selectedDurations = [10, 15, 30, 60] as const;
  readonly feedback = signal('');
  readonly feedbackError = signal(false);
  readonly selectedOccurrenceId = signal<string | null>(null);

  readonly filteredOccurrences = computed(() =>
    this.store.getFilteredOccurrences(this.activeFilter()),
  );

  constructor() {
    void this.load();
  }

  ngAfterViewChecked(): void {
    const occurrenceId = this.pendingSnoozeFocusOccurrenceId;

    if (!occurrenceId) {
      return;
    }

    const target = this.snoozeActions?.find(
      (action) => action.nativeElement.dataset['occurrence'] === occurrenceId,
    );

    if (target) {
      target.nativeElement.focus();
      this.pendingSnoozeFocusOccurrenceId = null;
    }
  }

  async load(): Promise<void> {
    this.feedback.set('');
    this.selectedOccurrenceId.set(null);
    await this.store.load();
  }

  setFilter(filter: DoseOccurrenceFilter): void {
    this.activeFilter.set(filter);
    this.feedback.set('');
  }

  selectOccurrence(occurrenceId: string): void {
    this.selectedOccurrenceId.update((current) => (current === occurrenceId ? null : occurrenceId));
    this.feedback.set('');
  }

  async snooze(occurrenceId: string, minutes: number): Promise<void> {
    this.feedback.set('');

    const result = await this.store.snoozeOccurrence(occurrenceId, minutes);

    this.feedbackError.set(!result.success);
    this.feedback.set(result.message);

    if (result.success) {
      this.pendingSnoozeFocusOccurrenceId = occurrenceId;
      this.selectedOccurrenceId.set(null);
    }
  }

  isSnoozeEligible(occurrence: DoseOccurrence): boolean {
    return this.store.canSnooze(occurrence);
  }

  formatTime(value: string, timezone: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  trackById(_: number, occurrence: { id: string }): string {
    return occurrence.id;
  }
}
