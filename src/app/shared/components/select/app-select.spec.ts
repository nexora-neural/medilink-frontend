import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppSelect } from './app-select';

describe('AppSelect', () => {
  let fixture: ComponentFixture<AppSelect>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AppSelect] }).compileComponents();
    fixture = TestBed.createComponent(AppSelect);
    fixture.componentRef.setInput('id', 'test-select');
    fixture.componentRef.setInput('label', 'Organization');
    fixture.componentRef.setInput('searchable', true);
    fixture.componentRef.setInput('options', [
      { value: 'inactive', label: 'Central Clinic', description: 'Inactive', disabled: true },
      { value: 'north', label: 'Central Clinic', description: 'North branch · #A4BE00DF' },
      { value: 'south', label: 'Central Clinic', description: 'South branch · #B5CE11AF' },
    ]);
    fixture.detectChanges();
  });

  it('searches labels and metadata and selects the active result with Enter', () => {
    const select = fixture.componentInstance;
    const changed = vi.spyOn(select.valueChange, 'emit');
    select.toggle();
    select.setSearchTerm('South branch');
    expect(select.filteredOptions.map((option) => option.value)).toEqual(['south']);
    select.onSearchKeydown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(select.value).toBe('south');
    expect(changed).toHaveBeenCalledWith('south');
    expect(select.isOpen).toBe(false);
  });

  it('skips disabled options during arrow-key navigation and closes with Escape', () => {
    const select = fixture.componentInstance;
    select.toggle();
    select.activeIndex = 0;
    select.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    expect(select.activeIndex).toBe(1);
    select.onSearchKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(select.isOpen).toBe(false);
  });
});
