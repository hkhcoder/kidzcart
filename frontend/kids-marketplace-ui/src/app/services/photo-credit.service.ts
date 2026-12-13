import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Credit for a freely licensed product photo (CC BY and CC BY-SA require one). */
export interface PhotoCredit {
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
}

export const PHOTO_CREDITS_URL = 'assets/products/catalog/credits.json';

/**
 * Loads the photo credits once (a static file built by scripts/product-photos)
 * and looks them up by product id. A missing file just means no credit line.
 */
@Injectable({ providedIn: 'root' })
export class PhotoCreditService {
  private credits?: Promise<Record<string, PhotoCredit>>;

  constructor(private http: HttpClient) {}

  async creditFor(productId: string): Promise<PhotoCredit | null> {
    this.credits ??= firstValueFrom(this.http.get<Record<string, PhotoCredit>>(PHOTO_CREDITS_URL)).catch(() => ({}));
    return (await this.credits)[productId] ?? null;
  }
}
