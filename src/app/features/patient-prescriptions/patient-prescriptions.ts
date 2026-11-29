import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, inject, OnInit, PendingTasks, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DocumentUpload } from '../../shared/components/document-upload/document-upload';
import { UiState } from '../../shared/components/ui-state/ui-state';
import {
  PatientPrescriptionsStore,
  SaveAttempt,
  PatientPrescription,
  PrescriptionDraft,
} from './patient-prescriptions.store';

const requiredText = [Validators.required, Validators.pattern(/\S/)];
const medicine = () =>
  new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(160)],
    }),
    dose: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(200)],
    }),
    frequency: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(200)],
    }),
    instructions: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
  });
@Component({
  selector: 'app-patient-prescriptions',
  imports: [ReactiveFormsModule, RouterLink, DocumentUpload, UiState],
  templateUrl: './patient-prescriptions.html',
  styleUrl: './patient-prescriptions.scss',
})
export class PatientPrescriptions implements OnInit {
  private readonly store = inject(PatientPrescriptionsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tasks = inject(PendingTasks);
  private attempt: SaveAttempt = {};
  readonly records = signal<PatientPrescription[]>([]);
  readonly state = signal<'loading' | 'ready' | 'denied' | 'error'>('loading');
  readonly view = signal<'list' | 'form' | 'review' | 'detail'>('list');
  readonly selected = signal<PatientPrescription | null>(null);
  readonly files = signal<File[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly today = (() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  })();
  readonly form = new FormGroup({
    prescribedOn: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control) => {
          const value = control.value as string;
          return value &&
            (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
              Number.isNaN(Date.parse(value)) ||
              new Date(value).toISOString().slice(0, 10) !== value ||
              value > this.today)
            ? { date: true }
            : null;
        },
      ],
    }),
    prescriber: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(160)],
    }),
    confirmation: new FormControl(false, {
      nonNullable: true,
      validators: [Validators.requiredTrue],
    }),
  });
  readonly medicines = [medicine()];
  get valid(): boolean {
    return (
      this.form.valid && this.files().length <= 1 && this.medicines.every((group) => group.valid)
    );
  }
  ngOnInit(): void {
    void this.load();
  }
  async load(): Promise<void> {
    const finish = this.tasks.add();
    this.records.set([]);
    this.state.set('loading');
    try {
      this.records.set(await this.store.list());
      this.state.set('ready');
    } catch (error) {
      this.state.set(this.isDenied(error) ? 'denied' : 'error');
    } finally {
      finish();
    }
  }
  private navigate(view: 'list' | 'form' | 'review' | 'detail'): void {
    this.view.set(view);
    // Wait until Angular renders the target view before moving keyboard focus.
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('h2[tabindex]')?.focus());
  }
  add(): void {
    if (this.saving()) return;
    this.attempt = {};
    this.form.reset();
    this.medicines.splice(0);
    this.medicines.push(medicine());
    this.files.set([]);
    this.error.set('');
    this.message.set('');
    this.navigate('form');
  }
  addMedicine(): void {
    if (this.medicines.length < 20) this.medicines.push(medicine());
  }
  removeMedicine(index: number): void {
    if (this.medicines.length > 1) this.medicines.splice(index, 1);
  }
  fieldError(control: FormControl): boolean {
    return control.touched && control.invalid;
  }
  review(): void {
    this.form.markAllAsTouched();
    this.medicines.forEach((group) => group.markAllAsTouched());
    if (!this.valid) {
      this.error.set('Check the highlighted fields and confirm the information.');
      setTimeout(() =>
        this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    this.error.set('');
    this.navigate('review');
  }
  edit(): void {
    if (this.canEdit()) {
      this.attempt = {};
      this.error.set('');
      this.navigate('form');
    }
  }
  cancel(): void {
    if (!this.saving()) {
      this.error.set('');
      this.navigate('list');
      void this.load();
    }
  }
  details(record: PatientPrescription): void {
    this.selected.set(record);
    this.navigate('detail');
  }
  draft(): PrescriptionDraft {
    const value = this.form.getRawValue();
    return {
      prescribedOn: value.prescribedOn,
      prescriber: value.prescriber.trim(),
      medicines: this.medicines
        .map((group) => group.getRawValue())
        .map((m) => ({
          name: m.name.trim(),
          dose: m.dose.trim(),
          frequency: m.frequency.trim(),
          instructions: m.instructions.trim(),
        })),
      evidence: [...this.files()],
    };
  }
  canEdit(): boolean {
    return !this.saving() && !this.attempt.draftId && !this.attempt.createUncertain;
  }

  async save(): Promise<void> {
    if (this.saving() || this.view() !== 'review' || !this.valid) return;
    const draft = this.draft();
    await this.submit(() => this.store.add(draft, this.attempt));
  }

  async confirmSaved(): Promise<void> {
    const record = this.selected();
    if (this.saving() || this.view() !== 'detail' || record?.status !== 'draft') return;
    await this.submit(() => this.store.confirm(record.id));
  }

  private async submit(save: () => Promise<PatientPrescription>): Promise<void> {
    const finish = this.tasks.add();
    this.saving.set(true);
    this.error.set('');
    try {
      const record = await save();
      this.records.update((records) => [
        record,
        ...records.filter((item) => item.id !== record.id),
      ]);
      this.selected.set(record);
      this.message.set('Saved for personal use. This prescription is not clinically verified.');
      this.navigate('detail');
    } catch (error) {
      this.error.set(
        this.isDenied(error)
          ? 'Access unavailable. Sign in with the patient account that owns this prescription.'
          : this.attempt.createUncertain
            ? 'Saving could not be confirmed. Return to the list and check for a saved draft before adding another.'
            : 'Unable to confirm the prescription. Your entries are still available. Please try again.',
      );
    } finally {
      this.saving.set(false);
      finish();
    }
  }

  private isDenied(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
  }
}
