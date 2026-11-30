export interface FhirPatientExport {
  resourceType: 'Patient';
  id: string;
  identifier: { system: string; value: string }[];
  name: { text: string }[];
  birthDate?: string | null;
}

export interface FhirMedicationRequestExport {
  resourceType: 'MedicationRequest';
  id: string;
  status: 'active' | 'completed' | 'stopped' | 'cancelled' | 'draft' | 'entered-in-error';
  intent: 'order';
  subject: { reference: string };
  medicationCodeableConcept: { text: string };
  authoredOn: string;
  dosageInstruction: { text: string; asNeededBoolean: boolean }[];
}

export type FhirExportFailureState = 'denied' | 'expired' | 'invalid' | 'unavailable';

export interface FhirExportFailure {
  state: FhirExportFailureState;
  message: string;
}
