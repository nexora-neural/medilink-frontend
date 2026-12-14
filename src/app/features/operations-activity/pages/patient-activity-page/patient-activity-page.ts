import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ActivityState } from '../../components/activity-state/activity-state';
import { PatientActivityList } from '../../components/patient-activity-list/patient-activity-list';
import { OperationsActivityApiService } from '../../operations-activity-api.service';
import { PatientActivity, ViewState, activityError } from '../../operations-activity.models';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { AppDatePicker } from '../../../../shared/components/date-picker/date-picker';
import { patientDateKey } from '../../../../shared/utils/patient-time';
@Component({
  selector: 'app-patient-activity-page',
  standalone: true,
  imports: [FormsModule, RouterLink, ActivityState, PatientActivityList, PageHeader, AppButton, AppCard, AppPagination, AppSelect, AppDatePicker],
  templateUrl: './patient-activity-page.html',
  styleUrl: './patient-activity-page.scss',
})
export class PatientActivityPage implements OnInit {
  private readonly api = inject(OperationsActivityApiService);
  readonly state = signal<ViewState>('loading');
  readonly activities = signal<PatientActivity[]>([]);
  readonly error = signal('');
  readonly page = signal(1);
  readonly total = signal(0);
  readonly pageSize = signal(20);
  readonly searchText = signal('');
  readonly eventFilter = signal('all');
  readonly activityDate = signal('');
  readonly eventOptions: SelectOption[] = [
    { value: 'all', label: 'All events' },
    { value: 'document.download', label: 'Document downloaded' },
    { value: 'document.upload', label: 'Document uploaded' },
    { value: 'report.published', label: 'Report published' },
  ];
  readonly visibleActivities = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase();
    return this.activities().filter((item) =>
      (this.eventFilter() === 'all' || item.action === this.eventFilter()) &&
      (!this.activityDate() || patientDateKey(item.occurredAt) === this.activityDate()) &&
      (!query || `${item.action} ${item.targetType ?? ''} ${item.actor} ${item.targetId ?? ''}`.toLocaleLowerCase().includes(query)),
    );
  });
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  ngOnInit(): void {
    void this.load();
  }
  async load(page = this.page()): Promise<void> {
    this.state.set('loading');
    this.activities.set([]);
    this.error.set('');
    try {
      const result = await this.api.activity(page);
      this.activities.set(
        result.items.map((row) => ({
          id: row.id,
          actor: row.action === 'report.published' ? 'Laboratory' : 'You',
          action: row.action,
          scope: row.target_type,
          targetType: row.target_type,
          targetId: row.target_id,
          outcome: row.outcome,
          occurredAt: row.created_at,
        })),
      );
      this.page.set(result.page);
      this.total.set(result.total);
      this.pageSize.set(result.page_size || 20);
      this.state.set(result.items.length ? 'ready' : 'empty');
    } catch (e) {
      this.error.set(activityError(e));
      this.state.set('error');
    }
  }
}
