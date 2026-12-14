import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Input,
  QueryList,
  ViewChildren,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { DoseOccurrence, DoseOccurrenceFilter } from '../../models/dose-occurrence.model';
import { DoseOccurrencesStore } from '../../services/dose-occurrences.store';

@Component({
  selector: 'app-dose-occurrences',
  standalone: true,
  imports: [CommonModule, UiState, AppBadge],
  templateUrl: './dose-occurrences.html',
  styleUrl: './dose-occurrences.scss',
  providers: [DoseOccurrencesStore],
})
export class DoseOccurrences {
  @Input() embedded = false;
  readonly store = inject(DoseOccurrencesStore);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChildren('snoozeAction')
  snoozeActions?: QueryList<ElementRef<HTMLButtonElement>>;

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
    if (this.destroyRef.destroyed) return;

    this.feedbackError.set(!result.success);
    this.feedback.set(result.message);

    if (result.success) {
      this.selectedOccurrenceId.set(null);
      // Wait until Angular has removed the options and re-enabled the button.
      // Focusing a still-disabled button is ignored by native browsers.
      afterNextRender(
        {
          write: () => {
            const target = this.snoozeActions?.find(
              ({ nativeElement }) =>
                nativeElement.dataset['occurrence'] === occurrenceId &&
                nativeElement.isConnected &&
                !nativeElement.disabled,
            )?.nativeElement;
            target?.focus({ preventScroll: true });
          },
        },
        { injector: this.injector },
      );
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
