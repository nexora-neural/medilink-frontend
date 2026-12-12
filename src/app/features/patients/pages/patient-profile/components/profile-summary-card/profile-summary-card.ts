import { Component, input } from '@angular/core';
import { PatientDetails } from '../../patient-profile';

@Component({
  selector: 'app-profile-summary-card',
  imports: [],
  templateUrl: './profile-summary-card.html',
  styleUrl: './profile-summary-card.scss',
})
export class ProfileSummaryCard {
  readonly profile = input.required<PatientDetails>();

  get initials(): string {
    return (
      this.profile()
        .name.trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || 'P'
    );
  }
}
