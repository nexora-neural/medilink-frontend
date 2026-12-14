import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReportCorrectionStore } from '../../services/report-correction.store';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';

import { ShortReferencePipe } from '../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-report-list-page',
  standalone: true,
  imports: [ShortReferencePipe, RouterLink, CommonModule, PageHeader, AppButton, AppCard, AppBadge, AppPagination],
  templateUrl: './report-list-page.html',
})
export class ReportListPage {
  readonly s = inject(ReportCorrectionStore);

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  readonly isPatient = this.route.snapshot.data['audience'] === 'patient';

  readonly requestRoute = '/workspace/lab-staff/upload-requests';
  readonly pageSize = 20;

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.s.total / this.pageSize));
  }

  get currentReports() {
    return this.s.reports.filter((report) => report.status === 'Published');
  }

  get previousReports() {
    return this.s.reports.filter((report) => report.status !== 'Published');
  }

  constructor() {
    this.title.setTitle(
      this.isPatient ? 'Medical reports | MediLink' : 'Uploaded reports | MediLink',
    );
    void this.s.loadPage();
  }

  select(id: string): void {
    void this.router.navigate([this.s.base, id]);
  }
}
