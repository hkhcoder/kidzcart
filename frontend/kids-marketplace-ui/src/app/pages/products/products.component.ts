import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';

import { ProductService } from '../../services/product.service';
import { CartService } from '../../services/cart.service';
import { isOutOfStock, Product } from '../../models/product';

/** Delay after last keystroke before updating URL and fetching (ms). */
const SEARCH_DEBOUNCE_MS = 350;

export type ProductSortOption =
  | 'default'
  | 'price-asc'
  | 'price-desc'
  | 'name-asc'
  | 'name-desc';

const SORT_PARAM_VALUES: readonly ProductSortOption[] = [
  'default',
  'price-asc',
  'price-desc',
  'name-asc',
  'name-desc',
];

/** Age and price filter bands; the key is what goes into the URL (?age=3-5&price=500-999). */
export interface FilterBand {
  key: string;
  label: string;
  min?: number;
  max?: number;
}

export const AGE_BANDS: readonly FilterBand[] = [
  { key: '', label: 'All ages' },
  { key: '0-2', label: '0–2 years', min: 0, max: 2 },
  { key: '3-5', label: '3–5 years', min: 3, max: 5 },
  { key: '6-8', label: '6–8 years', min: 6, max: 8 },
  { key: '9-12', label: '9–12 years', min: 9, max: 12 },
];

export const PRICE_BANDS: readonly FilterBand[] = [
  { key: '', label: 'Any price' },
  { key: '0-499', label: 'Under ₹500', min: 0, max: 499 },
  { key: '500-999', label: '₹500 – ₹999', min: 500, max: 999 },
  { key: '1000-2499', label: '₹1,000 – ₹2,499', min: 1000, max: 2499 },
  { key: '2500-', label: '₹2,500 and above', min: 2500 },
];

function parseBand(raw: unknown, bands: readonly FilterBand[]): FilterBand {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return bands.find((b) => b.key === s) ?? bands[0];
}

function parseSortParam(raw: unknown): ProductSortOption {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return 'default';
  return SORT_PARAM_VALUES.includes(s as ProductSortOption) ? (s as ProductSortOption) : 'default';
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-products',
  templateUrl: './products.component.html',
  styleUrls: ['./products.component.scss'],
})
export class ProductsComponent implements OnInit, OnDestroy {
  category = 'books';
  tab: 'all' | 'story' | 'school' = 'all';
  q = '';
  productsList: Product[] = [];
  /** Client-side ordering; also synced to `?sort=` in the URL. */
  sortBy: ProductSortOption = 'default';
  readonly ageBands = AGE_BANDS;
  readonly priceBands = PRICE_BANDS;
  ageBand: FilterBand = AGE_BANDS[0];
  priceBand: FilterBand = PRICE_BANDS[0];
  loading = false;
  error: string | null = null;

  private readonly searchInput$ = new Subject<string>();
  private searchDebounceSub?: Subscription;
  private routeSub?: Subscription;
  /** `category|q|age|price` — refetch only when these change, not when only `sort` changes. */
  private lastProductFetchKey = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private productApi: ProductService,
    private cart: CartService
  ) {}

  ngOnInit(): void {
    this.searchDebounceSub = this.searchInput$
      .pipe(debounceTime(SEARCH_DEBOUNCE_MS), distinctUntilChanged())
      .subscribe(() => this.applySearch());

    this.routeSub = this.route.queryParams.subscribe((params) => {
      const category = (params['category'] as string) || 'books';
      const qp = params['q'];
      const q = typeof qp === 'string' ? qp : '';
      this.sortBy = parseSortParam(params['sort']);
      this.ageBand = parseBand(params['age'], AGE_BANDS);
      this.priceBand = parseBand(params['price'], PRICE_BANDS);

      this.category = category;
      this.q = q;
      this.syncTabFromQuery();

      const fetchKey = `${category}|${q}|${this.ageBand.key}|${this.priceBand.key}`;
      if (fetchKey !== this.lastProductFetchKey) {
        this.lastProductFetchKey = fetchKey;
        void this.load();
      }
    });
  }

  ngOnDestroy(): void {
    this.searchDebounceSub?.unsubscribe();
    this.routeSub?.unsubscribe();
  }

  /** Fires while typing; debounced search runs via searchInput$ subscription. */
  onSearchInput(value: string): void {
    this.searchInput$.next(value);
  }

  /** Keeps Story / School tabs in sync when `q` comes from the URL. */
  private syncTabFromQuery(): void {
    const t = this.q.trim().toLowerCase();
    if (this.category !== 'books') {
      this.tab = 'all';
      return;
    }
    if (t === 'story') this.tab = 'story';
    else if (t === 'school') this.tab = 'school';
    else this.tab = 'all';
  }

  get categoryTitle(): string {
    const m: Record<string, string> = {
      books: 'Books',
      toys: 'Toys',
      clothes: 'Clothes',
    };
    return m[this.category] ?? 'Products';
  }

  get heroSubtitle(): string {
    const m: Record<string, string> = {
      books: 'Storytime picks, school essentials, and gentle pre-loved reads for every age.',
      toys: 'Fun, safe, and ready for new adventures — add to cart in one tap.',
      clothes: 'Cozy outfits and gear for growing kids. Fresh finds updated often.',
    };
    return m[this.category] ?? m['books'];
  }

  get heroTags(): string[] {
    const m: Record<string, string[]> = {
      books: ['Pre-loved', 'Curated', 'Kid-safe'],
      toys: ['Play-tested', 'Bright & fun', 'Share the joy'],
      clothes: ['Comfy fits', 'Seasonal', 'Sustainable'],
    };
    return m[this.category] ?? m['books'];
  }

  get heroImage(): string {
    const m: Record<string, string> = {
      books: 'assets/banners/53.jpg',
      toys: 'assets/banners/54.jpg',
      clothes: 'assets/banners/60.jpg',
    };
    return m[this.category] ?? m['books'];
  }

  goCategory(cat: string): void {
    this.tab = 'all';
    this.q = '';
    void this.router.navigate(['/products'], {
      queryParams: {
        category: cat,
        q: null,
        sort: this.sortBy === 'default' ? null : this.sortBy,
        // Keep the age and price filters: they describe the child, not the category.
        age: this.ageBand.key || null,
        price: this.priceBand.key || null,
      },
    });
  }

  setTab(tab: 'all' | 'story' | 'school'): void {
    this.tab = tab;
    if (tab === 'all') this.q = '';
    if (tab === 'story') this.q = 'Story';
    if (tab === 'school') this.q = 'School';
    void this.applySearch();
  }

  /** Updates URL (?category=&q=) and lets queryParams subscription run the API call. */
  applySearch(): void {
    const q = this.q.trim();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        category: this.category,
        q: q || null,
        sort: this.sortBy === 'default' ? null : this.sortBy,
      },
      queryParamsHandling: 'merge',
    });
  }

  /** Age or price band clicked: update the URL; the queryParams subscription refetches. */
  setAgeBand(band: FilterBand): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { age: band.key || null },
      queryParamsHandling: 'merge',
    });
  }

  setPriceBand(band: FilterBand): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { price: band.key || null },
      queryParamsHandling: 'merge',
    });
  }

  get hasFilters(): boolean {
    return !!(this.ageBand.key || this.priceBand.key || this.q.trim());
  }

  clearFilters(): void {
    this.q = '';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { age: null, price: null, q: null },
      queryParamsHandling: 'merge',
    });
  }

  setSort(mode: ProductSortOption): void {
    if (this.sortBy === mode) return;
    this.sortBy = mode;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: mode === 'default' ? null : mode },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** List from the API, ordered for display. */
  get sortedProducts(): Product[] {
    const list = [...this.productsList];
    switch (this.sortBy) {
      case 'price-asc':
        return list.sort((a, b) => a.price - b.price);
      case 'price-desc':
        return list.sort((a, b) => b.price - a.price);
      case 'name-asc':
        return list.sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        );
      case 'name-desc':
        return list.sort((a, b) =>
          b.name.localeCompare(a.name, undefined, { sensitivity: 'base' })
        );
      case 'default':
      default:
        return list;
    }
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      this.productsList = await this.productApi.searchProducts(this.category, this.q.trim() || undefined, {
        ageMin: this.ageBand.min,
        ageMax: this.ageBand.max,
        minPrice: this.priceBand.min,
        maxPrice: this.priceBand.max,
      });
    } catch (e: any) {
      this.error = e?.message ?? 'Failed to load products';
    } finally {
      this.loading = false;
    }
  }

  onAddToCart(product: Product): void {
    if (isOutOfStock(product)) return;
    this.cart.addProduct(product, 1);
    this.router.navigate(['/cart']);
  }
}

