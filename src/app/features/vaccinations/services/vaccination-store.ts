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

interface PatientContext {
  patientUserId: string;
  requestId: number;
  isCurrent: boolean;
}

interface PendingCorrection {
  patientUserId: string;
  recordId: string;
  key: string;
}

@Injectable({
  providedIn: 'root',
})
export class VaccinationStore {
  private readonly auth = inject(AuthService);

  private readonly activeState = signal<VaccinationRecord[]>([]);
  private readonly historyState = signal<VaccinationRecord[]>([]);

  private readonly pendingCorrectionKeys = new Map<string, PendingCorrection>();

  private loadRequestId = 0;
  private activePatientUserId: string | null = null;

  readonly current = this.activeState.asReadonly();
  readonly history = this.historyState.asReadonly();

  readonly totalCount = computed(() => this.current().length + this.history().length);

  constructor() {
    this.auth.onAuthSessionChanged?.(() => this.clear());
  }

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

  private async fetchHistory(
    recordId: string,
    patientUserId: string,
  ): Promise<VaccinationRecord[]> {
    const records = await this.fetchAllPages<VaccinationApiRecord>((page) =>
      this.auth.getAuthorized<VaccinationApiPage>(
        `vaccinations/${encodeURIComponent(recordId)}/history?page=${page}&page_size=100`,
      ),
    );

    return records
      .filter((record) => record.id !== recordId && record.patient_user_id === patientUserId)
      .map((record) => this.mapRecord(record));
  }

  private correctionIdentity(
    patientUserId: string,
    recordId: string,
    request: VaccinationVersionRequest,
  ): string {
    return JSON.stringify([patientUserId, recordId, request]);
  }

  private getCorrectionKey(
    patientUserId: string,
    recordId: string,
    request: VaccinationVersionRequest,
  ): string {
    const identity = this.correctionIdentity(patientUserId, recordId, request);

    const existing = this.pendingCorrectionKeys.get(identity);

    if (existing) {
      return existing.key;
    }

    const key = crypto.randomUUID();

    this.pendingCorrectionKeys.set(identity, {
      patientUserId,
      recordId,
      key,
    });

    return key;
  }

  private clearPendingCorrectionKeysForRecord(patientUserId: string, recordId: string): void {
    for (const [identity, pending] of this.pendingCorrectionKeys) {
      if (pending.patientUserId === patientUserId && pending.recordId === recordId) {
        this.pendingCorrectionKeys.delete(identity);
      }
    }
  }

  clear(): void {
    this.loadRequestId += 1;
    this.activePatientUserId = null;

    this.activeState.set([]);
    this.historyState.set([]);

    this.pendingCorrectionKeys.clear();
  }

  private capturePatientContext(patientUserId: string): PatientContext {
    if (this.activePatientUserId !== patientUserId) {
      this.loadRequestId += 1;
      this.activePatientUserId = patientUserId;

      this.activeState.set([]);
      this.historyState.set([]);

      this.pendingCorrectionKeys.clear();
    }

    return {
      patientUserId,
      requestId: this.loadRequestId,
      isCurrent: this.activePatientUserId === patientUserId,
    };
  }

  private isContextCurrent(context: PatientContext): boolean {
    return (
      context.isCurrent &&
      context.requestId === this.loadRequestId &&
      context.patientUserId === this.activePatientUserId
    );
  }

  async load(patientUserId: string): Promise<void> {
    if (!patientUserId.trim()) {
      throw new Error('A valid patient account is required to load vaccinations.');
    }

    if (this.activePatientUserId !== patientUserId) {
      this.pendingCorrectionKeys.clear();
    }

    const requestId = ++this.loadRequestId;

    this.activePatientUserId = patientUserId;

    this.activeState.set([]);
    this.historyState.set([]);

    const records = await this.fetchAllPages<VaccinationApiRecord>((page) =>
      this.auth.getAuthorized<VaccinationApiPage>(
        `patients/${encodeURIComponent(patientUserId)}/vaccinations?page=${page}&page_size=100`,
      ),
    );

    if (requestId !== this.loadRequestId || this.activePatientUserId !== patientUserId) {
      return;
    }

    const currentRecords = records
      .filter((record) => record.patient_user_id === patientUserId)
      .map((record) => this.mapRecord(record));

    const historyGroups = await Promise.all(
      currentRecords.map((record) => this.fetchHistory(record.id, patientUserId)),
    );

    if (requestId !== this.loadRequestId || this.activePatientUserId !== patientUserId) {
      return;
    }

    this.activeState.set(currentRecords);
    this.historyState.set(historyGroups.flat());
  }

  recordsForPatient(patientUserId: string): VaccinationRecord[] {
    if (this.activePatientUserId !== patientUserId) {
      return [];
    }

    return this.current().filter((record) => record.patientUserId === patientUserId);
  }

  historyForPatient(patientUserId: string): VaccinationRecord[] {
    if (this.activePatientUserId !== patientUserId) {
      return [];
    }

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

    const context = this.capturePatientContext(patientUserId);

    if (!this.isContextCurrent(context)) {
      return { refreshed: false };
    }

    const response = await this.auth.postAuthorized<VaccinationApiRecord>(
      `patients/${encodeURIComponent(patientUserId)}/vaccinations`,
      this.buildRequest(draft, consultationId),
    );

    if (!this.isContextCurrent(context)) {
      return { refreshed: false };
    }

    if (response.patient_user_id !== patientUserId) {
      throw new Error('The saved vaccination does not belong to the selected patient.');
    }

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

    if (!original || this.activePatientUserId !== patientUserId) {
      throw new Error('Only an active vaccination record can be corrected.');
    }

    const context = this.capturePatientContext(patientUserId);

    if (!this.isContextCurrent(context)) {
      return { refreshed: false };
    }

    const profile = await this.auth.getOwnProfile();

    if (!this.isContextCurrent(context)) {
      return { refreshed: false };
    }

    if (
      profile.user.status !== 'active' ||
      !profile.roles.includes('doctor') ||
      original.source !== 'doctor' ||
      original.recordedBy !== profile.user.id
    ) {
      throw new Error('You can only correct vaccination records that you originally recorded.');
    }

    const request: VaccinationVersionRequest = {
      ...this.buildRequest(draft, consultationId),
      reason: reason.trim(),
    };

    const idempotencyKey = this.getCorrectionKey(patientUserId, currentId, request);

    const response = await this.auth.postAuthorizedWithKey<VaccinationApiRecord>(
      `vaccinations/${encodeURIComponent(currentId)}/versions`,
      request,
      idempotencyKey,
    );

    if (!this.isContextCurrent(context)) {
      return { refreshed: false };
    }

    if (response.patient_user_id !== patientUserId) {
      throw new Error('The corrected vaccination does not belong to the selected patient.');
    }

    const correctedRecord = this.mapRecord(response);

    this.activeState.update((records) => [
      correctedRecord,
      ...records.filter((record) => record.id !== currentId),
    ]);

    this.historyState.update((records) => [
      original,
      ...records.filter((record) => record.id !== original.id),
    ]);

    this.clearPendingCorrectionKeysForRecord(patientUserId, currentId);

    return { refreshed: true };
  }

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
      visited.add(previousId);

      previousId = previousRecord.supersedesId;
    }

    return versions;
  }
}
