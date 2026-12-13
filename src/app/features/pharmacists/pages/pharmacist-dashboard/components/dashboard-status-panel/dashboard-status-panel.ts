import { AppButton } from '../../../../../../shared/components/button/button';
import { AppCard } from '../../../../../../shared/components/card/card';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-pharmacist-dashboard-status-panel',
  standalone: true,
  imports: [RouterLink, AppButton, AppCard],
  templateUrl: './dashboard-status-panel.html',
  styleUrl: './dashboard-status-panel.scss',
})
export class PharmacistDashboardStatusPanel {
  readonly state = input.required<'error' | 'denied' | 'expired'>();
  readonly retryRequested = output<void>();
}
