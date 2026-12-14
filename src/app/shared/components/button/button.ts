import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'clear';

@Component({
  selector: 'app-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.clear-button-host]': "variant() === 'clear'",
  },
  template: `
    <button
      [type]="type()"
      [disabled]="disabled() || loading()"
      [attr.aria-busy]="loading() || ariaBusy()"
      [attr.aria-disabled]="ariaDisabled() || null"
      [attr.aria-expanded]="ariaExpanded()"
      [attr.aria-haspopup]="ariaHaspopup() || null"
      [attr.aria-label]="ariaLabel() || null"
      [attr.aria-describedby]="ariaDescribedBy() || null"
      [attr.aria-pressed]="ariaPressed()"
      [attr.aria-controls]="ariaControls() || null"
      [attr.aria-selected]="ariaSelected()"
      [attr.role]="buttonRole() || null"
      [attr.tabindex]="buttonTabIndex()"
      [attr.data-action]="dataAction() || null"
      [attr.data-occurrence]="dataOccurrence() || null"
      [id]="buttonId()"
      [class]="'ml-btn ml-btn-' + variant() + (fullWidth() ? ' ml-btn-full' : '') + (compact() ? ' ml-btn-compact' : '')"
      (mousedown)="onMouseDown($event)"
      (click)="onClick($event)"
    >
      <ng-content />
    </button>
  `,
  styles: `
    :host {
      display: inline-block;
    }
    :host(.clear-button-host) {
      display: flex;
      justify-content: flex-end;
    }
    .ml-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 40px;
      padding: 10px 18px;
      border-radius: 8px;
      border: 1px solid transparent;
      font-family: inherit;
      font-size: 14px;
      font-weight: 600;
      line-height: 1.25;
      cursor: pointer;
      transition:
        background-color 0.15s ease,
        border-color 0.15s ease,
        opacity 0.15s ease;
    }
    .ml-btn:focus-visible {
      outline: 2px solid #0284c7;
      outline-offset: 2px;
    }
    .ml-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .ml-btn-full {
      width: 100%;
    }
    .ml-btn-compact {
      min-height: 36px;
      gap: 6px;
      padding: 8px 9px;
      font-size: 13px;
      white-space: nowrap;
    }
    .ml-btn-primary {
      background: var(--ml-color-primary-action, #122d50);
      border-color: var(--ml-color-primary-action, #122d50);
      color: #ffffff;
    }
    .ml-btn-primary:hover:not(:disabled) {
      background: #0f2440;
    }
    .ml-btn-secondary {
      background: #f1f5f9;
      border-color: #e2e8f0;
      color: #0f172a;
    }
    .ml-btn-secondary:hover:not(:disabled) {
      background: #e2e8f0;
    }
    .ml-btn-outline {
      background: #ffffff;
      border-color: #cbd5e1;
      color: #0f172a;
    }
    .ml-btn-outline:hover:not(:disabled) {
      background: #f8fafc;
      border-color: #94a3b8;
    }
    .ml-btn-danger {
      background: #dc2626;
      border-color: #dc2626;
      color: #ffffff;
    }
    .ml-btn-danger:hover:not(:disabled) {
      background: #b91c1c;
    }
    .ml-btn-clear {
      min-height: 40px;
      padding: 8px 10px;
      border-color: transparent;
      border-radius: 6px;
      background: transparent;
      color: #91a3af;
      font-size: 13px;
      font-weight: 600;
      text-align: right;
    }
    .ml-btn-clear:not(:disabled) {
      color: #167fac;
    }
    .ml-btn-clear:hover:not(:disabled) {
      border-color: #d5e7ef;
      background: #eef6fa;
      color: #122d50;
    }
    .ml-btn-clear:disabled {
      opacity: 1;
      color: #91a3af;
      cursor: not-allowed;
    }
  `,
})
export class AppButton {
  readonly variant = input<ButtonVariant>('primary');
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly fullWidth = input(false);
  readonly compact = input(false);
  readonly ariaLabel = input('');
  readonly ariaDescribedBy = input<string | null>('');
  readonly ariaPressed = input<boolean | 'true' | 'false' | null>(null);
  readonly ariaBusy = input<boolean | 'true' | 'false' | null>(null);
  readonly ariaDisabled = input<boolean | 'true' | 'false' | null>(null);
  readonly ariaExpanded = input<boolean | 'true' | 'false' | null>(null);
  readonly ariaHaspopup = input('');
  readonly ariaControls = input('');
  readonly ariaSelected = input<boolean | 'true' | 'false' | null>(null);
  readonly buttonRole = input('');
  readonly buttonTabIndex = input<number | null>(null);
  readonly buttonId = input('');
  readonly dataAction = input('');
  readonly dataOccurrence = input('');
  readonly clicked = output<MouseEvent>();
  readonly pressed = output<MouseEvent>();

  onMouseDown(event: MouseEvent): void {
    this.pressed.emit(event);
  }

  onClick(event: MouseEvent): void {
    if (!this.disabled() && !this.loading()) {
      this.clicked.emit(event);
    }
  }
}
