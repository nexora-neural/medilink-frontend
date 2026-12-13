import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { EMPTY, Observable, catchError, switchMap, timer } from 'rxjs';
import { ActiveRoleService } from './context/active-role.service';

@Injectable({ providedIn: 'root' })
export class DoctorWorkspacePreloading implements PreloadingStrategy {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly roles = inject(ActiveRoleService);

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    const path = route.path ?? '';
    const workspaceTab =
      (path.startsWith('doctor/') && !path.includes(':')) ||
      path === 'fhir-exports' ||
      path === 'professional-verification' ||
      route.data?.['preloadDoctorWorkspace'] === true;
    if (!this.browser || !workspaceTab || !this.isDoctor()) return EMPTY;

    // Give the selected route a head start. Only load route code here.
    return timer(400).pipe(
      switchMap(() => (this.isDoctor() ? load() : EMPTY)),
      catchError(() => EMPTY),
    );
  }

  private isDoctor(): boolean {
    return this.roles.activeRole() === 'Doctor' && this.roles.roles().includes('Doctor');
  }
}
