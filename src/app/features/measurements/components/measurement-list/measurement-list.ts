import { AppButton } from '../../../../shared/components/button/button';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { DatePipe } from '@angular/common';
import { Component, input, output } from '@angular/core';

import { MeasurementRecord, measurementLabel, readingText } from '../../models/measurement.model';

@Component({
  selector: 'app-measurement-list',
  standalone: true,
  imports: [DatePipe, AppButton, AppBadge],
  templateUrl: './measurement-list.html',
  styleUrl: './measurement-list.scss',
})
export class MeasurementList {
  readonly measurements = input.required<MeasurementRecord[]>();

  readonly correctionRequested = output<MeasurementRecord>();

  readonly label = measurementLabel;
  readonly reading = readingText;

  sourceLabel(source: string): string {
    const labels: Record<string, string> = {
      patient: 'Patient-added', doctor: 'Doctor-recorded', pharmacist: 'Pharmacist-recorded',
      lab_staff: 'Lab staff-recorded', approved_external_system: 'External system', admin: 'Admin-recorded',
    };
    return labels[source] ?? 'Recorded';
  }
}
