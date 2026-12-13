import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppSelect, type SelectOption } from '../../../../shared/components/select/app-select';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PATIENT_TIME_ZONE } from '../../../../shared/utils/patient-time';
import { ResponseOccurrence } from './medication-responses-api.service';

type HistoryStatus = 'all' | 'taken' | 'skipped' | 'awaiting' | 'cancelled';
type HistorySort = 'newest' | 'oldest';

@Component({
  selector: 'app-medication-history',
  standalone: true,
  imports: [FormsModule, AppButton, AppCard, AppBadge, AppSelect, AppPagination],
  templateUrl: './medication-history.html',
  styleUrl: './medication-history.scss',
})
export class MedicationHistory implements OnChanges {
  @Input({ required: true }) rows: ResponseOccurrence[] = [];
  @Input() range: '30days' | 'all' = '30days';
  @Input() reportedCount = 0;
  @Input() actionsDisabled = false;
  @Output() rangeChange = new EventEmitter<'30days' | 'all'>();
  @Output() openResponse = new EventEmitter<ResponseOccurrence>();

  readonly rangeOptions: readonly SelectOption[] = [
    { value: '30days', label: 'Last 30 days' },
    { value: 'all', label: 'All available history' },
  ];
  readonly statusOptions: readonly SelectOption[] = [
    { value: 'all', label: 'All statuses' },
    { value: 'taken', label: 'Taken' },
    { value: 'skipped', label: 'Skipped' },
    { value: 'awaiting', label: 'No response' },
    { value: 'cancelled', label: 'Cancelled' },
  ];
  readonly sortOptions: readonly SelectOption[] = [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
  ];
  readonly pageSizeOptions: readonly number[] = [10, 20, 50];

  search = '';
  status: HistoryStatus = 'all';
  sort: HistorySort = 'newest';
  pageSize = 20;
  page = 1;
  private rowsKey = '';

  ngOnChanges(changes: SimpleChanges): void {
    const rowsKey = this.rows
      .map(({ id, status, scheduledFor }) => `${id}:${status}:${scheduledFor}`)
      .join('|');
    if (changes['range'] || rowsKey !== this.rowsKey) {
      this.page = 1;
    }
    this.rowsKey = rowsKey;
  }

  setRange(value: string): void {
    if (value === '30days' || value === 'all') this.rangeChange.emit(value);
  }

  setStatus(value: string): void {
    if (this.statusOptions.some((option) => option.value === value)) {
      this.status = value as HistoryStatus;
      this.filtersChanged();
    }
  }

  setSort(value: string): void {
    if (this.sortOptions.some((option) => option.value === value)) {
      this.sort = value as HistorySort;
      this.filtersChanged();
    }
  }

  get filteredRows(): ResponseOccurrence[] {
    const query = this.search.trim().toLocaleLowerCase();
    return this.rows
      .filter((item) => {
        const matchesText =
          !query || `${item.medicineName} ${item.dosage}`.toLocaleLowerCase().includes(query);
        const matchesStatus =
          this.status === 'all' ||
          (this.status === 'taken' && item.status === 'taken') ||
          (this.status === 'skipped' && item.status === 'skipped') ||
          (this.status === 'cancelled' && item.status === 'cancelled') ||
          (this.status === 'awaiting' && item.status !== 'cancelled' && !this.hasResponse(item));
        return matchesText && matchesStatus;
      })
      .sort((left, right) => {
        const direction = this.sort === 'newest' ? -1 : 1;
        return direction * (Date.parse(left.scheduledFor) - Date.parse(right.scheduledFor));
      });
  }

  get pageRows(): ResponseOccurrence[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredRows.slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredRows.length / this.pageSize));
  }

  get showingStart(): number {
    return this.filteredRows.length ? (this.page - 1) * this.pageSize + 1 : 0;
  }

  get showingEnd(): number {
    return Math.min(this.page * this.pageSize, this.filteredRows.length);
  }

  get noResponseCount(): number {
    return this.rows.filter((item) => item.status !== 'cancelled' && !this.hasResponse(item)).length;
  }

  get hasActiveFilters(): boolean {
    return (
      !!this.search.trim() ||
      this.status !== 'all' ||
      this.sort !== 'newest' ||
      this.range !== '30days'
    );
  }

  hasResponse(item: ResponseOccurrence): boolean {
    return item.status === 'taken' || item.status === 'skipped';
  }

  statusLabel(item: ResponseOccurrence): string {
    if (item.status === 'taken') return 'Taken';
    if (item.status === 'skipped') return 'Skipped';
    if (item.status === 'cancelled') return 'Cancelled';
    return 'No response';
  }

  formatDoseDateTime(item: ResponseOccurrence): string {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: item.timezone || PATIENT_TIME_ZONE,
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(item.scheduledFor));
  }

  filtersChanged(): void {
    this.page = 1;
  }

  setPage(page: number): void {
    this.page = Math.min(Math.max(page, 1), this.totalPages);
  }

  setPageSize(value: number): void {
    this.pageSize = [10, 20, 50].includes(value) ? value : 20;
    this.page = 1;
  }

  resetFilters(): void {
    this.search = '';
    this.status = 'all';
    this.sort = 'newest';
    this.page = 1;
    this.rangeChange.emit('30days');
  }
}
