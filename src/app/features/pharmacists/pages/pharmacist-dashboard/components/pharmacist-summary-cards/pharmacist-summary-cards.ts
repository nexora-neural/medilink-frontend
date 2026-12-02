import { Component, input } from '@angular/core';
import { PharmacistDashboardSummary } from '../../models/pharmacist-dashboard.models';

@Component({
  selector: 'app-pharmacist-summary-cards',
  standalone: true,
  templateUrl: './pharmacist-summary-cards.html',
  styleUrl: './pharmacist-summary-cards.scss',
})
export class PharmacistSummaryCards {
  readonly summary = input.required<PharmacistDashboardSummary>();
  readonly loading = input(false);
}
