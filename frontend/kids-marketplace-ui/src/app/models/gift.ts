import { Product } from './product';

export type GiftCategory = 'any' | 'books' | 'toys' | 'clothes';

/** Body of POST /api/assistant/gift-ideas (assistant-service). */
export interface GiftRequest {
  age: number;
  budget: number;
  interests: string;
  category: GiftCategory;
}

export interface GiftPick {
  product: Product;
  reason: string;
}

export interface GiftIdeasResponse {
  picks: GiftPick[];
  summary: string;
  /** llm = chosen by the AI model; fallback = rule-based (AI busy or down); none = nothing matched. */
  source: 'llm' | 'fallback' | 'none';
  provider: string;
  model: string;
  candidates: number;
  tookMs: number;
}
