import { Component, input, output } from '@angular/core';
import { AppButton } from '../../../../shared/components/button/button';
@Component({
  selector: 'app-activity-page-controls',
  standalone: true,
  imports: [AppButton],
  template: `<nav [attr.aria-label]="label()">
    <app-button type="button" variant="outline" [disabled]="busy() || page() <= 1" (clicked)="changePage.emit(page() - 1)">
      Previous
    </app-button>
    <span>Page {{ page() }} · {{ total() }} results</span>
    <app-button
      type="button"
      variant="primary"
      [disabled]="busy() || page() * 20 >= total()"
      (clicked)="changePage.emit(page() + 1)"
    >
      Next
    </app-button>
  </nav>`,
  styles: `
    nav {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      margin-top: 16px;
      font-size: 12px;
    }
  `,
})
export class ActivityPageControls {
  readonly page = input(1);
  readonly total = input(0);
  readonly busy = input(false);
  readonly label = input('Activity pages');
  readonly changePage = output<number>();
}
