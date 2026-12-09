import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { WorkspaceSidebar } from './workspace-sidebar';

@Component({ standalone: true, template: '' })
class NavigationTarget {}

describe('WorkspaceSidebar', () => {
  it('renders its content and controls', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const data = {
      page: 'home',
      title: 'Example title',
      description: 'Example description',
      code: '403',
    };
    await TestBed.configureTestingModule({
      imports: [WorkspaceSidebar],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of(data), queryParams: of({}), snapshot: { data } },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceSidebar);
    fixture.componentRef.setInput('activeRole', 'Doctor');
    fixture.componentRef.setInput('roles', ['Patient', 'Doctor']);
    fixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace' },
    ]);
    fixture.componentRef.setInput('menuOpen', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.workspace-label')?.textContent).toContain('Doctor');
    expect(element.querySelectorAll('.primary-navigation a').length).toBe(1);
    let closed = false;
    fixture.componentInstance.closeMenu.subscribe(() => (closed = true));
    (element.querySelector('.sidebar-scrim') as HTMLButtonElement).click();
    expect(closed).toBe(true);
  });

  it('reloads the active patient prescriptions route when its sidebar link is clicked', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceSidebar],
      providers: [
        provideRouter([{ path: 'workspace/patient/prescriptions', component: NavigationTarget }]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceSidebar);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.componentRef.setInput('roles', ['Patient']);
    fixture.componentRef.setInput('navigation', [
      {
        label: 'Prescriptions',
        icon: 'prescriptions',
        path: '/workspace/patient/prescriptions',
      },
    ]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/workspace/patient/prescriptions');
    fixture.detectChanges();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const link = fixture.nativeElement.querySelector('.primary-navigation a') as HTMLAnchorElement;
    expect(link.getAttribute('aria-current')).toBe('page');
    link.click();

    expect(navigate).toHaveBeenCalledWith('/workspace/patient/prescriptions', {
      onSameUrlNavigation: 'reload',
    });
  });
});
