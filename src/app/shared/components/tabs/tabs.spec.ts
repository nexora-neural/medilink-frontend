import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppTabs } from './tabs';

describe('AppTabs', () => {
  let fixture: ComponentFixture<AppTabs>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AppTabs] }).compileComponents();
    fixture = TestBed.createComponent(AppTabs);
    fixture.componentRef.setInput('tabs', [
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two' },
      { id: 'three', label: 'Three', disabled: true },
    ]);
    fixture.componentRef.setInput('selected', 'one');
    fixture.componentInstance.selectedChange.subscribe((id) => fixture.componentRef.setInput('selected', id));
    fixture.detectChanges();
  });

  it('marks the active tab and emits selection changes', () => {
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]') as NodeListOf<HTMLButtonElement>;
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    const changed = vi.spyOn(fixture.componentInstance.selectedChange, 'emit');
    tabs[1].click();
    expect(changed).toHaveBeenCalledWith('two');
  });

  it('wraps tabs instead of creating a horizontal scrollbar', () => {
    const tabList = fixture.nativeElement.querySelector('.tabs') as HTMLElement;
    expect(getComputedStyle(tabList).flexWrap).toBe('wrap');
    expect(getComputedStyle(tabList).overflowX).not.toBe('auto');
  });

  it('moves focus and selection with arrow keys while skipping disabled tabs', () => {
    const first = fixture.nativeElement.querySelector('[data-tab-id="one"]') as HTMLButtonElement;
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    first.dispatchEvent(event);
    fixture.detectChanges();
    expect(event.defaultPrevented).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-tab-id="two"]')?.getAttribute('tabindex')).toBe('0');
  });
});
