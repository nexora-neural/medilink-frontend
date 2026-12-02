import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth.service';
import { PrescriptionApiService } from './prescription-api.service';

describe('PrescriptionApiService PDF download', () => {
  const auth = {
    getAuthorizedBlobResponse: vi.fn(),
  };
  let service: PrescriptionApiService;

  beforeEach(() => {
    auth.getAuthorizedBlobResponse.mockReset();
    TestBed.configureTestingModule({
      providers: [PrescriptionApiService, { provide: AuthService, useValue: auth }],
    });
    service = TestBed.inject(PrescriptionApiService);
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
