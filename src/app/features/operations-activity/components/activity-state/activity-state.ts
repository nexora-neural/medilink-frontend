import { Component, input, output } from '@angular/core';
import { AppButton } from '../../../../shared/components/button/button';
import { ViewState } from '../../operations-activity.models';
@Component({
  selector: 'app-activity-state',
  standalone: true,
  imports: [AppButton],
  template: `
    @switch (state()) {
      @case ('loading') {
        <p class="state" role="status">Loading activity…</p>
      }
      @case ('empty') {
        <p class="state" role="status">{{ emptyText() }}</p>
      }
      @case ('error') {
        <div class="state">
          <p class="error" role="alert">Activity could not be loaded. Please try again.</p>
          <app-button type="button" variant="outline" (clicked)="retry.emit()">Try again</app-button>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .state {
      margin: 0;
      padding: 25px;
      color: light-dark(#8195a6, var(--ml-dark-muted));
      font-size: 13px;
      line-height: 1.6;
      text-align: center;
    }
    .error {
      margin: 0 0 12px;
      color: light-dark(#b74f53, #ffa9a8);
    }
  `,
})
export class ActivityState {
  readonly state = input.required<ViewState>();
  readonly emptyText = input('No activity.');
  readonly retry = output<void>();
}
