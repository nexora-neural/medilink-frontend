import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from './context/active-role.service';
import { ActiveOrganizationService } from './context/active-organization.service';

const firebaseMocks = vi.hoisted(() => {
  vi.resetModules();

  return {
    getApps: vi.fn(),
    initializeApp: vi.fn(),
    getAuth: vi.fn(),
    onAuthStateChanged: vi.fn(),
    connectAuthEmulator: vi.fn(),
    setPersistence: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
  };
});

vi.mock('firebase/app', () => ({
  getApps: firebaseMocks.getApps,
  initializeApp: firebaseMocks.initializeApp,
}));

vi.mock('firebase/auth', () => ({
  browserLocalPersistence: {},
  getAuth: firebaseMocks.getAuth,
  onAuthStateChanged: firebaseMocks.onAuthStateChanged,
  connectAuthEmulator: firebaseMocks.connectAuthEmulator,
  setPersistence: firebaseMocks.setPersistence,
  createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  signOut: firebaseMocks.signOut,
  sendPasswordResetEmail: firebaseMocks.sendPasswordResetEmail,
}));

import { AuthService } from './auth.service';

describe('AuthService onboarding recovery', () => {
  let service: AuthService;
  let http: HttpTestingController;

  const input = {
    email: 'patient@example.com',
    password: 'fictional-test-password',
    displayName: 'Demo Patient',
    phone: '0771234567',
    dateOfBirth: '2000-01-01',
    sex: 'female' as const,
  };

  const user = {
    getIdToken: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    firebaseMocks.getApps.mockReturnValue([{ name: 'medilink' }]);

    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: null,
    });

    firebaseMocks.setPersistence.mockResolvedValue(undefined);
    user.getIdToken.mockResolvedValue('mock-id-token');

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);

    vi.stubGlobal('window', {
      medilinkConfig: {
        firebase: {
          apiKey: 'mock-api-key',
          projectId: 'mock-project',
        },
        apiBaseUrl: 'http://localhost:8000/api/v1',
      },
      location: { origin: 'http://localhost:4201' },
    });
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
  });

  async function expectOnboardingRequest() {
    await vi.waitFor(() => {
      expect(user.getIdToken).toHaveBeenCalled();
    });

    return http.expectOne('http://localhost:8000/api/v1/me/onboard');
  }

  it('requests a Firebase-hosted reset and returns to the current app origin', async () => {
    firebaseMocks.sendPasswordResetEmail.mockResolvedValue(undefined);
    await service.requestPasswordReset(' person@example.com ');

    expect(firebaseMocks.sendPasswordResetEmail).toHaveBeenCalledWith(
      expect.anything(),
      'person@example.com',
      { url: 'http://localhost:4201/login?passwordReset=complete' },
    );
  });

  it('keeps Firebase account-enumeration errors indistinguishable', async () => {
    firebaseMocks.sendPasswordResetEmail.mockRejectedValue({ code: 'auth/user-not-found' });

    await expect(service.requestPasswordReset('unknown@example.com')).resolves.toBeUndefined();
  });

  it.each(['patient-2', 'doctor-2'])(
    'clears the active workspace when Firebase reports a different account %s',
    async (nextUid) => {
      let listener!: (user: { uid: string } | null) => void;
      firebaseMocks.onAuthStateChanged.mockImplementation((_auth, callback) => {
        listener = callback;
        return () => undefined;
      });
      const auth = {
        authStateReady: vi.fn().mockResolvedValue(undefined),
        currentUser: { uid: 'doctor-1', getIdToken: vi.fn().mockResolvedValue('token') },
      };
      firebaseMocks.getAuth.mockReturnValue(auth);
      const roles = TestBed.inject(ActiveRoleService);
      const pending = service.getAuthorized('example');
      await vi.waitFor(() => expect(firebaseMocks.onAuthStateChanged).toHaveBeenCalled());
      await vi.waitFor(() => expect(auth.currentUser.getIdToken).toHaveBeenCalled());
      roles.setAccountRoles('backend-doctor-1', ['doctor']);
      const changed = vi.fn();
      roles.workspaceChanges$.subscribe(changed);
      listener({ uid: nextUid });
      expect(roles.activeAccountId()).toBeNull();
      expect(changed).toHaveBeenCalledOnce();
      http.expectOne('http://localhost:8000/api/v1/example').flush({});
      await pending;
    },
  );

  it('signs out Firebase and clears the active workspace context', async () => {
    const auth = {
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: { uid: 'admin-1', getIdToken: vi.fn().mockResolvedValue('token') },
    };
    firebaseMocks.getAuth.mockReturnValue(auth);
    firebaseMocks.signOut.mockResolvedValue(undefined);

    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('backend-admin-1', ['admin']);
    const changed = vi.fn();
    roles.workspaceChanges$.subscribe(changed);

    await service.logout();

    expect(firebaseMocks.signOut).toHaveBeenCalledWith(auth);
    expect(roles.activeAccountId()).toBeNull();
    expect(roles.roles()).toEqual([]);
    expect(changed).toHaveBeenCalledOnce();
  });

  it('creates a Firebase account and sends authenticated onboarding', async () => {
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValue({ user });

    const result = service.registerPatient(input);
    const request = await expectOnboardingRequest();

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.body).toEqual({
      display_name: input.displayName,
      phone: input.phone,
      requested_role: 'patient',
      date_of_birth: input.dateOfBirth,
      sex: input.sex,
    });

    request.flush({});
    await result;

    expect(firebaseMocks.signInWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('sends authenticated FHIR requests to the root FHIR R4 contract', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.getAuthorizedFhir<{ resourceType: string; id: string }>(
      'Patient/11111111-1111-4111-8111-111111111111',
    );
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne(
      'http://localhost:8000/fhir/r4/Patient/11111111-1111-4111-8111-111111111111',
    );

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.headers.get('Accept')).toBe('application/fhir+json');
    request.flush({ resourceType: 'Patient', id: '11111111-1111-4111-8111-111111111111' });
    await expect(result).resolves.toEqual({
      resourceType: 'Patient',
      id: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('rejects an existing Firebase email without signing in or onboarding', async () => {
    const failure = { code: 'auth/email-already-in-use' };
    firebaseMocks.createUserWithEmailAndPassword.mockRejectedValue(failure);
    await expect(service.registerPatient(input)).rejects.toEqual(failure);
    expect(firebaseMocks.signInWithEmailAndPassword).not.toHaveBeenCalled();
    http.expectNone('http://localhost:8000/api/v1/me/onboard');
  });

  it('recovers an incomplete Firebase account with the existing password', async () => {
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({ user });
    const result = service.registerPatient({ ...input, recoverExisting: true });
    const request = await expectOnboardingRequest();
    expect(firebaseMocks.signInWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      input.email,
      input.password,
    );
    request.flush({});
    await result;
  });

  it('creates a doctor applicant without patient-only fields', async () => {
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValue({ user });
    const result = service.registerProfessional({
      email: 'doctor@example.com',
      password: 'fictional-test-password',
      displayName: 'Demo Doctor',
      phone: '+94771234567',
      requestedRole: 'doctor',
      professionalRegistrationNumber: 'SLMC-123',
      workplace: 'Demo Clinic',
    });
    const request = await expectOnboardingRequest();
    expect(request.request.body).toEqual({
      display_name: 'Demo Doctor',
      phone: '+94771234567',
      requested_role: 'doctor',
      professional_registration_number: 'SLMC-123',
      workplace: 'Demo Clinic',
    });
    request.flush({});
    await result;
  });

  it('recovers an incomplete professional account with its existing password', async () => {
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({ user });
    const result = service.registerProfessional({
      email: 'doctor@example.com',
      password: 'fictional-test-password',
      displayName: 'Demo Doctor',
      phone: '+94771234567',
      requestedRole: 'lab_staff',
      professionalRegistrationNumber: 'LAB-123',
      workplace: 'City Lab',
      recoverExisting: true,
    });
    const request = await expectOnboardingRequest();
    expect(firebaseMocks.signInWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      'doctor@example.com',
      'fictional-test-password',
    );
    expect(request.request.body).toMatchObject({
      requested_role: 'lab_staff',
      professional_registration_number: 'LAB-123',
      workplace: 'City Lab',
    });
    expect(request.request.body).not.toHaveProperty('date_of_birth');
    expect(request.request.body).not.toHaveProperty('sex');
    request.flush({});
    await result;
  });

  it('keeps the Firebase session when backend onboarding fails', async () => {
    firebaseMocks.createUserWithEmailAndPassword.mockResolvedValue({ user });

    const result = service.registerPatient(input);

    // Attach the rejection check before returning the API failure.
    const rejection = expect(result).rejects.toMatchObject({
      originalError: { status: 503 },
    });

    const request = await expectOnboardingRequest();

    request.flush(
      { message: 'Service unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    await rejection;

    expect(firebaseMocks.signOut).not.toHaveBeenCalled();
  });

  it('restores an existing Firebase session and reloads the account roles from the API', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.restoreSession();
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/me');

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    request.flush({
      user: {
        id: 'doctor-1',
        email: 'doctor@example.com',
        display_name: 'Demo Doctor',
        phone: null,
        status: 'active',
      },
      roles: ['doctor'],
      memberships: [],
      patient_profile: null,
      professional_profile: null,
    });

    await expect(result).resolves.toBe(true);
    expect(TestBed.inject(ActiveRoleService).roles()).toEqual(['Doctor']);
    expect(TestBed.inject(ActiveRoleService).activeRole()).toBe('Doctor');
  });

  it('returns false and clears role context when no Firebase session exists', async () => {
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('doctor-1', ['doctor']);
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: null,
    });

    await expect(service.restoreSession()).resolves.toBe(false);
    expect(roles.roles()).toEqual([]);
    http.expectNone('http://localhost:8000/api/v1/me');
  });

  it('signs out of Firebase and clears active account context', async () => {
    const auth = {
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: { ...user, uid: 'doctor-1' },
    };
    firebaseMocks.getAuth.mockReturnValue(auth);
    firebaseMocks.signOut.mockResolvedValue(undefined);

    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('doctor-1', ['doctor']);
    const organizations = TestBed.inject(ActiveOrganizationService);
    organizations.setAccountMemberships('doctor-1', [
      {
        id: 'membership-1',
        organization_id: 'organization-1',
        user_id: 'doctor-1',
        role: 'doctor',
        status: 'approved',
        verified_at: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ]);

    await service.logout();

    expect(firebaseMocks.signOut).toHaveBeenCalledWith(auth);
    expect(roles.roles()).toEqual([]);
    expect(organizations.availableMemberships()).toEqual([]);
  });

  it('sends authenticated organization API GET requests', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.getAuthorized<{ items: unknown[] }>('/admin/organizations');
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/admin/organizations');

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    request.flush({ items: [] });
    await expect(result).resolves.toEqual({ items: [] });
  });

  it('connects to the configured local Auth emulator before making authenticated requests', async () => {
    const auth = {
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    };
    firebaseMocks.getAuth.mockReturnValue(auth);
    vi.stubGlobal('window', {
      medilinkConfig: {
        firebase: { apiKey: 'demo-key', projectId: 'demo-medilink' },
        authEmulatorUrl: 'http://127.0.0.1:9099',
        apiBaseUrl: 'http://localhost:8000/api/v1',
      },
    });

    const result = service.getAuthorized<{ items: unknown[] }>('/admin/organizations');
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/admin/organizations');
    expect(firebaseMocks.connectAuthEmulator).toHaveBeenCalledWith(auth, 'http://127.0.0.1:9099', {
      disableWarnings: true,
    });
    request.flush({ items: [] });
    await expect(result).resolves.toEqual({ items: [] });
  });

  it('sends authenticated organization decision POST requests', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.postAuthorized<{ status: string }>(
      'admin/organizations/org-1/decision',
      { status: 'active', reason: 'Verified' },
    );
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne(
      'http://localhost:8000/api/v1/admin/organizations/org-1/decision',
    );

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.body).toEqual({ status: 'active', reason: 'Verified' });
    request.flush({ status: 'active' });
    await expect(result).resolves.toEqual({ status: 'active' });
  });

  it('posts share confirmation with authorization and an empty body', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const response = service.postAuthorizedWithoutBody('prescription-shares/share-1/confirm');
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne(
      'http://localhost:8000/api/v1/prescription-shares/share-1/confirm',
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.serializeBody()).toBeNull();
    request.flush({ status: 'confirmed' });
    await expect(response).resolves.toEqual({ status: 'confirmed' });
  });

  it('sends authenticated notification-read POST actions without a request body', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.postAuthorizedWithoutBody<{ id: string; read_at: string }>(
      'notifications/notice-1/read',
    );
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/notifications/notice-1/read');

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.body).toBeNull();
    request.flush({ id: 'notice-1', read_at: '2026-12-02T10:00:00Z' });
    await expect(result).resolves.toMatchObject({ id: 'notice-1' });
  });

  it('sends authorized profile updates with PUT', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const body = { role: 'doctor', registration_number: 'D123' };
    const result = service.putAuthorized<{ verification_status: string }>(
      'me/professional-profile',
      body,
    );
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/me/professional-profile');

    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.body).toEqual(body);
    request.flush({ verification_status: 'not_submitted' });
    await expect(result).resolves.toEqual({ verification_status: 'not_submitted' });
  });

  it('sends document uploads as authenticated multipart form data', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const body = new FormData();
    body.append('document_type', 'verification_evidence');
    body.append('file', new Blob(['pdf']), 'evidence.pdf');
    const result = service.postAuthorizedForm<{ id: string }>('me/verification-documents', body);
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/me/verification-documents');

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.headers.has('Content-Type')).toBe(false);
    expect(request.request.body).toBe(body);
    request.flush({ id: 'doc-1' });
    await expect(result).resolves.toEqual({ id: 'doc-1' });
  });

  it('preserves upload retry headers and the authenticated bearer token', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });
    const body = new FormData();
    const result = service.postAuthorizedForm('patients/self/documents', body, {
      'Idempotency-Key': 'stable-upload-key',
      Authorization: 'untrusted',
    });
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/patients/self/documents');
    expect(request.request.headers.get('Idempotency-Key')).toBe('stable-upload-key');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.headers.has('Content-Type')).toBe(false);
    request.flush({ id: 'document' });
    await expect(result).resolves.toEqual({ id: 'document' });
  });

  it('sends the report upload UUID key through the shared multipart helper', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });
    const key = '8aa58020-970e-46cf-9468-bd124b4a79f1';
    const result = service.postAuthorizedForm('patients/self/documents', new FormData(), key);
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/patients/self/documents');
    expect(request.request.headers.get('Idempotency-Key')).toBe(key);
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.headers.has('Content-Type')).toBe(false);
    request.flush({ id: 'report-document' });
    await expect(result).resolves.toEqual({ id: 'report-document' });
  });

  it('downloads authorized document content as a blob', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.getAuthorizedBlob('documents/doc-1/content');
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/documents/doc-1/content');

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['pdf'], { type: 'application/pdf' }));
    await expect(result).resolves.toBeInstanceOf(Blob);
  });

  it('returns authorized download headers with a binary response', async () => {
    firebaseMocks.getAuth.mockReturnValue({
      authStateReady: vi.fn().mockResolvedValue(undefined),
      currentUser: user,
    });

    const result = service.getAuthorizedBlobResponse('prescriptions/prescription-1/pdf');
    await vi.waitFor(() => expect(user.getIdToken).toHaveBeenCalled());
    const request = http.expectOne('http://localhost:8000/api/v1/prescriptions/prescription-1/pdf');

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer mock-id-token');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['pdf'], { type: 'application/pdf' }), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="prescription-prescription-1.pdf"',
      },
    });

    await expect(result).resolves.toMatchObject({
      contentType: 'application/pdf',
      contentDisposition: 'attachment; filename="prescription-prescription-1.pdf"',
    });
  });
});
