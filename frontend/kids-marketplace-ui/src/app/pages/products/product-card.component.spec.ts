import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ProductCardComponent } from './product-card.component';
import { ShopModule } from '../../features/shop/shop.module';
import { Product } from '../../models/product';

const book: Product = {
  id: 'bk-009',
  name: 'The Lantern Fox',
  category: 'books',
  price: 299,
  description: 'A small fox with a lantern',
  ageMin: 3,
  ageMax: 6,
  rating: 4.8,
  stock: 36,
};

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
    expect(el.querySelector('.product-card__title')?.textContent).toContain('The Lantern Fox');
    expect(el.querySelector('.product-card__badge')?.textContent).toContain('Books');
    expect(el.querySelector('.product-card__desc')?.textContent).toContain('A small fox with a lantern');
    expect(el.querySelector('.product-card__price')?.textContent).toContain('299');
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('The Lantern Fox');
  });

  it('shows the age range and rating', () => {
    expect(el.querySelector('.product-card__age')?.textContent).toContain('Ages 3–6');
    expect(el.querySelector('.product-card__rating')?.textContent).toContain('4.8');
    expect(el.querySelector('.product-card__stock')).toBeNull();
  });

  it('marks an out-of-stock product and does not add it to the cart', () => {
    const added: Product[] = [];
    fixture.componentInstance.addToCart.subscribe((p) => added.push(p));
    fixture.componentInstance.product = { ...book, stock: 0 };
    fixture.detectChanges();

    const button = el.querySelector<HTMLButtonElement>('.product-card__btn--primary')!;
    expect(el.querySelector('.product-card__stock')?.textContent).toContain('Out of stock');
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Sold out');
    fixture.componentInstance.onAddToCart();
    expect(added).toEqual([]);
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

    expect(navigate).toHaveBeenCalledWith(['/products', 'bk-009']);
  });
});
