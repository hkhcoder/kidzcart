import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { PHOTO_CREDITS_URL, PhotoCreditService } from './photo-credit.service';

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('PhotoCreditService', () => {
  let service: PhotoCreditService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PhotoCreditService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the credits file once and looks products up by id', async () => {
    const credit = { author: 'A. Photographer', license: 'CC BY 4.0', licenseUrl: 'https://x', source: 'https://y' };
    const first = service.creditFor('ty-007');
    http.expectOne(PHOTO_CREDITS_URL).flush({ 'ty-007': credit });
    expect(await first).toEqual(credit);
    expect(await service.creditFor('nope')).toBeNull();
    http.expectNone(PHOTO_CREDITS_URL);
  });

  it('returns null when the credits file cannot be loaded', async () => {
    const result = service.creditFor('ty-007');
    await settle();
    http.expectOne(PHOTO_CREDITS_URL).flush('missing', { status: 404, statusText: 'Not Found' });
    expect(await result).toBeNull();
  });
});
