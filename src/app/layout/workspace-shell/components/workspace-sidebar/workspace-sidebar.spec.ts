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
    fixture.componentRef.setInput('roles', ['Patient']);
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

  it('collapses Active role by default for single-role users and expands for multi-role users', async () => {
    await TestBed.configureTestingModule({
      imports: [WorkspaceSidebar],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkspaceSidebar);
    fixture.componentRef.setInput('activeRole', 'Patient');
    fixture.componentRef.setInput('roles', ['Patient']);
    fixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace', section: 'Daily Care' },
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector('.role-context-toggle') as HTMLButtonElement;
    const panel = element.querySelector('.role-context-panel') as HTMLElement;

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hasAttribute('hidden')).toBe(true);

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hasAttribute('hidden')).toBe(false);

    const multiRoleFixture = TestBed.createComponent(WorkspaceSidebar);
    multiRoleFixture.componentRef.setInput('activeRole', 'Patient');
    multiRoleFixture.componentRef.setInput('roles', ['Patient', 'Doctor']);
    multiRoleFixture.componentRef.setInput('navigation', [
      { label: 'Overview', icon: 'dashboard', path: '/workspace', section: 'Daily Care' },
    ]);
    multiRoleFixture.detectChanges();

    const multiToggle = multiRoleFixture.nativeElement.querySelector(
      '.role-context-toggle',
    ) as HTMLButtonElement;
    const multiPanel = multiRoleFixture.nativeElement.querySelector(
      '.role-context-panel',
    ) as HTMLElement;
    expect(multiToggle.getAttribute('aria-expanded')).toBe('true');
    expect(multiPanel.hasAttribute('hidden')).toBe(false);

    let signedOut = false;
    multiRoleFixture.componentInstance.logout.subscribe(() => (signedOut = true));
    const signOutBtn = multiRoleFixture.nativeElement.querySelector(
      '.sign-out-button',
    ) as HTMLButtonElement;
    expect(signOutBtn.getAttribute('aria-label')).toBe('Sign out');
    signOutBtn.click();
    expect(signedOut).toBe(true);
  });
});
