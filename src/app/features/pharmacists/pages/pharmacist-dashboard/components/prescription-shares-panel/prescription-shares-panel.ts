import { AppBadge } from '../../../../../../shared/components/badge/badge';
import { AppCard } from '../../../../../../shared/components/card/card';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PharmacistDashboardShare } from '../../models/pharmacist-dashboard.models';

import { ShortReferencePipe } from '../../../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-prescription-shares-panel',
  standalone: true,
  imports: [ShortReferencePipe, RouterLink, AppCard, AppBadge],
  templateUrl: './prescription-shares-panel.html',
  styleUrl: './prescription-shares-panel.scss',
})
export class PrescriptionSharesPanel {
  readonly shares = input<readonly PharmacistDashboardShare[]>([]);
  readonly loading = input(false);
}
