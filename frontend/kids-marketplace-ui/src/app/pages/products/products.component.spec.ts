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
      { id: 'b1', name: 'Cat in the Hat', category: 'books', price: 250 },
      { id: 'b2', name: 'Green Eggs and Ham', category: 'books', price: 300 },
    ]);
    await fixture.whenStable();

    expect(text()).not.toContain('Loading products');
    expect(text()).toContain('Cat in the Hat');
    expect(text()).toContain('Green Eggs and Ham');
  });

  it('leaves the loading state when the API fails', async () => {
    http.expectOne((r) => r.url === '/api/products').flush({ message: 'down' }, { status: 503, statusText: 'Down' });
    await fixture.whenStable();

    expect(text()).not.toContain('Loading products');
  });
});
