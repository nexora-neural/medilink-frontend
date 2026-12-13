import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReportCorrectionStore } from '../../services/report-correction.store';

import { ReportDetailsCard } from '../../components/details-card/details-card';
import { ReportEmptyState } from '../../components/empty-state/empty-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';

@Component({
  selector: 'app-report-detail-page',
  standalone: true,
  imports: [RouterLink, ReportDetailsCard, ReportEmptyState, PageHeader, AppButton, AppCard],
  templateUrl: './report-detail-page.html',
})
export class ReportDetailPage {
  readonly s = inject(ReportCorrectionStore);

  private readonly router = inject(Router);
  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((params) => void this.s.open(params.get('id') ?? ''));
  }
  correct(): void {
    void this.router.navigate([this.s.base, this.s.selectedId, 'correct']);
  }
}
