export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  description?: string;
  image?: string;
  /** e.g. picture-books, stem-kits, outerwear */
  subcategory?: string;
  /** Suitable age range in years, inclusive. */
  ageMin?: number;
  ageMax?: number;
  tags?: string[];
  /** Units in stock; 0 = out of stock. Missing on older products (treated as in stock). */
  stock?: number;
  /** Average rating, 0–5. */
  rating?: number;
}

/** "Ages 3–6", "Ages 8+", "Ages 0–1"; empty when the product has no age range. */
export function ageLabel(p: Pick<Product, 'ageMin' | 'ageMax'>): string {
  if (p.ageMin == null || p.ageMax == null) return '';
  if (p.ageMax >= 12 && p.ageMin > 0) return `Ages ${p.ageMin}+`;
  return `Ages ${p.ageMin}–${p.ageMax}`;
}

export function isOutOfStock(p: Pick<Product, 'stock'>): boolean {
  return p.stock != null && p.stock <= 0;
}
