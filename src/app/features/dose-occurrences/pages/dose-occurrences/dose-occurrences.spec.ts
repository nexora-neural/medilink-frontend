import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DoseOccurrences } from './dose-occurrences';

describe('DoseOccurrences', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DoseOccurrences],
    }).compileComponents();
  });

  it('restores focus to the same snooze button after selecting a duration', () => {
    const fixture = TestBed.createComponent(DoseOccurrences);

    document.body.appendChild(fixture.nativeElement);

    try {
      fixture.detectChanges();

      const root = fixture.nativeElement as HTMLElement;

      const snoozeButton = root.querySelector<HTMLButtonElement>('[data-occurrence="dose-001"]');

      expect(snoozeButton).toBeDefined();

      snoozeButton!.focus();
      snoozeButton!.click();
      fixture.detectChanges();

      const durationButton = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === '10 min',
      );

      expect(durationButton).toBeDefined();

      durationButton!.focus();
      durationButton!.click();
      fixture.detectChanges();

      expect(document.activeElement).toBe(snoozeButton);
      expect(snoozeButton!.getAttribute('aria-expanded')).toBe('false');
    } finally {
      fixture.nativeElement.remove();
      fixture.destroy();
    }
  });

  it('preserves snoozed values and scheduled time after Refresh', () => {
    const fixture = TestBed.createComponent(DoseOccurrences);

    try {
      fixture.detectChanges();

      const root = fixture.nativeElement as HTMLElement;

      const snoozeButton = root.querySelector<HTMLButtonElement>('[data-occurrence="dose-001"]');

      expect(snoozeButton).toBeDefined();

      snoozeButton!.click();
      fixture.detectChanges();

      const durationButton = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === '10 min',
      );

      expect(durationButton).toBeDefined();

      durationButton!.click();
      fixture.detectChanges();

      const original = fixture.componentInstance.store
        .occurrences()
        .find((item) => item.id === 'dose-001');

      expect(original?.snoozedUntil).toBeTruthy();

      const originalScheduledFor = original!.scheduledFor;
      const originalSnoozedUntil = original!.snoozedUntil;

      const refreshButton = [...root.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
        button.textContent?.includes('Refresh'),
      );

      expect(refreshButton).toBeDefined();

      refreshButton!.click();
      fixture.detectChanges();

      const refreshed = fixture.componentInstance.store
        .occurrences()
        .find((item) => item.id === 'dose-001');

      expect(refreshed?.scheduledFor).toBe(originalScheduledFor);
      expect(refreshed?.snoozedUntil).toBe(originalSnoozedUntil);
    } finally {
      fixture.destroy();
    }
  });
});
