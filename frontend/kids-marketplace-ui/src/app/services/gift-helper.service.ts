import { Injectable } from '@angular/core';

import { ApiService } from './api.service';
import { GiftIdeasResponse, GiftRequest } from '../models/gift';

/**
 * The local AI model on the assistant VM runs on CPU and can take up to a minute.
 * Wait a little longer than the service's own LLM timeout (90 s), so the service
 * can still answer with its rule-based fallback before the browser gives up.
 */
export const GIFT_REQUEST_TIMEOUT_MS = 120_000;

@Injectable({ providedIn: 'root' })
export class GiftHelperService {
  constructor(private api: ApiService) {}

  async giftIdeas(req: GiftRequest): Promise<GiftIdeasResponse> {
    return await this.api.post<GiftIdeasResponse>('/assistant/gift-ideas', req, null, GIFT_REQUEST_TIMEOUT_MS);
  }
}
