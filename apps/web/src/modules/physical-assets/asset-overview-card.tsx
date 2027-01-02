import { Layers, TrendingDown, Wallet } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { formatCompactCurrencyAmount, formatCurrencySymbolAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { PhysicalAssetsOverview } from "@renewlet/shared/physical-assets";
import type { PhysicalAssetInvestmentMode } from "@renewlet/shared/schemas/physical-assets";

interface AssetOverviewCardProps {
  overview: PhysicalAssetsOverview;
  targetCurrency: string;
  investmentMode: PhysicalAssetInvestmentMode;
  onInvestmentModeChange: (mode: PhysicalAssetInvestmentMode) => void;
}

const INVESTMENT_MODES: readonly PhysicalAssetInvestmentMode[] = ["current", "historical", "net"];

export function AssetOverviewCard({
  overview,
  targetCurrency,
  investmentMode,
  onInvestmentModeChange,
}: AssetOverviewCardProps) {
  const { locale, t } = useI18n();

  const displayedInvestment =
    investmentMode === "current"
      ? overview.currentInvestment
      : investmentMode === "historical"
        ? overview.historicalInvestment
        : overview.netInvestment;

  const investmentText =
    displayedInvestment < 0
      ? `-${formatCurrencySymbolAmount(Math.abs(displayedInvestment), targetCurrency, locale)}`
      : formatCurrencySymbolAmount(displayedInvestment, targetCurrency, locale);

  const dailyCostAmount = formatCompactCurrencyAmount(overview.totalDailyCost, targetCurrency, locale);
  const recoveredText = formatCurrencySymbolAmount(overview.totalSoldRecovery, targetCurrency, locale);

  return (
    <section
      aria-label={t("physicalAssets.overview.title")}
      data-testid="physical-assets-overview-card"
      className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-card sm:p-6"
    >
      <div className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative grid gap-4 md:grid-cols-3 md:items-start md:gap-6">
        {/* 当前总日均（核心视觉锚点，仅计服役中） */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <TrendingDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{t("physicalAssets.overview.dailyCost")}</span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {t("physicalAssets.overview.dailyCostHint")}
            </span>
          </div>
          <div
            data-testid="overview-total-daily-cost"
            className="text-2xl font-extrabold tracking-tight text-foreground tabular-nums sm:text-3xl"
          >
            {t("physicalAssets.overview.perDay", { amount: dailyCostAmount })}
          </div>
        </div>

        {/* 总投入（支持 3 口径切换） */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Wallet className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{t(`physicalAssets.overview.investmentMode.${investmentMode}`)}</span>
            </div>
            <div
              role="group"
              aria-label={t("physicalAssets.overview.switchInvestmentMode")}
              className="inline-flex rounded-lg border border-border bg-secondary/70 p-0.5"
            >
              {INVESTMENT_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`investment-mode-${mode}`}
                  aria-pressed={investmentMode === mode}
                  onClick={() => onInvestmentModeChange(mode)}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-xs font-medium transition-colors",
                    investmentMode === mode
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(`physicalAssets.overview.investmentMode.${mode}`)}
                </button>
              ))}
            </div>
          </div>
          <div
            data-testid="overview-total-investment"
            className="text-xl font-bold tracking-tight text-foreground tabular-nums sm:text-2xl"
          >
            {investmentText}
          </div>
          {investmentMode === "net" && overview.totalSoldRecovery > 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("physicalAssets.overview.recoveredHint", { amount: recoveredText })}
            </p>
          ) : null}
        </div>

        {/* 现持 / 总件数 */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{t("physicalAssets.overview.holdingCount")}</span>
          </div>
          <div
            data-testid="overview-holding-count"
            className="text-xl font-bold tracking-tight text-foreground tabular-nums sm:text-2xl"
          >
            {t("physicalAssets.overview.countRatio", {
              active: overview.activeCount,
              total: overview.totalCount,
            })}
          </div>
        </div>
      </div>

      {/* 三态占比进度条与计数 */}
      <div className="relative mt-5 space-y-2.5 border-t border-border/70 pt-4">
        <div
          data-testid="overview-status-bar"
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          {overview.activeCount > 0 ? (
            <div
              style={{ width: `${overview.activeRatio}%` }}
              className="h-full bg-emerald-500 transition-all duration-300"
            />
          ) : null}
          {overview.retiredCount > 0 ? (
            <div
              style={{ width: `${overview.retiredRatio}%` }}
              className="h-full bg-amber-500 transition-all duration-300"
            />
          ) : null}
          {overview.soldCount > 0 ? (
            <div
              style={{ width: `${overview.soldRatio}%` }}
              className="h-full bg-sky-500 transition-all duration-300"
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            {t("physicalAssets.status.countLabel", {
              status: t("physicalAssets.status.active"),
              count: overview.activeCount,
            })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
            {t("physicalAssets.status.countLabel", {
              status: t("physicalAssets.status.retired"),
              count: overview.retiredCount,
            })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-500" aria-hidden="true" />
            {t("physicalAssets.status.countLabel", {
              status: t("physicalAssets.status.sold"),
              count: overview.soldCount,
            })}
          </span>
        </div>
      </div>
    </section>
  );
}
