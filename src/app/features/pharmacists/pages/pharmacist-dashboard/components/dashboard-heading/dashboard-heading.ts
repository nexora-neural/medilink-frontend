import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppButton } from '../../../../../../shared/components/button/button';
import { PageHeader } from '../../../../../../shared/components/page-header/page-header';

@Component({
  selector: 'app-pharmacist-dashboard-heading',
  standalone: true,
  imports: [RouterLink, AppButton, PageHeader],
  templateUrl: './dashboard-heading.html',
  styleUrl: './dashboard-heading.scss',
})
export class PharmacistDashboardHeading {
  readonly pharmacistName = input.required<string>();
  readonly blocked = input(false);
  readonly loading = input(false);
  readonly refreshRequested = output<void>();
}
