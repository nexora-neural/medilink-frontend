import { AppButton } from '../../../../../../shared/components/button/button';
import { AppCard } from '../../../../../../shared/components/card/card';
import { Component, EventEmitter, Output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-patient-onboarding-checklist',
  standalone: true,
  imports: [RouterLink, AppButton, AppCard],
  templateUrl: './patient-onboarding-checklist.html',
  styleUrl: './patient-onboarding-checklist.scss',
})
export class PatientOnboardingChecklist {
  @Output() dismiss = new EventEmitter<void>();
}
