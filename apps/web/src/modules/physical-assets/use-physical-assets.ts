import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { physicalAssetService } from "@/services/physical-asset-service";
import type {
  PhysicalAssetCreateBody,
  PhysicalAssetGroupCreateBody,
  PhysicalAssetGroupUpdateBody,
  PhysicalAssetImageStyle,
  PhysicalAssetUpdateBody,
} from "@renewlet/shared/schemas/physical-assets";

export const PHYSICAL_ASSETS_QUERY_KEY = ["physical-assets"] as const;
export const PHYSICAL_ASSET_GROUPS_QUERY_KEY = ["physical-asset-groups"] as const;

export function physicalAssetsQueryOptions() {
  return queryOptions({
    queryKey: PHYSICAL_ASSETS_QUERY_KEY,
    queryFn: ({ signal }) => physicalAssetService.listAssets(signal),
    staleTime: 60_000,
  });
}

export function physicalAssetGroupsQueryOptions() {
  return queryOptions({
    queryKey: PHYSICAL_ASSET_GROUPS_QUERY_KEY,
    queryFn: ({ signal }) => physicalAssetService.listGroups(signal),
    staleTime: 60_000,
  });
}

export function usePhysicalAssets() {
  return useQuery(physicalAssetsQueryOptions());
}

export function usePhysicalAssetGroups() {
  return useQuery(physicalAssetGroupsQueryOptions());
}

export function useCreatePhysicalAssetGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: PhysicalAssetGroupCreateBody) => physicalAssetService.createGroup(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSET_GROUPS_QUERY_KEY });
    },
  });
}

export function useUpdatePhysicalAssetGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: PhysicalAssetGroupUpdateBody }) =>
      physicalAssetService.updateGroup(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSET_GROUPS_QUERY_KEY });
    },
  });
}

export function useDeletePhysicalAssetGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => physicalAssetService.deleteGroup(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSET_GROUPS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSETS_QUERY_KEY });
    },
  });
}

export function useCreatePhysicalAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      payload: PhysicalAssetCreateBody;
      imageFile?: File | null;
      hasTransparency?: boolean;
      imageStyle?: PhysicalAssetImageStyle;
    }) => {
      const created = await physicalAssetService.createAsset(input.payload);
      if (input.imageFile) {
        return physicalAssetService.uploadImage(created.id, input.imageFile, {
          ...(input.hasTransparency !== undefined ? { hasTransparency: input.hasTransparency } : {}),
          ...(input.imageStyle ? { imageStyle: input.imageStyle } : {}),
        });
      }
      return created;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSETS_QUERY_KEY });
    },
  });
}

export function useUpdatePhysicalAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      payload: PhysicalAssetUpdateBody;
      imageFile?: File | null;
      removeImage?: boolean;
      hasTransparency?: boolean;
      imageStyle?: PhysicalAssetImageStyle;
    }) => {
      let updated = await physicalAssetService.updateAsset(input.id, input.payload);
      if (input.removeImage && !input.imageFile) {
        updated = await physicalAssetService.deleteImage(input.id);
      }
      if (input.imageFile) {
        updated = await physicalAssetService.uploadImage(input.id, input.imageFile, {
          ...(input.hasTransparency !== undefined ? { hasTransparency: input.hasTransparency } : {}),
          ...(input.imageStyle ? { imageStyle: input.imageStyle } : {}),
        });
      }
      return updated;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSETS_QUERY_KEY });
    },
  });
}

export function useDeletePhysicalAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => physicalAssetService.deleteAsset(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PHYSICAL_ASSETS_QUERY_KEY });
    },
  });
}
