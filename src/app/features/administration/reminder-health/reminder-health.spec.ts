import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { ActiveRoleService } from '../../../core/context/active-role.service';
import { ReminderHealth } from './reminder-health';

const response = (dose: string, vaccination: string) => ({
  doses: { status: dose, last_completed_at: null },
  vaccinations: { status: vaccination, last_completed_at: null },
});

describe('ReminderHealth', () => {
  const getAuthorized = vi.fn();
  let roles: ActiveRoleService;

  beforeEach(() => {
    getAuthorized.mockReset();
    TestBed.configureTestingModule({
      imports: [ReminderHealth],
      providers: [provideRouter([]), { provide: AuthService, useValue: { getAuthorized } }],
    });
    roles = TestBed.inject(ActiveRoleService);
  });

  async function setup(role: string, result: unknown) {
    getAuthorized.mockResolvedValue(result);
    roles.setAccountRoles('test-account', [role]);
    const fixture = TestBed.createComponent(ReminderHealth);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it.each(['admin', 'super_admin'])('loads separately for an authorized %s', async (role) => {
    const fixture = await setup(role, response('unknown', 'healthy'));
    expect(getAuthorized).toHaveBeenCalledWith('admin/operations/reminder-health');
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Dose reminders');
    expect(text).toContain('Vaccination reminders');
    expect(text).toContain('unknown');
    expect(text).toContain('healthy');
  });

  it('shows failure and stale status, then recovery after refresh', async () => {
    const fixture = await setup('admin', response('failed', 'stale'));
    expect(fixture.nativeElement.textContent).toContain('failed');
    expect(fixture.nativeElement.textContent).toContain('stale');
    getAuthorized.mockResolvedValue(response('healthy', 'healthy'));
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.job').length).toBe(2);
    expect(fixture.nativeElement.textContent.match(/Recovered:/g)).toHaveLength(2);
  });

  it('discards old status on an API error and never displays error details, then recovers', async () => {
    const fixture = await setup('admin', response('healthy', 'healthy'));
    getAuthorized.mockRejectedValue({ status: 503, message: 'PRIVATE DATABASE DETAILS' });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Worker status unavailable');
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE DATABASE DETAILS');
    expect(fixture.nativeElement.textContent).not.toContain('healthy');
    getAuthorized.mockResolvedValue(response('healthy', 'healthy'));
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Recovered:');
  });

  it('does not request health for a patient', async () => {
    const fixture = await setup('patient', response('healthy', 'healthy'));
    expect(getAuthorized).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Access unavailable');
  });

  it('treats malformed responses as unavailable', async () => {
    const fixture = await setup('admin', { doses: { status: 'healthy' } });
    expect(fixture.nativeElement.textContent).toContain('Worker status unavailable');
  });

  it('clears health on authorization failure', async () => {
    const fixture = await setup('admin', response('healthy', 'healthy'));
    getAuthorized.mockRejectedValue({ status: 403, message: 'PRIVATE' });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Access unavailable');
    expect(fixture.nativeElement.textContent).not.toContain('healthy');
    expect(fixture.nativeElement.textContent).not.toContain('PRIVATE');
  });

  it.each([
    { status: 401 },
    { code: 'auth/user-token-expired' },
    { code: 'auth/id-token-expired' },
    { code: 'auth/user-disabled' },
    { code: 'auth/user-not-found' },
    { code: 'auth/invalid-user-token' },
    { code: 'TOKEN_EXPIRED' },
    new Error('Please sign in to continue.'),
  ])('clears health and offers sign-in when the session is unavailable: %o', async (error) => {
    const fixture = await setup('admin', response('healthy', 'failed'));
    getAuthorized.mockRejectedValue(error);
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Session expired');
    expect(text).toContain('Sign in again');
    expect(text).not.toContain('healthy');
    expect(text).not.toContain('failed');
    expect(text).not.toContain('Worker status unavailable');
    expect(fixture.nativeElement.querySelector('a')?.getAttribute('href')).toBe('/login');
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(true);
  });
});
