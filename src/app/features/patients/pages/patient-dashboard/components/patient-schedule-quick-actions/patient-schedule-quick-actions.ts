import { Component, EventEmitter, Input, Output } from '@angular/core';
import { AppButton } from '../../../../../../shared/components/button/button';
import { AppBadge } from '../../../../../../shared/components/badge/badge';

@Component({
  selector: 'app-patient-schedule-quick-actions',
  standalone: true,
  imports: [AppButton, AppBadge],
  template: `
    <div class="schedule-actions">
      @if (status === 'taken') {
        <app-badge
          role="status"
          variant="success"
          icon="check_circle"
          label="Taken"
          [attr.aria-label]="'Patient-reported Taken for ' + medicineName + ' at ' + scheduledTime"
        />
      } @else if (status === 'skipped') {
        <app-badge
          role="status"
          variant="neutral"
          label="Skipped"
          [attr.aria-label]="
            'Patient-reported Skipped for ' + medicineName + ' at ' + scheduledTime
          "
        />
      } @else if (!eligible) {
        <app-badge
          role="status"
          variant="info"
          label="Upcoming"
          [attr.aria-label]="'Upcoming dose of ' + medicineName + ' at ' + scheduledTime"
        />
      } @else {
        <app-button
          type="button"
          class="dose-quick-btn dose-quick-taken"
          variant="primary"
          [ariaLabel]="'Mark ' + medicineName + ' as taken at ' + scheduledTime"
          [disabled]="busy"
          [loading]="busy"
          (clicked)="record.emit('taken')"
        >
          {{ busy ? 'Saving…' : 'Mark taken' }}
        </app-button>
        <app-button
          type="button"
          class="dose-quick-btn dose-quick-skip"
          variant="secondary"
          [ariaLabel]="'Mark ' + medicineName + ' as skipped at ' + scheduledTime"
          [disabled]="busy"
          (clicked)="record.emit('skipped')"
        >
          Skip
        </app-button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .schedule-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
      flex-shrink: 0;
    }
    app-button.dose-quick-btn {
      flex-shrink: 0;
    }
    @media (max-width: 680px) {
      :host,
      .schedule-actions {
        width: 100%;
      }
    }
  `,
})
export class PatientScheduleQuickActions {
  @Input({ required: true }) status!: string;
  @Input({ required: true }) medicineName!: string;
  @Input({ required: true }) scheduledTime!: string;
  @Input() eligible = false;
  @Input() busy = false;
  @Output() record = new EventEmitter<'taken' | 'skipped'>();
}
