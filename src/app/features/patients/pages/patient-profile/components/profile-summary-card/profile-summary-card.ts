import { Component, input } from '@angular/core';
import { ActiveRole } from '../../../../../../core/context/active-role.service';
import { AppBadge } from '../../../../../../shared/components/badge/badge';
import { AppCard } from '../../../../../../shared/components/card/card';
import { PatientDetails } from '../../patient-profile';

@Component({
  selector: 'app-profile-summary-card',
  imports: [AppBadge, AppCard],
  templateUrl: './profile-summary-card.html',
  styleUrl: './profile-summary-card.scss',
})
export class ProfileSummaryCard {
  readonly profile = input.required<PatientDetails>();
  readonly role = input<ActiveRole>('Patient');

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
