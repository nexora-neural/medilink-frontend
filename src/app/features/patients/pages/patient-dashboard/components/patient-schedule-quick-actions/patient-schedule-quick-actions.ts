import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-patient-schedule-quick-actions',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="schedule-actions">
      @if (status === 'taken') {
        <span class="dose-status-pill dose-taken">Taken</span>
      } @else if (status === 'skipped') {
        <span class="dose-status-pill dose-skipped">Skipped</span>
      } @else {
        <button
          type="button"
          class="dose-quick-btn dose-quick-taken"
          [disabled]="busy"
          (click)="record.emit('taken')"
        >
          Taken
        </button>
        <button
          type="button"
          class="dose-quick-btn dose-quick-skip"
          [disabled]="busy"
          (click)="record.emit('skipped')"
        >
          Skip
        </button>
      }
      <a
        class="round-action"
        routerLink="/workspace/patient/medications"
        [attr.aria-label]="'Open schedule for ' + medicineName"
      >
        <span class="material-symbols-outlined" aria-hidden="true">arrow_outward</span>
      </a>
    </div>
  `,
  styles: `
    .schedule-actions {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .dose-quick-btn,
    .dose-status-pill {
      padding: 4px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
    }
    .dose-quick-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 34px;
      box-sizing: border-box;
      border: 1px solid #dbe4eb;
      background: #f4f7f9;
      color: #5c7384;
      cursor: pointer;
    }
    .dose-quick-btn:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .dose-quick-taken,
    .dose-taken {
      background: #e8f7f0;
      border-color: #b7e4ce;
      color: #176b48;
    }
    .dose-quick-taken:hover:not(:disabled) {
      background: #176b48;
      color: #fff;
    }
    .dose-skipped {
      background: #f1f5f8;
      color: #607687;
    }
    .round-action {
      display: grid;
      place-items: center;
      flex: 0 0 27px;
      width: 27px;
      height: 27px;
      border-radius: 50%;
      background: #f1f7fa;
      color: #257fa7;
      text-decoration: none;
    }
  `,
})
export class PatientScheduleQuickActions {
  @Input({ required: true }) status!: string;
  @Input({ required: true }) medicineName!: string;
  @Input() busy = false;
  @Output() record = new EventEmitter<'taken' | 'skipped'>();
}
