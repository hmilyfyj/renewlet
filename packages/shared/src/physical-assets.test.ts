import { describe, expect, it } from "vitest";
import {
  computePhysicalAssetMetrics,
  computePhysicalAssetsOverview,
  diffCalendarDays,
  filterAndSortPhysicalAssets,
  resolvePhysicalAssetVisualStyle,
} from "./physical-assets";
import {
  physicalAssetCreateBodySchema,
  type PhysicalAsset,
} from "./schemas/physical-assets";

function makeAsset(overrides: Partial<PhysicalAsset> = {}): PhysicalAsset {
  return {
    id: "asset-1",
    name: "MacBook Pro 14",
    imageStyle: "auto",
    hasTransparency: true,
    purchasePrice: "10000",
    currency: "CNY",
    purchaseDate: "2026-01-01",
    status: "active",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const fxRates: Record<string, number> = {
  USD: 1,
  CNY: 7.2,
  JPY: 150,
};

function convertCurrency(amount: number | string, from: string, to: string): number {
  const num = typeof amount === "number" ? amount : Number.parseFloat(amount);
  if (from === to) return num;
  return (num / (fxRates[from] ?? 1)) * (fxRates[to] ?? 1);
}

describe("physical-assets calculations", () => {
  it("counts purchase day as 1 day and avoids division by zero", () => {
    expect(diffCalendarDays("2026-05-01", "2026-05-01")).toBe(0);

    const sameDay = computePhysicalAssetMetrics(
      makeAsset({ purchaseDate: "2026-05-01", purchasePrice: "999" }),
      "2026-05-01",
    );
    expect(sameDay.usedDays).toBe(1);
    expect(sameDay.dailyCost).toBeCloseTo(999, 6);

    const futureDate = computePhysicalAssetMetrics(
      makeAsset({ purchaseDate: "2026-05-10", purchasePrice: "500" }),
      "2026-05-01",
    );
    expect(futureDate.usedDays).toBe(1);
    expect(futureDate.dailyCost).toBeCloseTo(500, 6);
  });

  it("computes active dynamically and freezes retired at retiredDate", () => {
    const active = computePhysicalAssetMetrics(
      makeAsset({ purchaseDate: "2026-01-01", purchasePrice: "9999" }),
      "2026-04-11",
    );
    // Jan 31 + Feb 28 + Mar 31 + Apr 11 = 101 days inclusive
    expect(active.usedDays).toBe(101);
    expect(active.dailyCost).toBeCloseTo(99, 6);

    const retired = computePhysicalAssetMetrics(
      makeAsset({
        purchaseDate: "2026-01-01",
        purchasePrice: "1000",
        status: "retired",
        retiredDate: "2026-01-10",
      }),
      "2027-01-01",
    );
    expect(retired.usedDays).toBe(10);
    expect(retired.effectiveEndDate).toBe("2026-01-10");
    expect(retired.dailyCost).toBeCloseTo(100, 6);
  });

  it("computes sold net daily cost, break-even, and profit correctly", () => {
    const normalSold = computePhysicalAssetMetrics(
      makeAsset({
        purchaseDate: "2026-01-01",
        purchasePrice: "6000",
        status: "sold",
        soldDate: "2026-01-20",
        soldPrice: "4000",
      }),
      "2026-12-31",
    );
    expect(normalSold.usedDays).toBe(20);
    expect(normalSold.netCost).toBeCloseTo(2000, 6);
    expect(normalSold.dailyCost).toBeCloseTo(100, 6);
    expect(normalSold.recoveredFull).toBe(false);
    expect(normalSold.profitAmount).toBe(0);

    const profitSold = computePhysicalAssetMetrics(
      makeAsset({
        purchaseDate: "2026-01-01",
        purchasePrice: "5000",
        status: "sold",
        soldDate: "2026-02-01",
        soldPrice: "5800",
      }),
      "2026-12-31",
    );
    expect(profitSold.dailyCost).toBe(0);
    expect(profitSold.recoveredFull).toBe(true);
    expect(profitSold.isProfit).toBe(true);
    expect(profitSold.isBreakEven).toBe(false);
    expect(profitSold.profitAmount).toBeCloseTo(800, 6);

    const breakEvenSold = computePhysicalAssetMetrics(
      makeAsset({
        purchaseDate: "2026-01-01",
        purchasePrice: "3000",
        status: "sold",
        soldDate: "2026-01-15",
        soldPrice: "3000",
      }),
      "2026-12-31",
    );
    expect(breakEvenSold.dailyCost).toBe(0);
    expect(breakEvenSold.recoveredFull).toBe(true);
    expect(breakEvenSold.isProfit).toBe(false);
    expect(breakEvenSold.isBreakEven).toBe(true);
    expect(breakEvenSold.profitAmount).toBe(0);
  });

  it("sums only active items in overview totalDailyCost and supports 3 investment modes with FX", () => {
    const assets: PhysicalAsset[] = [
      makeAsset({
        id: "a1",
        purchasePrice: "1000",
        currency: "CNY",
        purchaseDate: "2026-01-01",
        status: "active",
      }),
      makeAsset({
        id: "a2",
        purchasePrice: "100",
        currency: "USD", // 720 CNY
        purchaseDate: "2026-01-01",
        status: "active",
      }),
      makeAsset({
        id: "a3",
        purchasePrice: "2000",
        currency: "CNY",
        purchaseDate: "2026-01-01",
        status: "retired",
        retiredDate: "2026-01-10",
      }),
      makeAsset({
        id: "a4",
        purchasePrice: "3000",
        currency: "CNY",
        purchaseDate: "2026-01-01",
        status: "sold",
        soldDate: "2026-01-10",
        soldPrice: "2500",
      }),
    ];

    const overview = computePhysicalAssetsOverview(assets, "2026-01-10", "CNY", convertCurrency);
    expect(overview.totalCount).toBe(4);
    expect(overview.activeCount).toBe(2);
    expect(overview.retiredCount).toBe(1);
    expect(overview.soldCount).toBe(1);
    expect(overview.activeRatio).toBeCloseTo(50, 6);
    expect(overview.retiredRatio).toBeCloseTo(25, 6);
    expect(overview.soldRatio).toBeCloseTo(25, 6);
    // current = 1000 + 720 = 1720
    expect(overview.currentInvestment).toBeCloseTo(1720, 6);
    // historical = 1720 + 2000 + 3000 = 6720
    expect(overview.historicalInvestment).toBeCloseTo(6720, 6);
    // net = 6720 - 2500 = 4220
    expect(overview.totalSoldRecovery).toBeCloseTo(2500, 6);
    expect(overview.netInvestment).toBeCloseTo(4220, 6);
    // totalDailyCost ONLY active: (1000/10) + (720/10) = 172
    expect(overview.totalDailyCost).toBeCloseTo(172, 6);
  });

  it("filters by group/status/search and sorts accurately across currencies", () => {
    const assets: PhysicalAsset[] = [
      makeAsset({ id: "g1-a", name: "iPhone 17 Pro", groupId: "g1", purchasePrice: "1000", currency: "USD", purchaseDate: "2026-01-01", status: "active" }),
      makeAsset({ id: "g1-b", name: "AirPods Pro", groupId: "g1", purchasePrice: "1800", currency: "CNY", purchaseDate: "2026-01-05", status: "retired", retiredDate: "2026-01-10" }),
      makeAsset({ id: "g2-a", name: "Model Y", groupId: "g2", purchasePrice: "250000", currency: "CNY", purchaseDate: "2025-01-01", status: "active" }),
      makeAsset({ id: "none", name: "HHKB Keyboard", purchasePrice: "2000", currency: "CNY", purchaseDate: "2026-01-08", status: "sold", soldDate: "2026-01-10", soldPrice: "1700" }),
    ];

    const g1All = filterAndSortPhysicalAssets(
      assets,
      { groupId: "g1", status: "all", sortBy: "dailyCostDesc" },
      "2026-01-10",
      "CNY",
      convertCurrency,
    );
    expect(g1All.map((a) => a.id)).toEqual(["g1-a", "g1-b"]);

    const ungrouped = filterAndSortPhysicalAssets(
      assets,
      { groupId: "ungrouped", status: "sold", sortBy: "purchaseDateDesc" },
      "2026-01-10",
      "CNY",
      convertCurrency,
    );
    expect(ungrouped.map((a) => a.id)).toEqual(["none"]);

    const byPriceAsc = filterAndSortPhysicalAssets(
      assets,
      { groupId: "all", status: "all", sortBy: "priceAsc" },
      "2026-01-10",
      "CNY",
      convertCurrency,
    );
    expect(byPriceAsc.map((a) => a.id)).toEqual(["g1-b", "none", "g1-a", "g2-a"]);

    const searchRes = filterAndSortPhysicalAssets(
      assets,
      { groupId: "all", status: "all", search: "hhkb", sortBy: "dailyCostDesc" },
      "2026-01-10",
      "CNY",
      convertCurrency,
    );
    expect(searchRes.map((a) => a.id)).toEqual(["none"]);
  });

  it("resolves visual style and validates status dates in Zod schema", () => {
    expect(resolvePhysicalAssetVisualStyle("auto", true)).toBe("sticker");
    expect(resolvePhysicalAssetVisualStyle("auto", false)).toBe("card");
    expect(resolvePhysicalAssetVisualStyle("sticker", false)).toBe("sticker");
    expect(resolvePhysicalAssetVisualStyle("card", true)).toBe("card");

    const invalidRetired = physicalAssetCreateBodySchema.safeParse({
      name: "Old Phone",
      purchasePrice: "5000",
      currency: "CNY",
      purchaseDate: "2026-02-01",
      status: "retired",
      retiredDate: "2026-01-15",
    });
    expect(invalidRetired.success).toBe(false);

    const invalidSold = physicalAssetCreateBodySchema.safeParse({
      name: "Old Camera",
      purchasePrice: "8000",
      currency: "CNY",
      purchaseDate: "2026-02-01",
      status: "sold",
      soldDate: "2026-02-10",
    });
    expect(invalidSold.success).toBe(false);
  });
});
