import { JsonPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { AuthService } from '../../core/auth.service';
import { PrescriptionDetailResponse } from '../prescriptions/models/prescription-api.model';
import { FhirExportsApiService, fhirExportFailure } from './fhir-exports-api.service';
import { FhirMedicationRequestExport, FhirPatientExport } from './fhir-export.models';
import {
  fhirPatientReferenceMatches,
  fhirResourceIdMatches,
  normalizeFhirUuid,
} from './fhir-uuid.util';

type ExportState =
  'idle' | 'loading' | 'ready' | 'empty' | 'denied' | 'expired' | 'invalid' | 'error';

import { AppButton } from '../../shared/components/button/button';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { AppBadge } from '../../shared/components/badge/badge';
import { AppCard } from '../../shared/components/card/card';
import { ShortReferencePipe } from '../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-fhir-exports',
  standalone: true,
  imports: [ShortReferencePipe, FormsModule, JsonPipe, AppButton, PageHeader, AppBadge, AppCard],
  templateUrl: './fhir-exports.html',
  styleUrl: './fhir-exports.scss',
})
export class FhirExports implements OnInit, OnDestroy {
  private readonly api = inject(FhirExportsApiService);
  private readonly auth = inject(AuthService);
  private readonly roles = inject(ActiveRoleService);
  private readonly accountSubscription: Subscription;
  private contextVersion = 0;

  readonly activeRole = this.roles.activeRole;
  readonly patientId = signal('');
  readonly prescriptions = signal<PrescriptionDetailResponse[]>([]);
  readonly listState = signal<ExportState>('idle');
  readonly listMessage = signal('');
  readonly patientState = signal<ExportState>('idle');
  readonly patientMessage = signal('');
  readonly patientResult = signal<FhirPatientExport | null>(null);
  readonly itemResults = signal<Record<string, FhirMedicationRequestExport>>({});
  readonly itemMessages = signal<Record<string, string>>({});
  readonly busyItemIds = signal<string[]>([]);
  readonly exportingEligibleItems = signal(false);

  constructor() {
    this.accountSubscription = this.roles.accountChanges$.subscribe(() => this.resetForAccount());
  }

  ngOnInit(): void {
    if (this.activeRole() === 'Patient') void this.loadOwnPatientData();
  }

  ngOnDestroy(): void {
    this.contextVersion++;
    this.accountSubscription.unsubscribe();
  }

  async loadOwnPatientData(): Promise<void> {
    const context = ++this.contextVersion;
    this.clearResults();
    this.listState.set('loading');
    this.listMessage.set('Loading your saved prescription items…');
    try {
      const profile = await this.auth.getOwnProfile();
      if (context !== this.contextVersion) return;
      this.patientId.set(profile.user.id);
      await this.loadPrescriptions(context);
    } catch (error) {
      if (context !== this.contextVersion) return;
      const failure = fhirExportFailure(error);
      this.listState.set(failure.state === 'unavailable' ? 'error' : failure.state);
      this.listMessage.set(failure.message);
    }
  }

  patientChanged(): void {
    this.contextVersion++;
    this.clearResults();
    this.listState.set('idle');
    this.listMessage.set('');
  }

  async loadPrescriptions(context = ++this.contextVersion): Promise<void> {
    this.clearResults();
    const id = normalizeFhirUuid(this.patientId());
    if (!id) {
      this.listState.set('invalid');
      this.listMessage.set('Enter a valid patient ID before loading saved prescription items.');
      return;
    }

    this.listState.set('loading');
    this.listMessage.set('Loading saved prescription items…');
    try {
      const prescriptions = await this.api.prescriptionItems(id);
      if (context !== this.contextVersion) return;
      this.prescriptions.set(prescriptions);
      this.listState.set(prescriptions.length ? 'ready' : 'empty');
      this.listMessage.set(
        prescriptions.length ? '' : 'No saved prescription items are available for this patient.',
      );
    } catch (error) {
      if (context !== this.contextVersion) return;
      const failure = fhirExportFailure(error);
      this.prescriptions.set([]);
      this.listState.set(failure.state === 'unavailable' ? 'error' : failure.state);
      this.listMessage.set(failure.message);
    }
  }

  async exportPatient(): Promise<void> {
    if (this.listState() === 'loading') return;

    const context = ++this.contextVersion;
    this.cancelBatchExport();
    this.patientResult.set(null);
    this.patientMessage.set('');
    const id = normalizeFhirUuid(this.patientId());
    if (!id) {
      this.patientState.set('invalid');
      this.patientMessage.set('Enter a valid patient ID before exporting the Patient resource.');
      return;
    }

    this.patientState.set('loading');
    this.patientMessage.set('Loading the Patient resource…');
    try {
      const resource = await this.api.patient(id);
      if (context !== this.contextVersion) return;
      if (resource.resourceType !== 'Patient' || !fhirResourceIdMatches(resource.id, id)) {
        throw new Error('The export service returned a resource that does not match the request.');
      }
      this.patientResult.set(resource);
      this.patientState.set('ready');
      this.patientMessage.set('FHIR R4 Patient resource loaded from the backend.');
    } catch (error) {
      if (context !== this.contextVersion) return;
      const failure = fhirExportFailure(error);
      this.patientResult.set(null);
      this.patientState.set(failure.state === 'unavailable' ? 'error' : failure.state);
      this.patientMessage.set(failure.message);
      this.clearForAccessFailure(failure.state, failure.message);
    }
  }

  async exportMedicationRequest(itemId: string): Promise<void> {
    const context = this.contextVersion;
    this.removeItemResult(itemId);
    this.busyItemIds.update((ids) => (ids.includes(itemId) ? ids : [...ids, itemId]));
    try {
      const requestedItemId = normalizeFhirUuid(itemId);
      const requestedPatientId = normalizeFhirUuid(this.patientId());
      if (!requestedItemId || !requestedPatientId) {
        throw new Error('The saved prescription or patient has an invalid identifier.');
      }

      const resource = await this.api.medicationRequest(requestedItemId);
      if (context !== this.contextVersion) return;
      if (
        resource.resourceType !== 'MedicationRequest' ||
        !fhirResourceIdMatches(resource.id, requestedItemId) ||
        !fhirPatientReferenceMatches(resource.subject.reference, requestedPatientId)
      ) {
        throw new Error('The export service returned a resource that does not match the request.');
      }
      this.itemResults.update((results) => ({ ...results, [itemId]: resource }));
    } catch (error) {
      if (context !== this.contextVersion) return;
      const failure = fhirExportFailure(error);
      this.itemMessages.update((messages) => ({ ...messages, [itemId]: failure.message }));
      this.clearForAccessFailure(failure.state, failure.message);
    } finally {
      if (context === this.contextVersion) {
        this.busyItemIds.update((ids) => ids.filter((id) => id !== itemId));
      }
    }
  }

  async exportAllEligible(): Promise<void> {
    if (this.patientState() === 'loading') return;

    const eligibleItems = this.prescriptions()
      .filter(
        (prescription) =>
          prescription.prescription.source === 'doctor' &&
          prescription.prescription.status !== 'draft' &&
          Boolean(prescription.prescription.issued_at),
      )
      .flatMap((prescription) => prescription.items);

    if (!eligibleItems.length) {
      this.listMessage.set('There are no issued doctor-created items to export.');
      return;
    }

    const patientId = normalizeFhirUuid(this.patientId());
    const itemIds = eligibleItems.map((item) => normalizeFhirUuid(item.id));
    if (!patientId || itemIds.some((id) => !id)) {
      this.itemResults.set({});
      this.itemMessages.set({});
      this.listMessage.set('A valid patient and prescription item ID are required for export.');
      return;
    }

    this.contextVersion++;
    this.itemResults.set({});
    this.itemMessages.set({});
    this.exportingEligibleItems.set(true);
    const context = this.contextVersion;
    this.busyItemIds.set(eligibleItems.map((item) => item.id));

    try {
      const resources = await Promise.all(
        itemIds.map((itemId) => this.api.medicationRequest(itemId!)),
      );
      if (context !== this.contextVersion) return;
      const valid = resources.every(
        (resource, index) =>
          resource.resourceType === 'MedicationRequest' &&
          fhirResourceIdMatches(resource.id, itemIds[index]!) &&
          fhirPatientReferenceMatches(resource.subject.reference, patientId),
      );
      if (!valid) throw new Error('The export service returned resources that did not match.');
      this.itemResults.set(
        Object.fromEntries(resources.map((resource, index) => [eligibleItems[index].id, resource])),
      );
      this.listMessage.set(
        `${resources.length} MedicationRequest resource(s) loaded from the backend.`,
      );
    } catch (error) {
      if (context !== this.contextVersion) return;
      const failure = fhirExportFailure(error);
      if (failure.state === 'denied' || failure.state === 'expired') {
        this.clearForAccessFailure(failure.state, failure.message);
      } else {
        this.itemResults.set({});
        this.listMessage.set(failure.message);
      }
    } finally {
      if (context === this.contextVersion) {
        this.busyItemIds.set([]);
        this.exportingEligibleItems.set(false);
      }
    }
  }

  statusLabel(source: string): string {
    return source === 'doctor'
      ? 'Doctor-created'
      : source === 'patient'
        ? 'Patient-created'
        : source;
  }

  private clearForAccessFailure(state: string, message: string): void {
    if (state !== 'denied' && state !== 'expired') return;
    this.contextVersion++;
    this.cancelBatchExport();
    this.patientResult.set(null);
    this.patientState.set(state as ExportState);
    this.patientMessage.set(message);
    this.itemResults.set({});
    this.itemMessages.set({});
    this.prescriptions.set([]);
    this.listState.set(state as ExportState);
    this.listMessage.set(message);
  }

  private cancelBatchExport(): void {
    this.exportingEligibleItems.set(false);
    this.busyItemIds.set([]);
  }

  private removeItemResult(itemId: string): void {
    this.itemResults.update((results) => {
      const next = { ...results };
      delete next[itemId];
      return next;
    });
    this.itemMessages.update((messages) => {
      const next = { ...messages };
      delete next[itemId];
      return next;
    });
  }

  private clearResults(): void {
    this.prescriptions.set([]);
    this.patientResult.set(null);
    this.patientState.set('idle');
    this.patientMessage.set('');
    this.itemResults.set({});
    this.itemMessages.set({});
    this.busyItemIds.set([]);
    this.exportingEligibleItems.set(false);
  }

  private resetForAccount(): void {
    this.contextVersion++;
    this.patientId.set('');
    this.clearResults();
    this.listState.set('idle');
    this.listMessage.set('');
    if (this.activeRole() === 'Patient') void this.loadOwnPatientData();
  }
}
