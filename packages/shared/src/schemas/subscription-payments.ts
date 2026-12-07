import { z } from "zod";
import { moneyStringSchema } from "../money";
import { apiSuccessResponseSchema } from "./api";
import { apiSubscriptionSchema, dateInputSchema } from "./subscriptions";

export const SUBSCRIPTION_PAYMENT_SOURCES = ["manual", "api"] as const;
export type SubscriptionPaymentSource = (typeof SUBSCRIPTION_PAYMENT_SOURCES)[number];

export const subscriptionPaymentSchema = z.object({
  id: z.string().trim().min(1),
  subscriptionId: z.string().trim().min(1),
  paidAt: dateInputSchema,
  periodDate: dateInputSchema.optional(),
  amount: moneyStringSchema,
  currency: z.string().trim().regex(/^[A-Z]{3}$/),
  note: z.string().max(1000).optional(),
  source: z.enum(SUBSCRIPTION_PAYMENT_SOURCES),
  createdAt: z.string().trim().min(1),
}).strict();

export const subscriptionPaymentsListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().trim().min(1).max(512).optional(),
}).strict();

export const subscriptionPaymentsListPayloadSchema = z.object({
  payments: z.array(subscriptionPaymentSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
}).strict();

export const subscriptionPaymentsListResponseSchema = apiSuccessResponseSchema(subscriptionPaymentsListPayloadSchema);

const subscriptionPaymentCreateBodyBaseShape = {
  paidAt: dateInputSchema,
  periodDate: dateInputSchema.nullable().optional(),
  amount: moneyStringSchema.optional(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).optional(),
  note: z.string().max(1000).nullable().optional(),
  advanceNextBillingDate: z.boolean().optional(),
  nextBillingDate: dateInputSchema.optional(),
} satisfies z.ZodRawShape;

export const subscriptionPaymentCreateBodySchema = z.object(subscriptionPaymentCreateBodyBaseShape)
  .strict()
  .refine((value) => !(value.advanceNextBillingDate === true && value.nextBillingDate !== undefined), {
    path: ["nextBillingDate"],
    message: "Cannot specify both advanceNextBillingDate and an explicit nextBillingDate",
  });

export const subscriptionPaymentCreatePayloadSchema = z.object({
  payment: subscriptionPaymentSchema,
  subscription: apiSubscriptionSchema,
}).strict();

export const subscriptionPaymentCreateResponseSchema = apiSuccessResponseSchema(subscriptionPaymentCreatePayloadSchema);

export type SubscriptionPayment = z.infer<typeof subscriptionPaymentSchema>;
export type SubscriptionPaymentsListQuery = z.infer<typeof subscriptionPaymentsListQuerySchema>;
export type SubscriptionPaymentsListResponse = z.infer<typeof subscriptionPaymentsListPayloadSchema>;
export type SubscriptionPaymentCreateBody = z.infer<typeof subscriptionPaymentCreateBodySchema>;
export type SubscriptionPaymentCreateResponse = z.infer<typeof subscriptionPaymentCreatePayloadSchema>;
