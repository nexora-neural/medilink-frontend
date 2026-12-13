import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ActiveRoleService } from '../../../core/context/active-role.service';
import { PrescriptionDetailResponse } from '../models/prescription-api.model';
import { PrescriptionApiService } from '../services/prescription-api.service';
import { PRESCRIPTION_ROUTES } from '../prescription.routes';
import { PrescriptionPdfExport } from './prescription-pdf-export';

@Component({ standalone: true, template: '<h1>Access denied</h1>' })
class AccessDeniedStub {}

function prescription(
  overrides: { id?: string; version?: number; status?: string } = {},
): PrescriptionDetailResponse {
  const id = overrides.id ?? 'synthetic-prescription-01';
  return {
    prescription: {
      id,
      patient_user_id: 'synthetic-patient-01',
      consultation_id: 'synthetic-consultation-01',
      prescriber_user_id: 'synthetic-doctor-01',
      source: 'doctor',
      claimed_prescriber: null,
      review_status: 'approved',
      reviewed_by: 'synthetic-reviewer-01',
      reviewed_at: '2026-11-30T08:00:00Z',
      status: overrides.status ?? 'active',
      issued_at: '2026-11-30T07:00:00Z',
      starts_on: '2026-11-30',
      ends_on: '2026-12-30',
      previous_prescription_id: null,
      original_document_id: null,
      created_by: 'synthetic-doctor-01',
      created_at: '2026-11-30T06:00:00Z',
      updated_at: `2026-11-30T0${overrides.version ?? 2}:00:00Z`,
      version: overrides.version ?? 2,
      status_reason: null,
    },
    items: [
      {
        id: 'synthetic-item-01',
        prescription_id: id,
        medicine_id: 'synthetic-medicine-01',
        medicine_name_snapshot: 'Synthetic medicine one',
        dose_text: 'One tablet',
        route: 'Oral',
        frequency: 'Twice daily',
        duration_days: 30,
        instructions: 'Take with food',
        quantity: '60.000',
        quantity_unit: 'tablet',
        is_prn: false,
        suggested_reminder_times: ['08:00', '20:00'],
        created_at: '2026-11-30T06:00:00Z',
      },
      {
        id: 'synthetic-item-02',
        prescription_id: id,
        medicine_id: 'synthetic-medicine-02',
        medicine_name_snapshot: 'Synthetic medicine two',
        dose_text: 'Five mL',
        route: 'Oral',
        frequency: 'Once daily',
        duration_days: 10,
        instructions: 'Synthetic long instruction for the second medicine',
        quantity: '50.000',
        quantity_unit: 'mL',
        is_prn: true,
        suggested_reminder_times: [],
        created_at: '2026-11-30T06:05:00Z',
      },
    ],
    reviews: [
      {
        id: 'synthetic-review-01',
        prescription_id: id,
        reviewer_user_id: 'synthetic-reviewer-01',
        outcome: 'approved',
        notes: 'Synthetic review note',
        reviewed_at: '2026-11-30T08:00:00Z',
      },
    ],
    lifecycle_events: [
      {
        id: 'synthetic-lifecycle-01',
        related_prescription_id: null,
        action: 'issued',
        reason: 'Synthetic issue reason',
        status: 'active',
        created_at: '2026-11-30T08:00:00Z',
      },
    ],
  };
}

function httpError(status: number): HttpErrorResponse {
  return new HttpErrorResponse({ status, statusText: 'Synthetic response' });
}

describe('doctor prescription PDF export workflow', () => {
  let harness: RouterTestingHarness;
  let roles: ActiveRoleService;
  const api = {
    get: vi.fn(),
    history: vi.fn(),
    downloadPdf: vi.fn(),
  };
  const base = '/workspace/doctor/prescriptions';

  function text(): string {
    return harness.routeNativeElement?.textContent ?? '';
  }

  afterEach(() => vi.restoreAllMocks());

  beforeEach(async () => {
    api.get.mockReset().mockResolvedValue(prescription());
    api.history.mockReset().mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 });
    api.downloadPdf.mockReset().mockResolvedValue({
      blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
      filename: 'server-prescription.pdf',
    });

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'workspace/doctor/prescriptions', children: PRESCRIPTION_ROUTES },
          { path: 'access-denied', component: AccessDeniedStub },
        ]),
        { provide: PrescriptionApiService, useValue: api },
      ],
    });

    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('synthetic-account', ['doctor', 'patient']);
    roles.setActiveRole('Doctor');
    harness = await RouterTestingHarness.create();
  });

  it('invalidates a pending download when the account changes', async () => {
    let finish!: (value: { blob: Blob; filename: string }) => void;
    api.downloadPdf.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    const create = vi.spyOn(URL, 'createObjectURL');
    const component = harness.routeDebugElement!.componentInstance as PrescriptionPdfExport;
    const pending = component.downloadPdf();
    await vi.waitFor(() => expect(api.downloadPdf).toHaveBeenCalledOnce());
    roles.setAccountRoles('other-doctor', ['doctor']);
    finish({ blob: new Blob(['pdf']), filename: 'old.pdf' });
    await pending;
    harness.detectChanges();
    expect(create).not.toHaveBeenCalled();
    expect(text()).not.toContain('Synthetic medicine one');
  });

  it('clears clinical details if access is denied during the download check', async () => {
    api.get.mockResolvedValueOnce(prescription()).mockRejectedValueOnce(httpError(403));
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    const component = harness.routeDebugElement!.componentInstance as PrescriptionPdfExport;
    await component.downloadPdf();
    harness.detectChanges();
    expect(text()).toContain('Export access unavailable');
    expect(text()).not.toContain('Synthetic medicine one');
    expect(component.canDownload()).toBe(false);
  });

  it('preserves consultation context in the back link', async () => {
    await harness.navigateByUrl(
      `${base}/synthetic-prescription-01/export?consultationId=consultation-1`,
      PrescriptionPdfExport,
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a');
    expect(link?.getAttribute('href')).toContain('consultationId=consultation-1');
  });

  it('loads persisted prescription details and all items from the API', async () => {
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(api.get).toHaveBeenCalledWith('synthetic-prescription-01');
    expect(text()).toContain('synthetic-patient-01');
    expect(text()).toContain('Synthetic medicine one');
    expect(text()).toContain('Synthetic medicine two');
    expect(text()).toContain('Issuer account');
    expect(text()).toContain('synthetic-doctor-01');
    expect(text()).toContain('Review status');
    expect(text()).toContain('approved');
    expect(text()).toContain('Lifecycle and version history');
    expect(text()).toContain('Current version');
    expect(text()).not.toContain('Synthetic preview only');
    expect(
      harness.routeNativeElement!.querySelector<HTMLButtonElement>('app-button.download-button button')!.disabled,
    ).toBe(false);
  });

  it('downloads the server PDF with its returned filename and revokes the temporary URL', async () => {
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();

    const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:server-pdf');
    const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    let downloadedFilename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFilename = this.download;
    });

    harness.routeNativeElement!.querySelector<HTMLButtonElement>('app-button.download-button button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.downloadPdf).toHaveBeenCalledOnce();
    expect(api.downloadPdf).toHaveBeenCalledWith('synthetic-prescription-01');
    expect(createObjectUrl).toHaveBeenCalledOnce();
    expect(downloadedFilename).toBe('server-prescription.pdf');
    expect(text()).toContain('PDF downloaded: server-prescription.pdf');
    expect(revokeObjectUrl).toHaveBeenCalledOnce();
  });

  it('refreshes the current version and requires review if saved data changed', async () => {
    api.get
      .mockResolvedValueOnce(prescription({ version: 2 }))
      .mockResolvedValueOnce(prescription({ version: 3 }));

    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();
    harness.routeNativeElement!.querySelector<HTMLButtonElement>('app-button.download-button button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(api.downloadPdf).not.toHaveBeenCalled();
    expect(text()).toContain('The saved prescription changed.');
    expect(text()).toContain('Version 3');
  });

  it('shows a safe denied-access state without rendering prescription details', async () => {
    api.get.mockRejectedValue(httpError(403));

    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(text()).toContain('Export access unavailable');
    expect(text()).not.toContain('synthetic-patient-01');
    expect(text()).not.toContain('Synthetic medicine one');
  });

  it('treats an invisible or missing record as unavailable and retries service failures', async () => {
    api.get.mockRejectedValueOnce(httpError(404)).mockRejectedValueOnce(httpError(503));

    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(text()).toContain('Prescription unavailable');

    api.get.mockReset().mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(prescription());
    const component = harness.routeDebugElement!.componentInstance as PrescriptionPdfExport;
    await component.load();
    harness.detectChanges();
    expect(text()).toContain('Unable to load this prescription');

    harness.routeNativeElement!.querySelector<HTMLButtonElement>('.state-panel app-button button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(text()).toContain('Synthetic medicine one');
  });

  it('reports a service failure without saving a file and allows another attempt', async () => {
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();
    api.downloadPdf.mockRejectedValueOnce(httpError(503));
    const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:unexpected');

    harness.routeNativeElement!.querySelector<HTMLButtonElement>('app-button.download-button button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(text()).toContain('The PDF service is unavailable. No PDF was downloaded.');
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(
      harness.routeNativeElement!.querySelector<HTMLButtonElement>('app-button.download-button button')!.disabled,
    ).toBe(false);
  });

  it('does not issue duplicate requests while the first export is pending', async () => {
    let finishDownload!: (value: { blob: Blob; filename: string }) => void;
    api.downloadPdf.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishDownload = resolve;
        }),
    );
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, PrescriptionPdfExport);
    await harness.fixture.whenStable();
    harness.detectChanges();
    const component = harness.routeDebugElement!.componentInstance as PrescriptionPdfExport;
    const first = component.downloadPdf();
    const second = component.downloadPdf();

    await vi.waitFor(() => expect(api.downloadPdf).toHaveBeenCalledOnce());
    finishDownload({
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
      filename: 'current.pdf',
    });
    await Promise.all([first, second]);
  });

  it('links the live doctor detail page to export only for the current issued record', async () => {
    api.get.mockResolvedValue(prescription());
    api.history.mockResolvedValue({
      items: [{ ...prescription(), lifecycle_events: [] }],
      page: 1,
      page_size: 20,
      total: 1,
    });
    await harness.navigateByUrl(`${base}/synthetic-prescription-01`);
    await harness.fixture.whenStable();
    harness.detectChanges();

    const exportLink = harness.routeNativeElement!.querySelector<HTMLAnchorElement>(
      'a[href*="synthetic-prescription-01/export"]',
    );
    expect(exportLink?.textContent).toContain('Export current PDF');
    expect(exportLink?.getAttribute('href')).toContain(
      '/workspace/doctor/prescriptions/synthetic-prescription-01/export',
    );
  });

  it('redirects a non-doctor role before showing prescription data', async () => {
    roles.setActiveRole('Patient');
    await harness.navigateByUrl(`${base}/synthetic-prescription-01/export`, AccessDeniedStub);

    expect(TestBed.inject(Router).url).toBe('/access-denied');
    expect(text()).toContain('Access denied');
    expect(text()).not.toContain('synthetic-patient-01');
  });
});
