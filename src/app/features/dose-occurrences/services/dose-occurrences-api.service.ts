import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import {
  MedicineScheduleApiService,
  PatientScheduleAccessError,
} from '../../medicine-schedule/services/medicine-schedule-api.service';
import { MedicineScheduleSnapshot } from '../../medicine-schedule/models/medicine-schedule.model';
import {
  DoseOccurrence,
  DoseOccurrencePage,
  DoseOccurrenceResponse,
} from '../models/dose-occurrence.model';

@Injectable({ providedIn: 'root' })
export class DoseOccurrencesApiService {
  private readonly auth = inject(AuthService);
  private readonly schedulesApi = inject(MedicineScheduleApiService);

  async load(): Promise<{ patientId: string; occurrences: DoseOccurrence[] }> {
    const snapshot = await this.schedulesApi.load();
    const rows: DoseOccurrenceResponse[] = [];
    const path = `patients/${encodeURIComponent(snapshot.patientId)}/dose-occurrences`;
    for (let page = 1; ; page++) {
      const result = await this.auth.getAuthorized<DoseOccurrencePage>(
        `${path}?page=${page}&page_size=100`,
      );
      rows.push(...result.items);
      if (!result.items.length || page * result.page_size >= result.total) break;
    }
    const unique = [...new Map(rows.map((row) => [row.id, row])).values()];
    return {
      patientId: snapshot.patientId,
      occurrences: unique.map((row) => mapDoseOccurrence(row, snapshot)),
    };
  }

  async snooze(
    patientId: string,
    occurrenceId: string,
    snoozedUntil: string,
  ): Promise<DoseOccurrenceResponse> {
    const profile = await this.auth.getOwnProfile();
    if (
      profile.user.status !== 'active' ||
      !profile.roles.includes('patient') ||
      profile.patient_profile?.user_id !== patientId ||
      profile.user.id !== patientId
    ) {
      throw new PatientScheduleAccessError(403);
    }
    return this.auth.postAuthorized<DoseOccurrenceResponse>(
      `dose-occurrences/${encodeURIComponent(occurrenceId)}/snooze`,
      { snoozed_until: snoozedUntil },
    );
  }
}

export function mapDoseOccurrence(
  row: DoseOccurrenceResponse,
  snapshot: MedicineScheduleSnapshot,
): DoseOccurrence {
  const schedule = snapshot.schedules.find(
    (entry) => entry.schedule.id === row.schedule_id,
  )?.schedule;
  const item = snapshot.prescriptionItems.find(
    (entry) => entry.item.id === schedule?.prescription_item_id,
  )?.item;
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    scheduledFor: row.scheduled_for,
    status: row.status,
    snoozedUntil: row.snoozed_until,
    createdAt: row.created_at,
    medicineName: item?.medicine_name_snapshot ?? 'Medication reminder',
    dosage: item?.dose_text ?? '',
    instructions: item?.instructions ?? '',
    timezone: schedule?.timezone ?? 'UTC',
    scheduleStatus: schedule?.status ?? null,
    startsAt: schedule?.starts_at ?? null,
    endsAt: schedule?.ends_at ?? null,
  };
}
