import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActiveRole, ActiveRoleService } from '../../../../core/context/active-role.service';
import { AuthService } from '../../../../core/auth.service';

import { PublicHeader } from './public-header';

const auth = {
  restoreSession: vi.fn(),
  hasCurrentFirebaseUser: vi.fn(),
  onAuthSessionChanged: vi.fn(),
};
const activeRole = signal<ActiveRole>('Patient');
const roles = signal<ActiveRole[]>([]);
const roleContext = { activeRole, roles };

describe('PublicHeader', () => {
  let component: PublicHeader;
  let fixture: ComponentFixture<PublicHeader>;

  beforeEach(async () => {
    vi.resetAllMocks();
    auth.restoreSession.mockResolvedValue(false);
    auth.hasCurrentFirebaseUser.mockResolvedValue(false);
    auth.onAuthSessionChanged.mockReturnValue(() => undefined);
    activeRole.set('Patient');
    roles.set([]);

    await TestBed.configureTestingModule({
      imports: [PublicHeader],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: ActiveRoleService, useValue: roleContext },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PublicHeader);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
