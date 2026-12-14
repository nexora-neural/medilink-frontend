import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardStatus } from '../../models/doctor-dashboard.models';

import { AppButton } from '../../../../../../shared/components/button/button';
@Component({
  selector: 'app-dashboard-status-panel',
  imports: [RouterLink, AppButton],
  templateUrl: './dashboard-status-panel.html',
  styleUrl: './dashboard-status-panel.scss',
})
export class DashboardStatusPanel {
  readonly status = input<DashboardStatus>('error');
  readonly message = input('');
  readonly retryRequested = output<void>();
}
