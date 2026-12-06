import { Injectable, computed, inject, signal } from '@angular/core';

import { AuthService } from '../../../core/auth.service';
import {
  VaccinationDraft,
  VaccinationRecord,
  validateVaccinationCorrectionReason,
  validateVaccinationDraft,
} from '../models/vaccination.model';

interface VaccinationApiRecord {
  id: string;
  patient_user_id: string;
  vaccine_name: string;
  administered_on: string;
  dose_details: string | null;
  next_dose_on: string | null;
  recorded_by: string;
  source: VaccinationRecord['source'];
  organization_id: string | null;
  notes: string | null;
  created_at: string;
  supersedes_id: string | null;
  correction_reason: string | null;
}

interface VaccinationApiPage {
  items: VaccinationApiRecord[];
  page: number;
  page_size: number;
  total: number;
}

interface VaccinationRequest {
  consultation_id: string;
  vaccine_name: string;
  administered_on: string;
  dose_details?: string;
  next_dose_on?: string;
  notes?: string;
}

interface VaccinationVersionRequest extends VaccinationRequest {
  reason: string;
}

interface SaveResult {
  refreshed: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class VaccinationStore {
  private readonly auth = inject(AuthService);

  private readonly activeState = signal<VaccinationRecord[]>([]);
  private readonly historyState = signal<VaccinationRecord[]>([]);

  private loadRequestId = 0;

  readonly current = this.activeState.asReadonly();
  readonly history = this.historyState.asReadonly();

  readonly totalCount = computed(() => this.current().length + this.history().length);

  private mapRecord(record: VaccinationApiRecord): VaccinationRecord {
    return {
      id: record.id,
      patientUserId: record.patient_user_id,
      patientReferenceId: record.patient_user_id,
      vaccineName: record.vaccine_name,
      administeredOn: record.administered_on,
      doseDetails: record.dose_details,
      nextDoseOn: record.next_dose_on,
      recordedBy: record.recorded_by,
      source: record.source,
      organizationId: record.organization_id,
      notes: record.notes,
      createdAt: record.created_at,
      supersedesId: record.supersedes_id,
      correctionReason: record.correction_reason,
    };
  }

  private buildRequest(draft: VaccinationDraft, consultationId: string): VaccinationRequest {
    const request: VaccinationRequest = {
      consultation_id: consultationId,
      vaccine_name: draft.vaccineName.trim(),
      administered_on: draft.administeredOn,
    };

    if (draft.doseDetails?.trim()) {
      request.dose_details = draft.doseDetails.trim();
    }

    if (draft.nextDoseOn) {
      request.next_dose_on = draft.nextDoseOn;
    }

    if (draft.notes?.trim()) {
      request.notes = draft.notes.trim();
    }

    return request;
  }

  private async fetchAllPages<T>(
    fetchPage: (page: number) => Promise<VaccinationApiPage>,
  ): Promise<T[]> {
    const firstPage = await fetchPage(1);
    const items = [...(firstPage.items as T[])];

    const pageSize = firstPage.page_size;

    if (pageSize <= 0) {
      return items;
    }

    const pageCount = Math.ceil(firstPage.total / pageSize);

    for (let page = 2; page <= pageCount; page += 1) {
      const nextPage = await fetchPage(page);
      items.push(...(nextPage.items as T[]));
    }

    return items;
  }

  private async fetchHistory(recordId: string): Promise<VaccinationRecord[]> {
    const records = await this.fetchAllPages<VaccinationApiRecord>((page) =>
      this.auth.getAuthorized<VaccinationApiPage>(
        `vaccinations/${encodeURIComponent(recordId)}/history?page=${page}&page_size=100`,
      ),
    );

    return records
      .filter((record) => record.id !== recordId)
      .map((record) => this.mapRecord(record));
  }

  async load(patientUserId: string): Promise<void> {
    if (!patientUserId.trim()) {
      throw new Error('A valid patient account is required to load vaccinations.');
    }

    const requestId = ++this.loadRequestId;

    // Clear the previous patient's data immediately.
    this.activeState.set([]);
    this.historyState.set([]);

    const records = await this.fetchAllPages<VaccinationApiRecord>((page) =>
      this.auth.getAuthorized<VaccinationApiPage>(
        `patients/${encodeURIComponent(patientUserId)}/vaccinations?page=${page}&page_size=100`,
      ),
    );

    const currentRecords = records.map((record) => this.mapRecord(record));

    const historyGroups = await Promise.all(
      currentRecords.map((record) => this.fetchHistory(record.id)),
    );

    // Ignore responses belonging to an older patient selection.
    if (requestId !== this.loadRequestId) {
      return;
    }

    this.activeState.set(currentRecords);
    this.historyState.set(historyGroups.flat());
  }

  recordsForPatient(patientUserId: string): VaccinationRecord[] {
    return this.current().filter((record) => record.patientUserId === patientUserId);
  }

  historyForPatient(patientUserId: string): VaccinationRecord[] {
    return this.history().filter((record) => record.patientUserId === patientUserId);
  }

  async add(
    draft: VaccinationDraft,
    consultationId: string,
    patientUserId: string,
  ): Promise<SaveResult> {
    const error = validateVaccinationDraft(draft);

    if (error) {
      throw new Error(error);
    }

    if (!consultationId.trim()) {
      throw new Error('An active consultation is required to add a vaccination.');
    }

    if (!patientUserId.trim()) {
      throw new Error('Select a valid patient before adding a vaccination.');
    }

    const response = await this.auth.postAuthorized<VaccinationApiRecord>(
      `patients/${encodeURIComponent(patientUserId)}/vaccinations`,
      this.buildRequest(draft, consultationId),
    );

    const savedRecord = this.mapRecord(response);

    this.activeState.update((records) => [
      savedRecord,
      ...records.filter((record) => record.id !== savedRecord.id),
    ]);

    return { refreshed: true };
  }

  async correct(
    currentId: string,
    draft: VaccinationDraft,
    reason: string,
    consultationId: string,
    patientUserId: string,
  ): Promise<SaveResult> {
    const error = validateVaccinationDraft(draft);

    if (error) {
      throw new Error(error);
    }

    const reasonError = validateVaccinationCorrectionReason(reason);

    if (reasonError) {
      throw new Error(reasonError);
    }

    if (!consultationId.trim()) {
      throw new Error('An active consultation is required to correct a vaccination.');
    }

    if (!patientUserId.trim()) {
      throw new Error('Select a valid patient before correcting a vaccination.');
    }

    const original = this.current().find(
      (record) => record.id === currentId && record.patientUserId === patientUserId,
    );

    if (!original) {
      throw new Error('Only an active vaccination record can be corrected.');
    }

    const request: VaccinationVersionRequest = {
      ...this.buildRequest(draft, consultationId),
      reason: reason.trim(),
    };

    const response = await this.auth.postAuthorizedWithKey<VaccinationApiRecord>(
      `vaccinations/${encodeURIComponent(currentId)}/versions`,
      request,
      crypto.randomUUID(),
    );

    const correctedRecord = this.mapRecord(response);

    this.activeState.update((records) => [
      correctedRecord,
      ...records.filter((record) => record.id !== currentId),
    ]);

    this.historyState.update((records) => [
      original,
      ...records.filter((record) => record.id !== original.id),
    ]);

    return { refreshed: true };
  }

  /**
   * Returns newer records that supersede the supplied record.
   */
  versionsFor(recordId: string): VaccinationRecord[] {
    const allRecords = [...this.current(), ...this.history()];
    const versions: VaccinationRecord[] = [];
    const visited = new Set<string>([recordId]);

    let nextId: string | null = recordId;

    while (nextId) {
      const nextRecord = allRecords.find(
        (record) => record.supersedesId === nextId && !visited.has(record.id),
      );

      if (!nextRecord) {
        break;
      }

      versions.push(nextRecord);
      visited.add(nextRecord.id);
      nextId = nextRecord.id;
    }

    return versions;
  }

  /**
   * Returns previous versions belonging to one current record.
   * The lookup follows supersedesId, not vaccine names.
   */
  previousVersionsFor(recordId: string): VaccinationRecord[] {
    const currentRecord = this.current().find((record) => record.id === recordId);

    if (!currentRecord) {
      return [];
    }

    const allRecords = [...this.current(), ...this.history()];
    const versions: VaccinationRecord[] = [];
    const visited = new Set<string>([recordId]);

    let previousId = currentRecord.supersedesId;

    while (previousId && !visited.has(previousId)) {
      const previousRecord = allRecords.find((record) => record.id === previousId);

      if (!previousRecord) {
        break;
      }

      versions.push(previousRecord);
      visited.add(previousRecord.id);
      previousId = previousRecord.supersedesId;
    }

    return versions;
  }
}
