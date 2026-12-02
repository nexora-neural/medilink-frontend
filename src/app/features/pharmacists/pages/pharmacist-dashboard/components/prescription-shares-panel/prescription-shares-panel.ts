import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PharmacistDashboardShare } from '../../models/pharmacist-dashboard.models';

@Component({
  selector: 'app-prescription-shares-panel',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './prescription-shares-panel.html',
  styleUrl: './prescription-shares-panel.scss',
})
export class PrescriptionSharesPanel {
  readonly shares = input<readonly PharmacistDashboardShare[]>([]);
  readonly loading = input(false);
}
