import { NgComponentOutlet } from '@angular/common';
import { Component, Injector, Type, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap } from '@angular/router';
import { filter, of } from 'rxjs';

import { DoctorPatientRecords } from '../../../medical-records/pages/clinical-records/doctor-patient-records';
import { MeasurementTrends } from '../../../measurements/pages/measurement-trends/measurement-trends';
import { PrescriptionLiveList } from '../../../prescriptions/pages/prescription-list/prescription-live-list';
import { DoctorVaccinationEntry } from '../../../vaccinations/pages/doctor-vaccination-entry/doctor-vaccination-entry';

export interface ConsultationWorkspaceData {
  patientId: string;
  initialSection?: 'patient-records' | 'vaccinations';
  patientName: string;
  consultationId: string;
  hasMeasurementAccess: boolean;
  hasPrescriptionAccess: boolean;
}

@Component({
  selector: 'app-consultation-workspace',
  imports: [NgComponentOutlet],
  templateUrl: './consultation-workspace.html',
  styleUrl: './consultation-workspace.scss',
})
export class ConsultationWorkspace {
  readonly data = inject<ConsultationWorkspaceData>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<ConsultationWorkspace>);
  readonly vaccinationSection = {
    label: 'Vaccinations',
    view: DoctorVaccinationEntry,
    available: true,
  };
  readonly sections: { label: string; view: Type<unknown> }[] = [
    { label: 'Patient records', view: DoctorPatientRecords, available: true },
    {
      label: 'Prescriptions',
      view: PrescriptionLiveList,
      available: this.data.hasPrescriptionAccess,
    },
    {
      label: 'Measurement trends',
      view: MeasurementTrends,
      available: this.data.hasMeasurementAccess,
    },
    this.vaccinationSection,
  ].filter((section) => section.available);
  readonly selected = signal<(typeof this.sections)[number]>(
    this.data.initialSection === 'patient-records' ? this.sections[0] : this.vaccinationSection,
  );
  readonly embeddedInputs = { embedded: true };

  readonly patientContext = Injector.create({
    parent: inject(Injector),
    providers: [
      {
        provide: ActivatedRoute,
        useFactory: () => {
          const paramMap = convertToParamMap({ id: this.data.patientId });
          const queryParamMap = convertToParamMap({
            patientId: this.data.patientId,
            consultationId: this.data.consultationId,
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
