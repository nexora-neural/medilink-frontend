import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { getAuth } from 'firebase/auth';
import { PreviewData } from './preview-data';

import { AppButton } from '../../../shared/components/button/button';

import { AppBadge } from '../../../shared/components/badge/badge';
import { AppCard } from '../../../shared/components/card/card';
import { PageHeader } from '../../../shared/components/page-header/page-header';
@Component({
  selector: 'app-super-admin-preview',
  imports: [FormsModule, RouterLink, AppButton, AppBadge, AppCard, PageHeader],
  templateUrl: './super-admin-preview.html',
  styleUrl: './super-admin-preview.scss',
})
export class SuperAdminPreview implements OnInit {
  get pageTitle(): string {
    switch (this.page) {
      case 'organization': return 'Organization details';
      case 'integrations': return 'Integration clients';
      case 'integration-detail': return 'Central Lab Client';
      case 'security': return 'Security policies and incidents';
      case 'audit': return 'Privileged audit and recovery';
      default: return 'Notifications';
    }
  }

  get pageSubtitle(): string {
    switch (this.page) {
      case 'organization': return 'Review this sample organization.';
      case 'integrations': return 'Review external systems and their permissions.';
      case 'integration-detail': return 'Central Laboratory · ' + this.data.integrationStatus();
      case 'security': return 'Review system-wide policy settings and security activity.';
      case 'audit': return 'Review privileged activity.';
      default: return 'Recent workspace updates.';
    }
  }

  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = 'http://127.0.0.1:8000';
  private readonly route = inject(ActivatedRoute);
  readonly page = this.route.snapshot.data['previewPage'] as string;
  readonly id = this.route.snapshot.paramMap.get('id');
  readonly data = inject(PreviewData);
  readonly selectedOrganization = computed(() =>
    this.data.organizations().find((item) => item.id === this.id),
  );
  readonly scope = signal(this.data.integrationScope());
  readonly reason = signal('');
  readonly pendingAction = signal('');
  readonly message = signal('');
  readonly reviewRequired = signal(this.data.reviewRequired());
  readonly securityAlerts = signal(this.data.securityAlerts());
  readonly error = computed(() =>
    this.pendingAction() && !this.reason().trim()
      ? 'Enter a reason to confirm this preview action.'
      : '',
  );
  async ngOnInit(): Promise<void> {
    if (this.page === 'security') {
      const token = await getAuth().currentUser?.getIdToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      this.http
        .get<{ review_required: boolean; security_alerts: boolean }>(
          `${this.apiBaseUrl}/api/v1/admin/security-policy`,
          { headers },
        )
        .subscribe({
          next: (policy) => {
            this.reviewRequired.set(policy.review_required);
            this.securityAlerts.set(policy.security_alerts);
            this.data.reviewRequired.set(policy.review_required);
            this.data.securityAlerts.set(policy.security_alerts);
          },
        });
    }
  }
  prepare(action: string): void {
    this.pendingAction.set(action);
    this.message.set('');
  }
  confirm(): void {
    const reason = this.reason().trim();
    const action = this.pendingAction();
    if (!reason || (this.page === 'integration-detail' && !this.scope().trim())) return;
    const status = action.startsWith('Approve')
      ? 'Approved'
      : action.startsWith('Reject')
        ? 'Rejected'
        : action.startsWith('Suspend')
          ? 'Suspended'
          : action.startsWith('Revoke')
            ? 'Revoked'
            : '';
    if (this.page === 'organization' && status)
      this.data.organizations.update((items) =>
        items.map((item) => (item.id === this.id ? { ...item, status } : item)),
      );
    if (this.page === 'integration-detail' && status) {
      this.data.integrationStatus.set(status);
      this.data.integrationScope.set(this.scope().trim());
    }
    if (action === 'Resolve incident') this.data.incidentResolved.set(true);
    if (action === 'Resolve membership') this.data.membershipResolved.set(true);
    if (action === 'Save policy') {
      void getAuth()
        .currentUser?.getIdToken()
        .then((token) => {
          const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
          this.http
            .patch<{ review_required: boolean; security_alerts: boolean }>(
              `${this.apiBaseUrl}/api/v1/admin/security-policy`,
              {
                review_required: this.reviewRequired(),
                security_alerts: this.securityAlerts(),
                reason,
              },
              { headers },
            )
            .subscribe({
              next: (policy) => {
                this.reviewRequired.set(policy.review_required);
                this.securityAlerts.set(policy.security_alerts);
                this.data.reviewRequired.set(policy.review_required);
                this.data.securityAlerts.set(policy.security_alerts);
                this.data.log(action, reason);
                this.message.set('Security policy saved.');
                this.pendingAction.set('');
                this.reason.set('');
              },
              error: () => {
                this.message.set('Unable to save security policy.');
              },
            });
        });
      return;
    }
    this.data.log(action, reason);
    this.message.set(`${this.pendingAction()} confirmed for this preview only.`);
    this.pendingAction.set('');
    this.reason.set('');
  }
}
