import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppCard } from '../../../../shared/components/card/card';

@Component({
  standalone: true,
  imports: [PageHeader, AppCard],
  template: `
    <section class="account-page">
      <app-page-header [title]="title" [subtitle]="subtitle" />
      @if (page === 'profile') {
        <app-card class="account-card" [padding]="'compact'">
          <span class="material-symbols-outlined" aria-hidden="true">person</span>
          <div><strong>{{ name }}</strong><p>{{ email }}</p><p>{{ role }} account</p></div>
        </app-card>
      } @else {
        <app-card class="account-card" [padding]="'compact'"><span class="material-symbols-outlined" aria-hidden="true">settings</span>
          <div><strong>Account settings</strong><p>Your sign-in and account preferences are managed securely for this workspace.</p></div>
        </app-card>
      }
    </section>
  `,
  styles: [`
    .account-page { max-width: 56rem; margin: 0 auto; }
    .account-card { display:flex; align-items:center; gap:1rem; margin-top:1.25rem; color:#173750; }
    .account-card > span { color:#1684b4; font-size:1.8rem; }
    .account-card p { margin:.3rem 0 0; color:#6b8191; }
  `],
})
export class WorkspaceAccountPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly role = inject(ActiveRoleService).activeRole();
  name: string = this.role;
  email = '';
  constructor() {
    void this.auth.getOwnProfile().then((result) => {
      this.name = result.user.display_name || this.role;
      this.email = result.user.email ?? '';
    }).catch(() => undefined);
  }
  get page(): 'profile' | 'settings' { return this.router.url.split(/[?#]/)[0].endsWith('/settings') ? 'settings' : 'profile'; }
  get title(): string { return this.page === 'profile' ? 'My profile' : 'Settings'; }
  get subtitle(): string { return this.page === 'profile' ? 'Your MediLink account details.' : 'Manage your MediLink account preferences.'; }
}
