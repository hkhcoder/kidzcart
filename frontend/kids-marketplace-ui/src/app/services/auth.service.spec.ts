import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService } from './auth.service';

const user = { id: 'u1', name: 'Ann', email: 'ann@example.com' };

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('is logged out by default', () => {
    expect(auth.isAuthenticated).toBe(false);
    expect(auth.userId).toBeNull();
  });

  it('login stores the token and user, in memory and in localStorage', async () => {
    const done = auth.login({ email: 'ann@example.com', password: 'pw' });
    http.expectOne('/api/auth/login').flush({ user, token: 'tok123' });
    await done;

    expect(auth.isAuthenticated).toBe(true);
    expect(auth.userId).toBe('u1');
    expect(localStorage.getItem('km_token')).toBe('tok123');
    expect(JSON.parse(localStorage.getItem('km_user')!)).toEqual(user);
  });

  it('a failed login leaves the user logged out', async () => {
    const done = auth.login({ email: 'ann@example.com', password: 'wrong' });
    http.expectOne('/api/auth/login').flush({ message: 'Invalid email or password.' }, { status: 401, statusText: 'Unauthorized' });

    await expect(done).rejects.toBeTruthy();
    expect(auth.isAuthenticated).toBe(false);
    expect(localStorage.getItem('km_token')).toBeNull();
  });

  it('fetchMe sends the stored token', async () => {
    localStorage.setItem('km_token', 'tok123');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const restored = TestBed.inject(AuthService);
    const mock = TestBed.inject(HttpTestingController);

    const done = restored.fetchMe();
    const req = mock.expectOne('/api/users/me');
    expect(req.request.headers.get('authorization')).toBe('Bearer tok123');
    req.flush({ user, coupons: [] });

    expect((await done).user).toEqual(user);
    expect(restored.user).toEqual(user);
    mock.verify();
  });

  it('logout clears everything and goes to the home page', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const done = auth.login({ email: 'ann@example.com', password: 'pw' });
    http.expectOne('/api/auth/login').flush({ user, token: 'tok123' });
    await done;
    localStorage.setItem('km_latest_coupon', 'DONATE-1');

    auth.logout();

    expect(auth.isAuthenticated).toBe(false);
    expect(localStorage.getItem('km_token')).toBeNull();
    expect(localStorage.getItem('km_user')).toBeNull();
    expect(localStorage.getItem('km_latest_coupon')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/']);
  });
});
