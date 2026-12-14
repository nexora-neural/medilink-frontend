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
    fixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace' },
    ]);
    fixture.componentRef.setInput('menuOpen', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.workspace-label')).toBeNull();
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

  it('groups navigation items into sections and toggles collapsible sections', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceSidebar],
      providers: [
        provideRouter([
          { path: 'workspace', component: NavigationTarget },
          { path: 'workspace/patient/settings', component: NavigationTarget },
        ]),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(WorkspaceSidebar);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace', section: 'Daily Care' },
      {
        label: 'Settings',
        icon: 'settings',
        path: '/workspace/patient/settings',
        section: 'Account & Advanced',
        collapsible: true,
      },
    ]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/workspace');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector('.nav-section-toggle') as HTMLButtonElement;
    const collapsibleItems = toggle.nextElementSibling as HTMLElement;

    expect(element.querySelector('.nav-section-heading')?.textContent?.trim()).toBe('Daily Care');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(collapsibleItems.hasAttribute('hidden')).toBe(true);

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(collapsibleItems.hasAttribute('hidden')).toBe(false);
  });

  it('omits role switching and sign-out controls from the sidebar footer', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceSidebar],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkspaceSidebar);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace', section: 'Daily Care' },
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.sidebar-footer')).toBeNull();
    expect(element.querySelector('.role-context-toggle')).toBeNull();
    expect(element.querySelector('.sign-out-button')).toBeNull();
  });

  it('shows profile and settings links in the Admin sidebar footer', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceSidebar],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkspaceSidebar);
    fixture.componentRef.setInput('activeRole', 'Admin');
    fixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace/admin/dashboard' },
    ]);
    fixture.detectChanges();

    const footerLinks = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.sidebar-bottom a'),
    );
    expect(
      footerLinks.map((link) => link.querySelector('span:last-child')?.textContent?.trim()),
    ).toEqual([
      'My profile',
      'Settings',
    ]);
    expect(footerLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/workspace/profile',
      '/workspace/settings',
    ]);
  });
});
