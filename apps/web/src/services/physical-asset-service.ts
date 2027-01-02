import { apiFetch } from "@/lib/api-client";
import { getProductCurrentUserId } from "@/services/product-session";
import { okResponseSchema } from "@renewlet/shared/schemas/common";
import {
  physicalAssetCreateBodySchema,
  physicalAssetGroupCreateBodySchema,
  physicalAssetGroupResponseSchema,
  physicalAssetGroupsListResponseSchema,
  physicalAssetGroupUpdateBodySchema,
  physicalAssetResponseSchema,
  physicalAssetsListResponseSchema,
  physicalAssetUpdateBodySchema,
  type PhysicalAsset,
  type PhysicalAssetCreateBody,
  type PhysicalAssetGroup,
  type PhysicalAssetGroupCreateBody,
  type PhysicalAssetGroupUpdateBody,
  type PhysicalAssetImageStyle,
  type PhysicalAssetUpdateBody,
} from "@renewlet/shared/schemas/physical-assets";

export const physicalAssetService = {
  async listGroups(signal?: AbortSignal): Promise<PhysicalAssetGroup[]> {
    if (!getProductCurrentUserId()) return [];
    const data = await apiFetch(
      "/api/app/physical-asset-groups",
      physicalAssetGroupsListResponseSchema,
      signal ? { signal } : undefined,
    );
    return data.groups;
  },

  async createGroup(payload: PhysicalAssetGroupCreateBody): Promise<PhysicalAssetGroup> {
    const validated = physicalAssetGroupCreateBodySchema.parse(payload);
    const data = await apiFetch(
      "/api/app/physical-asset-groups",
      physicalAssetGroupResponseSchema,
      {
        method: "POST",
        body: JSON.stringify(validated),
      },
    );
    return data.group;
  },

  async updateGroup(id: string, payload: PhysicalAssetGroupUpdateBody): Promise<PhysicalAssetGroup> {
    const validated = physicalAssetGroupUpdateBodySchema.parse(payload);
    const data = await apiFetch(
      `/api/app/physical-asset-groups/${encodeURIComponent(id)}`,
      physicalAssetGroupResponseSchema,
      {
        method: "PATCH",
        body: JSON.stringify(validated),
      },
    );
    return data.group;
  },

  async deleteGroup(id: string): Promise<void> {
    await apiFetch(
      `/api/app/physical-asset-groups/${encodeURIComponent(id)}`,
      okResponseSchema,
      { method: "DELETE" },
    );
  },

  async listAssets(signal?: AbortSignal): Promise<PhysicalAsset[]> {
    if (!getProductCurrentUserId()) return [];
    const data = await apiFetch(
      "/api/app/physical-assets",
      physicalAssetsListResponseSchema,
      signal ? { signal } : undefined,
    );
    return data.assets;
  },

  async createAsset(payload: PhysicalAssetCreateBody): Promise<PhysicalAsset> {
    const validated = physicalAssetCreateBodySchema.parse(payload);
    const data = await apiFetch(
      "/api/app/physical-assets",
      physicalAssetResponseSchema,
      {
        method: "POST",
        body: JSON.stringify(validated),
      },
    );
    return data.asset;
  },

  async updateAsset(id: string, payload: PhysicalAssetUpdateBody): Promise<PhysicalAsset> {
    const validated = physicalAssetUpdateBodySchema.parse(payload);
    const data = await apiFetch(
      `/api/app/physical-assets/${encodeURIComponent(id)}`,
      physicalAssetResponseSchema,
      {
        method: "PATCH",
        body: JSON.stringify(validated),
      },
    );
    return data.asset;
  },

  async deleteAsset(id: string): Promise<void> {
    await apiFetch(
      `/api/app/physical-assets/${encodeURIComponent(id)}`,
      okResponseSchema,
      { method: "DELETE" },
    );
  },

  async uploadImage(
    id: string,
    file: File,
    options: { hasTransparency?: boolean; imageStyle?: PhysicalAssetImageStyle } = {},
  ): Promise<PhysicalAsset> {
    const formData = new FormData();
    formData.append("file", file);
    if (options.hasTransparency !== undefined) {
      formData.append("hasTransparency", String(options.hasTransparency));
    }
    if (options.imageStyle) {
      formData.append("imageStyle", options.imageStyle);
    }
    const data = await apiFetch(
      `/api/app/physical-assets/${encodeURIComponent(id)}/image`,
      physicalAssetResponseSchema,
      {
        method: "POST",
        body: formData,
      },
    );
    return data.asset;
  },

  async deleteImage(id: string): Promise<PhysicalAsset> {
    const data = await apiFetch(
      `/api/app/physical-assets/${encodeURIComponent(id)}/image`,
      physicalAssetResponseSchema,
      { method: "DELETE" },
    );
    return data.asset;
  },
};
