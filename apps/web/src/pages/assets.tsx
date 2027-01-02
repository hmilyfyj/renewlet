import { lazy, Suspense, useMemo, useState } from "react";
import { FolderCog, Package, Plus } from "lucide-react";
import "@/modules/physical-assets/physical-assets.css";
import { Header } from "@/components/header";
import { SubscriptionsPageSkeleton } from "@/components/loading-skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { useExchangeRates } from "@/hooks/use-exchange-rates";
import { useSettings } from "@/hooks/use-settings";
import { useZonedToday } from "@/hooks/use-zoned-today";
import { useRouteReady } from "@/components/route-progress";
import { useI18n } from "@/i18n/I18nProvider";
import {
  computePhysicalAssetsOverview,
  filterAndSortPhysicalAssets,
  filterPhysicalAssetsByGroup,
} from "@renewlet/shared/physical-assets";
import type {
  PhysicalAsset,
  PhysicalAssetInvestmentMode,
  PhysicalAssetSortKey,
  PhysicalAssetStatus,
  PhysicalAssetUpdateBody,
} from "@renewlet/shared/schemas/physical-assets";
import { AssetCard } from "@/modules/physical-assets/asset-card";
import { AssetFiltersBar } from "@/modules/physical-assets/asset-filters-bar";
import type { AssetFormSubmitPayload } from "@/modules/physical-assets/asset-form-dialog";
import { AssetOverviewCard } from "@/modules/physical-assets/asset-overview-card";
import {
  useCreatePhysicalAsset,
  useCreatePhysicalAssetGroup,
  useDeletePhysicalAsset,
  useDeletePhysicalAssetGroup,
  usePhysicalAssetGroups,
  usePhysicalAssets,
  useUpdatePhysicalAsset,
  useUpdatePhysicalAssetGroup,
} from "@/modules/physical-assets/use-physical-assets";

const LazyAssetFormDialog = lazy(() => import("@/modules/physical-assets/asset-form-dialog"));
const LazyAssetTransitionDialog = lazy(() => import("@/modules/physical-assets/asset-transition-dialog"));
const LazyAssetGroupsDialog = lazy(() => import("@/modules/physical-assets/asset-groups-dialog"));

export default function AssetsPage() {
  const { t } = useI18n();
  const { data: settings } = useSettings();
  const targetCurrency = settings?.defaultCurrency ?? "CNY";
  const timeZone = settings?.timezone ?? "UTC";
  const { convert } = useExchangeRates(settings?.exchangeRateProvider);

  const assetsQuery = usePhysicalAssets();
  const groupsQuery = usePhysicalAssetGroups();
  useRouteReady(assetsQuery.isPending || groupsQuery.isPending);
  const createAsset = useCreatePhysicalAsset();
  const updateAsset = useUpdatePhysicalAsset();
  const deleteAsset = useDeletePhysicalAsset();
  const createGroup = useCreatePhysicalAssetGroup();
  const updateGroup = useUpdatePhysicalAssetGroup();
  const deleteGroup = useDeletePhysicalAssetGroup();

  const [investmentMode, setInvestmentMode] = useState<PhysicalAssetInvestmentMode>("current");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<"all" | PhysicalAssetStatus>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<PhysicalAssetSortKey>("dailyCostDesc");

  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<PhysicalAsset | null>(null);
  const [groupsDialogOpen, setGroupsDialogOpen] = useState(false);
  const [transitionTarget, setTransitionTarget] = useState<{
    asset: PhysicalAsset;
    targetStatus: "retired" | "sold";
  } | null>(null);
  const [deletingAsset, setDeletingAsset] = useState<PhysicalAsset | null>(null);

  const todayDate = useZonedToday(timeZone);

  const allAssets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data]);
  const groups = useMemo(() => groupsQuery.data ?? [], [groupsQuery.data]);

  const effectiveGroupId = useMemo(() => {
    if (selectedGroupId === "all" || selectedGroupId === "ungrouped") return selectedGroupId;
    return groups.some((group) => group.id === selectedGroupId) ? selectedGroupId : "all";
  }, [groups, selectedGroupId]);

  const groupMap = useMemo(
    () => new Map(groups.map((group) => [group.id, group])),
    [groups],
  );

  const groupScopedAssets = useMemo(
    () => filterPhysicalAssetsByGroup(allAssets, effectiveGroupId),
    [allAssets, effectiveGroupId],
  );

  const overview = useMemo(
    () => computePhysicalAssetsOverview(groupScopedAssets, todayDate, targetCurrency, convert),
    [convert, groupScopedAssets, targetCurrency, todayDate],
  );

  const visibleAssets = useMemo(
    () => filterAndSortPhysicalAssets(
      allAssets,
      { groupId: effectiveGroupId, status: selectedStatus, search, sortBy },
      todayDate,
      targetCurrency,
      convert,
    ),
    [allAssets, convert, effectiveGroupId, search, selectedStatus, sortBy, targetCurrency, todayDate],
  );

  if (assetsQuery.isPending || groupsQuery.isPending) {
    return <SubscriptionsPageSkeleton />;
  }

  const handleOpenCreate = () => {
    setEditingAsset(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (asset: PhysicalAsset) => {
    setEditingAsset(asset);
    setFormOpen(true);
  };

  const handleFormSubmit = async (payload: AssetFormSubmitPayload) => {
    try {
      if (payload.mode === "create" && payload.createBody) {
        await createAsset.mutateAsync({
          payload: payload.createBody,
          imageFile: payload.imageFile,
          hasTransparency: payload.hasTransparency,
          imageStyle: payload.imageStyle,
        });
        toast.success(t("physicalAssets.toast.created"));
      } else if (payload.mode === "edit" && payload.assetId && payload.updateBody) {
        await updateAsset.mutateAsync({
          id: payload.assetId,
          payload: payload.updateBody,
          imageFile: payload.imageFile,
          removeImage: payload.removeImage,
          hasTransparency: payload.hasTransparency,
          imageStyle: payload.imageStyle,
        });
        toast.success(t("physicalAssets.toast.updated"));
      }
      setFormOpen(false);
    } catch {
      toast.error(t("error.generic"));
    }
  };

  const handleTransitionConfirm = async (assetId: string, payload: PhysicalAssetUpdateBody) => {
    try {
      await updateAsset.mutateAsync({ id: assetId, payload });
      toast.success(t("physicalAssets.toast.statusUpdated"));
      setTransitionTarget(null);
    } catch {
      toast.error(t("error.generic"));
    }
  };

  const handleReactivate = async (asset: PhysicalAsset) => {
    try {
      await updateAsset.mutateAsync({ id: asset.id, payload: { status: "active" } });
      toast.success(t("physicalAssets.toast.statusUpdated"));
    } catch {
      toast.error(t("error.generic"));
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingAsset) return;
    const target = deletingAsset;
    setDeletingAsset(null);
    try {
      await deleteAsset.mutateAsync(target.id);
      toast.success(t("physicalAssets.toast.deleted"));
    } catch {
      toast.error(t("error.generic"));
    }
  };

  const hasFilters = effectiveGroupId !== "all" || selectedStatus !== "all" || search.trim().length > 0;

  return (
    <div className="app-page bg-background">
      <Header />
      <main className="app-main mx-auto max-w-7xl space-y-5">
        {/* 页头 */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              {t("physicalAssets.pageTitle")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("physicalAssets.pageSubtitle")}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setGroupsDialogOpen(true)}
              className="gap-1.5"
            >
              <FolderCog className="h-4 w-4" aria-hidden="true" />
              <span>{t("physicalAssets.manageGroups")}</span>
            </Button>
            <Button
              type="button"
              onClick={handleOpenCreate}
              data-testid="add-physical-asset-button"
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("physicalAssets.addAsset")}</span>
            </Button>
          </div>
        </div>

        {/* 资产总览卡片 */}
        <AssetOverviewCard
          overview={overview}
          targetCurrency={targetCurrency}
          investmentMode={investmentMode}
          onInvestmentModeChange={setInvestmentMode}
        />

        {/* 分组标签 + 状态筛选 + 搜索排序 */}
        <AssetFiltersBar
          groups={groups}
          allAssets={allAssets}
          groupScopedAssets={groupScopedAssets}
          selectedGroupId={effectiveGroupId}
          onSelectGroup={setSelectedGroupId}
          selectedStatus={selectedStatus}
          onSelectStatus={setSelectedStatus}
          search={search}
          onSearchChange={setSearch}
          sortBy={sortBy}
          onSortChange={setSortBy}
          onOpenManageGroups={() => setGroupsDialogOpen(true)}
        />

        {/* 物品网格或空状态 */}
        {assetsQuery.isError ? (
          <div className="rounded-2xl border border-destructive/30 bg-card p-8 text-center text-sm text-destructive">
            {t("physicalAssets.error.loadFailed")}
          </div>
        ) : visibleAssets.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <Package className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {hasFilters ? t("physicalAssets.empty.filteredTitle") : t("physicalAssets.empty.title")}
            </h3>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground sm:text-sm">
              {hasFilters ? t("physicalAssets.empty.filteredDescription") : t("physicalAssets.empty.description")}
            </p>
            <div className="mt-4">
              {hasFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSelectedGroupId("all");
                    setSelectedStatus("all");
                    setSearch("");
                  }}
                >
                  {t("physicalAssets.empty.clearFilters")}
                </Button>
              ) : (
                <Button type="button" onClick={handleOpenCreate} className="gap-1.5">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t("physicalAssets.addAsset")}</span>
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div
            data-testid="physical-assets-grid"
            className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
          >
            {visibleAssets.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                group={effectiveGroupId === "all" && asset.groupId ? groupMap.get(asset.groupId) : undefined}
                todayDate={todayDate}
                onEdit={handleOpenEdit}
                onRetire={(item) => setTransitionTarget({ asset: item, targetStatus: "retired" })}
                onSell={(item) => setTransitionTarget({ asset: item, targetStatus: "sold" })}
                onReactivate={(item) => void handleReactivate(item)}
                onDelete={(item) => setDeletingAsset(item)}
              />
            ))}
          </div>
        )}
      </main>

      {/* 懒加载重弹窗，保持主路由包体轻盈 */}
      {formOpen ? (
        <Suspense fallback={null}>
          <LazyAssetFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            asset={editingAsset}
            groups={groups}
            defaultCurrency={targetCurrency}
            todayDate={todayDate}
            isSubmitting={createAsset.isPending || updateAsset.isPending}
            onSubmit={handleFormSubmit}
          />
        </Suspense>
      ) : null}

      {transitionTarget ? (
        <Suspense fallback={null}>
          <LazyAssetTransitionDialog
            open={Boolean(transitionTarget)}
            onOpenChange={(nextOpen) => { if (!nextOpen) setTransitionTarget(null); }}
            asset={transitionTarget.asset}
            targetStatus={transitionTarget.targetStatus}
            todayDate={todayDate}
            isSubmitting={updateAsset.isPending}
            onConfirm={handleTransitionConfirm}
          />
        </Suspense>
      ) : null}

      {groupsDialogOpen ? (
        <Suspense fallback={null}>
          <LazyAssetGroupsDialog
            open={groupsDialogOpen}
            onOpenChange={setGroupsDialogOpen}
            groups={groups}
            onCreateGroup={async (payload) => { await createGroup.mutateAsync(payload); }}
            onUpdateGroup={async (id, payload) => { await updateGroup.mutateAsync({ id, payload }); }}
            onDeleteGroup={async (id) => { await deleteGroup.mutateAsync(id); }}
          />
        </Suspense>
      ) : null}

      <AlertDialog open={Boolean(deletingAsset)} onOpenChange={(nextOpen) => { if (!nextOpen) setDeletingAsset(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("physicalAssets.delete.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("physicalAssets.delete.confirmDescription", { name: deletingAsset?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDeleteConfirm()}>
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
