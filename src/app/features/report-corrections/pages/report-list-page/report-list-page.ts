import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReportCorrectionStore } from '../../services/report-correction.store';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppTabs } from '../../../../shared/components/tabs/tabs';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { AppDatePicker } from '../../../../shared/components/date-picker/date-picker';
import { FormsModule } from '@angular/forms';
import { UiState } from '../../../../shared/components/ui-state/ui-state';

import { ShortReferencePipe } from '../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-report-list-page',
  standalone: true,
  imports: [ShortReferencePipe, RouterLink, CommonModule, FormsModule, PageHeader, AppButton, AppCard, AppBadge, AppPagination, AppTabs, AppSelect, AppDatePicker, UiState],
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
  readonly reportTab = signal<'current' | 'previous'>('current');
  readonly searchText = signal('');
  readonly statusFilter = signal('all');
  readonly reportDate = signal('');
  readonly statusOptions: SelectOption[] = [
    { value: 'all', label: 'All statuses' },
    { value: 'Published', label: 'Published' },
    { value: 'Superseded', label: 'Superseded' },
    { value: 'Withdrawn', label: 'Withdrawn' },
  ];
  readonly tabs = computed(() => [
    { id: 'current', label: `Current reports (${this.currentReports.length})` },
    { id: 'previous', label: `Previous reports (${this.previousReports.length})` },
  ]);

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.s.total / this.pageSize));
  }

  get currentReports() {
    return this.s.reports.filter((report) => report.status === 'Published');
  }

  get previousReports() {
    return this.s.reports.filter((report) => report.status !== 'Published');
  }

  get visiblePatientReports() {
    const query = this.searchText().trim().toLocaleLowerCase();
    return this.s.reports.filter((report) => {
      const current = report.status === 'Published';
      return current === (this.reportTab() === 'current') &&
        (this.statusFilter() === 'all' || report.status === this.statusFilter()) &&
        (!this.reportDate() || report.date === this.reportDate()) &&
        (!query || `${report.type} ${report.reference ?? ''}`.toLocaleLowerCase().includes(query));
    });
  }

  clearFilters(): void {
    this.searchText.set('');
    this.statusFilter.set('all');
    this.reportDate.set('');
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
