import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppDatePicker } from './date-picker';

describe('AppDatePicker', () => {
  let fixture: ComponentFixture<AppDatePicker>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AppDatePicker] }).compileComponents();
    fixture = TestBed.createComponent(AppDatePicker);
    fixture.detectChanges();
  });

  it('formats the selected value using the Colombo calendar date', () => {
    expect(fixture.componentInstance.formatDate('2024-02-29')).toBe('Feb 29, 2024');
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.date-trigger')!
      .click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Asia/Colombo');
  });

  it('supports arrow and enter keyboard selection and emits the local date value', () => {
    const picker = fixture.componentInstance;
    picker.writeValue('2024-02-28');
    picker.registerOnChange((value) => expect(value).toBe('2024-02-29'));
    picker.toggle();
    picker.onCalendarKeydown(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    expect(picker.activeDate).toBe('2024-02-29');
    picker.onCalendarKeydown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(picker.value).toBe('2024-02-29');
    expect(picker.isOpen).toBe(false);
  });

  it('closes with Escape and enforces the date range', () => {
    const picker = fixture.componentInstance;
    picker.min = '2024-02-01';
    picker.max = '2024-02-29';
    expect(picker.isDateDisabled('2024-01-31')).toBe(true);
    expect(picker.isDateDisabled('2024-03-01')).toBe(true);
    picker.toggle();
    picker.onCalendarKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(picker.isOpen).toBe(false);
  });
});
