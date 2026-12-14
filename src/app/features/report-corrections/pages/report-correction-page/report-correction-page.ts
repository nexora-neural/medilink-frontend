import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReportCorrectionStore } from '../../services/report-correction.store';

import { CorrectionFields } from '../../components/correction-fields/correction-fields';
import { CorrectionConfirmation } from '../../components/correction-confirmation/correction-confirmation';
import { ReportEmptyState } from '../../components/empty-state/empty-state';

@Component({
  selector: 'app-report-correction-page',
  standalone: true,
  imports: [RouterLink, CorrectionFields, CorrectionConfirmation, ReportEmptyState, AppButton, AppCard, PageHeader],
  templateUrl: './report-correction-page.html',
})
export class ReportCorrectionPage {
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
