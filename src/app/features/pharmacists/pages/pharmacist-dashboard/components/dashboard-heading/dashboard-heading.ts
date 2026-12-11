import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-pharmacist-dashboard-heading',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './dashboard-heading.html',
  styleUrl: './dashboard-heading.scss',
})
export class PharmacistDashboardHeading {
  readonly pharmacistName = input.required<string>();
  readonly blocked = input(false);
  readonly loading = input(false);
  readonly refreshRequested = output<void>();
}
