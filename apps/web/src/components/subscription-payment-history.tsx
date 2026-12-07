import { CheckCircle2, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubscriptionPayments } from "@/hooks/use-subscription-payments";
import { useI18n } from "@/i18n/I18nProvider";
import { isCloudflareRuntime } from "@/services/runtime";
import type { Subscription } from "@/types/subscription";

interface SubscriptionPaymentHistoryProps {
  subscription: Subscription;
  onRecordPayment: () => void;
}

export function SubscriptionPaymentHistory({
  subscription,
  onRecordPayment,
}: SubscriptionPaymentHistoryProps) {
  const { t, formatDateOnly, formatCurrency } = useI18n();
  const {
    payments,
    total,
    isPending,
    isError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useSubscriptionPayments(subscription.id, !isCloudflareRuntime);

  if (isCloudflareRuntime) return null;

  return (
    <div
      className="grid gap-2.5 border-t border-border pt-3"
      data-testid="subscription-payment-history"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-foreground">{t("subscription.payments.title")}</p>
          {total > 0 ? (
            <Badge variant="secondary" className="text-xs tabular-nums">
              {total}
            </Badge>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRecordPayment}
          className="h-7 border-border px-2.5 text-xs"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {t("subscription.payments.record")}
        </Button>
      </div>

      {isPending ? (
        <div className="grid gap-2">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      ) : isError ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">
          <span>{t("subscription.payments.loadFailed")}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            {t("subscription.addToCalendarFeedStatusRetry")}
          </Button>
        </div>
      ) : payments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
          {t("subscription.payments.empty")}
        </p>
      ) : (
        <div className="grid gap-2">
          <ul className="grid gap-2">
            {payments.map((payment) => (
              <li
                key={payment.id}
                data-testid="subscription-payment-item"
                className="grid gap-1 rounded-lg border border-border bg-secondary/40 px-3 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium tabular-nums text-foreground">
                      {formatDateOnly(payment.paidAt, "full")}
                    </span>
                    {payment.periodDate ? (
                      <Badge variant="outline" className="text-xs tabular-nums">
                        {t("subscription.payments.periodBadge", { date: formatDateOnly(payment.periodDate) })}
                      </Badge>
                    ) : null}
                    {payment.source === "api" ? (
                      <Badge variant="secondary" className="text-xs">
                        {t("subscription.payments.sourceApi")}
                      </Badge>
                    ) : null}
                  </div>
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatCurrency(payment.amount, payment.currency)}
                  </span>
                </div>
                {payment.note ? (
                  <p className="wrap-break-word text-xs leading-5 text-muted-foreground">
                    {payment.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>

          {hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
              className="w-full border-border"
            >
              {isFetchingNextPage ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null}
              {t("subscription.payments.loadMore")}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
