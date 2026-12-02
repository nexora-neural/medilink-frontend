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
        { provide: AuthService, useValue: {} },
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
});
