import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';

import { AuthService } from '../../../../core/auth.service';
import {
  Consultation,
  DoctorPatientQueueApi,
  QueueEntry,
} from '../../../doctors/pages/doctor-patient-queue/doctor-patient-queue-api.service';

import { VaccinationDraft, VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';

type ConsultationStatus = 'waiting' | 'in-consultation' | 'completed';
type FormMode = 'baseline' | 'correction';

interface ConsultationPatient {
  id: string;
  name: string;
  referenceNumber: string;
  consultationPermission: 'granted' | 'not-granted';
  hasMeasurementAccess: boolean;
  consultationId: string;
  status: ConsultationStatus;
}

interface ConsultationPage {
  items: Consultation[];
  page: number;
  page_size: number;
  total: number;
}

function getLocalDateString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
@Component({
  selector: 'app-doctor-vaccination-entry',
  standalone: true,
  imports: [AppButton, AppCard, AppBadge, PageHeader, AppSelect],
  templateUrl: './doctor-vaccination-entry.html',
  styleUrl: './doctor-vaccination-entry.scss',
})
export class DoctorVaccinationEntry implements OnInit {
  private readonly store = inject(VaccinationStore);
  private readonly queueApi = inject(DoctorPatientQueueApi);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly dialogData = inject<{ patientId: string }>(MAT_DIALOG_DATA, { optional: true });
  readonly embedded = input(false);
  readonly dialogRef = inject(MatDialogRef<DoctorVaccinationEntry>, { optional: true });

  readonly doctorUserId = signal<string | null>(null);

  readonly patients = signal<ConsultationPatient[]>([]);
  readonly patientOptions = computed<SelectOption[]>(() => [
    { value: '', label: this.patients().length ? 'Select a patient' : 'No patients available in your queue' },
    ...this.patients().map((patient) => ({
      value: patient.id,
      label: patient.name,
      description: `Patient reference ${patient.referenceNumber}`,
    })),
  ]);
  readonly selectedPatientId = signal('');

  readonly selectedPatient = computed(
    () => this.patients().find((patient) => patient.id === this.selectedPatientId()) ?? null,
  );

  readonly canRecord = computed(() => {
    const patient = this.selectedPatient();

    return (
      patient !== null &&
      patient.consultationPermission === 'granted' &&
      patient.hasMeasurementAccess &&
      patient.status === 'in-consultation' &&
      Boolean(patient.consultationId)
    );
  });

  readonly records = computed(() => {
    const patient = this.selectedPatient();

    return patient ? this.store.recordsForPatient(patient.id) : [];
  });

  readonly sortedRecords = computed(() =>
    [...this.records()].sort((a, b) => b.administeredOn.localeCompare(a.administeredOn)),
  );

  readonly formMode = signal<FormMode>('baseline');
  readonly correctingRecordId = signal<string | null>(null);
  readonly correctionReason = signal('');

  readonly vaccineName = signal('');
  readonly administeredOn = signal(getLocalDateString());
  readonly doseDetails = signal('');
  readonly nextDoseOn = signal('');
  readonly notes = signal('');

  readonly saving = signal(false);
  readonly loadingPatients = signal(true);
  readonly error = signal('');
  readonly message = signal('');

  ngOnInit(): void {
    void this.loadPatients();
  }

  private async loadAllQueueEntries(): Promise<QueueEntry[]> {
    const firstPage = await this.queueApi.list(1);
    const entries = [...firstPage.items];

    const pageCount = Math.ceil(firstPage.total / firstPage.page_size);

    for (let page = 2; page <= pageCount; page += 1) {
      const nextPage = await this.queueApi.list(page);
      entries.push(...nextPage.items);
    }

    return entries;
  }

  private async loadAllConsultations(patientId: string): Promise<Consultation[]> {
    const firstPage: ConsultationPage = await this.queueApi.listConsultations(patientId, 1);
    const consultations = [...firstPage.items];

    const pageCount = Math.ceil(firstPage.total / firstPage.page_size);

    for (let page = 2; page <= pageCount; page += 1) {
      const nextPage = await this.queueApi.listConsultations(patientId, page);
      consultations.push(...nextPage.items);
    }

    return consultations;
  }

  private async loadConsultationPatients(entries: QueueEntry[]): Promise<ConsultationPatient[]> {
    const grouped = new Map<string, QueueEntry[]>();

    for (const entry of entries) {
      const patientId = entry.patient.patient_user_id;
      const existing = grouped.get(patientId) ?? [];

      existing.push(entry);
      grouped.set(patientId, existing);
    }

    return Promise.all(
      [...grouped.entries()].map(async ([patientId, patientEntries]) => {
        const measurementEntries = patientEntries.filter((entry) =>
          entry.categories.includes('measurements_vaccinations'),
        );

        const measurementGrantIds = new Set(measurementEntries.map((entry) => entry.grant_id));

        const hasMeasurementAccess = measurementEntries.length > 0;

        const consultationPermission = measurementEntries.some((entry) => entry.allow_consultation);

        let activeConsultation: Consultation | undefined;

        if (hasMeasurementAccess && consultationPermission) {
          const consultations = await this.loadAllConsultations(patientId);

          activeConsultation = consultations.find(
            (consultation) =>
              consultation.patient_user_id === patientId &&
              measurementGrantIds.has(consultation.grant_id) &&
              consultation.ended_at === null,
          );
        }

        const patient = patientEntries[0].patient;

        return {
          id: patientId,
          name: patient.display_name,
          referenceNumber: patientId,
          consultationPermission: consultationPermission ? 'granted' : 'not-granted',
          hasMeasurementAccess,
          consultationId: activeConsultation?.id ?? '',
          status: activeConsultation ? 'in-consultation' : 'waiting',
        };
      }),
    );
  }

  private async loadPatients(): Promise<void> {
    this.loadingPatients.set(true);
    this.error.set('');

    // Load the authenticated doctor's identity independently.
    // A profile lookup failure should not prevent the queue from loading.
    try {
      const profile = await this.auth.getOwnProfile();

      this.doctorUserId.set(
        profile.user.status === 'active' && profile.roles.includes('doctor')
          ? profile.user.id
          : null,
      );
    } catch {
      this.doctorUserId.set(null);
    }

    try {
      const entries = await this.loadAllQueueEntries();
      const dialogPatientId = this.dialogData?.patientId;
      const patients = await this.loadConsultationPatients(
        dialogPatientId
          ? entries.filter((entry) => entry.patient.patient_user_id === dialogPatientId)
          : entries,
      );

      this.patients.set(patients);

      const requestedPatientId =
        dialogPatientId ?? this.route.snapshot.queryParamMap.get('patientId');
      const preferredPatient =
        requestedPatientId === null
          ? (patients.find(
              (patient) =>
                patient.status === 'in-consultation' &&
                patient.hasMeasurementAccess &&
                patient.consultationPermission === 'granted',
            ) ?? patients[0])
          : patients.find((patient) => patient.id === requestedPatientId);

      if (requestedPatientId !== null && !preferredPatient) {
        this.error.set('This patient is no longer available in your queue.');
      }

      if (preferredPatient) {
        this.selectedPatientId.set(preferredPatient.id);
        await this.store.load(preferredPatient.id);
      }
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'Unable to load the doctor patient queue.',
      );
    } finally {
      this.loadingPatients.set(false);
    }
  }

  updatePatient(value: string): void {
    this.selectedPatientId.set(value);

    this.cancelCorrection();

    this.error.set('');
    this.message.set('');

    void this.loadSelectedPatientRecords(value);
  }

  private async loadSelectedPatientRecords(patientUserId: string): Promise<void> {
    if (!patientUserId) {
      return;
    }

    try {
      await this.store.load(patientUserId);
    } catch (error) {
      this.error.set(
        error instanceof Error
          ? error.message
          : 'Unable to load this patient’s vaccination records.',
      );
    }
  }

  canCorrect(record: VaccinationRecord): boolean {
    const doctorId = this.doctorUserId();

    return Boolean(doctorId) && record.source === 'doctor' && record.recordedBy === doctorId;
  }

  startCorrection(record: VaccinationRecord): void {
    if (!this.canCorrect(record)) {
      this.error.set('You can only correct vaccination records that you originally recorded.');
      return;
    }

    this.formMode.set('correction');
    this.correctingRecordId.set(record.id);

    this.vaccineName.set(record.vaccineName);
    this.administeredOn.set(record.administeredOn);
    this.doseDetails.set(record.doseDetails ?? '');
    this.nextDoseOn.set(record.nextDoseOn ?? '');
    this.notes.set(record.notes ?? '');

    this.correctionReason.set('');
    this.error.set('');
    this.message.set('');
  }

  cancelCorrection(): void {
    this.formMode.set('baseline');
    this.correctingRecordId.set(null);
    this.correctionReason.set('');

    this.resetForm();
  }

  private resetForm(): void {
    this.vaccineName.set('');
    this.administeredOn.set(getLocalDateString());
    this.doseDetails.set('');
    this.nextDoseOn.set('');
    this.notes.set('');
  }

  async save(): Promise<void> {
    await this.saveRecord('baseline');
  }

  async saveCorrection(): Promise<void> {
    await this.saveRecord('correction');
  }

  private async saveRecord(mode: FormMode): Promise<void> {
    if (this.saving()) {
      return;
    }

    const patient = this.selectedPatient();

    if (!patient || !this.canRecord()) {
      this.error.set(
        'An active consultation, vaccination access and consultation permission are required.',
      );

      return;
    }

    const draft: VaccinationDraft = {
      vaccineName: this.vaccineName(),
      administeredOn: this.administeredOn(),
      doseDetails: this.doseDetails().trim() || null,
      nextDoseOn: this.nextDoseOn() || null,
      source: 'doctor',
      notes: this.notes().trim() || null,
    };

    this.saving.set(true);
    this.error.set('');
    this.message.set('');

    try {
      if (mode === 'correction') {
        const recordId = this.correctingRecordId();

        if (!recordId) {
          throw new Error('Select a vaccination record to correct.');
        }

        const original = this.records().find((record) => record.id === recordId);

        if (!original || !this.canCorrect(original)) {
          throw new Error('You can only correct vaccination records that you originally recorded.');
        }

        const result = await this.store.correct(
          recordId,
          draft,
          this.correctionReason(),
          patient.consultationId,
          patient.id,
        );

        // The active patient context may have changed while the request was pending.
        // Do not report success or reset the form unless the store refreshed that context.
        if (!result.refreshed) {
          return;
        }

        this.message.set('Correction saved. The original record is preserved in version history.');

        this.cancelCorrection();
      } else {
        const result = await this.store.add(draft, patient.consultationId, patient.id);

        // The active patient context may have changed while the request was pending.
        // Do not report success or reset the form unless the store refreshed that context.
        if (!result.refreshed) {
          return;
        }

        this.message.set('Vaccination record saved successfully.');

        this.resetForm();
      }
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'Unable to save the vaccination record.',
      );
    } finally {
      this.saving.set(false);
    }
  }

  formatDate(value: string): string {
    return new Intl.DateTimeFormat('en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  }

  sourceLabel(source: string): string {
    return source.replaceAll('_', ' ');
  }
}
