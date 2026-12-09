import { resolveProductImage } from './product-image';

const base = { id: 'x1', name: 'Something', category: 'books' };

describe('resolveProductImage', () => {
  it('uses full URLs and asset paths from the API as they are', () => {
    expect(resolveProductImage({ ...base, image: 'https://cdn.example.com/a.png' })).toBe('https://cdn.example.com/a.png');
    expect(resolveProductImage({ ...base, image: 'assets/products/a.jpg' })).toBe('assets/products/a.jpg');
    expect(resolveProductImage({ ...base, image: '/assets/products/a.jpg' })).toBe('assets/products/a.jpg');
  });

  it('turns a bare file name into a products asset path, adding .jpg when needed', () => {
    expect(resolveProductImage({ ...base, image: 'a' })).toBe('assets/products/a.jpg');
    expect(resolveProductImage({ ...base, image: 'b.png' })).toBe('assets/products/b.png');
  });

  it('maps lettered product ids (p-a … p-z) to their image when none is stored', () => {
    expect(resolveProductImage({ ...base, id: 'p-K' })).toBe('assets/products/k.jpg');
  });

  it('falls back to a category banner for toys and clothes', () => {
    expect(resolveProductImage({ ...base, category: 'Toys' })).toBe('assets/banners/54.jpg');
    expect(resolveProductImage({ ...base, category: 'clothes' })).toBe('assets/banners/60.jpg');
  });

  it('picks a book illustration from the title, or the default book banner', () => {
    expect(resolveProductImage({ ...base, name: 'My ABC book' })).toBe('assets/products/book-abc.svg');
    expect(resolveProductImage({ ...base, name: 'Big Adventure' })).toBe('assets/products/book-adventure.svg');
    expect(resolveProductImage({ ...base, name: 'Untitled' })).toBe('assets/banners/53.jpg');
  });
});
