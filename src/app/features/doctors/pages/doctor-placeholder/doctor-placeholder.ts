import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AppCard } from '../../../../shared/components/card/card';
import { PageHeader } from '../../../../shared/components/page-header/page-header';

@Component({
  selector: 'app-doctor-placeholder',
  standalone: true,
  imports: [RouterLink, AppCard, PageHeader],
  template: `<app-card class="placeholder" [padding]="'default'" aria-labelledby="page-title">
    <a routerLink="/workspace/doctor/dashboard">← Doctor dashboard</a>
    <app-page-header eyebrow="Doctor workspace" [title]="title" headingId="page-title" />
    <p>{{ description }}</p>
    @if (patientId) {
      <p>Sample patient reference: {{ patientId }}</p>
    }
    @if (qr) {
      <img src="/doctor-qr-placeholder.svg" alt="Non-functional demonstration QR placeholder" />
      <p>Demo only. This is not a valid identity or access credential.</p>
    }
    <p>Preview only. This feature is not connected yet.</p>
  </app-card>`,
  styles: [
    `
      :host {
        display: block;
        max-width: 760px;
        color: light-dark(#17324d, var(--ml-dark-text));
      }
      img {
        width: 144px;
        height: 144px;
      }
      a {
        color: light-dark(#347da9, var(--ml-dark-accent));
      }
    `,
  ],
})
export class DoctorPlaceholder {
  private readonly route = inject(ActivatedRoute);
  readonly title = this.route.snapshot.data['title'] as string;
  readonly description = this.route.snapshot.data['description'] as string;
  readonly patientId = this.route.snapshot.paramMap.get('id');
  readonly qr = this.route.snapshot.data['qr'] === true;
}
