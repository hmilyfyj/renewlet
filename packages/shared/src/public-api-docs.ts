import { z, type ZodType } from "zod";
import { apiErrorResponseSchema } from "./schemas/errors";
import { subscriptionCreateBodySchema, subscriptionUpdateBodySchema } from "./schemas/subscriptions";
import {
  subscriptionPaymentCreateBodySchema,
  subscriptionPaymentsListQuerySchema,
  subscriptionPaymentsListResponseSchema,
} from "./schemas/subscription-payments";
import {
  publicApiDueQuerySchema,
  publicApiDueResponseSchema,
  publicApiMeResponseSchema,
  publicApiStatusResponseSchema,
  publicApiSubscriptionPaymentCreateResponseSchema,
  publicApiSubscriptionResponseSchema,
  publicApiSubscriptionsListResponseSchema,
  publicApiSubscriptionsQuerySchema,
} from "./schemas/public-api";

export type PublicApiParameterLocation = "path" | "query";
export type PublicApiMethod = "get" | "post" | "patch";

export interface PublicApiParameterDoc {
  name: string;
  in: PublicApiParameterLocation;
  required: boolean;
  description: string;
  schemaName: keyof typeof publicApiDocumentationSchemas;
  schemaProperty?: string;
  example?: unknown;
}

export interface PublicApiEndpointDoc {
  method: PublicApiMethod;
  path: string;
  operationId: string;
  summary: string;
  description: string;
  dockerOnly?: true;
  successStatus?: 201;
  requestBody?: { schemaName: keyof typeof publicApiDocumentationSchemas; example: unknown };
  responseSchemaName: keyof typeof publicApiDocumentationSchemas;
  parameters?: readonly PublicApiParameterDoc[];
  exampleUrl: string;
  successExample: unknown;
  errorStatuses: readonly number[];
}

export const publicApiSubscriptionIdParamSchema = z.string().trim().min(1).max(120)
  .describe("Renewlet subscription id returned by the subscriptions list endpoint.");

// schema 名称会进入 OpenAPI component `$ref`，新增或重命名时必须同步生成物和外部客户端契约。
export const publicApiDocumentationSchemas = {
  PublicApiErrorResponse: apiErrorResponseSchema,
  PublicApiSubscriptionIdParam: publicApiSubscriptionIdParamSchema,
  PublicApiSubscriptionsQuery: publicApiSubscriptionsQuerySchema,
  PublicApiDueQuery: publicApiDueQuerySchema,
  PublicApiMeResponse: publicApiMeResponseSchema,
  PublicApiSubscriptionsListResponse: publicApiSubscriptionsListResponseSchema,
  PublicApiSubscriptionResponse: publicApiSubscriptionResponseSchema,
  PublicApiSubscriptionCreateBody: z.strictObject(subscriptionCreateBodySchema.shape)
    .partial({ startDate: true, pinned: true, autoRenew: true, publicHidden: true }),
  PublicApiSubscriptionUpdateBody: z.strictObject(subscriptionUpdateBodySchema.shape),
  PublicApiSubscriptionPaymentsQuery: subscriptionPaymentsListQuerySchema,
  PublicApiSubscriptionPaymentsListResponse: subscriptionPaymentsListResponseSchema,
  PublicApiSubscriptionPaymentCreateBody: subscriptionPaymentCreateBodySchema,
  PublicApiSubscriptionPaymentCreateResponse: publicApiSubscriptionPaymentCreateResponseSchema,
  PublicApiStatusResponse: publicApiStatusResponseSchema,
  PublicApiDueResponse: publicApiDueResponseSchema,
} as const satisfies Record<string, ZodType>;

const sampleSubscription = {
  id: "sub_01HZY7YQ7EXAMPLE",
  name: "GitHub",
  price: "12",
  currency: "USD",
  balance: "50.123456",
  balanceCurrency: "EUR",
  billingCycle: "monthly",
  category: "developer_tools",
  status: "active",
  pinned: false,
  publicHidden: false,
  startDate: "2026-01-01",
  nextBillingDate: "2026-09-01",
  autoRenew: false,
  merchantAutoRenew: "unknown",
  autoCalculateNextBillingDate: true,
  tags: ["dev"],
  reminderDays: 3,
  repeatReminderEnabled: false,
  repeatReminderInterval: "1h",
  repeatReminderWindow: "72h",
  extra: {},
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
};

const samplePayment = {
  id: "pay_01HZY7YQ7EXAMPLE",
  subscriptionId: sampleSubscription.id,
  paidAt: "2026-09-01",
  periodDate: "2026-09-01",
  amount: "12",
  currency: "USD",
  note: "Paid via card",
  source: "api",
  createdAt: "2026-09-01T08:00:00.000Z",
};

const subscriptionIdParameter = {
  name: "id",
  in: "path",
  required: true,
  description: "Subscription id from the list endpoint.",
  schemaName: "PublicApiSubscriptionIdParam",
  example: sampleSubscription.id,
} as const satisfies PublicApiParameterDoc;

// 这里是 Public API 文档的路由级事实源；字段结构仍由 shared Zod schema 生成，动态用户配置只保留 string 形状。
export const publicApiEndpointDocs = [
  {
    method: "get",
    path: "/api/public/v1/me",
    operationId: "getPublicApiMe",
    summary: "Inspect the current Public API token",
    description: "Returns the scopes attached to the bearer token. It does not expose the token owner or token hash.",
    responseSchemaName: "PublicApiMeResponse",
    exampleUrl: "/api/public/v1/me",
    successExample: { ok: true, data: { scopes: ["read"] } },
    errorStatuses: [401],
  },
  {
    method: "get",
    path: "/api/public/v1/subscriptions",
    operationId: "listPublicApiSubscriptions",
    summary: "List subscriptions",
    description: "Returns an owner-scoped page of subscriptions ordered by Renewlet's Public API cursor contract.",
    responseSchemaName: "PublicApiSubscriptionsListResponse",
    parameters: [
      {
        name: "limit",
        in: "query",
        required: false,
        description: "Page size. The maximum is 100.",
        schemaName: "PublicApiSubscriptionsQuery",
        schemaProperty: "limit",
        example: 50,
      },
      {
        name: "cursor",
        in: "query",
        required: false,
        description: "Opaque cursor returned as `data.nextCursor` from the previous page.",
        schemaName: "PublicApiSubscriptionsQuery",
        schemaProperty: "cursor",
        example: "eyJjcmVhdGVkQXQiOiIyMDI2LTA4LTAxVDAwOjAwOjAwLjAwMFoiLCJpZCI6InN1YiJ9",
      },
    ],
    exampleUrl: "/api/public/v1/subscriptions?limit=50",
    successExample: {
      ok: true,
      data: {
        subscriptions: [sampleSubscription],
        nextCursor: null,
        total: 1,
      },
    },
    errorStatuses: [400, 401],
  },
  {
    method: "post",
    path: "/api/public/v1/subscriptions",
    operationId: "createPublicApiSubscription",
    summary: "Create a subscription (Docker only)",
    description: "Docker only. Requires a token created with Allow subscription writes (`subscriptions:write`). Creates a subscription for the token owner using the same validation as the web app.",
    dockerOnly: true,
    successStatus: 201,
    requestBody: {
      schemaName: "PublicApiSubscriptionCreateBody",
      example: {
        name: sampleSubscription.name,
        price: sampleSubscription.price,
        currency: sampleSubscription.currency,
        billingCycle: sampleSubscription.billingCycle,
        category: sampleSubscription.category,
        status: sampleSubscription.status,
        nextBillingDate: sampleSubscription.nextBillingDate,
        publicHidden: true,
        merchantAutoRenew: "disabled",
        autoCalculateNextBillingDate: false,
        reminderDays: sampleSubscription.reminderDays,
        repeatReminderEnabled: sampleSubscription.repeatReminderEnabled,
        repeatReminderInterval: sampleSubscription.repeatReminderInterval,
        repeatReminderWindow: sampleSubscription.repeatReminderWindow,
      },
    },
    responseSchemaName: "PublicApiSubscriptionResponse",
    exampleUrl: "/api/public/v1/subscriptions",
    successExample: {
      ok: true,
      data: {
        subscription: {
          ...sampleSubscription,
          startDate: null,
          publicHidden: true,
          merchantAutoRenew: "disabled",
          autoCalculateNextBillingDate: false,
        },
      },
    },
    errorStatuses: [400, 401, 403],
  },
  {
    method: "get",
    path: "/api/public/v1/subscriptions/{id}",
    operationId: "getPublicApiSubscription",
    summary: "Read one subscription",
    description: "Returns one owner-scoped subscription by id. Foreign or missing ids return the same not found shape.",
    responseSchemaName: "PublicApiSubscriptionResponse",
    parameters: [subscriptionIdParameter],
    exampleUrl: "/api/public/v1/subscriptions/sub_01HZY7YQ7EXAMPLE",
    successExample: { ok: true, data: { subscription: sampleSubscription } },
    errorStatuses: [401, 404],
  },
  {
    method: "patch",
    path: "/api/public/v1/subscriptions/{id}",
    operationId: "updatePublicApiSubscription",
    summary: "Edit a subscription (Docker only)",
    description: "Docker only. Requires `subscriptions:write`. Send only the fields to change, including `publicHidden` and `merchantAutoRenew` (`enabled`, `disabled`, or `unknown`). To change `status`, include `expectedUpdatedAt` from the current subscription's `updatedAt`.",
    dockerOnly: true,
    parameters: [subscriptionIdParameter],
    requestBody: {
      schemaName: "PublicApiSubscriptionUpdateBody",
      example: { notes: "Managed by automation", publicHidden: true, merchantAutoRenew: "enabled" },
    },
    responseSchemaName: "PublicApiSubscriptionResponse",
    exampleUrl: "/api/public/v1/subscriptions/sub_01HZY7YQ7EXAMPLE",
    successExample: {
      ok: true,
      data: {
        subscription: {
          ...sampleSubscription,
          notes: "Managed by automation",
          publicHidden: true,
          merchantAutoRenew: "enabled",
        },
      },
    },
    errorStatuses: [400, 401, 403, 404, 409],
  },
  {
    method: "get",
    path: "/api/public/v1/subscriptions/{id}/payments",
    operationId: "listPublicApiSubscriptionPayments",
    summary: "List payment history for a subscription (Docker only)",
    description: "Docker only. Returns owner-scoped payment / renewal check-in history for one subscription in reverse chronological order (`paidAt DESC, created DESC, id DESC`). Foreign or missing subscription ids return 404.",
    dockerOnly: true,
    responseSchemaName: "PublicApiSubscriptionPaymentsListResponse",
    parameters: [
      subscriptionIdParameter,
      {
        name: "limit",
        in: "query",
        required: false,
        description: "Page size. The default is 50 and the maximum is 100.",
        schemaName: "PublicApiSubscriptionPaymentsQuery",
        schemaProperty: "limit",
        example: 20,
      },
      {
        name: "cursor",
        in: "query",
        required: false,
        description: "Opaque cursor returned as `data.nextCursor` from the previous page.",
        schemaName: "PublicApiSubscriptionPaymentsQuery",
        schemaProperty: "cursor",
        example: "eyJwYWlkQXQiOiIyMDI2LTA5LTAxIiwiY3JlYXRlZEF0IjoiMjAyNi0wOS0wMSAwODowMDowMC4wMDBaIiwiaWQiOiJwYXkifQ==",
      },
    ],
    exampleUrl: "/api/public/v1/subscriptions/sub_01HZY7YQ7EXAMPLE/payments?limit=20",
    successExample: {
      ok: true,
      data: {
        payments: [samplePayment],
        nextCursor: null,
        total: 1,
      },
    },
    errorStatuses: [400, 401, 404],
  },
  {
    method: "post",
    path: "/api/public/v1/subscriptions/{id}/payments",
    operationId: "createPublicApiSubscriptionPayment",
    summary: "Record a payment or renewal check-in (Docker only)",
    description: "Docker only. Requires `subscriptions:write`. Records a payment/repayment check-in (`source: \"api\"`) and optionally advances `nextBillingDate` by one billing cycle (`advanceNextBillingDate: true`) or sets an explicit `nextBillingDate`.",
    dockerOnly: true,
    successStatus: 201,
    parameters: [subscriptionIdParameter],
    requestBody: {
      schemaName: "PublicApiSubscriptionPaymentCreateBody",
      example: {
        paidAt: "2026-09-01",
        periodDate: "2026-09-01",
        amount: "12",
        currency: "USD",
        note: "Paid via card",
        advanceNextBillingDate: true,
      },
    },
    responseSchemaName: "PublicApiSubscriptionPaymentCreateResponse",
    exampleUrl: "/api/public/v1/subscriptions/sub_01HZY7YQ7EXAMPLE/payments",
    successExample: {
      ok: true,
      data: {
        payment: samplePayment,
        subscription: { ...sampleSubscription, nextBillingDate: "2026-10-01" },
      },
    },
    errorStatuses: [400, 401, 403, 404],
  },
  {
    method: "get",
    path: "/api/public/v1/status",
    operationId: "getPublicApiStatus",
    summary: "Read subscription status summary",
    description: "Returns total subscription count and counts by Renewlet status for the token owner.",
    responseSchemaName: "PublicApiStatusResponse",
    exampleUrl: "/api/public/v1/status",
    successExample: {
      ok: true,
      data: {
        generatedAt: "2026-08-05T00:00:00.000Z",
        total: 1,
        byStatus: { active: 1, trial: 0, expired: 0, paused: 0, cancelled: 0 },
      },
    },
    errorStatuses: [401],
  },
  {
    method: "get",
    path: "/api/public/v1/due",
    operationId: "listPublicApiDueItems",
    summary: "List upcoming due items",
    description: "Returns upcoming renewal, trial, or one-time expiry items within the requested day window.",
    responseSchemaName: "PublicApiDueResponse",
    parameters: [
      {
        name: "days",
        in: "query",
        required: false,
        description: "Look-ahead window in days. The default is 30 and the maximum is 366.",
        schemaName: "PublicApiDueQuery",
        schemaProperty: "days",
        example: 30,
      },
    ],
    exampleUrl: "/api/public/v1/due?days=30",
    successExample: {
      ok: true,
      data: {
        days: 30,
        generatedAt: "2026-08-05T00:00:00.000Z",
        items: [{ dueDate: "2026-09-01", dueType: "renewal", subscription: sampleSubscription }],
      },
    },
    errorStatuses: [400, 401],
  },
] as const satisfies readonly PublicApiEndpointDoc[];
