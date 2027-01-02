import { moneyToNumber } from "./money";
import type {
  PhysicalAsset,
  PhysicalAssetImageStyle,
  PhysicalAssetSortKey,
  PhysicalAssetStatus,
} from "./schemas/physical-assets";

export type CurrencyConverter = (amount: number | string, fromCurrency: string, toCurrency: string) => number;

export interface PhysicalAssetMetrics {
  usedDays: number;
  effectiveEndDate: string;
  purchasePrice: number;
  soldPrice: number;
  netCost: number;
  dailyCost: number;
  profitAmount: number;
  recoveredFull: boolean;
  isProfit: boolean;
  isBreakEven: boolean;
}

export interface PhysicalAssetsOverview {
  totalCount: number;
  activeCount: number;
  retiredCount: number;
  soldCount: number;
  activeRatio: number;
  retiredRatio: number;
  soldRatio: number;
  currentInvestment: number;
  historicalInvestment: number;
  totalSoldRecovery: number;
  netInvestment: number;
  totalDailyCost: number;
}

export interface PhysicalAssetsFilterOptions {
  groupId: string; // "all" | "ungrouped" | <groupId>
  status: "all" | PhysicalAssetStatus;
  search?: string;
  sortBy: PhysicalAssetSortKey;
}

const MS_PER_DAY = 86_400_000;

function parseDateOnlyUtcMs(dateOnly: string): number {
  const parts = dateOnly.split("-").map((part) => Number.parseInt(part, 10));
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  return Date.UTC(year, month - 1, day);
}

/** 计算两个 YYYY-MM-DD 日期之间的日历天差值（endDate - startDate）。 */
export function diffCalendarDays(startDate: string, endDate: string): number {
  return Math.round((parseDateOnlyUtcMs(endDate) - parseDateOnlyUtcMs(startDate)) / MS_PER_DAY);
}

/**
 * 计算单件实物资产的已用天数、日均成本与回血/盈利指标。
 *
 * 硬约束口径：
 * - 购入当天即算 1 天（max(1, end - purchase + 1)）
 * - 服役中按 todayDate 动态计算；已退役按 retiredDate 冻结；已卖出按 soldDate 冻结
 * - 已卖出按 (购入价 - 卖出价) / 已用天数；若卖出价 >= 购入价则日均记 0 并标识盈利/回本金额
 */
export function computePhysicalAssetMetrics(asset: PhysicalAsset, todayDate: string): PhysicalAssetMetrics {
  const effectiveEndDate =
    asset.status === "retired"
      ? (asset.retiredDate ?? todayDate)
      : asset.status === "sold"
        ? (asset.soldDate ?? todayDate)
        : todayDate;

  const usedDays = Math.max(1, diffCalendarDays(asset.purchaseDate, effectiveEndDate) + 1);
  const purchasePrice = moneyToNumber(asset.purchasePrice);
  const soldPrice = asset.status === "sold" ? moneyToNumber(asset.soldPrice) : 0;

  if (asset.status === "sold") {
    const netCost = purchasePrice - soldPrice;
    const recoveredFull = soldPrice >= purchasePrice;
    const profitAmount = recoveredFull ? Math.max(0, soldPrice - purchasePrice) : 0;
    const isProfit = soldPrice > purchasePrice;
    const isBreakEven = recoveredFull && !isProfit;
    const dailyCost = recoveredFull ? 0 : netCost / usedDays;

    return {
      usedDays,
      effectiveEndDate,
      purchasePrice,
      soldPrice,
      netCost,
      dailyCost,
      profitAmount,
      recoveredFull,
      isProfit,
      isBreakEven,
    };
  }

  return {
    usedDays,
    effectiveEndDate,
    purchasePrice,
    soldPrice: 0,
    netCost: purchasePrice,
    dailyCost: purchasePrice / usedDays,
    profitAmount: 0,
    recoveredFull: false,
    isProfit: false,
    isBreakEven: false,
  };
}

/**
 * 汇总资产总览数据（按用户本位币折算）。
 *
 * 硬约束口径：
 * - 顶部「当前总日均」仅汇总「服役中」物品的日均之和
 * - 总投入提供 3 种口径：现持总投入（服役中）、历史总投入（全部）、净投入（历史总投入 - 已卖出回血金额）
 */
export function computePhysicalAssetsOverview(
  assets: readonly PhysicalAsset[],
  todayDate: string,
  targetCurrency: string,
  convertCurrency: CurrencyConverter,
): PhysicalAssetsOverview {
  let activeCount = 0;
  let retiredCount = 0;
  let soldCount = 0;
  let currentInvestment = 0;
  let historicalInvestment = 0;
  let totalSoldRecovery = 0;
  let totalDailyCost = 0;

  for (const asset of assets) {
    const metrics = computePhysicalAssetMetrics(asset, todayDate);
    const convertedPurchase = convertCurrency(metrics.purchasePrice, asset.currency, targetCurrency);
    historicalInvestment += convertedPurchase;

    if (asset.status === "active") {
      activeCount += 1;
      currentInvestment += convertedPurchase;
      totalDailyCost += convertCurrency(metrics.dailyCost, asset.currency, targetCurrency);
    } else if (asset.status === "retired") {
      retiredCount += 1;
    } else {
      soldCount += 1;
      totalSoldRecovery += convertCurrency(metrics.soldPrice, asset.currency, targetCurrency);
    }
  }

  const totalCount = assets.length;
  const activeRatio = totalCount > 0 ? (activeCount / totalCount) * 100 : 0;
  const retiredRatio = totalCount > 0 ? (retiredCount / totalCount) * 100 : 0;
  const soldRatio = totalCount > 0 ? (soldCount / totalCount) * 100 : 0;

  return {
    totalCount,
    activeCount,
    retiredCount,
    soldCount,
    activeRatio,
    retiredRatio,
    soldRatio,
    currentInvestment,
    historicalInvestment,
    totalSoldRecovery,
    netInvestment: historicalInvestment - totalSoldRecovery,
    totalDailyCost,
  };
}

/** 决定最终物品图渲染模式：透明图自动启用白色贴纸描边，不透明普通图自动圆角卡片兜底。 */
export function resolvePhysicalAssetVisualStyle(
  imageStyle: PhysicalAssetImageStyle,
  hasTransparency: boolean,
): "sticker" | "card" {
  if (imageStyle === "sticker") return "sticker";
  if (imageStyle === "card") return "card";
  return hasTransparency ? "sticker" : "card";
}

export function filterPhysicalAssetsByGroup(
  assets: readonly PhysicalAsset[],
  groupId: string,
): PhysicalAsset[] {
  if (groupId === "all") return [...assets];
  if (groupId === "ungrouped") return assets.filter((asset) => !asset.groupId);
  return assets.filter((asset) => asset.groupId === groupId);
}

export function filterAndSortPhysicalAssets(
  assets: readonly PhysicalAsset[],
  options: PhysicalAssetsFilterOptions,
  todayDate: string,
  targetCurrency: string,
  convertCurrency: CurrencyConverter,
): PhysicalAsset[] {
  const normalizedSearch = (options.search ?? "").trim().toLowerCase();

  const filtered = filterPhysicalAssetsByGroup(assets, options.groupId).filter((asset) => {
    if (options.status !== "all" && asset.status !== options.status) {
      return false;
    }
    if (normalizedSearch) {
      const hayName = asset.name.toLowerCase();
      const hayNotes = (asset.notes ?? "").toLowerCase();
      if (!hayName.includes(normalizedSearch) && !hayNotes.includes(normalizedSearch)) {
        return false;
      }
    }
    return true;
  });

  const metricCache = new Map<string, {
    dailyCost: number;
    purchasePrice: number;
    usedDays: number;
  }>();
  for (const asset of filtered) {
    const metrics = computePhysicalAssetMetrics(asset, todayDate);
    metricCache.set(asset.id, {
      dailyCost: convertCurrency(metrics.dailyCost, asset.currency, targetCurrency),
      purchasePrice: convertCurrency(metrics.purchasePrice, asset.currency, targetCurrency),
      usedDays: metrics.usedDays,
    });
  }

  return filtered.sort((left, right) => {
    const leftMetrics = metricCache.get(left.id)!;
    const rightMetrics = metricCache.get(right.id)!;
    let delta = 0;

    switch (options.sortBy) {
      case "dailyCostDesc":
        delta = rightMetrics.dailyCost - leftMetrics.dailyCost;
        break;
      case "dailyCostAsc":
        delta = leftMetrics.dailyCost - rightMetrics.dailyCost;
        break;
      case "purchaseDateDesc":
        delta = right.purchaseDate.localeCompare(left.purchaseDate);
        break;
      case "purchaseDateAsc":
        delta = left.purchaseDate.localeCompare(right.purchaseDate);
        break;
      case "priceDesc":
        delta = rightMetrics.purchasePrice - leftMetrics.purchasePrice;
        break;
      case "priceAsc":
        delta = leftMetrics.purchasePrice - rightMetrics.purchasePrice;
        break;
      case "usedDaysDesc":
        delta = rightMetrics.usedDays - leftMetrics.usedDays;
        break;
    }

    if (delta !== 0) return delta;
    return right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id);
  });
}
