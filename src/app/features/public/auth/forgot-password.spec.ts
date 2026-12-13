import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { AccessFormComponent } from './components/access-form/access-form';

describe('forgot password', () => {
  const requestPasswordReset = vi.fn();
  beforeEach(async () => {
    requestPasswordReset.mockReset();
    await TestBed.configureTestingModule({
      imports: [AccessFormComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { requestPasswordReset },
        },
      ],
    }).compileComponents();
  });
  it('submits an email and displays a non-enumerating message', async () => {
    requestPasswordReset.mockResolvedValue(undefined);
    const fixture = TestBed.createComponent(AccessFormComponent);
    fixture.componentInstance.page = 'forgot';
    fixture.componentInstance.email = 'person@example.com';
    await fixture.componentInstance.submit({ valid: true } as never);
    expect(requestPasswordReset).toHaveBeenCalledWith('person@example.com');
    expect(fixture.componentInstance.message).toContain('If an account exists');
    expect(fixture.componentInstance.busy).toBe(false);
  });
  it('reports service failures and clears loading', async () => {
    requestPasswordReset.mockRejectedValue(new Error('offline'));
    const fixture = TestBed.createComponent(AccessFormComponent);
    fixture.componentInstance.page = 'forgot';
    await fixture.componentInstance.submit({ valid: true } as never);
    expect(fixture.componentInstance.message).toContain('try again later');
    expect(fixture.componentInstance.busy).toBe(false);
  });

  it.each([
    ['auth/network-request-failed', 'Check your connection'],
    ['auth/too-many-requests', 'Too many reset attempts'],
    ['auth/operation-not-allowed', 'currently unavailable'],
  ])('shows safe recovery guidance for %s', async (code, message) => {
    requestPasswordReset.mockRejectedValue({ code });
    const fixture = TestBed.createComponent(AccessFormComponent);
    fixture.componentInstance.page = 'forgot';
    await fixture.componentInstance.submit({ valid: true } as never);
    expect(fixture.componentInstance.message).toContain(message);
    expect(fixture.componentInstance.busy).toBe(false);
  });
  it('does not submit invalid input', async () => {
    const fixture = TestBed.createComponent(AccessFormComponent);
    fixture.componentInstance.page = 'forgot';
    await fixture.componentInstance.submit({ valid: false } as never);
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('shows the password-reset completion notice on the return-to-login route', () => {
    const fixture = TestBed.createComponent(AccessFormComponent);
    fixture.componentRef.setInput('page', 'login');
    fixture.componentRef.setInput('passwordResetComplete', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.message).toContain('Sign in with your new password');
    expect(fixture.nativeElement.textContent).toContain('Password reset complete');
  });

  it('blocks repeated reset requests while the first request is pending', async () => {
    let finishRequest!: () => void;
    requestPasswordReset.mockImplementation(
      () => new Promise<void>((resolve) => (finishRequest = resolve)),
    );
    const fixture = TestBed.createComponent(AccessFormComponent);
    fixture.componentInstance.page = 'forgot';
    fixture.componentInstance.email = 'person@example.com';
    const first = fixture.componentInstance.submit({ valid: true } as never);
    await fixture.componentInstance.submit({ valid: true } as never);
    expect(requestPasswordReset).toHaveBeenCalledTimes(1);
    finishRequest();
    await first;
  });
});
