import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';

import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';

describe('authGuard', () => {
  function run(isAuthenticated: boolean) {
    const navigate = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { isAuthenticated } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    const allowed = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    return { allowed, navigate };
  }

  it('lets a logged-in user through', () => {
    const { allowed, navigate } = run(true);

    expect(allowed).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends a logged-out user to the login page', () => {
    const { allowed, navigate } = run(false);

    expect(allowed).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/auth']);
  });
});
