import {
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../../core/auth.service';
import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

@Component({
  selector: 'app-access-form',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './access-form.html',
  styleUrl: './access-form.scss',
})
export class AccessFormComponent implements OnChanges {
  @Input() page = '';
  @Input() role = 'Patient';
  @Input() passwordResetComplete = false;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  showPassword = false;
  submitted = false;
  busy = false;
  email = '';
  password = '';
  confirm = '';
  code = '';
  message = '';
  messageType: 'info' | 'error' = 'info';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['page']) {
      this.submitted = false;
      this.message = '';
      this.messageType = 'info';
    }
    if ((changes['passwordResetComplete'] || changes['page']) && this.page === 'login') {
      this.message = this.passwordResetComplete
        ? 'Password reset complete. Sign in with your new password.'
        : '';
      if (this.passwordResetComplete) {
        this.messageType = 'info';
      }
    }
  }

  async submit(form: NgForm) {
    if (this.busy) return;
    this.submitted = true;
    if (!form.valid) return;
    if (this.page === 'login') {
      this.busy = true;
      this.message = '';
      this.messageType = 'info';
      try {
        await this.auth.signIn(this.email, this.password);
        await this.router.navigate(['/workspace']);
      } catch (error) {
        this.messageType = 'error';
        const isSuspended =
          (error instanceof HttpErrorResponse &&
            (error.status === 403 || error.error?.code === 'ACCOUNT_INACTIVE')) ||
          (typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 'auth/user-disabled');
        this.message = isSuspended
          ? 'Your account has been suspended or disabled. Please contact support at support@medilink.lk.'
          : error instanceof TimeoutError ||
              (error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500)) ||
              (typeof error === 'object' &&
                error !== null &&
                'code' in error &&
                error.code === 'auth/network-request-failed')
            ? 'The service is unavailable. Please try again later.'
            : 'Unable to sign in. Check your account and try again.';
      } finally {
        this.busy = false;
        this.changeDetector.markForCheck();
      }
      return;
    }
    if (this.page === 'forgot') {
      this.busy = true;
      this.message = '';
      try {
        await this.auth.requestPasswordReset(this.email);
        this.message =
          'If an account exists for this email, password reset instructions will be sent.';
      } catch (error) {
        this.message = this.passwordResetErrorMessage(error);
      } finally {
        this.busy = false;
        this.changeDetector.markForCheck();
      }
      return;
    }
    this.busy = true;
    setTimeout(() => {
      this.busy = false;
      if (this.page === 'register') {
        this.router.navigate(['/verify'], { queryParams: { role: this.role } });
      } else if (this.page === 'verify') {
        if (this.role !== 'Patient') {
          this.router.navigate(['/verification-documents'], { queryParams: { role: this.role } });
        } else {
          this.message = 'Contact verification is currently unavailable.';
        }
      } else {
        this.message = 'Sign-in is currently unavailable.';
      }
    }, 600);
  }

  private authErrorCode(error: unknown): string | undefined {
    return typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : undefined;
  }

  private passwordResetErrorMessage(error: unknown): string {
    switch (this.authErrorCode(error)) {
      case 'auth/network-request-failed':
        return 'Could not reach the password reset service. Check your connection and try again.';
      case 'auth/too-many-requests':
        return 'Too many reset attempts. Wait a while, then try again.';
      case 'auth/operation-not-allowed':
      case 'auth/configuration-not-found':
        return 'Password reset is currently unavailable. Please try again later.';
      default:
        return 'Unable to request a password reset. Please try again later.';
    }
  }
}
