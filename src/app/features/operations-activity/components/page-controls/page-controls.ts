import { Component, input, output } from '@angular/core';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
@Component({
  selector: 'app-activity-page-controls',
  standalone: true,
  imports: [AppPagination],
  template: `<app-pagination [currentPage]="page()" [totalPages]="totalPages" [pageSize]="20"
    [pageSizeOptions]="[20]" [totalItems]="total()" [disabled]="busy()" [ariaLabel]="label()"
    (pageChange)="changePage.emit($event)" />`,
})
export class ActivityPageControls {
  readonly page = input(1);
  readonly total = input(0);
  readonly busy = input(false);
  readonly label = input('Activity pages');
  readonly changePage = output<number>();
  get totalPages(): number { return Math.max(1, Math.ceil(this.total() / 20)); }
}
