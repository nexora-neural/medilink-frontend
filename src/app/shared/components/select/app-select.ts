import {
  Component,
  forwardRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

let selectInstanceId = 0;

@Component({
  selector: 'app-select',
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AppSelect),
      multi: true,
    },
  ],
  host: {
    '[class.select-inline]': "layout === 'inline'",
  },
  templateUrl: './app-select.html',
  styleUrl: './app-select.scss',
})
export class AppSelect implements ControlValueAccessor {
  @Input() id = `app-select-${++selectInstanceId}`;
  @Input() label = 'Choose an option';
  @Input() options: readonly SelectOption[] = [];
  @Input() value = '';
  @Input() disabled = false;
  @Input() required = false;
  @Input() searchable = false;
  @Input() ariaDescribedBy = '';
  @Input() ariaInvalid: boolean | null = null;
  @Input() searchPlaceholder = 'Search options';
  @Input() noResultsText = 'No matching options.';
  @Input() layout: 'stacked' | 'inline' = 'stacked';
  @Output() valueChange = new EventEmitter<string>();

  isOpen = false;
  activeIndex = -1;
  searchTerm = '';

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  get filteredOptions(): readonly SelectOption[] {
    const query = this.searchTerm.trim().toLocaleLowerCase();
    if (!query) return this.options;
    return this.options.filter((option) =>
      `${option.label} ${option.description ?? ''}`.toLocaleLowerCase().includes(query),
    );
  }

  constructor(private readonly elementRef: ElementRef<HTMLElement>) {}

  get selectedLabel(): string {
    return this.options.find((option) => option.value === this.value)?.label ?? this.label;
  }

  get activeOptionId(): string | null {
    return this.isOpen && this.activeIndex >= 0
      ? `${this.id}-option-${this.activeIndex}`
      : null;
  }

  toggle(): void {
    if (this.isOpen) {
      this.close();
      return;
    }
    this.open();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.isOpen) {
        this.open();
        return;
      }
      if (!this.filteredOptions.length) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const options = this.filteredOptions;
      const selectedIndex = options.findIndex((option) => option.value === this.value && !option.disabled);
      let next = this.activeIndex < 0 ? selectedIndex : this.activeIndex;
      for (let attempts = 0; attempts < options.length; attempts++) {
        next = next < 0
          ? direction === 1 ? 0 : options.length - 1
          : (next + direction + options.length) % options.length;
        if (!options[next].disabled) {
          this.activeIndex = next;
          break;
        }
      }
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      if (!this.isOpen || !this.filteredOptions.length) return;
      event.preventDefault();
      const indexes = this.filteredOptions.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0);
      this.activeIndex = event.key === 'Home' ? indexes[0] ?? -1 : indexes.at(-1) ?? -1;
      return;
    }

    if (event.key === 'Escape') {
      if (!this.isOpen) return;
      event.preventDefault();
      this.close();
      return;
    }

    if ((event.key === 'Enter' || event.key === ' ') && this.isOpen) {
      event.preventDefault();
      const option = this.filteredOptions[this.activeIndex];
      if (option) this.select(option);
    }
  }

  setSearchTerm(value: string): void {
    this.searchTerm = value;
    this.activeIndex = this.filteredOptions.findIndex((option) => !option.disabled);
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      this.elementRef.nativeElement.querySelector<HTMLButtonElement>('.select-trigger')?.focus();
      return;
    }
    if (event.key === 'Enter') {
      const option = this.filteredOptions[this.activeIndex];
      if (option && !option.disabled) {
        event.preventDefault();
        this.select(option);
      }
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const options = this.filteredOptions;
    if (!options.length) return;
    let next = this.activeIndex;
    for (let attempts = 0; attempts < options.length; attempts++) {
      next = (next + direction + options.length) % options.length;
      if (!options[next].disabled) {
        this.activeIndex = next;
        return;
      }
    }
  }

  select(option: SelectOption): void {
    if (this.disabled || option.disabled) return;
    this.value = option.value;
    this.onChange(option.value);
    this.onTouched();
    this.valueChange.emit(option.value);
    this.close();
  }

  optionId(index: number): string {
    return `${this.id}-option-${index}`;
  }

  onOptionMouseDown(event: MouseEvent): void {
    event.preventDefault();
  }

  writeValue(value: string | null): void {
    this.value = value ?? '';
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target as Node)) this.close();
  }

  private open(): void {
    if (this.disabled) return;
    this.isOpen = true;
    this.searchTerm = '';
    this.activeIndex = this.filteredOptions.findIndex((option) => option.value === this.value);
  }

  private close(): void {
    this.isOpen = false;
    this.activeIndex = -1;
    this.searchTerm = '';
  }
}
