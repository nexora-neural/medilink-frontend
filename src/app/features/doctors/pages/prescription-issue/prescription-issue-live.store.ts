import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService, MeResponse } from '../../../../core/auth.service';
import { PrescriptionDetailResponse } from '../../../prescriptions/models/prescription-api.model';
import { PrescriptionApiService } from '../../../prescriptions/services/prescription-api.service';
import { IssueReview } from './prescription-issue.models';
import { PrescriptionIssuePort } from './prescription-issue.store';

@Injectable()
export class PrescriptionIssueLiveStore implements PrescriptionIssuePort {
  private readonly api = inject(PrescriptionApiService);
  private readonly auth = inject(AuthService);

  async load(id: string): Promise<IssueReview> {
    const [detail, profile] = await Promise.all([this.api.get(id), this.auth.getOwnProfile()]);
    return this.toReview(detail, profile);
  }

  async issue(id: string, version?: number): Promise<IssueReview> {
    if (version === undefined) throw new Error('Missing reviewed prescription version');
    const profile = await this.auth.getOwnProfile();
    const detail = await this.api.issue(id, version);
    if (!detail.prescription.issued_at) throw new Error('Missing issue timestamp');
    return this.toReview(detail, profile);
  }

  private toReview(
    { prescription, items }: PrescriptionDetailResponse,
    profile: MeResponse,
  ): IssueReview {
    if (prescription.source !== 'doctor') throw new HttpErrorResponse({ status: 403 });

    return {
      id: prescription.id,
      version: prescription.version,
      patientName: prescription.patient_user_id,
      patientReference: prescription.patient_user_id,
      consultationId: prescription.consultation_id ?? '',
      verifiedDoctor:
        profile.professional_profile?.verification_status === 'approved' &&
        profile.professional_profile.role === 'doctor',
      ownerDoctor: prescription.prescriber_user_id === profile.user.id,
      consultationPermitted: null,
      prescriptionGrant: true,
      source: prescription.source,
      status: prescription.status,
      startsOn: prescription.starts_on ?? '',
      endsOn: prescription.ends_on ?? '',
      warnings: [],
      items: items.map((item) => ({
        id: item.id,
        medicineName: item.medicine_name_snapshot,
        dose: item.dose_text,
        route: item.route ?? '',
        frequency: item.frequency,
        durationDays: item.duration_days ?? 0,
        quantity: Number(item.quantity),
        quantityUnit: item.quantity_unit ?? '',
        instructions: item.instructions ?? '',
        isPrn: item.is_prn,
        suggestedReminderTimes: item.suggested_reminder_times ?? [],
      })),
    };
  }
}
