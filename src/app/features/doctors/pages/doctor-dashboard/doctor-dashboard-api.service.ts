import { Injectable, inject } from '@angular/core';
import { AuthService, MeResponse } from '../../../../core/auth.service';
import { ClinicalRecordApiService } from '../../../medical-records/services/clinical-record-api.service';
import { ReportApi } from '../../../reports/services/report-api.service';
import { PrescriptionApiService } from '../../../prescriptions/services/prescription-api.service';
import {
  DoctorPatientQueueApi,
  QueueEntry,
} from '../doctor-patient-queue/doctor-patient-queue-api.service';
import {
  DoctorActivity,
  DoctorDashboardData,
  VerificationLabel,
} from './models/doctor-dashboard.models';

export class DashboardAccessError extends Error {
  constructor(readonly verification?: VerificationLabel) {
    super('Doctor dashboard access is unavailable.');
  }
}

const verificationLabels: Record<string, VerificationLabel> = {
  approved: 'Verified',
  pending: 'Pending',
  not_submitted: 'Not submitted',
  rejected: 'Rejected',
  more_info_requested: 'More information required',
  suspended: 'Suspended',
};

/** Read-only composition of the existing consent-checked APIs; no patient directory. */
@Injectable({ providedIn: 'root' })
export class DoctorDashboardApi {
  private readonly auth = inject(AuthService);
  private readonly queue = inject(DoctorPatientQueueApi);
  private readonly clinical = inject(ClinicalRecordApiService);
  private readonly prescriptions = inject(PrescriptionApiService);
  private readonly reports = inject(ReportApi);

  async load(account: string, current: () => boolean): Promise<DoctorDashboardData> {
    const check = () => {
      if (!current()) throw new DashboardAccessError();
    };
    check();
    const me = await this.auth.getAuthorized<MeResponse>('me');
    check();
    if (me.user.id !== account || me.user.status !== 'active' || !me.roles.includes('doctor')) {
      throw new DashboardAccessError();
    }
    const profile = me.professional_profile;
    if (profile?.role !== 'doctor') throw new DashboardAccessError();
    const verification = verificationLabels[profile.verification_status] ?? 'Unknown';
    if (verification !== 'Verified') throw new DashboardAccessError(verification);

    const grants = new Map<string, QueueEntry>();
    for (let page = 1; ; page++) {
      check();
      const result = await this.queue.list(page);
      check();
      for (const row of result.items) grants.set(row.grant_id, row);
      if (!result.items.length || result.page * result.page_size >= result.total) break;
    }

    const grouped = new Map<string, { name: string; categories: Set<string> }>();
    let expiresAt: number | null = null;
    for (const row of grants.values()) {
      const expiry = Date.parse(row.expires_at);
      if (!(expiry > Date.now()) || !row.categories.length) continue;
      expiresAt = expiresAt === null ? expiry : Math.min(expiresAt, expiry);
      const { patient_user_id: id, display_name: name } = row.patient;
      const patient = grouped.get(id) ?? { name, categories: new Set<string>() };
      row.categories.forEach((category) => patient.categories.add(category));
      grouped.set(id, patient);
    }

    let patientRecords = 0;
    let reviewNeeded = 0;
    const activities: DoctorActivity[] = [];
    const patients: DoctorDashboardData['patients'] = [];
    let failed = false;
    const ensureAccess = () => {
      check();
      if (failed || (expiresAt !== null && Date.now() >= expiresAt)) {
        throw new DashboardAccessError();
      }
    };
    const entries = [...grouped];
    const loadPatient = async ([id, patient]: (typeof entries)[number]): Promise<void> => {
      ensureAccess();
      const history = patient.categories.has('history_allergies');
      const prescriptions = patient.categories.has('prescriptions');
      const historyRoute = `/workspace/doctor/patients/${encodeURIComponent(id)}`;
      patients.push({
        id,
        name: patient.name,
        initials: patient.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0])
          .join('')
          .toUpperCase(),
        detail: [...patient.categories].map((category) => category.replace(/_/g, ' ')).join(', '),
        accessLabel: 'Access active',
        route: history ? historyRoute : '/workspace/doctor/patients',
      });
      if (history) {
        const records = await this.clinical.list(id, 1);
        ensureAccess();
        patientRecords += records.total;
        for (const record of records.items) {
          activities.push({
            id: `clinical:${id}:${record.id}`,
            icon: 'clinical_notes',
            title: 'Clinical record',
            detail: patient.name,
            route: historyRoute,
            timestamp: record.recordedAt,
          });
        }
      }
      if (patient.categories.has('reports')) {
        const reports = await this.reports.list(id, 1);
        ensureAccess();
        patientRecords += reports.total;
        for (const report of reports.items) {
          activities.push({
            id: `report:${id}:${report.id}`,
            icon: 'lab_profile',
            title: 'Laboratory report',
            detail: patient.name,
            // The current doctor reports route is a placeholder. Do not link to demo data.
            route: null,
            timestamp: report.created_at,
          });
        }
      }
      if (prescriptions) {
        const seen = new Set<string>();
        for (let page = 1; ; page++) {
          ensureAccess();
          const result = await this.prescriptions.list(id, page, 100);
          ensureAccess();
          if (page === 1) patientRecords += result.total;
          for (const { prescription } of result.items) {
            if (seen.has(prescription.id)) continue;
            seen.add(prescription.id);
            const needsReview =
              prescription.source === 'patient' &&
              prescription.status === 'active' &&
              prescription.issued_at !== null &&
              prescription.prescriber_user_id === null &&
              prescription.consultation_id === null &&
              ['not_reviewed', 'needs_clarification'].includes(prescription.review_status);
            if (needsReview) reviewNeeded++;
            activities.push({
              id: `prescription:${id}:${prescription.id}`,
              icon: 'description',
              title: needsReview
                ? 'Patient-added prescription needs review'
                : 'Prescription record',
              detail: patient.name,
              route: `/workspace/doctor/prescriptions/${encodeURIComponent(prescription.id)}`,
              timestamp: prescription.updated_at,
            });
          }
          if (!result.items.length || result.page * result.page_size >= result.total) break;
        }
      }
    };

    // Bound request bursts while overlapping independent patients' reads.
    const patientBatchSize = 4;
    for (let start = 0; start < entries.length; start += patientBatchSize) {
      try {
        await Promise.all(entries.slice(start, start + patientBatchSize).map(loadPatient));
      } catch (error) {
        failed = true;
        throw error;
      }
    }
    ensureAccess();
    return {
      doctorName: me.user.display_name,
      summary: { patientsWithAccess: patients.length, patientRecords, reviewNeeded, verification },
      patients,
      activities: activities
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 5),
      expiresAt,
    };
  }
}
