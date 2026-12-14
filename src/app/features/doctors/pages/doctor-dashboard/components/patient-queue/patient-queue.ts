import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DoctorPatient } from '../../models/doctor-dashboard.models';

import { AppCard } from '../../../../../../shared/components/card/card';
import { AppBadge } from '../../../../../../shared/components/badge/badge';
@Component({
  selector: 'app-patient-queue',
  standalone: true,
  imports: [RouterLink, AppCard, AppBadge],
  templateUrl: './patient-queue.html',
  styleUrl: './patient-queue.scss',
})
export class PatientQueue {
  readonly patients = input.required<readonly DoctorPatient[]>();
  readonly loading = input(false);
}
