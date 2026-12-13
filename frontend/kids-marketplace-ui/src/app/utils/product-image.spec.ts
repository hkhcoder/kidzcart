import { resolveProductImage } from './product-image';

const base = { id: 'x1', name: 'Something', category: 'books' };

describe('resolveProductImage', () => {
  it('uses full URLs and asset paths from the API as they are', () => {
    expect(resolveProductImage({ ...base, image: 'https://cdn.example.com/a.png' })).toBe('https://cdn.example.com/a.png');
    expect(resolveProductImage({ ...base, image: 'assets/products/catalog/bk-001.svg' })).toBe(
      'assets/products/catalog/bk-001.svg'
    );
    expect(resolveProductImage({ ...base, image: '/assets/products/catalog/bk-001.svg' })).toBe(
      'assets/products/catalog/bk-001.svg'
    );
  });

  it('turns a bare file name into a catalogue asset path, adding .svg when needed', () => {
    expect(resolveProductImage({ ...base, image: 'ty-007' })).toBe('assets/products/catalog/ty-007.svg');
    expect(resolveProductImage({ ...base, image: 'photo.png' })).toBe('assets/products/catalog/photo.png');
  });

  it('falls back to a category banner when there is no image', () => {
    expect(resolveProductImage({ ...base, category: 'Toys' })).toBe('assets/banners/54.jpg');
    expect(resolveProductImage({ ...base, category: 'clothes' })).toBe('assets/banners/60.jpg');
    expect(resolveProductImage({ ...base })).toBe('assets/banners/53.jpg');
    expect(resolveProductImage({ ...base, category: 'gadgets' })).toBe('assets/banners/53.jpg');
  });
});
