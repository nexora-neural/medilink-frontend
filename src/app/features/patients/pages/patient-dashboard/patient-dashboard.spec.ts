import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { PatientDashboard } from './patient-dashboard';

describe('PatientDashboard', () => {
  const request = vi.fn();
  const postWithKey = vi.fn();
  const postAuthorized = vi.fn();
  const profile = {
    user: { id: 'self', display_name: 'Patient A' },
    patient_profile: { user_id: 'self' },
  };

  beforeEach(() => {
    request.mockReset();
    postWithKey.mockReset();
    postAuthorized.mockReset();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [PatientDashboard],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            getAuthorized: request,
            postAuthorizedWithKey: postWithKey,
            postAuthorized,
          },
        },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('anchors the timeline to the patient-local day across midnight', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?')) return { items: [] };
      if (path.startsWith('patients/self/dose-occurrences?'))
        return { items: [], total: 0, page_size: 100 };
      throw new Error(path);
    });

    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.currentTime.set(Date.parse('2026-12-11T18:30:00.000Z'));

    expect(component.timelineTicks.map((tick) => tick.label)).toEqual([
      '00:00',
      '02:00',
      '04:00',
      '06:00',
      '08:00',
      '10:00',
      '12:00',
      '14:00',
      '16:00',
      '18:00',
      '20:00',
      '22:00',
      '24:00',
    ]);
    expect(component.timelineCurrentTimeLabel).toBe('00:00');
    expect(component.nowTimelinePosition).toBe(0);
    expect(component.timelinePosition('2026-12-12T23:30:00+05:30')).toBeCloseTo(97.92, 1);
  });

  it('keeps concurrent timeline events separate and exposes their response status', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?')) return { items: [] };
      if (path.startsWith('patients/self/dose-occurrences?'))
        return { items: [], total: 0, page_size: 100 };
      throw new Error(path);
    });

    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.currentTime.set(Date.parse('2026-12-12T06:30:00.000Z'));
    const loaded = component.data()!;
    const scheduledFor = '2026-12-12T06:30:00.000Z';
    component.data.set({
      ...loaded,
      medicines: ['taken-dose', 'skipped-dose', 'due-dose'].map((id, index) => ({
        id,
        status: ['taken', 'skipped', 'due'][index],
        scheduledFor,
        name: `Synthetic medicine ${index + 1}`,
        dose: '1 tablet',
        time: '12:00 PM',
        source: '',
      })),
    });
    fixture.detectChanges();

    const events = component.timelineEvents;
    const el = fixture.nativeElement as HTMLElement;
    const timeline = el.querySelector('.timeline-scroll') as HTMLElement;
    const eventLinks = Array.from(el.querySelectorAll('.timeline-event a'));
    expect(events.map((event) => event.lane)).toEqual([0, 1, 2]);
    expect(component.timelineCanvasHeight).toBeGreaterThan(190);
    expect(timeline.getAttribute('role')).toBe('region');
    expect(timeline.getAttribute('tabindex')).toBe('0');
    expect(eventLinks.map((link) => link.getAttribute('aria-label'))).toEqual([
      'Synthetic medicine 1, 1 tablet, 12:00 PM, Taken',
      'Synthetic medicine 2, 1 tablet, 12:00 PM, Skipped',
      'Synthetic medicine 3, 1 tablet, 12:00 PM, Awaiting response',
    ]);
    expect(el.querySelectorAll('.timeline-event').length).toBe(3);
  });

  it('loads only the signed-in patient and maps live schedule and notifications', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T06:30:00.000Z'));
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?'))
        return {
          items: [
            {
              id: 'notice',
              title: 'New update',
              body: 'Review your schedule',
              created_at: new Date().toISOString(),
            },
          ],
        };
      if (path.startsWith('patients/self/dose-occurrences?')) {
        const now = new Date('2026-12-12T15:30:00.000Z');
        return {
          items: [
            {
              id: 'dose',
              schedule_id: 'schedule',
              status: 'taken',
              scheduled_for: now.toISOString(),
            },
          ],
          total: 1,
          page_size: 100,
        };
      }
      if (path.startsWith('patients/self/medication-schedules?'))
        return {
          items: [
            {
              schedule: { id: 'schedule', prescription_item_id: 'item' },
              times: [],
            },
          ],
          total: 1,
          page_size: 100,
        };
      if (path.startsWith('patients/self/prescriptions?'))
        return {
          items: [
            {
              prescription: { source: 'doctor' },
              items: [{ id: 'item', medicine_name_snapshot: 'Medicine A', dose_text: '5 mg' }],
              reviews: [],
            },
          ],
          total: 1,
          page_size: 100,
        };
      throw new Error(path);
    });
    const fixture = TestBed.createComponent(PatientDashboard);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading your dashboard');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Patient A');
    expect(fixture.nativeElement.textContent).toContain('Medicine A');
    expect(fixture.nativeElement.textContent).not.toContain('Doctor-issued');
    expect(fixture.nativeElement.textContent).toContain('Quick actions');
    expect(fixture.componentInstance.responsePercent).toBe(100);
    expect(fixture.nativeElement.querySelector('.timeline-event').style.left).toMatch(/%$/);
    expect(
      fixture.nativeElement.querySelector('.dose-progress')?.getAttribute('aria-valuetext'),
    ).toBe('1 of 1 doses reported taken');
    expect(
      fixture.nativeElement
        .querySelector('.week-bars [role="listitem"]')
        ?.getAttribute('aria-label'),
    ).toMatch(/no doses scheduled/);
  });

  it('recovers after failure and renders empty API results', async () => {
    request.mockRejectedValueOnce({ status: 503 });
    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Dashboard information is unavailable');
    request
      .mockResolvedValueOnce(profile)
      .mockResolvedValue({ items: [], total: 0, page_size: 100 });
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No medicines are scheduled for today.');
    expect(fixture.nativeElement.querySelector('.dose-progress')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No doses scheduled today.');
    expect(fixture.nativeElement.textContent).toContain('Scan Doctor QR');
  });

  it.each([
    [401, 'Your session has expired'],
    [403, 'Dashboard access is unavailable'],
  ])('handles HTTP %s without exposing patient content', async (status, message) => {
    request.mockRejectedValue({ status });
    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(message);
    expect(fixture.componentInstance.data()).toBeNull();
  });

  it('does not request patient resources for a mismatched profile', async () => {
    request.mockResolvedValue({ ...profile, patient_profile: { user_id: 'other' } });
    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    expect(fixture.componentInstance.state()).toBe('denied');
    expect(request).toHaveBeenCalledExactlyOnceWith('me');
  });

  it('shows a dismissible getting started checklist for a first-time empty patient only', async () => {
    request
      .mockResolvedValueOnce(profile)
      .mockResolvedValue({ items: [], total: 0, page_size: 100 });
    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.onboarding-card')).not.toBeNull();
    expect(el.querySelector('a[href="/workspace/patient/history"]')).not.toBeNull();
    expect(el.querySelector('a[href="/workspace/patient/prescriptions"]')).not.toBeNull();
    expect(el.querySelector('a[href="/workspace/patient/access"]')).not.toBeNull();

    (el.querySelector('app-button.onboarding-dismiss button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.onboarding-card')).toBeNull();
    expect(localStorage.getItem('medilink_patient_onboarding_dismissed_self')).toBe('1');
  });

  it('supports inline Taken and Skip dose buttons inside Today’s schedule', async () => {
    let doseStatus = 'due';
    const scheduledAt = new Date(Date.now() - 60_000).toISOString();
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?')) return { items: [], total: 0, page_size: 5 };
      if (path.startsWith('patients/self/dose-occurrences?')) {
        return {
          items: [
            {
              id: 'dose-due-1',
              schedule_id: 'schedule-1',
              status: doseStatus,
              scheduled_for: scheduledAt,
            },
          ],
          total: 1,
          page_size: 100,
        };
      }
      if (path.startsWith('patients/self/medication-schedules?'))
        return {
          items: [{ schedule: { id: 'schedule-1', prescription_item_id: 'item-1' }, times: [] }],
          total: 1,
          page_size: 100,
        };
      if (path.startsWith('patients/self/prescriptions?'))
        return {
          items: [
            {
              prescription: { source: 'doctor' },
              items: [{ id: 'item-1', medicine_name_snapshot: 'Amoxicillin', dose_text: '500 mg' }],
            },
          ],
          total: 1,
          page_size: 100,
        };
      throw new Error(path);
    });
    postWithKey.mockImplementation(async () => {
      doseStatus = 'taken';
      return { id: 'resp-1' };
    });

    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.onboarding-card')).toBeNull();
    const takenBtn = el.querySelector(
      'app-button.dose-quick-taken button',
    ) as HTMLButtonElement;
    expect(takenBtn).not.toBeNull();
    expect(takenBtn.getAttribute('aria-label')).toBe(
      'Mark Amoxicillin as taken at ' + fixture.componentInstance.data()!.medicines[0].time,
    );
    expect(el.querySelector('.dose-quick-skip')).not.toBeNull();

    takenBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(postWithKey).toHaveBeenCalledWith(
      'dose-occurrences/dose-due-1/responses',
      expect.objectContaining({ response: 'taken' }),
      expect.any(String),
    );
    expect(el.querySelector('app-badge .ml-badge-success')?.textContent?.trim()).toContain('Taken');
  });

  it('shows future doses as upcoming and blocks early response submissions', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T06:30:00.000Z'));
    const scheduledAt = new Date(Date.now() + 60 * 60_000).toISOString();
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?')) return { items: [], total: 0, page_size: 5 };
      if (path.startsWith('patients/self/dose-occurrences?')) {
        return {
          items: [
            {
              id: 'future-dose',
              schedule_id: 'schedule-1',
              status: 'due',
              scheduled_for: scheduledAt,
            },
          ],
          total: 1,
          page_size: 100,
        };
      }
      if (path.startsWith('patients/self/medication-schedules?')) {
        return {
          items: [{ schedule: { id: 'schedule-1', prescription_item_id: 'item-1' }, times: [] }],
          total: 1,
          page_size: 100,
        };
      }
      if (path.startsWith('patients/self/prescriptions?')) {
        return {
          items: [
            {
              prescription: { source: 'doctor' },
              items: [{ id: 'item-1', medicine_name_snapshot: 'Amoxicillin', dose_text: '500 mg' }],
            },
          ],
          total: 1,
          page_size: 100,
        };
      }
      throw new Error(path);
    });

    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(
      fixture.componentInstance.canRespond(fixture.componentInstance.data()!.medicines[0]),
    ).toBe(false);
    expect(el.querySelector('app-badge .ml-badge-info')?.textContent?.trim()).toBe('Upcoming');
    expect(el.querySelector('.dose-quick-taken')).toBeNull();
    expect(el.querySelector('.dose-quick-skip')).toBeNull();
    expect(fixture.componentInstance.nextDose?.id).toBe('future-dose');

    await fixture.componentInstance.recordDose('future-dose', 'taken');
    expect(postWithKey).not.toHaveBeenCalled();
  });

  it('opens Scan Doctor QR modal, attaches live camera stream, and grants doctor access', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?')) return { items: [] };
      if (path.startsWith('patients/self/dose-occurrences?')) return { items: [], total: 0 };
      if (path.startsWith('patients/self/medication-schedules?'))
        return { items: [], total: 0, page_size: 100 };
      if (path.startsWith('patients/self/prescriptions?'))
        return { items: [], total: 0, page_size: 100 };
      throw new Error(path);
    });

    const fakeTrack = { stop: vi.fn() };
    const fakeStream = { getTracks: () => [fakeTrack] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });

    postAuthorized.mockImplementation(async (path: string) => {
      if (path === 'doctor-qr/resolve') {
        return {
          user_id: 'doc-1',
          role: 'doctor',
          display_name: 'Dr. Perera',
          verification_status: 'approved',
          organization_id: 'org-1',
          organization_name: 'City Clinic',
        };
      }
      if (path === 'access-grants') {
        return { grant: { id: 'grant-1', status: 'active' }, categories: ['prescriptions'] };
      }
      throw new Error(path);
    });

    const fixture = TestBed.createComponent(PatientDashboard);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const scanBtn = el.querySelector('app-button.quick-action-btn button') as HTMLButtonElement;
    scanBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const video = el.querySelector('video.qr-video') as HTMLVideoElement;
    expect(video).not.toBeNull();
    expect(video.srcObject).toBe(fakeStream);
    expect(video.classList.contains('visible')).toBe(true);

    // Switch to manual code entry and verify doctor
    const tabs = Array.from(el.querySelectorAll('.mode-tabs button')) as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();

    const codeInput = el.querySelector('#modalDoctorCode') as HTMLInputElement;
    codeInput.value = 'DOC-REF-123';
    codeInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const verifyForm = el.querySelector('.manual-form') as HTMLFormElement;
    verifyForm.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(postAuthorized).toHaveBeenCalledWith('doctor-qr/resolve', {
      doctor_reference: 'DOC-REF-123',
    });
    expect(el.textContent).toContain('Dr. Perera');

    // Select Prescriptions, 7 days, Allow consultation, confirm, and submit
    const checkboxes = Array.from(
      el.querySelectorAll('.permissions-form input[type="checkbox"]'),
    ) as HTMLInputElement[];
    checkboxes[1].click(); // Prescriptions
    checkboxes[5].click(); // Allow consultation
    checkboxes[6].click(); // Confirm
    const radios = Array.from(
      el.querySelectorAll('.permissions-form input[type="radio"]'),
    ) as HTMLInputElement[];
    radios[1].click(); // 7d
    fixture.detectChanges();

    const permForm = el.querySelector('.permissions-form') as HTMLFormElement;
    permForm.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(postAuthorized).toHaveBeenCalledWith('access-grants', {
      doctor_reference: 'DOC-REF-123',
      organization_id: 'org-1',
      categories: ['prescriptions'],
      duration_hours: 168,
      allow_consultation: true,
    });
    expect(el.textContent).toContain('Access granted to Dr. Perera');
  });
});
