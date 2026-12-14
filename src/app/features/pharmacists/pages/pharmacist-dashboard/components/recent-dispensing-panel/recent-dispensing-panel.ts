import { AppBadge } from '../../../../../../shared/components/badge/badge';
import { AppCard } from '../../../../../../shared/components/card/card';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PharmacistDashboardEvent } from '../../models/pharmacist-dashboard.models';

@Component({
  selector: 'app-recent-dispensing-panel',
  standalone: true,
  imports: [RouterLink, AppCard, AppBadge],
  templateUrl: './recent-dispensing-panel.html',
  styleUrl: './recent-dispensing-panel.scss',
})
export class RecentDispensingPanel {
  readonly events = input<readonly PharmacistDashboardEvent[]>([]);
  readonly loading = input(false);
}
