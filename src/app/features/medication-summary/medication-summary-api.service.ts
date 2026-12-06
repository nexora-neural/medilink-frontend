import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { DoctorPatientQueueApi } from '../doctors/pages/doctor-patient-queue/doctor-patient-queue-api.service';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';

export interface Adherence {
  taken: number;
  skipped: number;
  unreported: number;
  eligible: number;
  percentage: number | null;
  label: string;
  doses:
    | {
        id: string;
        scheduled_for: string;
        medicine: string;
        response: 'taken' | 'skipped' | 'unreported';
      }[]
    | null;
}
export interface PatientChoice {
  id: string;
  name: string;
  medicationUntil: number;
  dispensingUntil: number;
}
export interface DispensingRecord {
  event: { id: string; dispensed_at: string; reversal_of_id: string | null };
  items: { id: string; prescription_item_id: string; quantity: number; quantity_unit: string }[];
}
export interface Supply {
  id: string;
  day: string;
  medicine: string;
  quantity: number;
  unit: string;
  reversal: boolean;
}
export type Failure = 'denied' | 'expired' | 'error';
export function summaryFailure(error: unknown): Failure {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 401) return 'expired';
    if (error.status === 403 || error.status === 404) return 'denied';
  }
  if (error instanceof Error && /please sign in/i.test(error.message)) return 'expired';
  return 'error';
}

/** Convert inclusive local calendar dates to a half-open UTC timestamp interval. */
export function periodBounds(start: string, end: string): { from: string; to: string } {
  const from = new Date(`${start}T00:00:00`);
  const to = new Date(`${end}T00:00:00`);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

@Injectable({ providedIn: 'root' })
export class MedicationSummaryApi {
  private readonly auth = inject(AuthService);
  private readonly queue = inject(DoctorPatientQueueApi);
  private readonly prescriptions = inject(PrescriptionApiService);

  async patients(current: () => boolean): Promise<PatientChoice[]> {
    const patients = new Map<string, PatientChoice>();
    for (let page = 1; current(); page++) {
      const result = await this.queue.list(page);
      if (!current()) return [];
      for (const grant of result.items) {
        const expiry = Date.parse(grant.expires_at);
        if (!(expiry > Date.now())) continue;
        const { patient_user_id: id, display_name: name } = grant.patient;
        const patient = patients.get(id) ?? { id, name, medicationUntil: 0, dispensingUntil: 0 };
        if (grant.categories.includes('medication_logs'))
          patient.medicationUntil = Math.max(patient.medicationUntil, expiry);
        if (grant.categories.includes('prescriptions'))
          patient.dispensingUntil = Math.max(patient.dispensingUntil, expiry);
        patients.set(id, patient);
      }
      if (!result.items.length || page * result.page_size >= result.total) break;
    }
    return [...patients.values()]
      .filter((p) => p.medicationUntil || p.dispensingUntil)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  adherence(patient: string, start: string, end: string): Promise<Adherence> {
    const query = new URLSearchParams({ ...periodBounds(start, end), include_doses: 'true' });
    return this.auth.getAuthorized<Adherence>(
      `patients/${encodeURIComponent(patient)}/adherence?${query}`,
    );
  }

  async dispensing(
    patient: string,
    start: string,
    end: string,
    current: () => boolean,
  ): Promise<{ count: number; supplies: Supply[] }> {
    const bounds = periodBounds(start, end);
    const from = Date.parse(bounds.from),
      to = Date.parse(bounds.to);
    const events = new Map<string, DispensingRecord>();
    for (let page = 1; current(); page++) {
      const result = await this.auth.getAuthorized<{
        items: DispensingRecord[];
        total: number;
        page_size: number;
      }>(`patients/${encodeURIComponent(patient)}/dispensing-events?page=${page}&page_size=100`);
      if (!current()) return { count: 0, supplies: [] };
      for (const row of result.items) {
        const time = Date.parse(row.event.dispensed_at);
        if (time >= from && time < to) events.set(row.event.id, row);
      }
      if (!result.items.length || page * result.page_size >= result.total) break;
    }
    const names = new Map<string, string>();
    // Resolve names only through the separately consent-checked prescription API.
    if (events.size) {
      for (let page = 1; current(); page++) {
        const result = await this.prescriptions.list(patient, page, 100);
        if (!current()) return { count: 0, supplies: [] };
        for (const prescription of result.items) {
          for (const item of prescription.items) names.set(item.id, item.medicine_name_snapshot);
        }
        if (!result.items.length || page * result.page_size >= result.total) break;
      }
    }
    const supplies = [...events.values()]
      .sort((a, b) => Date.parse(b.event.dispensed_at) - Date.parse(a.event.dispensed_at))
      .flatMap(({ event, items }) =>
        items.map((item) => ({
          id: item.id,
          day: event.dispensed_at,
          medicine:
            names.get(item.prescription_item_id) ??
            `Prescription item ${item.prescription_item_id}`,
          quantity: item.quantity,
          unit: item.quantity_unit,
          reversal: !!event.reversal_of_id,
        })),
      );
    return { count: events.size, supplies };
  }
}
