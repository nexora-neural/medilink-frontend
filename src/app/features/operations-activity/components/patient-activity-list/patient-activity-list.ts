import { Component, input } from '@angular/core';
import { AppBadge, BadgeVariant } from '../../../../shared/components/badge/badge';
import { PatientActivity } from '../../operations-activity.models';
import { formatPatientTimestamp } from '../../../../shared/utils/patient-time';
@Component({
  selector: 'app-patient-activity-list',
  standalone: true,
  imports: [AppBadge],
  templateUrl: './patient-activity-list.html',
  styleUrl: './patient-activity-list.scss',
})
export class PatientActivityList {
  readonly activities = input.required<readonly PatientActivity[]>();

  actionLabel(action: string): string {
    const labels: Record<string, string> = {
      'document.download': 'Document downloaded',
      'report.published': 'Report added to your records',
      'document.upload': 'Document uploaded',
    };
    return (
      labels[action] ?? action.replace(/[._]/g, ' ').replace(/^./, (letter) => letter.toUpperCase())
    );
  }

  targetTypeLabel(targetType?: string): string {
    if (!targetType) return 'Record';
    return targetType
      .trim()
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  outcomeLabel(outcome?: string): string {
    if (outcome === 'success') return 'Completed';
    if (outcome === 'failure') return 'Failed';
    if (outcome === 'denied') return 'Denied';
    return outcome ? outcome.replace(/^./, (letter) => letter.toUpperCase()) : 'Recorded';
  }

  outcomeVariant(outcome?: string): BadgeVariant {
    if (outcome === 'success') return 'success';
    if (outcome === 'failure') return 'danger';
    if (outcome === 'denied') return 'warning';
    return 'neutral';
  }

  formatTimestamp(value: string): string {
    return formatPatientTimestamp(value);
  }

  targetReference(id?: string | null): string {
    if (!id) return '';
    return `#REC-${id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()}`;
  }
}
