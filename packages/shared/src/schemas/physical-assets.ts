import { z } from "zod";
import { moneyStringSchema } from "../money";
import { apiSuccessResponseSchema } from "./api";
import { dateInputSchema } from "./subscriptions";

export const PHYSICAL_ASSET_STATUSES = ["active", "retired", "sold"] as const;
export type PhysicalAssetStatus = (typeof PHYSICAL_ASSET_STATUSES)[number];

export const PHYSICAL_ASSET_IMAGE_STYLES = ["auto", "sticker", "card"] as const;
export type PhysicalAssetImageStyle = (typeof PHYSICAL_ASSET_IMAGE_STYLES)[number];

export const PHYSICAL_ASSET_INVESTMENT_MODES = ["current", "historical", "net"] as const;
export type PhysicalAssetInvestmentMode = (typeof PHYSICAL_ASSET_INVESTMENT_MODES)[number];

export const PHYSICAL_ASSET_SORT_KEYS = [
  "dailyCostDesc",
  "dailyCostAsc",
  "purchaseDateDesc",
  "purchaseDateAsc",
  "priceDesc",
  "priceAsc",
  "usedDaysDesc",
] as const;
export type PhysicalAssetSortKey = (typeof PHYSICAL_ASSET_SORT_KEYS)[number];

export const PHYSICAL_ASSET_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const PHYSICAL_ASSET_GROUP_NAME_MAX = 40;
export const PHYSICAL_ASSET_GROUP_ICON_MAX = 16;
export const PHYSICAL_ASSET_NAME_MAX = 120;
export const PHYSICAL_ASSET_NOTES_MAX = 2000;

const currencyCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);

export const physicalAssetGroupSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(PHYSICAL_ASSET_GROUP_NAME_MAX),
  icon: z.string().trim().max(PHYSICAL_ASSET_GROUP_ICON_MAX).optional(),
  sortOrder: z.number().int().min(0),
  createdAt: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
}).strict();

export const physicalAssetGroupCreateBodySchema = z.object({
  name: z.string().trim().min(1).max(PHYSICAL_ASSET_GROUP_NAME_MAX),
  icon: z.string().trim().max(PHYSICAL_ASSET_GROUP_ICON_MAX).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

export const physicalAssetGroupUpdateBodySchema = z.object({
  name: z.string().trim().min(1).max(PHYSICAL_ASSET_GROUP_NAME_MAX).optional(),
  icon: z.string().trim().max(PHYSICAL_ASSET_GROUP_ICON_MAX).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
}).strict();

export const physicalAssetGroupsListPayloadSchema = z.object({
  groups: z.array(physicalAssetGroupSchema),
}).strict();

export const physicalAssetGroupPayloadSchema = z.object({
  group: physicalAssetGroupSchema,
}).strict();

export const physicalAssetGroupsListResponseSchema = apiSuccessResponseSchema(physicalAssetGroupsListPayloadSchema);
export const physicalAssetGroupResponseSchema = apiSuccessResponseSchema(physicalAssetGroupPayloadSchema);

export const physicalAssetSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(PHYSICAL_ASSET_NAME_MAX),
  image: z.string().trim().min(1).optional(),
  imageUrl: z.string().trim().max(2048).optional(),
  imageStyle: z.enum(PHYSICAL_ASSET_IMAGE_STYLES),
  hasTransparency: z.boolean(),
  purchasePrice: moneyStringSchema,
  currency: currencyCodeSchema,
  purchaseDate: dateInputSchema,
  groupId: z.string().trim().min(1).optional(),
  status: z.enum(PHYSICAL_ASSET_STATUSES),
  retiredDate: dateInputSchema.optional(),
  soldDate: dateInputSchema.optional(),
  soldPrice: moneyStringSchema.optional(),
  notes: z.string().max(PHYSICAL_ASSET_NOTES_MAX).optional(),
  createdAt: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
}).strict();

const physicalAssetCreateBaseSchema = z.object({
  name: z.string().trim().min(1).max(PHYSICAL_ASSET_NAME_MAX),
  imageUrl: z.string().trim().max(2048).nullable().optional(),
  imageStyle: z.enum(PHYSICAL_ASSET_IMAGE_STYLES).optional(),
  hasTransparency: z.boolean().optional(),
  purchasePrice: moneyStringSchema,
  currency: currencyCodeSchema,
  purchaseDate: dateInputSchema,
  groupId: z.string().trim().min(1).nullable().optional(),
  status: z.enum(PHYSICAL_ASSET_STATUSES).optional(),
  retiredDate: dateInputSchema.nullable().optional(),
  soldDate: dateInputSchema.nullable().optional(),
  soldPrice: moneyStringSchema.nullable().optional(),
  notes: z.string().max(PHYSICAL_ASSET_NOTES_MAX).nullable().optional(),
}).strict();

export const physicalAssetCreateBodySchema = physicalAssetCreateBaseSchema.superRefine((value, ctx) => {
  const status = value.status ?? "active";
  if (status === "retired") {
    if (!value.retiredDate) {
      ctx.addIssue({ code: "custom", path: ["retiredDate"], message: "Retired date is required" });
    } else if (value.retiredDate < value.purchaseDate) {
      ctx.addIssue({ code: "custom", path: ["retiredDate"], message: "Retired date cannot be earlier than purchase date" });
    }
  }
  if (status === "sold") {
    if (!value.soldDate) {
      ctx.addIssue({ code: "custom", path: ["soldDate"], message: "Sold date is required" });
    } else if (value.soldDate < value.purchaseDate) {
      ctx.addIssue({ code: "custom", path: ["soldDate"], message: "Sold date cannot be earlier than purchase date" });
    }
    if (value.soldPrice === undefined || value.soldPrice === null) {
      ctx.addIssue({ code: "custom", path: ["soldPrice"], message: "Sold price is required" });
    }
  }
});

export const physicalAssetUpdateBodySchema = z.object({
  name: z.string().trim().min(1).max(PHYSICAL_ASSET_NAME_MAX).optional(),
  imageUrl: z.string().trim().max(2048).nullable().optional(),
  imageStyle: z.enum(PHYSICAL_ASSET_IMAGE_STYLES).optional(),
  hasTransparency: z.boolean().optional(),
  purchasePrice: moneyStringSchema.optional(),
  currency: currencyCodeSchema.optional(),
  purchaseDate: dateInputSchema.optional(),
  groupId: z.string().trim().min(1).nullable().optional(),
  status: z.enum(PHYSICAL_ASSET_STATUSES).optional(),
  retiredDate: dateInputSchema.nullable().optional(),
  soldDate: dateInputSchema.nullable().optional(),
  soldPrice: moneyStringSchema.nullable().optional(),
  notes: z.string().max(PHYSICAL_ASSET_NOTES_MAX).nullable().optional(),
}).strict();

export const physicalAssetsListPayloadSchema = z.object({
  assets: z.array(physicalAssetSchema),
}).strict();

export const physicalAssetPayloadSchema = z.object({
  asset: physicalAssetSchema,
}).strict();

export const physicalAssetsListResponseSchema = apiSuccessResponseSchema(physicalAssetsListPayloadSchema);
export const physicalAssetResponseSchema = apiSuccessResponseSchema(physicalAssetPayloadSchema);

export type PhysicalAssetGroup = z.infer<typeof physicalAssetGroupSchema>;
export type PhysicalAssetGroupCreateBody = z.infer<typeof physicalAssetGroupCreateBodySchema>;
export type PhysicalAssetGroupUpdateBody = z.infer<typeof physicalAssetGroupUpdateBodySchema>;
export type PhysicalAsset = z.infer<typeof physicalAssetSchema>;
export type PhysicalAssetCreateBody = z.infer<typeof physicalAssetCreateBodySchema>;
export type PhysicalAssetUpdateBody = z.infer<typeof physicalAssetUpdateBodySchema>;
