import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { isCloudflareRuntime } from "@/services/runtime";
import { MERCHANT_AUTO_RENEW_STATES, type MerchantAutoRenew } from "@/types/subscription";
import type { SubscriptionFormFieldUpdater } from "@/components/subscription-form-fields-model";
import type { SubscriptionFormState } from "@/types/subscription-form";

interface SubscriptionRenewalFieldsProps {
  id: (name: string) => string;
  formData: SubscriptionFormState;
  update: SubscriptionFormFieldUpdater;
}

function merchantAutoRenewLabelKey(state: MerchantAutoRenew) {
  switch (state) {
    case "enabled":
      return "subscription.merchantAutoRenew.enabled" as const;
    case "disabled":
      return "subscription.merchantAutoRenew.disabled" as const;
    case "unknown":
      return "subscription.merchantAutoRenew.unknown" as const;
  }
}

export function SubscriptionRenewalFields({ id, formData, update }: SubscriptionRenewalFieldsProps) {
  const { t } = useI18n();
  if (formData.billingCycle === "one-time") return null;

  const merchantAutoRenewLabelId = id("merchantAutoRenew-label");

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-secondary/30 p-3">
        <div className="min-w-0">
          <Label htmlFor={id("autoRenew")} className="cursor-pointer text-sm font-medium">
            {t("subscription.autoRenew")}
          </Label>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{t("subscription.autoRenewHelp")}</p>
        </div>
        <Switch
          id={id("autoRenew")}
          checked={formData.autoRenew}
          onCheckedChange={(checked) => update("autoRenew", checked)}
          aria-label={t("subscription.autoRenew")}
        />
      </div>

      {!isCloudflareRuntime ? (
        <div className="grid gap-2 rounded-lg border border-border bg-secondary/30 p-3">
          <div className="min-w-0">
            <span id={merchantAutoRenewLabelId} className="text-sm font-medium leading-none">
              {t("subscription.merchantAutoRenew")}
            </span>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{t("subscription.merchantAutoRenewHelp")}</p>
          </div>
          <div
            className="grid grid-cols-3 rounded-md border border-border bg-secondary p-1"
            role="group"
            aria-labelledby={merchantAutoRenewLabelId}
          >
            {MERCHANT_AUTO_RENEW_STATES.map((state) => (
              <button
                key={state}
                type="button"
                className={cn(
                  "inline-flex min-h-8 min-w-0 items-center justify-center whitespace-nowrap rounded-sm px-2 text-sm font-medium transition-colors",
                  formData.merchantAutoRenew === state
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
                aria-pressed={formData.merchantAutoRenew === state}
                onClick={() => update("merchantAutoRenew", state)}
              >
                {t(merchantAutoRenewLabelKey(state))}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
