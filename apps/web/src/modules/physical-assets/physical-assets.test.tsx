import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { computePhysicalAssetsOverview } from "@renewlet/shared/physical-assets";
import type { PhysicalAsset, PhysicalAssetGroup } from "@renewlet/shared/schemas/physical-assets";
import { AssetCard } from "./asset-card";
import { AssetFiltersBar } from "./asset-filters-bar";
import { AssetOverviewCard } from "./asset-overview-card";

vi.mock("@/i18n/I18nProvider", () => ({
  useI18n: () => ({
    locale: "zh-CN",
    t: (key: string, params?: Record<string, string | number>) => {
      const dict: Record<string, string> = {
        "physicalAssets.overview.title": "资产总览",
        "physicalAssets.overview.holdingCount": "现持 / 总件数",
        "physicalAssets.overview.countRatio": "{active} / {total} 件",
        "physicalAssets.overview.dailyCost": "当前总日均",
        "physicalAssets.overview.dailyCostHint": "仅计服役中",
        "physicalAssets.overview.perDay": "{amount}/天",
        "physicalAssets.overview.investmentMode.current": "现持总投入",
        "physicalAssets.overview.investmentMode.historical": "历史总投入",
        "physicalAssets.overview.investmentMode.net": "净投入",
        "physicalAssets.overview.recoveredHint": "已回血 {amount}",
        "physicalAssets.overview.switchInvestmentMode": "切换总投入统计口径",
        "physicalAssets.status.all": "全部",
        "physicalAssets.status.active": "服役中",
        "physicalAssets.status.retired": "已退役",
        "physicalAssets.status.sold": "已卖出",
        "physicalAssets.status.countLabel": "{status} {count}",
        "physicalAssets.group.all": "全部",
        "physicalAssets.group.ungrouped": "未分组",
        "physicalAssets.group.new": "新建分组",
        "physicalAssets.filter.searchPlaceholder": "搜索物品名称或备注...",
        "physicalAssets.sort.label": "排序",
        "physicalAssets.sort.dailyCostDesc": "日均从高到低",
        "physicalAssets.sort.dailyCostAsc": "日均从低到高",
        "physicalAssets.sort.purchaseDateDesc": "购入日期最新",
        "physicalAssets.sort.purchaseDateAsc": "购入日期最早",
        "physicalAssets.sort.priceDesc": "购入价从高到低",
        "physicalAssets.sort.priceAsc": "购入价从低到高",
        "physicalAssets.sort.usedDaysDesc": "已用天数最多",
        "physicalAssets.card.usedDays": "已用 {days} 天",
        "physicalAssets.card.soldSummary": "卖 {amount}",
        "physicalAssets.card.profitBadge": "赚 {amount}",
        "physicalAssets.card.breakEvenBadge": "已回本",
        "physicalAssets.card.moreActions": "更多操作",
        "physicalAssets.card.retireAction": "标记已退役",
        "physicalAssets.card.sellAction": "标记已卖出",
        "physicalAssets.card.reactivateAction": "恢复服役中",
        "physicalAssets.form.statusLabel": "当前状态",
        "physicalAssets.empty.clearFilters": "清空筛选",
        "common.edit": "编辑",
        "common.delete": "删除",
      };
      let text = dict[key] ?? key;
      for (const [k, v] of Object.entries(params ?? {})) {
        text = text.split(`{${k}}`).join(String(v));
      }
      return text;
    },
  }),
}));

const sampleGroups: PhysicalAssetGroup[] = [
  {
    id: "g1",
    name: "Apple 全家桶",
    icon: "🍎",
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const sampleAssets: PhysicalAsset[] = [
  {
    id: "a1",
    name: "iPhone 17 Pro",
    imageUrl: "https://example.com/iphone.png",
    imageStyle: "auto",
    hasTransparency: true,
    purchasePrice: "9999",
    currency: "CNY",
    purchaseDate: "2026-01-01",
    groupId: "g1",
    status: "active",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "a2",
    name: "Sony A7C2",
    imageUrl: "https://example.com/camera.jpg",
    imageStyle: "auto",
    hasTransparency: false,
    purchasePrice: "12000",
    currency: "CNY",
    purchaseDate: "2026-01-01",
    status: "retired",
    retiredDate: "2026-01-20",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-20T00:00:00Z",
  },
  {
    id: "a3",
    name: "Limited Watch",
    imageStyle: "auto",
    hasTransparency: false,
    purchasePrice: "5000",
    currency: "CNY",
    purchaseDate: "2026-01-01",
    status: "sold",
    soldDate: "2026-02-01",
    soldPrice: "5800",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-02-01T00:00:00Z",
  },
];

describe("Physical assets UI components", () => {
  it("renders overview stats and toggles all 3 investment modes", async () => {
    const user = userEvent.setup();
    const overview = computePhysicalAssetsOverview(
      sampleAssets,
      "2026-04-11",
      "CNY",
      (amount) => Number(amount),
    );
    const onModeChange = vi.fn();

    const { rerender } = render(
      <AssetOverviewCard
        overview={overview}
        targetCurrency="CNY"
        investmentMode="current"
        onInvestmentModeChange={onModeChange}
      />,
    );

    expect(screen.getByTestId("overview-holding-count")).toHaveTextContent("1 / 3 件");
    // Only active iPhone (9999 / 101 = 99) counts in total daily cost
    expect(screen.getByTestId("overview-total-daily-cost")).toHaveTextContent("¥99/天");
    expect(screen.getByTestId("overview-total-investment")).toHaveTextContent("¥9,999");

    await user.click(screen.getByTestId("investment-mode-historical"));
    expect(onModeChange).toHaveBeenCalledWith("historical");

    rerender(
      <AssetOverviewCard
        overview={overview}
        targetCurrency="CNY"
        investmentMode="net"
        onInvestmentModeChange={onModeChange}
      />,
    );
    // 26999 - 5800 = 21199
    expect(screen.getByTestId("overview-total-investment")).toHaveTextContent("¥21,199");
    expect(screen.getByText("已回血 ¥5,800")).toBeInTheDocument();
  });

  it("renders sticker outline for transparent images, card fallback for opaque photos, and profit badge for profitable sold items", () => {
    const noop = vi.fn();
    render(
      <>
        <AssetCard
          asset={sampleAssets[0]!}
          group={sampleGroups[0]}
          todayDate="2026-04-11"
          onEdit={noop}
          onRetire={noop}
          onSell={noop}
          onReactivate={noop}
          onDelete={noop}
        />
        <AssetCard
          asset={sampleAssets[1]!}
          todayDate="2026-04-11"
          onEdit={noop}
          onRetire={noop}
          onSell={noop}
          onReactivate={noop}
          onDelete={noop}
        />
        <AssetCard
          asset={sampleAssets[2]!}
          todayDate="2026-04-11"
          onEdit={noop}
          onRetire={noop}
          onSell={noop}
          onReactivate={noop}
          onDelete={noop}
        />
      </>,
    );

    const stickerImg = screen.getByAltText("iPhone 17 Pro");
    expect(stickerImg).toHaveAttribute("data-visual-style", "sticker");
    expect(stickerImg).toHaveClass("physical-asset-sticker-image");
    expect(screen.getByTestId("asset-daily-cost-a1")).toHaveTextContent("¥99/天");

    const cardImg = screen.getByAltText("Sony A7C2");
    expect(cardImg).toHaveAttribute("data-visual-style", "card");
    expect(screen.getByText("已用 20 天")).toBeInTheDocument();

    expect(screen.getByTestId("asset-daily-cost-a3")).toHaveTextContent("¥0/天");
    expect(screen.getByText("赚 ¥800")).toBeInTheDocument();
  });

  it("triggers group and status filter callbacks", async () => {
    const user = userEvent.setup();
    const onSelectGroup = vi.fn();
    const onSelectStatus = vi.fn();

    render(
      <AssetFiltersBar
        groups={sampleGroups}
        allAssets={sampleAssets}
        groupScopedAssets={sampleAssets}
        selectedGroupId="all"
        onSelectGroup={onSelectGroup}
        selectedStatus="all"
        onSelectStatus={onSelectStatus}
        search=""
        onSearchChange={vi.fn()}
        sortBy="dailyCostDesc"
        onSortChange={vi.fn()}
        onOpenManageGroups={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId("group-tab-g1"));
    expect(onSelectGroup).toHaveBeenCalledWith("g1");

    await user.click(screen.getByTestId("status-pill-sold"));
    expect(onSelectStatus).toHaveBeenCalledWith("sold");
  });
});
