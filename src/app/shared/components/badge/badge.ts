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
      background: #f1f5f9;
      color: #475569;
    }
    .ml-badge-success {
      background: #e7f6ec;
      color: #166534;
    }
    .ml-badge-warning {
      background: #fef3c7;
      color: #92400e;
    }
    .ml-badge-danger {
      background: #fee2e2;
      color: #991b1b;
    }
    .ml-badge-info {
      background: #e0f2fe;
      color: #075985;
    }
  `,
})
export class AppBadge {
  readonly variant = input<BadgeVariant>('neutral');
  readonly label = input('');
  readonly icon = input('');
}
