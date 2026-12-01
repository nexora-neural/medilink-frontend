import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PrescriptionApiService } from '../../services/prescription-api.service';
import { PrescriptionLiveDetail } from './prescription-live-detail';

describe('Prescription live detail', () => {
  const prescriptionId = '22222222-2222-4222-8222-222222222222';

  async function createPage(status?: number, linkedDraft = false) {
    const record = {
      id: prescriptionId,
      patient_user_id: 'patient',
      prescriber_user_id: 'test-doctor',
      source: 'doctor',
      status: linkedDraft ? 'draft' : 'active',
      issued_at: linkedDraft ? null : '2026-11-29',
      previous_prescription_id: linkedDraft ? 'predecessor' : null,
      version: 2,
      consultation_id: 'old-consultation',
      starts_on: null,
      ends_on: null,
    };
    const active = { prescription: record, items: [], reviews: [] };
    const cancelled = {
      ...active,
      prescription: { ...record, status: 'cancelled', status_reason: 'QA reason', version: 3 },
    };
    const history = vi
      .fn()
      .mockResolvedValue({ items: [active], page: 1, page_size: 20, total: 1 });
    const discardLinkedDraft = vi.fn().mockResolvedValue(undefined);
    const lifecycle = vi.fn().mockResolvedValue(cancelled);
    const get = vi.fn().mockResolvedValue(active);
    if (status)
      get.mockRejectedValue(
        new HttpErrorResponse({
          status,
          statusText: 'Request failed',
        }),
      );

    TestBed.configureTestingModule({
      imports: [PrescriptionLiveDetail],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: prescriptionId })),
            queryParamMap: of(convertToParamMap({ consultationId: 'current-consultation' })),
          },
        },
        {
          provide: PrescriptionApiService,
          useValue: { get, history, lifecycle, discardLinkedDraft },
        },
      ],
    });

    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('test-doctor', ['doctor']);
    roles.setActiveRole('Doctor');

    const fixture = TestBed.createComponent(PrescriptionLiveDetail);
    fixture.detectChanges();

    await fixture.whenStable();
    fixture.detectChanges();

    return { fixture, get, history, lifecycle, cancelled, discardLinkedDraft };
  }

  it('shows unavailable when the prescription is not found', async () => {
    const { fixture, get } = await createPage(404);

    expect(get).toHaveBeenCalledWith(prescriptionId);
    expect(fixture.nativeElement.textContent).toContain('Prescription unavailable');
    expect(fixture.componentInstance.detail()).toBeNull();
  });

  it('hides details when access is denied', async () => {
    const { fixture } = await createPage(403);

    expect(fixture.nativeElement.textContent).toContain('Access unavailable');
    expect(fixture.componentInstance.detail()).toBeNull();
    expect(fixture.nativeElement.querySelector('.prescription-card')).toBeNull();
  });

  it('shows a retry button when the server fails', async () => {
    const { fixture, get } = await createPage(500);

    expect(fixture.nativeElement.textContent).toContain('Unable to load prescription');

    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;

    expect(button.textContent).toContain('Try again');

    button.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(get).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.detail()).toBeNull();
  });
  it('saves a confirmed status change and reloads history', async () => {
    const { fixture, lifecycle, history, get, cancelled } = await createPage();
    const page = fixture.componentInstance;
    page.selectAction(page.availableActions().find((action) => action.id === 'cancel')!);
    await page.confirmAction();
    expect(lifecycle).not.toHaveBeenCalled();

    page.actionReason.set('  QA reason  ');
    await page.confirmAction();
    expect(lifecycle).toHaveBeenCalledExactlyOnceWith(prescriptionId, 2, 'cancel', {
      reason: 'QA reason',
    });
    expect(page.detail()?.prescription.status).toBe('cancelled');
    expect(history).toHaveBeenCalledTimes(2);

    get.mockResolvedValue(cancelled);
    page.reload();
    await fixture.whenStable();
    expect(page.detail()?.prescription.status_reason).toBe('QA reason');
    expect(page.availableActions()).toHaveLength(0);
  });

  it('creates a correction draft against the current consultation', async () => {
    const { fixture, lifecycle, cancelled } = await createPage();
    lifecycle.mockResolvedValue({ ...cancelled, prescription: { id: 'draft', status: 'draft' } });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = fixture.componentInstance;
    page.selectAction(page.availableActions().find((action) => action.id === 'versions')!);
    page.actionReason.set('Correct medication instructions');

    await page.confirmAction();

    expect(lifecycle).toHaveBeenCalledExactlyOnceWith(
      prescriptionId,
      2,
      'versions',
      expect.objectContaining({
        consultation_id: 'current-consultation',
        reason: 'Correct medication instructions',
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/workspace/doctor/prescriptions', 'draft', 'edit'], {
      queryParamsHandling: 'preserve',
    });
  });

  it('discards a linked draft with a reason and reloads its retained record', async () => {
    const { fixture, get, cancelled, discardLinkedDraft } = await createPage(undefined, true);
    const page = fixture.componentInstance;
    expect(page.availableActions().map((action) => action.id)).toEqual(['discard']);
    page.selectAction(page.availableActions()[0]);
    page.actionReason.set('Withdraw QA draft');
    get.mockResolvedValue(cancelled);

    await page.confirmAction();
    await fixture.whenStable();

    expect(discardLinkedDraft).toHaveBeenCalledExactlyOnceWith(
      prescriptionId,
      2,
      'Withdraw QA draft',
    );
    expect(page.detail()?.prescription.status).toBe('cancelled');
  });

  it.each([
    [403, 'You do not have access'],
    [409, 'The prescription changed'],
    [503, 'The save could not be confirmed'],
  ])('keeps the saved state after HTTP %s', async (status, message) => {
    const { fixture, lifecycle } = await createPage();
    const page = fixture.componentInstance;
    lifecycle.mockRejectedValue(new HttpErrorResponse({ status }));
    page.selectAction(page.availableActions().find((action) => action.id === 'cancel')!);
    page.actionReason.set('QA reason');

    await page.confirmAction();

    expect(page.actionError()).toContain(message);
    expect(page.detail()?.prescription.status).toBe('active');
  });
});
