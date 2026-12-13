import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';

@Component({
  selector: 'app-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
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
      [class]="'ml-btn ml-btn-' + variant() + (fullWidth() ? ' ml-btn-full' : '')"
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
    .ml-btn-primary {
      background: var(--ml-color-primary-action, #122d50);
      border-color: var(--ml-color-primary-action, #122d50);
      color: #ffffff;
    }
    .ml-btn-primary:hover:not(:disabled) {
      background: #0f2440;
    }
    .ml-btn-secondary {
      background: light-dark(#f1f5f9, var(--ml-dark-background));
      border-color: light-dark(#e2e8f0, var(--ml-dark-border));
      color: light-dark(#0f172a, var(--ml-dark-text));
    }
    .ml-btn-secondary:hover:not(:disabled) {
      background: light-dark(#e2e8f0, var(--ml-dark-raised));
    }
    .ml-btn-outline {
      background: light-dark(#ffffff, var(--ml-dark-surface));
      border-color: light-dark(#cbd5e1, var(--ml-dark-border));
      color: light-dark(#0f172a, var(--ml-dark-text));
    }
    .ml-btn-outline:hover:not(:disabled) {
      background: light-dark(#f8fafc, var(--ml-dark-background));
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
  `,
})
export class AppButton {
  readonly variant = input<ButtonVariant>('primary');
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly fullWidth = input(false);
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
