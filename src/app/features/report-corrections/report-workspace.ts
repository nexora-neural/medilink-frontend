import { Component, OnDestroy, ViewEncapsulation, effect, inject, untracked } from '@angular/core';
import { ActivatedRoute, RouterOutlet } from '@angular/router';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { ActiveOrganizationService } from '../../core/context/active-organization.service';
import { ReportCorrectionStore } from './services/report-correction.store';
@Component({
  selector: 'app-report-workspace',
  standalone: true,
  imports: [RouterOutlet],
  host: { class: 'ml128-report-workspace' },
  templateUrl: './report-workspace.html',
  styleUrls: ['./styles/report-base.scss', './styles/report-content.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class ReportWorkspace implements OnDestroy {
  readonly s = inject(ReportCorrectionStore);
  private readonly roles = inject(ActiveRoleService);
  private readonly organizations = inject(ActiveOrganizationService);
  private readonly route = inject(ActivatedRoute);
  constructor() {
    const audience = this.route.snapshot.data['audience'];
    this.s.base = `/workspace/${audience === 'patient' ? 'patient' : 'lab-staff'}/reports`;
    effect(() => {
      this.roles.activeAccountId();
      this.roles.activeRole();
      this.organizations.activeOrganizationId();
      untracked(() =>
        this.s.refreshContext(this.route.snapshot.firstChild?.paramMap.get('id') ?? ''),
      );
    });
  }
  ngOnDestroy(): void {
    this.s.clearAccountState();
  }
}
