import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth.service';

@Component({
  selector: 'app-logout-control',
  standalone: true,
  templateUrl: './logout-control.html',
  styleUrl: './logout-control.scss',
})
export class LogoutControl {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  isLoggingOut = false;
  errorMessage = '';

  async logout(): Promise<void> {
    if (this.isLoggingOut) return;

    this.isLoggingOut = true;
    this.errorMessage = '';

    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/login', { replaceUrl: true });
    } catch {
      this.errorMessage = 'Unable to log out. Please try again.';
    } finally {
      this.isLoggingOut = false;
    }
  }
}
