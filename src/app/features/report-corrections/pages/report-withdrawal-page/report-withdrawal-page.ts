import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReportCorrectionStore } from '../../services/report-correction.store';

import { WithdrawalReason } from '../../components/withdrawal-reason/withdrawal-reason';
import { WithdrawalConfirmation } from '../../components/withdrawal-confirmation/withdrawal-confirmation';
import { ReportEmptyState } from '../../components/empty-state/empty-state';

@Component({
  selector: 'app-report-withdrawal-page',
  standalone: true,
  imports: [RouterLink, WithdrawalReason, WithdrawalConfirmation, ReportEmptyState, AppButton, AppCard, PageHeader],
  templateUrl: './report-withdrawal-page.html',
})
export class ReportWithdrawalPage {
  readonly s = inject(ReportCorrectionStore);

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((params) => {
        void this.s.open(params.get('id') ?? '');
      });
  }
  canLeave(): boolean {
    return this.s.canLeave();
  }
}
