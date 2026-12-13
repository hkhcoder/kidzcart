import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { ProductsComponent } from './products.component';
import { ShopModule } from '../../features/shop/shop.module';

/**
 * Regression test for the Angular 22 upgrade bug where the page stayed on
 * "Loading products…" after the API had answered: the data arrived but the view
 * was never refreshed. Here nothing calls detectChanges() after the response;
 * the page must update on its own, as it does in the browser.
 */
describe('ProductsComponent', () => {
  let fixture: ComponentFixture<ProductsComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      // ShopModule declares the component together with the modules its template needs.
      imports: [ShopModule],
      // Same change detection setup as main.ts.
      providers: [
        provideZoneChangeDetection({ eventCoalescing: true }),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProductsComponent);
    fixture.autoDetectChanges();
  });

  afterEach(() => http.verify());

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('shows the products once the API responds, without any user interaction', async () => {
    expect(text()).toContain('Loading products');

    const req = http.expectOne((r) => r.url === '/api/products');
    expect(req.request.params.get('category')).toBe('books');
    req.flush([
      { id: 'bk-009', name: 'The Lantern Fox', category: 'books', price: 299 },
      { id: 'bk-015', name: 'The Moon Who Lost Her Glow', category: 'books', price: 289 },
    ]);
    await fixture.whenStable();

    expect(text()).not.toContain('Loading products');
    expect(text()).toContain('The Lantern Fox');
    expect(text()).toContain('The Moon Who Lost Her Glow');
  });

  it('sends the age and price filters to the API and keeps them visible when nothing matches', async () => {
    http.expectOne((r) => r.url === '/api/products').flush([]);
    await fixture.whenStable();

    const c = fixture.componentInstance;
    c.ageBand = c.ageBands.find((b) => b.key === '3-5')!;
    c.priceBand = c.priceBands.find((b) => b.key === '500-999')!;
    void c.load();

    const req = http.expectOne((r) => r.url === '/api/products');
    expect(req.request.params.get('ageMin')).toBe('3');
    expect(req.request.params.get('ageMax')).toBe('5');
    expect(req.request.params.get('minPrice')).toBe('500');
    expect(req.request.params.get('maxPrice')).toBe('999');
    req.flush([]);
    // load() was called from the test, outside Angular's zone: let its promise
    // finish, then render explicitly.
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();

    expect(text()).toContain('No matches yet');
    expect(text()).toContain('Clear filters');
    expect(text()).toContain('3–5 years');
  });

  it('leaves the loading state when the API fails', async () => {
    http.expectOne((r) => r.url === '/api/products').flush({ message: 'down' }, { status: 503, statusText: 'Down' });
    await fixture.whenStable();

    expect(text()).not.toContain('Loading products');
  });
});
