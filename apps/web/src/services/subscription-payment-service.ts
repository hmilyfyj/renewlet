import { apiFetch } from "@/lib/api-client";
import { getProductCurrentUserId } from "@/services/product-session";
import { fromApiSubscription } from "@/services/subscription-service";
import type { Subscription } from "@/types/subscription";
import {
  subscriptionPaymentCreateBodySchema,
  subscriptionPaymentCreateResponseSchema,
  subscriptionPaymentsListResponseSchema,
  type SubscriptionPayment,
  type SubscriptionPaymentCreateBody,
  type SubscriptionPaymentsListResponse,
} from "@renewlet/shared/schemas/subscription-payments";

const DEFAULT_PAYMENTS_PAGE_SIZE = 20;

export interface RecordSubscriptionPaymentResult {
  payment: SubscriptionPayment;
  subscription: Subscription;
}

export const subscriptionPaymentService = {
  pageSize: DEFAULT_PAYMENTS_PAGE_SIZE,

  async list(
    subscriptionId: string,
    options: { limit?: number; cursor?: string | null } = {},
    signal?: AbortSignal,
  ): Promise<SubscriptionPaymentsListResponse> {
    if (!getProductCurrentUserId()) {
      return { payments: [], nextCursor: null, total: 0 };
    }
    const params = new URLSearchParams();
    const limit = options.limit ?? DEFAULT_PAYMENTS_PAGE_SIZE;
    params.set("limit", String(Math.max(1, Math.min(Math.trunc(limit), 100))));
    if (options.cursor) {
      params.set("cursor", options.cursor);
    }
    return await apiFetch(
      `/api/app/subscriptions/${encodeURIComponent(subscriptionId)}/payments?${params.toString()}`,
      subscriptionPaymentsListResponseSchema,
      signal ? { signal } : undefined,
    );
  },

  async create(
    subscriptionId: string,
    payload: SubscriptionPaymentCreateBody,
  ): Promise<RecordSubscriptionPaymentResult> {
    const validated = subscriptionPaymentCreateBodySchema.parse(payload);
    const data = await apiFetch(
      `/api/app/subscriptions/${encodeURIComponent(subscriptionId)}/payments`,
      subscriptionPaymentCreateResponseSchema,
      {
        method: "POST",
        body: JSON.stringify(validated),
      },
    );
    return {
      payment: data.payment,
      subscription: fromApiSubscription(data.subscription),
    };
  },
};
