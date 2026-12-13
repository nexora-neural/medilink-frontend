import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';

export interface SelectOption {
  value: string;
  label: string;
}

let selectInstanceId = 0;

@Component({
  selector: 'app-select',
  standalone: true,
  host: {
    '[class.select-inline]': "layout === 'inline'",
  },
  templateUrl: './app-select.html',
  styleUrl: './app-select.scss',
})
export class AppSelect {
  @Input() label = 'Choose an option';
  @Input() options: readonly SelectOption[] = [];
  @Input() value = '';
  @Input() layout: 'stacked' | 'inline' = 'stacked';
  @Output() valueChange = new EventEmitter<string>();

  readonly id = `app-select-${++selectInstanceId}`;
  isOpen = false;
  activeIndex = -1;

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
      if (!this.options.length) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const start =
        this.activeIndex < 0
          ? this.options.findIndex((option) => option.value === this.value)
          : this.activeIndex;
      const next = start < 0
        ? (direction === 1 ? 0 : this.options.length - 1)
        : (start + direction + this.options.length) % this.options.length;
      this.activeIndex = next;
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      if (!this.isOpen || !this.options.length) return;
      event.preventDefault();
      this.activeIndex = event.key === 'Home' ? 0 : this.options.length - 1;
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
      const option = this.options[this.activeIndex];
      if (option) this.select(option);
    }
  }

  select(option: SelectOption): void {
    this.valueChange.emit(option.value);
    this.close();
  }

  optionId(index: number): string {
    return `${this.id}-option-${index}`;
  }

  onOptionMouseDown(event: MouseEvent): void {
    event.preventDefault();
  }

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(event: MouseEvent): void {
    if (!this.elementRef.nativeElement.contains(event.target as Node)) this.close();
  }

  private open(): void {
    this.isOpen = true;
    this.activeIndex = this.options.findIndex((option) => option.value === this.value);
  }

  private close(): void {
    this.isOpen = false;
    this.activeIndex = -1;
  }
}
