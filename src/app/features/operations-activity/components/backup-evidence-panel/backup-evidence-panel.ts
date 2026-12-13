import { Component, input } from '@angular/core';
import { AppBadge, BadgeVariant } from '../../../../shared/components/badge/badge';
import { BackupEvidence } from '../../operations-activity.models';
@Component({
  selector: 'app-backup-evidence-panel',
  standalone: true,
  imports: [AppBadge],
  template: `
    <h2>Backup evidence</h2>
    @for (item of evidence(); track item.id) {
      <div class="record">
        <div>
          <strong>{{ item.id }}</strong>
          <small>{{ item.completedAt }}</small>
          <small>{{ item.verification }}</small>
          <small>{{ item.coverage }}</small>
          @if (item.errorCode) {
            <small>{{ item.errorCode }}</small>
          }
        </div>
        <app-badge
          [variant]="statusVariant(item.status)"
          [icon]="statusIcon(item.status)"
          [label]="statusLabel(item.status)"
        />
      </div>
    } @empty {
      <p class="empty">No backup evidence available.</p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      margin: 0 0 14px;
      font-size: 19px;
      letter-spacing: -0.3px;
    }
    .record {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 17px 0;
      border-top: 1px solid light-dark(#edf2f6, var(--ml-dark-border));
    }
    strong {
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    small {
      display: block;
      margin-top: 5px;
      color: light-dark(#8da0af, var(--ml-dark-muted));
      font-size: 11px;
      line-height: 1.5;
    }
    .empty {
      padding: 25px;
      color: light-dark(#8195a6, var(--ml-dark-muted));
      font-size: 13px;
      text-align: center;
    }
    @media (max-width: 500px) {
      .record {
        align-items: flex-start;
        flex-wrap: wrap;
      }
    }
  `,
})
export class BackupEvidencePanel {
  readonly evidence = input.required<readonly BackupEvidence[]>();

  statusLabel(status: string): string {
    return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  statusVariant(status: string): BadgeVariant {
    if (status === 'succeeded' || status === 'Succeeded') return 'success';
    if (status === 'failed' || status === 'Failed') return 'danger';
    if (status === 'running' || status === 'Running') return 'warning';
    return 'neutral';
  }

  statusIcon(status: string): string {
    return this.statusVariant(status) === 'success' ? 'check_circle' : '';
  }
}
