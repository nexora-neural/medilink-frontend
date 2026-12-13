import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

const THEME_KEY = 'medilink-theme';

type Theme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly darkMode = signal(false);
  readonly dark = this.darkMode.asReadonly();

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    const browser = this.document.defaultView;
    if (!browser) return;

    const preference = browser.matchMedia?.('(prefers-color-scheme: dark)');
    const sync = () => {
      const explicit = this.document.documentElement.dataset['theme'];
      this.darkMode.set(
        explicit === 'dark' || (explicit !== 'light' && preference?.matches === true),
      );
    };
    const syncStorage = (event: StorageEvent) => {
      if (
        event.storageArea !== browser.localStorage ||
        (event.key !== THEME_KEY && event.key !== null)
      ) {
        return;
      }
      const theme = browser.localStorage.getItem(THEME_KEY);
      this.setDocumentTheme(theme === 'light' || theme === 'dark' ? theme : null);
      sync();
    };

    sync();
    preference?.addEventListener('change', sync);
    browser.addEventListener('storage', syncStorage);
    inject(DestroyRef).onDestroy(() => {
      preference?.removeEventListener('change', sync);
      browser.removeEventListener('storage', syncStorage);
    });
  }

  toggle(): void {
    const theme = this.dark() ? 'light' : 'dark';
    this.setDocumentTheme(theme);
    this.darkMode.set(theme === 'dark');
    try {
      this.document.defaultView?.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Keep the choice for the current tab if storage is unavailable.
    }
  }

  private setDocumentTheme(theme: Theme | null): void {
    const root = this.document.documentElement;
    if (theme) {
      root.dataset['theme'] = theme;
    } else {
      delete root.dataset['theme'];
    }
  }
}
