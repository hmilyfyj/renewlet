import { useState } from "react";
import { Archive, BadgeDollarSign, MoreHorizontal, Package, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { AuthorizedImage } from "@/components/authorized-image";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/I18nProvider";
import { formatCompactCurrencyAmount, formatCurrencySymbolAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  computePhysicalAssetMetrics,
  resolvePhysicalAssetVisualStyle,
} from "@renewlet/shared/physical-assets";
import type { PhysicalAsset, PhysicalAssetGroup } from "@renewlet/shared/schemas/physical-assets";

interface AssetCardProps {
  asset: PhysicalAsset;
  group?: PhysicalAssetGroup | undefined;
  todayDate: string;
  onEdit: (asset: PhysicalAsset) => void;
  onRetire: (asset: PhysicalAsset) => void;
  onSell: (asset: PhysicalAsset) => void;
  onReactivate: (asset: PhysicalAsset) => void;
  onDelete: (asset: PhysicalAsset) => void;
}

export function AssetCard({
  asset,
  group,
  todayDate,
  onEdit,
  onRetire,
  onSell,
  onReactivate,
  onDelete,
}: AssetCardProps) {
  const { locale, t } = useI18n();
  const [imageFailed, setImageFailed] = useState(false);

  const metrics = computePhysicalAssetMetrics(asset, todayDate);
  const visualStyle = resolvePhysicalAssetVisualStyle(asset.imageStyle, asset.hasTransparency);
  const rawImageSrc = asset.image ?? asset.imageUrl;
  const showImage = Boolean(rawImageSrc && !imageFailed);

  const dailyAmountText = metrics.recoveredFull
    ? formatCurrencySymbolAmount(0, asset.currency, locale, 0)
    : formatCompactCurrencyAmount(metrics.dailyCost, asset.currency, locale);

  const purchasePriceText = formatCurrencySymbolAmount(metrics.purchasePrice, asset.currency, locale);
  const soldPriceText = asset.status === "sold"
    ? formatCurrencySymbolAmount(metrics.soldPrice, asset.currency, locale)
    : null;
  const profitText = metrics.isProfit
    ? formatCurrencySymbolAmount(metrics.profitAmount, asset.currency, locale)
    : null;

  return (
    <article
      data-testid={`physical-asset-card-${asset.id}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/35"
    >
      {/* 顶部图片舞台：透明图自动白边贴纸风，不透明照片自动圆角卡片兜底 */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onEdit(asset)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onEdit(asset);
          }
        }}
        className="physical-asset-stage relative flex h-36 cursor-pointer items-center justify-center overflow-hidden p-3 sm:h-44 sm:p-4"
      >
        {/* 状态角标 */}
        <span
          data-testid={`asset-status-badge-${asset.status}`}
          className={cn(
            "absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium backdrop-blur-md",
            asset.status === "active" && "border-emerald-500/25 bg-card/90 text-emerald-700 dark:text-emerald-300",
            asset.status === "retired" && "border-amber-500/25 bg-card/90 text-amber-700 dark:text-amber-300",
            asset.status === "sold" && "border-sky-500/25 bg-card/90 text-sky-700 dark:text-sky-300",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              asset.status === "active" && "bg-emerald-500",
              asset.status === "retired" && "bg-amber-500",
              asset.status === "sold" && "bg-sky-500",
            )}
          />
          <span>{t(`physicalAssets.status.${asset.status}`)}</span>
        </span>

        {/* 物品图本体 */}
        {showImage && rawImageSrc ? (
          visualStyle === "sticker" ? (
            <AuthorizedImage
              src={rawImageSrc}
              alt={asset.name}
              data-visual-style="sticker"
              onError={() => setImageFailed(true)}
              className="physical-asset-sticker-image max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
            />
          ) : (
            <div className="h-full w-full overflow-hidden rounded-xl bg-card/80 shadow-xs ring-1 ring-border/70">
              <AuthorizedImage
                src={rawImageSrc}
                alt={asset.name}
                data-visual-style="card"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </div>
          )
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border/70 bg-card/85 text-muted-foreground shadow-xs">
            <Package className="h-8 w-8" aria-hidden="true" />
          </div>
        )}
      </div>

      {/* 右上角操作菜单 */}
      <div className="absolute top-2 right-2 z-20">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("physicalAssets.card.moreActions")}
              className="h-7 w-7 rounded-full bg-card/85 text-muted-foreground backdrop-blur-md hover:bg-card hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onSelect={() => onEdit(asset)}>
              <Pencil className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
              {t("common.edit")}
            </DropdownMenuItem>
            {asset.status !== "retired" ? (
              <DropdownMenuItem onSelect={() => onRetire(asset)}>
                <Archive className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                {t("physicalAssets.card.retireAction")}
              </DropdownMenuItem>
            ) : null}
            {asset.status !== "sold" ? (
              <DropdownMenuItem onSelect={() => onSell(asset)}>
                <BadgeDollarSign className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                {t("physicalAssets.card.sellAction")}
              </DropdownMenuItem>
            ) : null}
            {asset.status !== "active" ? (
              <DropdownMenuItem onSelect={() => onReactivate(asset)}>
                <RotateCcw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                {t("physicalAssets.card.reactivateAction")}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => onDelete(asset)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
              {t("common.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* 卡片底部信息区 */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-3 sm:p-3.5">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-1.5">
            <h3 className="line-clamp-1 text-sm font-semibold text-foreground sm:text-base">
              {asset.name}
            </h3>
          </div>
          {group ? (
            <div className="inline-flex max-w-full items-center gap-1 rounded-md bg-secondary/75 px-1.5 py-0.5 text-xs text-muted-foreground">
              {group.icon ? <span aria-hidden="true">{group.icon}</span> : null}
              <span className="truncate">{group.name}</span>
            </div>
          ) : null}
        </div>

        <div className="space-y-1 pt-1">
          {/* 醒目单件日均成本 + 盈利/回本标识 */}
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span
              data-testid={`asset-daily-cost-${asset.id}`}
              className="text-base font-extrabold tracking-tight text-foreground tabular-nums sm:text-lg"
            >
              {t("physicalAssets.overview.perDay", { amount: dailyAmountText })}
            </span>
            {metrics.isProfit && profitText ? (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {t("physicalAssets.card.profitBadge", { amount: profitText })}
              </span>
            ) : metrics.isBreakEven ? (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {t("physicalAssets.card.breakEvenBadge")}
              </span>
            ) : null}
          </div>

          {/* 次要行：购入价、已用天数、（可选）卖出金额 */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
            <span>{purchasePriceText}</span>
            <span aria-hidden="true">·</span>
            <span>{t("physicalAssets.card.usedDays", { days: metrics.usedDays })}</span>
            {soldPriceText ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-600 dark:text-sky-400">
                  {t("physicalAssets.card.soldSummary", { amount: soldPriceText })}
                </span>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
