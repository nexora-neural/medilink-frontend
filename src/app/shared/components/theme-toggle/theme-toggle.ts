import { Component, inject } from '@angular/core';
import { ThemeService } from '../../../core/theme.service';

@Component({
  selector: 'app-theme-toggle',
  template: `
    <button
      type="button"
      aria-label="Dark mode"
      [attr.aria-pressed]="theme.dark()"
      (click)="theme.toggle()"
    >
      <span class="material-symbols-outlined" aria-hidden="true">{{
        theme.dark() ? 'light_mode' : 'dark_mode'
      }}</span>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: 0 0 auto;
    }
    button {
      display: grid;
      width: 2.75rem;
      height: 2.75rem;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 50%;
      color: var(--ml-color-text);
      background: transparent;
      cursor: pointer;
    }
    button:hover {
      background: color-mix(in srgb, currentColor 10%, transparent);
    }
  `,
})
export class ThemeToggle {
  protected readonly theme = inject(ThemeService);
}
