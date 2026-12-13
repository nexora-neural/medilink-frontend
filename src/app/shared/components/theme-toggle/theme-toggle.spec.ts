import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeToggle } from './theme-toggle';

describe('ThemeToggle', () => {
  afterEach(() => {
    delete document.documentElement.dataset['theme'];
    localStorage.removeItem('medilink-theme');
  });

  it('uses the saved document theme and remembers a new choice', () => {
    document.documentElement.dataset['theme'] = 'dark';
    localStorage.setItem('medilink-theme', 'dark');
    const fixture = TestBed.createComponent(ThemeToggle);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.textContent).toContain('light_mode');

    button.click();
    fixture.detectChanges();

    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(localStorage.getItem('medilink-theme')).toBe('light');
  });

  it('updates every toggle when the preference changes in another tab', () => {
    const first = TestBed.createComponent(ThemeToggle);
    const second = TestBed.createComponent(ThemeToggle);
    localStorage.setItem('medilink-theme', 'dark');
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'medilink-theme',
        newValue: 'dark',
        storageArea: localStorage,
      }),
    );
    first.detectChanges();
    second.detectChanges();

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(first.nativeElement.querySelector('button').getAttribute('aria-pressed')).toBe('true');
    expect(second.nativeElement.querySelector('button').getAttribute('aria-pressed')).toBe('true');
  });
});
