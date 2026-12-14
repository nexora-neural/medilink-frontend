import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LabReport } from '../../models/report-correction.models';
import { ReportVersionLink } from '../version-link/version-link';
import { ShortReferencePipe } from '../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-report-details-card',
  standalone: true,
  imports: [ShortReferencePipe, RouterLink, ReportVersionLink, AppButton, AppCard, AppBadge],
  templateUrl: './details-card.html',
})
export class ReportDetailsCard {
  readonly report = input.required<LabReport>();
  readonly base = input.required<string>();
  readonly canCorrect = input(false);
  readonly canWithdraw = input(false);
  readonly correction = output<void>();
  readonly download = output<void>();
  readonly pending = input(false);
  readonly downloadBlockedByWithdrawal = input(false);
}
