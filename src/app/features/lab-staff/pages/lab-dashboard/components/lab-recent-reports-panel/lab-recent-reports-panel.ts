import { AppBadge } from '../../../../../../shared/components/badge/badge';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LabDashboardReport } from '../../models/lab-dashboard.models';

import { ShortReferencePipe } from '../../../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-lab-recent-reports-panel',
  standalone: true,
  imports: [ShortReferencePipe, RouterLink, AppBadge],
  templateUrl: './lab-recent-reports-panel.html',
  styleUrl: './lab-recent-reports-panel.scss',
})
export class LabRecentReportsPanel {
  readonly reports = input.required<readonly LabDashboardReport[]>();
}
