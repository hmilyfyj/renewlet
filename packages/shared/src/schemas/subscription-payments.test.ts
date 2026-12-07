import { describe, expect, it } from "vitest";
import { advanceBillingDateByOneCycle } from "../subscription-renewal";
import {
  subscriptionPaymentCreateBodySchema,
  subscriptionPaymentSchema,
  subscriptionPaymentsListResponseSchema,
} from "./subscription-payments";
import { subscriptionCreateBodySchema, subscriptionUpdateBodySchema } from "./subscriptions";
import {
  publicApiSubscriptionPaymentCreateResponseSchema,
  publicApiSubscriptionSchema,
} from "./public-api";

describe("subscription payment schemas and cycle advancement", () => {
  it("validates payment creation payloads and rejects conflicting advance options", () => {
    const validAuto = subscriptionPaymentCreateBodySchema.parse({
      paidAt: "2026-05-15",
      periodDate: "2026-05-15",
      amount: "12.50",
      currency: "USD",
      note: "May renewal",
      advanceNextBillingDate: true,
    });
    expect(validAuto.amount).toBe("12.5");

    const validManual = subscriptionPaymentCreateBodySchema.parse({
      paidAt: "2026-05-15",
      nextBillingDate: "2026-06-20",
    });
    expect(validManual.nextBillingDate).toBe("2026-06-20");

    expect(subscriptionPaymentCreateBodySchema.safeParse({
      paidAt: "2026-05-15",
      advanceNextBillingDate: true,
      nextBillingDate: "2026-06-15",
    }).success).toBe(false);

    expect(subscriptionPaymentCreateBodySchema.safeParse({
      paidAt: "2026-99-99",
    }).success).toBe(false);
  });

  it("validates payment DTOs, list responses, and Public API payment responses", () => {
    const payment = subscriptionPaymentSchema.parse({
      id: "pay_1",
      subscriptionId: "sub_1",
      paidAt: "2026-05-15",
      periodDate: "2026-05-15",
      amount: "12.5",
      currency: "USD",
      note: "Paid",
      source: "api",
      createdAt: "2026-05-15T10:00:00.000Z",
    });
    expect(payment.source).toBe("api");

    const list = subscriptionPaymentsListResponseSchema.parse({
      ok: true,
      data: {
        payments: [payment],
        nextCursor: null,
        total: 1,
      },
    });
    expect(list.data.total).toBe(1);

    const publicResp = publicApiSubscriptionPaymentCreateResponseSchema.parse({
      ok: true,
      data: {
        payment,
        subscription: {
          id: "sub_1",
          name: "Netflix",
          price: "12.5",
          currency: "USD",
          billingCycle: "monthly",
          category: "streaming",
          status: "active",
          pinned: false,
          publicHidden: true,
          startDate: null,
          nextBillingDate: "2026-06-15",
          autoRenew: false,
          merchantAutoRenew: "enabled",
          autoCalculateNextBillingDate: false,
          reminderDays: 3,
          repeatReminderEnabled: false,
          repeatReminderInterval: "1h",
          repeatReminderWindow: "72h",
        },
      },
    });
    expect(publicResp.data.subscription.merchantAutoRenew).toBe("enabled");
  });

  it("accepts merchantAutoRenew tri-state and rejects invalid values", () => {
    const baseCreate = {
      name: "Netflix",
      price: "15",
      currency: "USD",
      billingCycle: "monthly" as const,
      category: "streaming",
      status: "active" as const,
      startDate: null,
      nextBillingDate: "2026-06-15",
      autoCalculateNextBillingDate: false,
      reminderDays: 3,
      repeatReminderEnabled: false,
      repeatReminderInterval: "1h" as const,
      repeatReminderWindow: "72h" as const,
    };

    for (const state of ["enabled", "disabled", "unknown"] as const) {
      expect(subscriptionCreateBodySchema.parse({ ...baseCreate, merchantAutoRenew: state }).merchantAutoRenew).toBe(state);
      expect(subscriptionUpdateBodySchema.parse({ merchantAutoRenew: state }).merchantAutoRenew).toBe(state);
      expect(publicApiSubscriptionSchema.parse({
        id: "sub_1",
        ...baseCreate,
        pinned: false,
        publicHidden: false,
        autoRenew: false,
        merchantAutoRenew: state,
      }).merchantAutoRenew).toBe(state);
    }

    expect(subscriptionCreateBodySchema.safeParse({ ...baseCreate, merchantAutoRenew: "maybe" }).success).toBe(false);
    expect(subscriptionUpdateBodySchema.safeParse({ merchantAutoRenew: "maybe" }).success).toBe(false);
  });

  it("advances nextBillingDate by exactly one cycle while preserving anchor clamping", () => {
    expect(advanceBillingDateByOneCycle({
      billingCycle: "monthly",
      startDate: "2026-01-31",
      nextBillingDate: "2026-02-28",
      autoCalculateNextBillingDate: true,
    })).toBe("2026-03-31");

    expect(advanceBillingDateByOneCycle({
      billingCycle: "monthly",
      startDate: null,
      nextBillingDate: "2026-05-15",
      autoCalculateNextBillingDate: false,
    })).toBe("2026-06-15");

    expect(advanceBillingDateByOneCycle({
      billingCycle: "custom",
      startDate: null,
      nextBillingDate: "2026-05-01",
      autoCalculateNextBillingDate: false,
      customDays: 2,
      customCycleUnit: "week",
    })).toBe("2026-05-15");

    expect(() => advanceBillingDateByOneCycle({
      billingCycle: "one-time",
      startDate: "2026-01-01",
      nextBillingDate: "2026-01-01",
      autoCalculateNextBillingDate: false,
    })).toThrow("SUBSCRIPTION_RENEWAL_ONE_TIME_NOT_RENEWABLE");
  });
});
