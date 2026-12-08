import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PrescriptionApiService } from '../../../prescriptions/services/prescription-api.service';
import { DoctorEvidenceReview } from './doctor-evidence-review';

describe('Doctor evidence review', () => {
  const api = { get: vi.fn(), reviewEvidence: vi.fn() };
  const auth = { getAuthorizedBlob: vi.fn() };
  const record = {
    prescription: {
      id: 'evidence',
      source: 'patient',
      status: 'active',
      patient_user_id: 'patient',
    },
    items: [],
    reviews: [],
  };
  const review = {
    id: 'review',
    outcome: 'reviewed',
    reviewer_user_id: 'doctor',
    reviewed_at: '2026-12-01T12:00:00Z',
    notes: 'Checked',
  };

  beforeEach(() => {
    vi.resetAllMocks();
    api.get.mockResolvedValue(record);
    TestBed.configureTestingModule({
      imports: [DoctorEvidenceReview],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(
              convertToParamMap({ prescriptionId: 'evidence', consultationId: 'visit' }),
            ),
          },
        },
        { provide: AuthService, useValue: auth },
        { provide: PrescriptionApiService, useValue: api },
      ],
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('doctor', ['doctor']);
  });

  async function open() {
    const fixture = TestBed.createComponent(DoctorEvidenceReview);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it.each([
    ['500 mg', 'Amoxicillin · 500 mg · 1 tablet · Daily'],
    [null, 'Amoxicillin · 1 tablet · Daily'],
    [undefined, 'Amoxicillin · 1 tablet · Daily'],
  ])('shows evidence medicine with strength %s', async (strength, expected) => {
    api.get.mockResolvedValue({
      ...record,
      items: [
        {
          id: 'item',
          medicine_name_snapshot: 'Amoxicillin',
          strength,
          dose_text: '1 tablet',
          frequency: 'Daily',
        },
      ],
    });
    const fixture = await open();
    const medicine = fixture.nativeElement
      .querySelector('li')
      .textContent.replace(/\s+/g, ' ')
      .trim();
    expect(medicine).toBe(expected);
  });

  it('loads persisted outcomes and exposes a separate linked order after refresh', async () => {
    api.get.mockResolvedValue({
      ...record,
      prescription: { ...record.prescription, evidence_prescription_id: null },
      reviews: [review],
    });
    const fixture = await open();
    expect(fixture.nativeElement.textContent).toContain('Patient-added · Not clinically verified');
    expect(fixture.nativeElement.textContent).toContain('Checked');
    const link = fixture.nativeElement.querySelector('a.text-link');
    expect(link.getAttribute('href')).toContain('evidenceId=evidence');
    expect(link.getAttribute('href')).toContain('consultationId=visit');
  });

  it('shows the rollout message instead of a linked-draft action on the older backend', async () => {
    api.get.mockResolvedValue({ ...record, reviews: [review] });
    const fixture = await open();
    expect(fixture.nativeElement.querySelector('a.text-link')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Linked drafts will be available');
  });

  it('validates outcome and keeps the key stable when a failed save is retried', async () => {
    api.reviewEvidence
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce(review);
    const { componentInstance: page } = await open();
    await page.saveReview();
    expect(page.error()).toContain('Select a review outcome');
    page.outcome = 'reviewed';
    page.notes = ' Checked ';
    await page.saveReview();
    expect(page.error()).toContain('Unable to save');
    await page.saveReview();
    expect(api.reviewEvidence.mock.calls[0]).toEqual(api.reviewEvidence.mock.calls[1]);
    expect(page.record()?.reviews).toEqual([review]);
    expect(page.record()?.prescription.source).toBe('patient');
  });

  it('handles denied reads and retries service failures', async () => {
    api.get
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    const fixture = await open();
    expect(fixture.componentInstance.state()).toBe('error');
    fixture.componentInstance.retry();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.state()).toBe('denied');
    expect(fixture.componentInstance.record()).toBeNull();
  });
  it.each([
    ['application/pdf', 'pdf'],
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['application/pdf; charset=binary', 'pdf'],
    ['application/octet-stream', 'bin'],
  ])('downloads %s evidence with the %s extension', async (type, extension) => {
    api.get.mockResolvedValue({
      ...record,
      prescription: { ...record.prescription, original_document_id: 'document/176' },
    });
    auth.getAuthorizedBlob.mockResolvedValue(new Blob(['evidence bytes'], { type }));
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:evidence-176');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe(`prescription-evidence.${extension}`);
      expect(this.href).toBe('blob:evidence-176');
    });
    try {
      const fixture = await open();
      vi.useFakeTimers();
      await fixture.componentInstance.downloadEvidence();
      expect(auth.getAuthorizedBlob).toHaveBeenCalledWith('documents/document%2F176/content');
      expect(create).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance.downloading()).toBe(false);
      await vi.advanceTimersByTimeAsync(1000);
      expect(revoke).toHaveBeenCalledWith('blob:evidence-176');
    } finally {
      vi.useRealTimers();
      create.mockRestore();
      revoke.mockRestore();
      click.mockRestore();
    }
  });

  it('does not download evidence after the doctor loses access while a request is pending', async () => {
    api.get.mockResolvedValue({
      ...record,
      prescription: { ...record.prescription, original_document_id: 'document' },
    });
    let resolve!: (value: Blob) => void;
    auth.getAuthorizedBlob.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      const fixture = await open();
      const pending = fixture.componentInstance.downloadEvidence();
      TestBed.inject(ActiveRoleService).clear();
      fixture.detectChanges();
      resolve(new Blob(['pdf'], { type: 'application/pdf' }));
      await pending;
      expect(click).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
    }
  });
});
