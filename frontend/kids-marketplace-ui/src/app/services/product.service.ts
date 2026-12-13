import { Injectable } from '@angular/core';

import { ApiService } from './api.service';
import { Product } from '../models/product';

/** Body for POST /products (optional image: URL or assets/... path). */
export type ProductCreateInput = {
  name: string;
  category: string;
  price: number;
  description?: string;
  image?: string;
  id?: string;
  subcategory?: string;
  ageMin?: number;
  ageMax?: number;
  tags?: string[];
  stock?: number;
  rating?: number;
};

/** Server-side filters for GET /products (see product-donation-service routes/productQuery.js). */
export type ProductFilters = {
  q?: string;
  /** Age band, inclusive: products whose age range overlaps it. */
  ageMin?: number;
  ageMax?: number;
  minPrice?: number;
  maxPrice?: number;
  tags?: string[];
};

@Injectable({ providedIn: 'root' })
export class ProductService {
  constructor(private api: ApiService) {}

  async listBooks(): Promise<Product[]> {
    return await this.api.get<Product[]>('/products', null, { category: 'books' });
  }

  async searchProducts(category: string, q?: string, filters: ProductFilters = {}): Promise<Product[]> {
    const params: Record<string, string> = { category };
    const query = q ?? filters.q;
    if (query) params['q'] = query;
    for (const key of ['ageMin', 'ageMax', 'minPrice', 'maxPrice'] as const) {
      const v = filters[key];
      if (v != null) params[key] = String(v);
    }
    if (filters.tags?.length) params['tags'] = filters.tags.join(',');
    return await this.api.get<Product[]>('/products', null, params);
  }

  async getProduct(id: string): Promise<Product> {
    return await this.api.get<Product>(`/products/${encodeURIComponent(id)}`);
  }

  async createProduct(body: ProductCreateInput): Promise<Product> {
    return await this.api.post<Product>('/products', body);
  }
}
