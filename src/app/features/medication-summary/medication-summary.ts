import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

type Preview = 'ready' | 'loading' | 'empty' | 'error';
interface Dose {
  day: string;
  medicine: string;
  status: 'Taken' | 'Skipped' | 'Unreported';
}

function dateOffset(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

@Component({
  selector: 'app-medication-summary',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './medication-summary.html',
  styleUrl: './medication-summary.scss',
})
export class MedicationSummary {
  readonly doctor = inject(ActivatedRoute).snapshot.data['audience'] === 'doctor';
  readonly today = dateOffset(0);
  start = dateOffset(-6);
  end = this.today;
  appliedStart = this.start;
  appliedEnd = this.end;
  state: Preview = 'ready';
  validation = '';
  readonly doses: Dose[] = [
    { day: dateOffset(-1), medicine: 'Medicine A', status: 'Taken' },
    { day: dateOffset(-2), medicine: 'Medicine A', status: 'Taken' },
    { day: dateOffset(-3), medicine: 'Medicine B', status: 'Skipped' },
    { day: dateOffset(-4), medicine: 'Medicine B', status: 'Unreported' },
  ];
  readonly dispensing = [
    { day: dateOffset(-3), medicine: 'Medicine A', quantity: '30 tablets' },
    { day: dateOffset(-5), medicine: 'Medicine B', quantity: '14 tablets' },
  ];
  get filtered(): Dose[] {
    return this.doses.filter(
      (d) => d.day >= this.appliedStart && d.day <= this.appliedEnd && d.day <= this.today,
    );
  }
  get supplies() {
    return this.dispensing.filter((d) => d.day >= this.appliedStart && d.day <= this.appliedEnd);
  }
  count(status: Dose['status']): number {
    return this.filtered.filter((d) => d.status === status).length;
  }
  get percent(): number {
    return Math.round((this.count('Taken') / this.filtered.length) * 100);
  }
  apply(): void {
    if (!this.start || !this.end || this.start > this.end || this.end > this.today) {
      this.validation =
        'Enter a valid date range ending today or earlier. The start date must be on or before the end date.';
      return;
    }
    this.validation = '';
    this.appliedStart = this.start;
    this.appliedEnd = this.end;
    this.state = 'ready';
  }
  changePreview(event: Event): void {
    this.state = (event.target as HTMLSelectElement).value as Preview;
  }
  retry(): void {
    this.state = 'ready';
  }
}
