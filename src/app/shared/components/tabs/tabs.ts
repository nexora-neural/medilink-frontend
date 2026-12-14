import { ChangeDetectionStrategy, Component, ElementRef, input, output } from '@angular/core';

export interface TabOption {
  id: string;
  label: string;
  disabled?: boolean;
}

@Component({
  selector: 'app-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="label()">
      @for (tab of tabs(); track tab.id; let index = $index) {
        <button
          type="button"
          role="tab"
          class="tab"
          [class.active]="tab.id === selected()"
          [attr.aria-selected]="tab.id === selected()"
          [attr.tabindex]="tab.id === selected() ? 0 : -1"
          [attr.data-tab-id]="tab.id"
          [disabled]="tab.disabled || disabled()"
          (click)="select(tab.id)"
          (keydown)="onKeydown($event, index)"
        >{{ tab.label }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      align-items: stretch;
      gap: 6px;
      width: 100%;
      border-bottom: 1px solid #dbe5ec;
    }
    .tab {
      position: relative;
      flex: 0 0 auto;
      min-height: 44px;
      padding: 10px 16px;
      border: 0;
      border-radius: 10px 10px 0 0;
      background: transparent;
      color: #53677d;
      font: inherit;
      font-weight: 650;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .tab:hover:not(:disabled) { background: #eef6fb; color: #122d50; }
    .tab.active { background: #eef6fb; color: #122d50; }
    .tab.active::after {
      position: absolute;
      right: 10px;
      bottom: -1px;
      left: 10px;
      height: 3px;
      border-radius: 3px 3px 0 0;
      background: #122d50;
      content: '';
    }
    .tab:focus-visible { z-index: 1; outline: 3px solid #72b8bd; outline-offset: -3px; }
    .tab:disabled { opacity: .55; cursor: not-allowed; }
  `,
})
export class AppTabs {
  readonly tabs = input.required<readonly TabOption[]>();
  readonly selected = input.required<string>();
  readonly label = input('Sections');
  readonly disabled = input(false);
  readonly selectedChange = output<string>();

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  select(id: string): void {
    const item = this.tabs().find((tab) => tab.id === id);
    if (!item || item.disabled || this.disabled() || id === this.selected()) return;
    this.selectedChange.emit(id);
  }

  focusTab(id: string): void {
    [...this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[data-tab-id]')]
      .find((button) => button.dataset['tabId'] === id)?.focus();
  }

  onKeydown(event: KeyboardEvent, index: number): void {
    const enabled = this.tabs().map((tab, i) => ({ tab, i })).filter(({ tab }) => !tab.disabled && !this.disabled());
    if (!enabled.length) return;
    const position = enabled.findIndex(({ i }) => i === index);
    let next: number | undefined;
    if (event.key === 'ArrowRight') next = enabled[(position + 1) % enabled.length].i;
    else if (event.key === 'ArrowLeft') next = enabled[(position - 1 + enabled.length) % enabled.length].i;
    else if (event.key === 'Home') next = enabled[0].i;
    else if (event.key === 'End') next = enabled[enabled.length - 1].i;
    if (next === undefined) return;
    event.preventDefault();
    const tab = this.tabs()[next];
    this.select(tab.id);
    this.focusTab(tab.id);
  }
}
