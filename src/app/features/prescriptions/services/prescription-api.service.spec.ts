import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth.service';
import { EvidenceLinkUnavailableError, PrescriptionApiService } from './prescription-api.service';

describe('PrescriptionApiService', () => {
  const auth = {
    getAuthorizedBlobResponse: vi.fn(),
    getAuthorized: vi.fn(),
    postAuthorized: vi.fn(),
    postAuthorizedWithKey: vi.fn(),
  };
  let service: PrescriptionApiService;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [PrescriptionApiService, { provide: AuthService, useValue: auth }],
    });
    service = TestBed.inject(PrescriptionApiService);
  });

  it.each([null, '', '   '])('omits empty review notes (%s)', async (notes) => {
    await service.reviewEvidence('evidence', 'reviewed', notes, 'review-key');
    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'prescriptions/evidence/reviews',
      { outcome: 'reviewed' },
      'review-key',
    );
  });

  it('keeps nonempty review notes', async () => {
    await service.reviewEvidence('evidence', 'reviewed', ' Checked ', 'review-key');
    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'prescriptions/evidence/reviews',
      { outcome: 'reviewed', notes: 'Checked' },
      'review-key',
    );
  });

  const linkedDraft = {
    consultation_id: 'visit',
    claimed_prescriber: null,
    starts_on: null,
    ends_on: null,
    original_document_id: null,
    items: [],
    evidence_prescription_id: 'evidence',
  };

  it('blocks linked writes when the backend has no evidence-link field', async () => {
    auth.getAuthorized.mockResolvedValue({ prescription: { id: 'evidence' } });
    await expect(service.create('patient', linkedDraft)).rejects.toBeInstanceOf(
      EvidenceLinkUnavailableError,
    );
    expect(auth.postAuthorized).not.toHaveBeenCalled();
  });

  it('sends the evidence reference when the backend advertises link support', async () => {
    auth.getAuthorized.mockResolvedValue({ prescription: { evidence_prescription_id: null } });
    await service.create('patient', linkedDraft);
    expect(auth.postAuthorized).toHaveBeenCalledWith('patients/patient/prescriptions', linkedDraft);
  });

  it('requests the selected prescription through the authenticated API and respects response headers', async () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    auth.getAuthorizedBlobResponse.mockResolvedValue({
      blob,
      contentType: 'application/pdf; charset=binary',
      contentDisposition: 'attachment; filename="prescription-current.pdf"',
    });

    await expect(service.downloadPdf('current prescription')).resolves.toEqual({
      blob,
      filename: 'prescription-current.pdf',
    });
    expect(auth.getAuthorizedBlobResponse).toHaveBeenCalledWith(
      'prescriptions/current%20prescription/pdf',
    );
  });

  it('supports an encoded filename and strips any path components', async () => {
    auth.getAuthorizedBlobResponse.mockResolvedValue({
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
      contentType: 'application/pdf',
      contentDisposition: "attachment; filename*=UTF-8''%2Fprivate%2Fcurrent.pdf",
    });

    await expect(service.downloadPdf('current')).resolves.toMatchObject({
      filename: 'current.pdf',
    });
  });

  it('uses the contract fallback if the response omits a usable filename', async () => {
    auth.getAuthorizedBlobResponse.mockResolvedValue({
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
      contentType: 'application/pdf',
      contentDisposition: 'attachment; filename="../private/unsafe.txt"',
    });

    await expect(service.downloadPdf('current')).resolves.toMatchObject({
      filename: 'prescription-current.pdf',
    });
  });

  it('rejects a response that is not a PDF', async () => {
    auth.getAuthorizedBlobResponse.mockResolvedValue({
      blob: new Blob(['not a pdf'], { type: 'application/json' }),
      contentType: 'application/json',
      contentDisposition: 'attachment; filename="error.json"',
    });

    await expect(service.downloadPdf('current')).rejects.toThrow(
      'The PDF service returned an unexpected file type.',
    );
  });
});
