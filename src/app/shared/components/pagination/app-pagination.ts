import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppSelect, type SelectOption } from '../select/app-select';

type PageItem = number | 'ellipsis';

@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [FormsModule, AppSelect],
  templateUrl: './app-pagination.html',
  styleUrl: './app-pagination.scss',
})
export class AppPagination implements OnChanges {
  @Input() currentPage = 1;
  @Input() totalPages = 1;
  @Input() pageSize = 20;
  @Input() pageSizeOptions: readonly number[] = [10, 20, 50];
  @Input() ariaLabel = 'Pagination';
  @Input() disabled = false;
  @Input() totalItems?: number;
  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();

  draftPage: number | null = 1;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['currentPage'] || changes['totalPages']) {
      this.draftPage = this.currentPage;
    }
  }

  get pageItems(): PageItem[] {
    const total = Math.max(1, Math.trunc(this.totalPages));
    if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

    const current = Math.min(Math.max(1, this.currentPage), total);
    const visible = new Set<number>([1, total]);
    for (let page = Math.max(1, current - 1); page <= Math.min(total, current + 1); page++) {
      visible.add(page);
    }
    if (current <= 3) {
      visible.add(2);
      visible.add(3);
    }
    if (current >= total - 2) {
      visible.add(total - 1);
      visible.add(total - 2);
    }

    const pages = [...visible].sort((left, right) => left - right);
    const items: PageItem[] = [];
    pages.forEach((page, index) => {
      if (index > 0 && page - pages[index - 1] > 1) items.push('ellipsis');
      items.push(page);
    });
    return items;
  }

  get pageSizeSelectOptions(): SelectOption[] {
    return this.pageSizeOptions.map((size) => ({ value: String(size), label: String(size) }));
  }

  setPage(page: number): void {
    if (this.disabled) return;
    const nextPage = Math.min(Math.max(Math.trunc(page), 1), Math.max(1, this.totalPages));
    if (nextPage === this.currentPage) return;
    this.draftPage = nextPage;
    this.pageChange.emit(nextPage);
  }

  goToDraftPage(): void {
    if (this.draftPage === null || !Number.isFinite(this.draftPage)) {
      this.draftPage = this.currentPage;
      return;
    }
    this.setPage(this.draftPage);
  }

  setPageSize(value: string): void {
    if (this.disabled) return;
    const size = Number(value);
    if (this.pageSizeOptions.includes(size) && size !== this.pageSize) {
      this.pageSizeChange.emit(size);
    }
  }
}
