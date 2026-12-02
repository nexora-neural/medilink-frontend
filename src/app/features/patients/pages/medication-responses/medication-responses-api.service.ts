import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth.service';
import { DoseOccurrence } from '../../../dose-occurrences/models/dose-occurrence.model';
import { DoseOccurrencesApiService } from '../../../dose-occurrences/services/dose-occurrences-api.service';
import { PatientScheduleAccessError } from '../../../medicine-schedule/services/medicine-schedule-api.service';

export interface MedicationResponse {
  id: string;
  dose_occurrence_id: string;
  response: 'taken' | 'skipped';
  reported_taken_at: string | null;
  recorded_at: string;
  recorded_by: string;
  correction_of_id: string | null;
  correction_reason: string | null;
}

export interface ResponseInput {
  response: 'taken' | 'skipped';
  reported_taken_at: string | null;
  correction_reason?: string;
}

interface ResponsePage {
  items: MedicationResponse[];
  page_size: number;
  total: number;
}

export interface ResponseOccurrence extends DoseOccurrence {
  versions: MedicationResponse[];
}

// Follow correction links rather than relying on timestamp ordering.
export function currentResponse(versions: MedicationResponse[]): MedicationResponse | undefined {
  const superseded = new Set(versions.map((row) => row.correction_of_id).filter(Boolean));
  const heads = versions.filter((row) => !superseded.has(row.id));
  if (versions.length && heads.length !== 1) throw new Error('Invalid response history.');
  return heads[0];
}

export function orderResponses(versions: MedicationResponse[]): MedicationResponse[] {
  const unique = [...new Map(versions.map((row) => [row.id, row])).values()];
  const result: MedicationResponse[] = [];
  let row = currentResponse(unique);
  while (row) {
    if (result.some((entry) => entry.id === row!.id)) throw new Error('Invalid response history.');
    result.push(row);
    row = unique.find((entry) => entry.id === row!.correction_of_id);
  }
  if (result.length !== unique.length) throw new Error('Incomplete response history.');
  return result;
}

@Injectable({ providedIn: 'root' })
export class MedicationResponsesApiService {
  private readonly auth = inject(AuthService);
  private readonly doses = inject(DoseOccurrencesApiService);

  async load(): Promise<{ patientId: string; occurrences: ResponseOccurrence[] }> {
    const snapshot = await this.doses.load();
    const occurrences: ResponseOccurrence[] = [];
    // Bound history requests so a long schedule does not flood the API.
    for (let offset = 0; offset < snapshot.occurrences.length; offset += 4) {
      const batch = await Promise.all(
        snapshot.occurrences.slice(offset, offset + 4).map(async (row) => ({
          ...row,
          versions:
            row.status === 'taken' || row.status === 'skipped'
              ? await this.fetchHistory(row.id)
              : [],
        })),
      );
      occurrences.push(...batch);
    }
    await this.requirePatient(snapshot.patientId);
    return { patientId: snapshot.patientId, occurrences };
  }

  async history(patientId: string, occurrenceId: string): Promise<MedicationResponse[]> {
    await this.requirePatient(patientId);
    const rows = await this.fetchHistory(occurrenceId);
    await this.requirePatient(patientId);
    return rows;
  }

  private async fetchHistory(occurrenceId: string): Promise<MedicationResponse[]> {
    const rows: MedicationResponse[] = [];
    for (let page = 1; ; page++) {
      const result = await this.auth.getAuthorized<ResponsePage>(
        `dose-occurrences/${encodeURIComponent(occurrenceId)}/responses?page=${page}&page_size=100`,
      );
      rows.push(...result.items);
      if (!result.items.length || page * result.page_size >= result.total) break;
    }
    return orderResponses(rows);
  }

  async save(
    patientId: string,
    occurrenceId: string,
    currentLogId: string | null,
    payload: ResponseInput,
    key: string,
  ): Promise<MedicationResponse> {
    await this.requirePatient(patientId);
    const path = currentLogId
      ? `medication-logs/${encodeURIComponent(currentLogId)}/corrections`
      : `dose-occurrences/${encodeURIComponent(occurrenceId)}/responses`;
    const saved = await this.auth.postAuthorizedWithKey<MedicationResponse>(path, payload, key);
    await this.requirePatient(patientId);
    return saved;
  }

  private async requirePatient(patientId: string): Promise<void> {
    const profile = await this.auth.getOwnProfile();
    if (
      profile.user.status !== 'active' ||
      !profile.roles.includes('patient') ||
      profile.user.id !== patientId ||
      profile.patient_profile?.user_id !== patientId
    ) {
      throw new PatientScheduleAccessError(403);
    }
  }
}
