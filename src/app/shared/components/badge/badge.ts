import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

@Component({
  selector: 'app-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'ml-badge ml-badge-' + variant()">
      @if (icon()) {
        <span class="material-symbols-outlined ml-badge-icon" aria-hidden="true">{{
          icon()
        }}</span>
      }
      @if (label()) {
        {{ label() }}
      } @else {
        <ng-content />
      }
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
    .ml-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 700;
      line-height: 1.25;
      text-transform: capitalize;
      white-space: nowrap;
    }
    .ml-badge-icon {
      font-size: 15px;
      line-height: 1;
    }
    .ml-badge-neutral {
      background: light-dark(#f1f5f9, var(--ml-dark-background));
      color: light-dark(#475569, var(--ml-dark-muted));
    }
    .ml-badge-success {
      background: light-dark(#e7f6ec, #21452d);
      color: light-dark(#166534, #87e0bc);
    }
    .ml-badge-warning {
      background: light-dark(#fef3c7, #453e21);
      color: light-dark(#92400e, #ffd08a);
    }
    .ml-badge-danger {
      background: light-dark(#fee2e2, #452121);
      color: light-dark(#991b1b, #ffa9a8);
    }
    .ml-badge-info {
      background: light-dark(#e0f2fe, var(--ml-dark-raised));
      color: light-dark(#075985, var(--ml-dark-text));
    }
  `,
})
export class AppBadge {
  readonly variant = input<BadgeVariant>('neutral');
  readonly label = input('');
  readonly icon = input('');
}
