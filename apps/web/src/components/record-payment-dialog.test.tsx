import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { assertDateOnly } from "@/lib/time/date-only";
import { createSubscriptionFormState } from "@/types/subscription-form";
import type { Subscription } from "@/types/subscription";
import { RecordPaymentDialog } from "./record-payment-dialog";
import { SubscriptionRenewalFields } from "./subscription-renewal-fields";

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  currencies: [
    { id: "usd", value: "USD", labels: { "zh-CN": "美元", "en-US": "US Dollar" }, enabled: true },
    { id: "cny", value: "CNY", labels: { "zh-CN": "人民币", "en-US": "Chinese Yuan" }, enabled: true },
  ],
}));

vi.mock("@/contexts/CustomConfigContext", () => ({
  useLunarCalendar: () => false,
  useCustomConfigState: () => ({
    config: {
      categories: [],
      statuses: [],
      paymentMethods: [],
      currencies: mocks.currencies,
    },
  }),
}));

vi.mock("@/hooks/use-subscription-payments", () => ({
  useRecordSubscriptionPayment: () => ({
    isPending: false,
    mutateAsync: mocks.mutateAsync,
  }),
}));

const recurringSub: Subscription = {
  id: "sub-pay-1",
  name: "Claude Pro",
  logo: undefined,
  price: "20",
  currency: "USD",
  billingCycle: "monthly",
  customDays: undefined,
  customCycleUnit: undefined,
  category: "ai_tools",
  status: "active",
  paymentMethod: "credit_card",
  startDate: assertDateOnly("2026-01-15"),
  nextBillingDate: assertDateOnly("2026-05-15"),
  autoRenew: false,
  merchantAutoRenew: "unknown",
  autoCalculateNextBillingDate: true,
  trialEndDate: undefined,
  website: undefined,
  notes: undefined,
  tags: [],
  reminderDays: 3,
  repeatReminderEnabled: false,
  repeatReminderInterval: "1h",
  repeatReminderWindow: "72h",
  extra: {},
  pinned: false,
  publicHidden: true,
};

describe("RecordPaymentDialog", () => {
  beforeEach(() => {
    mocks.mutateAsync.mockReset();
    mocks.mutateAsync.mockResolvedValue({
      payment: {
        id: "pay-1",
        subscriptionId: recurringSub.id,
        paidAt: "2026-05-15",
        periodDate: "2026-05-15",
        amount: "20",
        currency: "USD",
        note: "May check-in",
        source: "manual",
        createdAt: "2026-05-15T08:00:00.000Z",
      },
      subscription: { ...recurringSub, nextBillingDate: assertDateOnly("2026-06-15") },
    });
  });

  it("pre-fills subscription amount/date, previews auto-advance, and submits payment payload", async () => {
    const onOpenChange = vi.fn();
    render(
      <TooltipProvider delayDuration={0}>
        <RecordPaymentDialog
          open={true}
          onOpenChange={onOpenChange}
          subscription={recurringSub}
          today={assertDateOnly("2026-05-15")}
        />
      </TooltipProvider>,
    );

    expect(screen.getByDisplayValue("20")).toBeInTheDocument();
    expect(screen.getByText(/推进至.*2026/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("备注（可选）"), { target: { value: "May check-in" } });
    fireEvent.click(screen.getByRole("button", { name: "确认记录" }));

    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        subscriptionId: "sub-pay-1",
        payload: {
          paidAt: "2026-05-15",
          periodDate: "2026-05-15",
          amount: "20",
          currency: "USD",
          note: "May check-in",
          advanceNextBillingDate: true,
        },
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("allows disabling auto-advance so nextBillingDate stays untouched when manual date is left empty", async () => {
    const onOpenChange = vi.fn();
    render(
      <TooltipProvider delayDuration={0}>
        <RecordPaymentDialog
          open={true}
          onOpenChange={onOpenChange}
          subscription={recurringSub}
          today={assertDateOnly("2026-05-15")}
        />
      </TooltipProvider>,
    );

    fireEvent.click(screen.getByRole("switch", { name: "同时按周期自动推进下次计费日" }));
    expect(screen.getByText("手工指定新下次计费日（可选）")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "确认记录" }));

    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledWith({
        subscriptionId: "sub-pay-1",
        payload: {
          paidAt: "2026-05-15",
          periodDate: "2026-05-15",
          amount: "20",
          currency: "USD",
        },
      });
    });
  });
});

describe("SubscriptionRenewalFields", () => {
  it("keeps merchant auto-renewal tri-state independent from ledger autoRenew toggle", () => {
    function Harness() {
      const [formData, setFormData] = useState(() => createSubscriptionFormState({
        autoRenew: false,
        merchantAutoRenew: "unknown",
      }));
      return (
        <SubscriptionRenewalFields
          id={(name) => `test-${name}`}
          formData={formData}
          update={(key, value) => setFormData((prev) => ({ ...prev, [key]: value }))}
        />
      );
    }

    render(<Harness />);

    const ledgerSwitch = screen.getByRole("switch", { name: "自动续订" });
    const enabledButton = screen.getByRole("button", { name: "已开启" });
    const disabledButton = screen.getByRole("button", { name: "已关闭" });
    const unknownButton = screen.getByRole("button", { name: "未知" });

    expect(ledgerSwitch).toHaveAttribute("aria-checked", "false");
    expect(unknownButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(enabledButton);
    expect(enabledButton).toHaveAttribute("aria-pressed", "true");
    expect(ledgerSwitch).toHaveAttribute("aria-checked", "false");

    fireEvent.click(disabledButton);
    expect(disabledButton).toHaveAttribute("aria-pressed", "true");
  });
});
