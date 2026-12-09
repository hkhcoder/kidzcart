import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ApiService } from './api.service';

describe('ApiService', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('GET calls /api, sends the bearer token and drops empty query params', async () => {
    const result = api.get<{ ok: boolean }>('/products', 'tok123', { category: 'books', q: '' });

    const req = http.expectOne((r) => r.url === '/api/products');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('category')).toBe('books');
    expect(req.request.params.has('q')).toBe(false);
    expect(req.request.headers.get('authorization')).toBe('Bearer tok123');
    // No content-type on GET, so browsers skip the CORS preflight.
    expect(req.request.headers.has('content-type')).toBe(false);
    req.flush({ ok: true });

    await expect(result).resolves.toEqual({ ok: true });
  });

  it('POST sends a JSON body and no auth header when there is no token', async () => {
    const result = api.post('/auth/login', { email: 'a@b.c' });

    const req = http.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'a@b.c' });
    expect(req.request.headers.get('content-type')).toBe('application/json');
    expect(req.request.headers.has('authorization')).toBe(false);
    req.flush({});

    await result;
  });

  it('rejects when the server returns an error', async () => {
    const result = api.get('/products');

    http.expectOne('/api/products').flush({ message: 'down' }, { status: 503, statusText: 'Service Unavailable' });

    await expect(result).rejects.toMatchObject({ status: 503 });
  });
});
