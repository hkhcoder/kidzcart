import { Product } from '../models/product';

/**
 * Turns DB values like "bk-001.jpg" or "assets/products/catalog/bk-001.jpg" into a usable src.
 */
function normalizeStoredImage(raw: string | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('assets/')) return s;
  if (s.startsWith('/assets/')) return s.slice(1);
  // Bare filename or short token (e.g. "bk-001" meaning catalog/bk-001.jpg)
  if (!s.includes('/')) {
    const hasExt = /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(s);
    const file = hasExt ? s : `${s}.jpg`;
    return `assets/products/catalog/${file}`;
  }
  return s;
}

/** Fields needed to resolve an image (Product, CartItem, etc.). */
export type ProductImageSource = Pick<Product, 'id' | 'name' | 'category' | 'image'>;

const CATEGORY_FALLBACK: Record<string, string> = {
  books: 'assets/banners/53.jpg',
  toys: 'assets/banners/54.jpg',
  clothes: 'assets/banners/60.jpg',
};

/**
 * Resolves the image URL for a product.
 * - Uses `product.image` from the API when present (the seed stores
 *   assets/products/catalog/<id>.jpg for every catalogue product).
 * - Otherwise a category banner, e.g. for products created through POST /products without an image.
 */
export function resolveProductImage(p: ProductImageSource): string {
  const normalized = normalizeStoredImage(p.image);
  if (normalized) {
    return normalized;
  }
  const cat = (p.category || '').toLowerCase();
  return CATEGORY_FALLBACK[cat] ?? CATEGORY_FALLBACK['books'];
}
