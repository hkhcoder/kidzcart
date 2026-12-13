import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { GiftHelperComponent } from './gift-helper.component';
import { GiftHelperModule } from '../../features/gift-helper/gift-helper.module';
import { GiftIdeasResponse } from '../../models/gift';

const answer: GiftIdeasResponse = {
  picks: [
    {
      product: { id: 'ty-014', name: 'Solar System Puzzle', category: 'toys', price: 599, ageMin: 6, ageMax: 9, rating: 4.6 },
      reason: 'Perfect for a young space fan.',
    },
  ],
  summary: 'Space-themed ideas for a curious 7-year-old.',
  source: 'llm',
  provider: 'ollama',
  model: 'qwen2.5:1.5b',
  candidates: 42,
  tookMs: 12000,
};

describe('GiftHelperComponent', () => {
  let fixture: ComponentFixture<GiftHelperComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [GiftHelperModule],
      providers: [
        provideZoneChangeDetection({ eventCoalescing: true }),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GiftHelperComponent);
    fixture.autoDetectChanges();
    el = fixture.nativeElement;
  });

  afterEach(() => http.verify());

  const text = () => el.textContent ?? '';

  /**
   * Let pending promises run, then render. whenStable() cannot be used while a
   * request is still open (it waits for it), and responses flushed by the test
   * resolve outside Angular's zone, so the view is refreshed explicitly.
   */
  async function settle(): Promise<void> {
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  }

  async function submit(): Promise<void> {
    el.querySelector<HTMLButtonElement>('.btn-ask')!.click();
    await settle();
  }

  it('sends the age, budget, interests and category to the assistant service', async () => {
    const c = fixture.componentInstance;
    c.form = { age: 7, budget: 1500, interests: '  space and robots  ', category: 'toys' };
    void c.ask();

    const req = http.expectOne('/api/assistant/gift-ideas');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ age: 7, budget: 1500, interests: 'space and robots', category: 'toys' });
    req.flush(answer);
  });

  it('shows the picks with their reasons, then the model that chose them', async () => {
    await submit();
    expect(text()).toContain('Finding gift ideas');

    http.expectOne('/api/assistant/gift-ideas').flush(answer);
    await settle();

    expect(text()).not.toContain('Finding gift ideas');
    expect(text()).toContain('Space-themed ideas');
    expect(text()).toContain('Solar System Puzzle');
    expect(text()).toContain('Perfect for a young space fan.');
    expect(text()).toContain('Ages 6–9');
    expect(text()).toContain('Suggested by qwen2.5:1.5b');
  });

  it('explains when the picks came from the rule-based fallback', async () => {
    await submit();
    http.expectOne('/api/assistant/gift-ideas').flush({ ...answer, source: 'fallback' });
    await settle();

    expect(text()).toContain('chosen by simple rules');
    expect(text()).not.toContain('Suggested by');
  });

  it('shows the service error message when the assistant is down', async () => {
    await submit();
    http
      .expectOne('/api/assistant/gift-ideas')
      .flush({ message: 'The product catalogue is not reachable right now.' }, { status: 503, statusText: 'Unavailable' });
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('catalogue is not reachable');
  });

  it('does not send a request when the budget is out of range', async () => {
    fixture.componentInstance.form.budget = 20;
    await settle();

    expect(el.querySelector<HTMLButtonElement>('.btn-ask')!.disabled).toBe(true);
    expect(text()).toContain('between ₹99 and ₹10,000');
    await fixture.componentInstance.ask();
    http.expectNone('/api/assistant/gift-ideas');
  });
});
