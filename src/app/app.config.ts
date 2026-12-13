import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter, withPreloading } from '@angular/router';

import { routes } from './app.routes';
import { DoctorWorkspacePreloading } from './core/doctor-workspace-preloading';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'Asia/Colombo' } },
    provideRouter(routes, withPreloading(DoctorWorkspacePreloading)),
    provideClientHydration(withEventReplay()),
  ],
};
