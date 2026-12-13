import { ChangeDetectionStrategy, Component, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';

import { GiftCategory, GiftIdeasResponse, GiftRequest } from '../../models/gift';
import { ageLabel, Product } from '../../models/product';
import { CartService } from '../../services/cart.service';
import { GiftHelperService } from '../../services/gift-helper.service';
import { resolveProductImage } from '../../utils/product-image';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-gift-helper',
  templateUrl: './gift-helper.component.html',
  styleUrls: ['./gift-helper.component.scss'],
})
export class GiftHelperComponent implements OnDestroy {
  readonly ages = Array.from({ length: 13 }, (_, i) => i);
  readonly budgetChips = [500, 1000, 2000, 5000];
  readonly categories: { value: GiftCategory; label: string }[] = [
    { value: 'any', label: 'Anything' },
    { value: 'books', label: 'Books' },
    { value: 'toys', label: 'Toys' },
    { value: 'clothes', label: 'Clothes' },
  ];
  readonly examples = ['space and building things', 'animals and bedtime stories', 'drawing and music', 'football'];

  form: GiftRequest = { age: 6, budget: 1000, interests: '', category: 'any' };

  loading = false;
  /** Seconds since the question was sent (the local model can take a while). */
  elapsed = 0;
  error: string | null = null;
  result: GiftIdeasResponse | null = null;

  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private gifts: GiftHelperService,
    private cart: CartService,
    private router: Router
  ) {}

  ngOnDestroy(): void {
    this.stopTimer();
  }

  get budgetValid(): boolean {
    const b = Number(this.form.budget);
    return Number.isInteger(b) && b >= 99 && b <= 10000;
  }

  setBudget(amount: number): void {
    this.form.budget = amount;
  }

  useExample(text: string): void {
    this.form.interests = text;
  }

  async ask(): Promise<void> {
    if (this.loading || !this.budgetValid) return;
    this.loading = true;
    this.error = null;
    this.result = null;
    this.startTimer();
    try {
      this.result = await this.gifts.giftIdeas({
        age: Number(this.form.age),
        budget: Number(this.form.budget),
        interests: this.form.interests.trim().slice(0, 200),
        category: this.form.category,
      });
    } catch (e: any) {
      this.error =
        e?.name === 'TimeoutError'
          ? 'The gift helper took too long to answer. Please try again in a moment.'
          : (e?.error?.message ?? 'The gift helper is not available right now. Please try again later.');
    } finally {
      this.loading = false;
      this.stopTimer();
    }
  }

  imageFor(p: Product): string {
    return resolveProductImage(p);
  }

  ageFor(p: Product): string {
    return ageLabel(p);
  }

  addToCart(p: Product): void {
    this.cart.addProduct(p, 1);
    void this.router.navigate(['/cart']);
  }

  private startTimer(): void {
    this.elapsed = 0;
    this.stopTimer();
    this.timer = setInterval(() => this.elapsed++, 1000);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
