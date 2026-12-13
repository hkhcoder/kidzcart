import { TestBed } from '@angular/core/testing';

import { CartService } from './cart.service';
import { Product } from '../models/product';

const book: Product = { id: 'b1', name: 'The Lantern Fox', category: 'books', price: 250 };
const toy: Product = { id: 't1', name: 'Magnetic Tiles', category: 'toys', price: 999 };

describe('CartService', () => {
  let cart: CartService;

  beforeEach(() => {
    localStorage.clear();
    cart = TestBed.inject(CartService);
  });

  it('starts empty', () => {
    expect(cart.items).toEqual([]);
    expect(cart.subtotal).toBe(0);
  });

  it('adds a product and computes the subtotal', () => {
    cart.addProduct(book, 2);
    cart.addProduct(toy);

    expect(cart.items.map((i) => [i.productId, i.qty])).toEqual([
      ['b1', 2],
      ['t1', 1],
    ]);
    expect(cart.subtotal).toBe(2 * 250 + 999);
  });

  it('adding the same product again increases its quantity instead of duplicating it', () => {
    cart.addProduct(book);
    cart.addProduct(book, 3);

    expect(cart.items.length).toBe(1);
    expect(cart.items[0].qty).toBe(4);
  });

  it('updateQty rounds down and never goes below 1', () => {
    cart.addProduct(book);

    cart.updateQty('b1', 3.7);
    expect(cart.items[0].qty).toBe(3);

    cart.updateQty('b1', 0);
    expect(cart.items[0].qty).toBe(1);
  });

  it('removes items and clears the cart', () => {
    cart.addProduct(book);
    cart.addProduct(toy);

    cart.removeItem('b1');
    expect(cart.items.map((i) => i.productId)).toEqual(['t1']);

    cart.clear();
    expect(cart.items).toEqual([]);
  });

  it('keeps the cart in localStorage so it survives a page reload', () => {
    cart.addProduct(book, 2);

    TestBed.resetTestingModule();
    const reloaded = TestBed.inject(CartService);

    expect(reloaded.items).toEqual([expect.objectContaining({ productId: 'b1', qty: 2 })]);
  });

  it('ignores a corrupted cart in localStorage', () => {
    localStorage.setItem('km_cart', '{not json');
    TestBed.resetTestingModule();

    expect(TestBed.inject(CartService).items).toEqual([]);
  });

  it('emits the new items to subscribers', () => {
    const seen: number[] = [];
    cart.items$.subscribe((items) => seen.push(items.length));

    cart.addProduct(book);
    cart.addProduct(toy);

    expect(seen).toEqual([0, 1, 2]);
  });
});
