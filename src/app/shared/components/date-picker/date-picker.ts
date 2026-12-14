import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  forwardRef,
  HostListener,
  Input,
  inject,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

const DATE_TIME_ZONE = 'Asia/Colombo';
const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
let datePickerId = 0;

@Component({
  selector: 'app-date-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AppDatePicker), multi: true }],
  template: `
    <div class="date-picker" [class.open]="isOpen">
        <span class="field-label" [id]="id + '-label'">{{ label }}</span>
      <button
        #trigger
        class="date-trigger"
        type="button"
        role="combobox"
        aria-haspopup="dialog"
        [attr.aria-labelledby]="id + '-label'"
        [attr.aria-expanded]="isOpen"
        [attr.aria-controls]="isOpen ? id + '-calendar' : null"
        [attr.aria-describedby]="ariaDescribedBy || null"
        [attr.aria-invalid]="ariaInvalid ? 'true' : null"
        [disabled]="disabled"
        (click)="toggle()"
        (keydown)="onTriggerKeydown($event)"
      >
        <span>{{ value ? formatDate(value) : placeholder }}</span>
        <span class="material-symbols-outlined" aria-hidden="true">calendar_month</span>
      </button>
      @if (isOpen) {
        <section class="calendar" [id]="id + '-calendar'" role="dialog" [attr.aria-label]="label + ' calendar'" (keydown)="onCalendarKeydown($event)">
          <header class="calendar-heading">
            <button type="button" class="month-control" aria-label="Previous month" (click)="moveMonth(-1)"><span class="material-symbols-outlined" aria-hidden="true">chevron_left</span></button>
            <strong aria-live="polite">{{ monthLabel }}</strong>
            <button type="button" class="month-control" aria-label="Next month" (click)="moveMonth(1)"><span class="material-symbols-outlined" aria-hidden="true">chevron_right</span></button>
          </header>
          <div class="calendar-grid" role="group" [attr.aria-label]="monthLabel">
            @for (weekday of weekdays; track weekday) {
              <span class="weekday" aria-hidden="true">{{ weekday }}</span>
            }
            @for (day of calendarDays; track day.key) {
              <button
                type="button"
                class="day"
                [class.outside-month]="!day.inMonth"
                [class.selected]="day.key === value"
                [class.today]="day.key === today"
                [attr.aria-label]="formatDate(day.key)"
                [attr.aria-selected]="day.key === value"
                [attr.tabindex]="day.key === activeDate ? 0 : -1"
                [disabled]="isDateDisabled(day.key)"
                (click)="choose(day.key)"
                (focus)="activeDate = day.key"
              >{{ day.day }}</button>
            }
          </div>
          <footer class="calendar-footer">
            <span>Dates use {{ timeZone }} time</span>
            <button type="button" class="today-action" [disabled]="isDateDisabled(today)" (click)="choose(today)">Today</button>
          </footer>
        </section>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .date-picker { position: relative; width: 100%; }
    .field-label { display: block; margin-bottom: 6px; color: #23364d; font-size: 13px; font-weight: 650; }
    .date-trigger {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid #cbd7e2;
      border-radius: 10px; background: #fff; color: #26384c; font: inherit; text-align: left; cursor: pointer;
    }
    .date-trigger:hover:not(:disabled) { border-color: #7aaeb5; }
    .date-trigger:focus-visible, .month-control:focus-visible, .day:focus-visible, .today-action:focus-visible {
      outline: 3px solid #72b8bd; outline-offset: 2px;
    }
    .date-trigger:disabled { background: #f3f6f8; color: #748296; cursor: not-allowed; }
    .date-trigger .material-symbols-outlined { color: #52687e; font-size: 20px; }
    .calendar {
      position: absolute; z-index: 30; top: calc(100% + 8px); left: 0; width: min(320px, calc(100vw - 32px));
      padding: 14px; border: 1px solid #d7e1e9; border-radius: 12px; background: #fff;
      box-shadow: 0 14px 36px rgb(18 45 80 / 18%); color: #26384c;
    }
    .calendar-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .calendar-heading strong { color: #122d50; font-size: 15px; font-weight: 700; }
    .month-control, .today-action { display: inline-grid; place-items: center; min-width: 34px; min-height: 34px; border: 0; border-radius: 8px; background: transparent; color: #122d50; cursor: pointer; }
    .month-control:hover, .today-action:hover:not(:disabled) { background: #eef6fb; }
    .calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
    .weekday { display: grid; place-items: center; height: 30px; color: #748296; font-size: 11px; font-weight: 700; }
    .day { display: grid; place-items: center; aspect-ratio: 1; min-width: 0; border: 0; border-radius: 8px; background: transparent; color: #34495f; font: inherit; font-size: 13px; cursor: pointer; }
    .day:hover:not(:disabled), .day.today:not(.selected) { background: #eef6fb; }
    .day.selected { background: #122d50; color: #fff; font-weight: 700; }
    .day.outside-month { color: #94a1b0; }
    .day:disabled { color: #bdc5ce; cursor: not-allowed; }
    .calendar-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid #edf1f4; color: #748296; font-size: 11px; }
    .today-action { display: inline-flex; padding: 4px 10px; font: inherit; font-weight: 650; }
  `,
})
export class AppDatePicker implements ControlValueAccessor {
  @Input() id = `date-picker-${++datePickerId}`;
  @Input() label = 'Date';
  @Input() placeholder = 'Choose a date';
  @Input() min = '';
  @Input() max = '';
  @Input() ariaDescribedBy = '';
  @Input() ariaInvalid = false;

  readonly weekdays = WEEKDAY_LABELS;
  readonly timeZone = DATE_TIME_ZONE;
  value = '';
  isOpen = false;
  disabled = false;
  activeDate = '';
  private viewYear: number;
  private viewMonth: number;
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
  private readonly changeDetector = inject(ChangeDetectorRef);

  constructor(private readonly host: ElementRef<HTMLElement>) {
    const today = this.today;
    const current = this.parseDate(today);
    this.viewYear = current.getUTCFullYear();
    this.viewMonth = current.getUTCMonth();
  }

  get today(): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: DATE_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  get monthLabel(): string {
    return new Intl.DateTimeFormat('en', { timeZone: DATE_TIME_ZONE, month: 'long', year: 'numeric' }).format(new Date(Date.UTC(this.viewYear, this.viewMonth, 15, 12)));
  }

  get calendarDays(): { key: string; day: number; inMonth: boolean }[] {
    const first = new Date(Date.UTC(this.viewYear, this.viewMonth, 1));
    const offset = first.getUTCDay();
    const start = new Date(Date.UTC(this.viewYear, this.viewMonth, 1 - offset));
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + index));
      return { key: this.dateKey(date), day: date.getUTCDate(), inMonth: date.getUTCMonth() === this.viewMonth };
    });
  }

  toggle(): void {
    if (this.disabled) return;
    this.isOpen ? this.close() : this.open();
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.open();
      this.focusActiveDate();
    }
  }

  onCalendarKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      this.host.nativeElement.querySelector<HTMLButtonElement>('.date-trigger')?.focus();
      return;
    }
    const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' ? -7 : event.key === 'ArrowDown' ? 7 : 0;
    if (delta) {
      event.preventDefault();
      const base = this.parseDate(this.activeDate || this.value || this.today);
      base.setUTCDate(base.getUTCDate() + delta);
      this.activeDate = this.dateKey(base);
      this.viewYear = base.getUTCFullYear();
      this.viewMonth = base.getUTCMonth();
      this.focusActiveDate();
    } else if (event.key === 'Enter' && this.activeDate && !this.isDateDisabled(this.activeDate)) {
      event.preventDefault();
      this.choose(this.activeDate);
    }
  }

  moveMonth(amount: number): void {
    const date = new Date(Date.UTC(this.viewYear, this.viewMonth + amount, 1));
    this.viewYear = date.getUTCFullYear();
    this.viewMonth = date.getUTCMonth();
    this.activeDate = this.dateKey(date);
  }

  choose(date: string): void {
    if (this.isDateDisabled(date)) return;
    this.value = date;
    this.onChange(date);
    this.onTouched();
    this.close();
  }

  isDateDisabled(date: string): boolean {
    return !!((this.min && date < this.min) || (this.max && date > this.max));
  }

  formatDate(value: string): string {
    const date = this.parseDate(value);
    return new Intl.DateTimeFormat('en', { timeZone: DATE_TIME_ZONE, dateStyle: 'medium' }).format(date);
  }

  writeValue(value: string | null): void {
    this.value = value ?? '';
    if (this.value) {
      const date = this.parseDate(this.value);
      this.viewYear = date.getUTCFullYear();
      this.viewMonth = date.getUTCMonth();
      this.activeDate = this.value;
    }
    this.changeDetector.markForCheck();
  }

  registerOnChange(fn: (value: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void { this.disabled = disabled; this.changeDetector.markForCheck(); }

  @HostListener('document:click', ['$event'])
  closeOutside(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  private open(): void {
    this.isOpen = true;
    const date = this.parseDate(this.value || this.today);
    this.activeDate = this.value || this.today;
    this.viewYear = date.getUTCFullYear();
    this.viewMonth = date.getUTCMonth();
  }

  private close(): void { this.isOpen = false; }

  private focusActiveDate(): void {
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLButtonElement>('.day[tabindex="0"]')?.focus());
  }

  private parseDate(value: string): Date {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year || 2000, (month || 1) - 1, day || 1, 12));
  }

  private dateKey(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }
}
