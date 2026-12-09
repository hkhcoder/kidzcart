import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ProductCardComponent } from './product-card.component';
import { ShopModule } from '../../features/shop/shop.module';
import { Product } from '../../models/product';

const book: Product = { id: 'b1', name: 'Cat in the Hat', category: 'books', price: 250, description: 'A classic' };

describe('ProductCardComponent', () => {
  let fixture: ComponentFixture<ProductCardComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      // ShopModule declares the component together with the modules its template needs.
      imports: [ShopModule],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(ProductCardComponent);
    fixture.componentInstance.product = book;
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('shows the name, category, description, price and image', () => {
    expect(el.querySelector('.product-card__title')?.textContent).toContain('Cat in the Hat');
    expect(el.querySelector('.product-card__badge')?.textContent).toContain('Books');
    expect(el.querySelector('.product-card__desc')?.textContent).toContain('A classic');
    expect(el.querySelector('.product-card__price')?.textContent).toContain('250');
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('Cat in the Hat');
  });

  it('emits addToCart with the product when "Add to cart" is clicked', () => {
    const added: Product[] = [];
    fixture.componentInstance.addToCart.subscribe((p) => added.push(p));

    el.querySelector<HTMLButtonElement>('.product-card__btn--primary')!.click();

    expect(added).toEqual([book]);
  });

  it('navigates to the product page when "Details" is clicked', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    el.querySelector<HTMLButtonElement>('.product-card__btn--ghost')!.click();

    expect(navigate).toHaveBeenCalledWith(['/products', 'b1']);
  });
});
