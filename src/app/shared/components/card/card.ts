import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-content />`,
  host: {
    '[class.ml-card]': 'true',
    '[class.ml-card-pad-default]': "padding() === 'default'",
    '[class.ml-card-pad-compact]': "padding() === 'compact'",
    '[class.ml-card-pad-none]': "padding() === 'none'",
    '[class.ml-card-muted]': "variant() === 'muted'",
    '[attr.role]': 'role() || null',
    '[attr.aria-label]': 'ariaLabel() || null',
    '[attr.aria-labelledby]': 'ariaLabelledBy() || null',
    '[attr.aria-busy]': 'ariaBusy() || null',
  },
  styles: `
    :host {
      display: block;
      border-radius: 12px !important;
      border: 1px solid #e2e8f0;
      background: #ffffff;
    }
    :host(.ml-card-muted) {
      background: #f8fafc;
    }
    :host(.ml-card-pad-default) {
      padding: 24px !important;
    }
    :host(.ml-card-pad-compact) {
      padding: 16px !important;
    }
    :host(.ml-card-pad-none) {
      padding: 0 !important;
    }
  `,
})
export class AppCard {
  readonly padding = input<'default' | 'compact' | 'none'>('default');
  readonly variant = input<'default' | 'muted'>('default');
  readonly role = input('');
  readonly ariaLabel = input('', { alias: 'aria-label' });
  readonly ariaLabelledBy = input('', { alias: 'aria-labelledby' });
  readonly ariaBusy = input<boolean | 'true' | 'false' | null>(null, { alias: 'aria-busy' });
}
