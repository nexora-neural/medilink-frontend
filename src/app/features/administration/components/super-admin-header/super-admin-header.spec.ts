import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { SuperAdminHeader } from './super-admin-header';

describe('SuperAdminHeader', () => {
  it('shows an accessible logout option', async () => {
    await TestBed.configureTestingModule({
      imports: [SuperAdminHeader],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(SuperAdminHeader);
    fixture.detectChanges();

    const logout = fixture.nativeElement.querySelector('.logout-button') as HTMLButtonElement;
    expect(logout.getAttribute('aria-label')).toBe('Log out');
    expect(logout.querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe('logout');
  });
});
