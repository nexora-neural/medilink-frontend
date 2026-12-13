import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      [class]="'ml-card ml-card-pad-' + padding() + ' ml-card-' + variant()"
    >
      <ng-content />
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .ml-card {
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
    }
    .ml-card-muted {
      background: #f8fafc;
    }
    .ml-card-pad-default {
      padding: 24px;
    }
    .ml-card-pad-compact {
      padding: 16px;
    }
    .ml-card-pad-none {
      padding: 0;
    }
  `,
})
export class AppCard {
  readonly padding = input<'default' | 'compact' | 'none'>('default');
  readonly variant = input<'default' | 'muted'>('default');
}
