import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../core/auth.service';
import {
  ActiveRoleService,
  workspaceRouteByRole,
} from '../../../../core/context/active-role.service';

import { ThemeToggle } from '../../../../shared/components/theme-toggle/theme-toggle';

@Component({
  selector: 'app-public-header',
  standalone: true,
  imports: [RouterLink, ThemeToggle],
  templateUrl: './public-header.html',
  styleUrl: './public-header.scss',
})
export class PublicHeader {
  menuOpen = false;
  profileOpen = false;
  preview = false;
  readonly authenticated = signal(false);
  readonly authCheckComplete = signal(false);

  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly roleContext = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
  private authStateCheck = 0;

  readonly dashboardRoute = computed(() => {
    const role = this.roleContext.activeRole();
    return this.roleContext.roles().includes(role) ? workspaceRouteByRole[role] : '/access-denied';
  });

  constructor() {
    this.preview = this.router.url.split('?')[0] === '/header-preview';
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.preview = this.router.url.split('?')[0] === '/header-preview';
        this.profileOpen = false;
      });

    void this.refreshAuthState();
    const unsubscribe = this.auth.onAuthSessionChanged?.(() => void this.refreshAuthState());
    if (unsubscribe) this.destroyRef.onDestroy(unsubscribe);
  }

  private async refreshAuthState(): Promise<void> {
    const check = ++this.authStateCheck;
    this.authCheckComplete.set(false);
    let hasSession = false;

    try {
      const restored = await this.auth.restoreSession();
      hasSession = restored || (await this.auth.hasCurrentFirebaseUser());
    } catch {
      try {
        hasSession = await this.auth.hasCurrentFirebaseUser();
      } catch {
        hasSession = false;
      }
    }

    if (check === this.authStateCheck) {
      this.authenticated.set(hasSession);
      this.authCheckComplete.set(true);
    }
  }
}
