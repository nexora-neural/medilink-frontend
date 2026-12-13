import { DatePipe, NgComponentOutlet } from '@angular/common';
import { Component, Injector, Type, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap } from '@angular/router';
import { filter, of } from 'rxjs';

import { DoctorPatientRecords } from '../../../medical-records/pages/clinical-records/doctor-patient-records';
import { MeasurementTrends } from '../../../measurements/pages/measurement-trends/measurement-trends';
import { PrescriptionLiveList } from '../../../prescriptions/pages/prescription-list/prescription-live-list';
import { DoctorVaccinationEntry } from '../../../vaccinations/pages/doctor-vaccination-entry/doctor-vaccination-entry';

import type { Consultation } from '../doctor-patient-queue/doctor-patient-queue-api.service';

export interface ConsultationWorkspaceData {
  patientId: string;
  initialSection?: 'patient-records' | 'vaccinations' | 'history';
  patientName: string;
  consultationId: string | null;
  history: readonly Consultation[];
  hasMeasurementAccess: boolean;
  hasPrescriptionAccess: boolean;
}

interface WorkspaceSection {
  id: NonNullable<ConsultationWorkspaceData['initialSection']> | 'prescriptions' | 'measurements';
  label: string;
  view: Type<unknown> | null;
  available: boolean;
  inputs?: Record<string, unknown>;
}

import { AppButton } from '../../../../shared/components/button/button';
@Component({
  selector: 'app-consultation-workspace',
  imports: [DatePipe, NgComponentOutlet, AppButton],
  templateUrl: './consultation-workspace.html',
  styleUrl: './consultation-workspace.scss',
})
export class ConsultationWorkspace {
  readonly data = inject<ConsultationWorkspaceData>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<ConsultationWorkspace>);
  readonly sections: WorkspaceSection[] = (
    [
      {
        id: 'patient-records',
        label: 'Patient records',
        view: DoctorPatientRecords,
        available: !!this.data.consultationId,
        inputs: { embedded: true },
      },
      {
        id: 'prescriptions',
        label: 'Prescriptions',
        view: PrescriptionLiveList,
        available: !!this.data.consultationId && this.data.hasPrescriptionAccess,
      },
      {
        id: 'measurements',
        label: 'Measurement trends',
        view: MeasurementTrends,
        available: !!this.data.consultationId && this.data.hasMeasurementAccess,
      },
      {
        id: 'vaccinations',
        label: 'Vaccinations',
        view: DoctorVaccinationEntry,
        available: !!this.data.consultationId,
        inputs: { embedded: true },
      },
      { id: 'history', label: 'Consultation history', view: null, available: true },
    ] satisfies WorkspaceSection[]
  ).filter((section) => section.available);

  readonly selected = signal(
    this.sections.find((section) => section.id === (this.data.initialSection ?? 'vaccinations')) ??
      this.sections[0],
  );

  readonly patientContext = Injector.create({
    parent: inject(Injector),
    providers: [
      {
        provide: ActivatedRoute,
        useFactory: () => {
          const paramMap = convertToParamMap({ id: this.data.patientId });
          const queryParamMap = convertToParamMap({
            patientId: this.data.patientId,
            consultationId: this.data.consultationId ?? '',
          });
          return {
            paramMap: of(paramMap),
            queryParamMap: of(queryParamMap),
            snapshot: { paramMap, queryParamMap, data: { audience: 'doctor' } },
          };
        },
      },
    ],
  });

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.dialog.close());
  }
}
