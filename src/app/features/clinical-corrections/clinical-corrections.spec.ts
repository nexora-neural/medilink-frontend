import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { ClinicalCorrections } from './clinical-corrections';

describe('ClinicalCorrections', () => {
  const auth = { getAuthorized: vi.fn(), postAuthorizedWithKey: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    await TestBed.configureTestingModule({
      imports: [ClinicalCorrections],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { mode: 'request' } } } },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });
  it('validates and submits the backend request contract', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;
    await component.submit();
    expect(component.isValid).toBe(false);
    component.recordId = 'record-1';
    component.reason = 'Please review';
    auth.postAuthorizedWithKey.mockResolvedValue({ id: 'request-1' });
    await component.submit();
    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'clinical-records/record-1/correction-requests',
      { reason: 'Please review' },
      expect.any(String),
    );
    expect(component.success).toContain('request-1');
  });
  it('reuses the idempotency key after a service failure', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;
    component.recordId = 'record-1';
    component.reason = 'Please review';
    auth.postAuthorizedWithKey
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce({ id: 'request-1' });
    await component.submit();
    expect(component.error).toContain('service');
    await component.submit();
    expect(auth.postAuthorizedWithKey.mock.calls[0][2]).toBe(
      auth.postAuthorizedWithKey.mock.calls[1][2],
    );
  });
  it('reports denied access without claiming a save', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;
    component.recordId = 'record-1';
    component.reason = 'Please review';
    auth.postAuthorizedWithKey.mockRejectedValue(new HttpErrorResponse({ status: 403 }));
    await component.submit();
    expect(component.error).toContain('Access denied');
    expect(component.success).toBe('');
  });
});
