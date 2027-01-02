import { ArrowUpDown, FolderPlus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import {
  PHYSICAL_ASSET_SORT_KEYS,
  type PhysicalAsset,
  type PhysicalAssetGroup,
  type PhysicalAssetSortKey,
  type PhysicalAssetStatus,
} from "@renewlet/shared/schemas/physical-assets";

interface AssetFiltersBarProps {
  groups: readonly PhysicalAssetGroup[];
  allAssets: readonly PhysicalAsset[];
  groupScopedAssets: readonly PhysicalAsset[];
  selectedGroupId: string;
  onSelectGroup: (groupId: string) => void;
  selectedStatus: "all" | PhysicalAssetStatus;
  onSelectStatus: (status: "all" | PhysicalAssetStatus) => void;
  search: string;
  onSearchChange: (value: string) => void;
  sortBy: PhysicalAssetSortKey;
  onSortChange: (sort: PhysicalAssetSortKey) => void;
  onOpenManageGroups: () => void;
}

const STATUS_OPTIONS: ReadonlyArray<"all" | PhysicalAssetStatus> = [
  "all",
  "active",
  "retired",
  "sold",
];

export function AssetFiltersBar({
  groups,
  allAssets,
  groupScopedAssets,
  selectedGroupId,
  onSelectGroup,
  selectedStatus,
  onSelectStatus,
  search,
  onSearchChange,
  sortBy,
  onSortChange,
  onOpenManageGroups,
}: AssetFiltersBarProps) {
  const { t } = useI18n();

  const groupCountMap = new Map<string, number>();
  let ungroupedCount = 0;
  for (const asset of allAssets) {
    if (asset.groupId) {
      groupCountMap.set(asset.groupId, (groupCountMap.get(asset.groupId) ?? 0) + 1);
    } else {
      ungroupedCount += 1;
    }
  }

  const statusCounts: Record<"all" | PhysicalAssetStatus, number> = {
    all: groupScopedAssets.length,
    active: 0,
    retired: 0,
    sold: 0,
  };
  for (const asset of groupScopedAssets) {
    statusCounts[asset.status] += 1;
  }

  return (
    <div className="space-y-3">
      {/* 自定义合集/分组标签栏 */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          data-testid="group-tab-all"
          onClick={() => onSelectGroup("all")}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
            selectedGroupId === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
          )}
        >
          <span>{t("physicalAssets.group.all")}</span>
          <span className="text-xs opacity-80">{allAssets.length}</span>
        </button>

        {groups.map((group) => (
          <button
            key={group.id}
            type="button"
            data-testid={`group-tab-${group.id}`}
            onClick={() => onSelectGroup(group.id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              selectedGroupId === group.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            {group.icon ? <span aria-hidden="true">{group.icon}</span> : null}
            <span>{group.name}</span>
            <span className="text-xs opacity-80">{groupCountMap.get(group.id) ?? 0}</span>
          </button>
        ))}

        {groups.length > 0 && ungroupedCount > 0 ? (
          <button
            type="button"
            data-testid="group-tab-ungrouped"
            onClick={() => onSelectGroup("ungrouped")}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              selectedGroupId === "ungrouped"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            <span>{t("physicalAssets.group.ungrouped")}</span>
            <span className="text-xs opacity-80">{ungroupedCount}</span>
          </button>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenManageGroups}
          className="h-8 shrink-0 gap-1 rounded-full border-dashed border-border px-3 text-xs text-muted-foreground hover:text-foreground"
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("physicalAssets.group.new")}</span>
        </Button>
      </div>

      {/* 状态筛选胶囊 + 搜索与排序 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("physicalAssets.form.statusLabel")}>
          {STATUS_OPTIONS.map((status) => (
            <button
              key={status}
              type="button"
              data-testid={`status-pill-${status}`}
              aria-pressed={selectedStatus === status}
              onClick={() => onSelectStatus(status)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                selectedStatus === status
                  ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                  : "bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              {status !== "all" ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    status === "active" && "bg-emerald-500",
                    status === "retired" && "bg-amber-500",
                    status === "sold" && "bg-sky-500",
                  )}
                />
              ) : null}
              <span>{t(`physicalAssets.status.${status}`)}</span>
              <span className="opacity-70">{statusCounts[status]}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-52 sm:flex-initial">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={t("physicalAssets.filter.searchPlaceholder")}
              className="h-9 bg-card pr-7 pl-8 text-xs"
            />
            {search ? (
              <button
                type="button"
                aria-label={t("physicalAssets.empty.clearFilters")}
                onClick={() => onSearchChange("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <Select value={sortBy} onValueChange={(value) => onSortChange(value as PhysicalAssetSortKey)}>
            <SelectTrigger
              aria-label={t("physicalAssets.sort.label")}
              className="h-9 w-40 shrink-0 bg-card text-xs sm:w-44"
            >
              <ArrowUpDown className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PHYSICAL_ASSET_SORT_KEYS.map((key) => (
                <SelectItem key={key} value={key}>
                  {t(`physicalAssets.sort.${key}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
