import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { AuthService, MeResponse } from '../../../core/auth.service';
import {
  PrescriptionDetailPageResponse,
  PrescriptionDetailResponse,
  PrescriptionRecordResponse,
} from '../../prescriptions/models/prescription-api.model';
import { PrescriptionApiService } from '../../prescriptions/services/prescription-api.service';
import { dailyDoseCount } from '../../../shared/utils/daily-dose-frequency';
import {
  MedicationScheduleDetail,
  MedicationScheduleInput,
  MedicationSchedulePage,
  MedicineScheduleSnapshot,
  SchedulePrescriptionItem,
} from '../models/medicine-schedule.model';

const PAGE_SIZE = 100;
export const MEDICATION_SCHEDULE_TIMEZONE = 'Asia/Colombo';

export class PatientScheduleAccessError extends Error {
  constructor(readonly status: number) {
    super('A signed-in patient account is required to manage this schedule.');
  }
}

@Injectable({ providedIn: 'root' })
export class MedicineScheduleApiService {
  private readonly auth = inject(AuthService);
  private readonly prescriptionsApi = inject(PrescriptionApiService);

  async load(): Promise<MedicineScheduleSnapshot> {
    const profile = await this.auth.getOwnProfile();
    const patientId = this.requireOwnPatient(profile);
    const [prescriptions, schedules] = await Promise.all([
      this.allPrescriptions(patientId),
      this.allSchedules(patientId),
    ]);

    const prescriptionItems: SchedulePrescriptionItem[] = prescriptions.flatMap((detail) =>
      detail.items.map((item) => ({
        item,
        prescription: detail.prescription,
        requiredDailyTimes: dailyDoseCount(item.frequency, item.is_prn),
      })),
    );

    return { patientId, prescriptionItems, schedules };
  }

  create(patientId: string, payload: MedicationScheduleInput): Promise<MedicationScheduleDetail> {
    return this.auth.postAuthorized<MedicationScheduleDetail>(
      `patients/${encodeURIComponent(patientId)}/medication-schedules`,
      payload,
    );
  }

  replace(
    scheduleId: string,
    version: number,
    payload: MedicationScheduleInput,
  ): Promise<MedicationScheduleDetail> {
    return this.auth.postAuthorizedWithHeaders<MedicationScheduleDetail>(
      `medication-schedules/${encodeURIComponent(scheduleId)}/replacement`,
      payload,
      { 'If-Match': String(version) },
    );
  }

  changeStatus(
    scheduleId: string,
    version: number,
    status: 'active' | 'paused' | 'cancelled',
    reason: string,
  ): Promise<MedicationScheduleDetail> {
    return this.auth.postAuthorizedWithHeaders<MedicationScheduleDetail>(
      `medication-schedules/${encodeURIComponent(scheduleId)}/status`,
      { status, reason },
      { 'If-Match': String(version) },
    );
  }

  private requireOwnPatient(profile: MeResponse): string {
    const patient = profile.patient_profile;
    if (
      profile.user.status !== 'active' ||
      !profile.roles.includes('patient') ||
      !patient ||
      patient.user_id !== profile.user.id
    ) {
      throw new PatientScheduleAccessError(403);
    }
    return patient.user_id;
  }

  private async allPrescriptions(patientId: string): Promise<PrescriptionDetailResponse[]> {
    const pages: PrescriptionDetailResponse[] = [];
    for (let page = 1; ; page++) {
      const result: PrescriptionDetailPageResponse = await this.prescriptionsApi.list(
        patientId,
        page,
        PAGE_SIZE,
      );
      pages.push(...result.items);
      if (!result.items.length || page * result.page_size >= result.total) return pages;
    }
  }

  private async allSchedules(patientId: string): Promise<MedicationScheduleDetail[]> {
    const results: MedicationScheduleDetail[] = [];
    const path = `patients/${encodeURIComponent(patientId)}/medication-schedules`;
    for (let page = 1; ; page++) {
      const result = await this.auth.getAuthorized<MedicationSchedulePage>(
        `${path}?page=${page}&page_size=${PAGE_SIZE}`,
      );
      results.push(...result.items);
      if (!result.items.length || page * result.page_size >= result.total) return results;
    }
  }
}

export function buildMedicationScheduleInput(
  item: SchedulePrescriptionItem,
  selectedTimes: string[],
  now = new Date(),
): MedicationScheduleInput {
  const { prescription } = item;
  const timezone = MEDICATION_SCHEDULE_TIMEZONE;

  const times = selectedTimes.map((value) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      throw new Error('Enter a valid time for every daily reminder.');
    }
    return `${value}:00`;
  });

  const countInvalid =
    item.requiredDailyTimes !== null
      ? times.length !== item.requiredDailyTimes
      : times.length === 0;

  if (countInvalid || new Set(times).size !== times.length) {
    throw new Error('Choose a unique reminder time for each prescribed daily dose.');
  }

  const startsOn =
    prescription.starts_on ?? dateInZone(prescription.issued_at ?? now.toISOString(), timezone);

  const endCandidates: string[] = [];

  if (prescription.ends_on) {
    endCandidates.push(addDays(prescription.ends_on, 1));
  }

  if (item.item.duration_days) {
    endCandidates.push(addDays(startsOn, item.item.duration_days));
  }

  const endsOnExclusive = endCandidates.sort()[0] ?? null;

  const courseStart = zonedDateTime(startsOn, '00:00', timezone);
  const startsAt = now > courseStart ? now : courseStart;

  const endsAt = endsOnExclusive ? zonedDateTime(endsOnExclusive, '00:00', timezone) : null;

  if (endsAt && startsAt >= endsAt) {
    throw new Error('This prescription course has ended and cannot start a reminder schedule.');
  }

  // 4. Return validated schedule input.
  return {
    prescription_item_id: item.item.id,
    timezone,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt?.toISOString() ?? null,
    times: times.sort(),
    confirmed: true,
  };
}

function dateInZone(iso: string, timezone: string): string {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date(iso))
      .map(({ type, value }) => [type, value]),
  );
  return `${values['year']}-${values['month']}-${values['day']}`;
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function zonedDateTime(date: string, time: string, timezone: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  let timestamp = targetAsUtc;

  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(new Date(timestamp))
        .map(({ type, value }) => [type, value]),
    );
    const representedAsUtc = Date.UTC(
      Number(parts['year']),
      Number(parts['month']) - 1,
      Number(parts['day']),
      Number(parts['hour']),
      Number(parts['minute']),
    );
    const adjustment = targetAsUtc - representedAsUtc;
    timestamp += adjustment;
    if (adjustment === 0) break;
  }

  return new Date(timestamp);
}

export function httpStatus(error: unknown): number {
  if (error instanceof HttpErrorResponse) return error.status;
  if (error instanceof PatientScheduleAccessError) return error.status;
  return 0;
}
