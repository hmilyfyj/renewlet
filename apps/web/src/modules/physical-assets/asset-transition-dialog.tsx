import { useEffect, useMemo, useState } from "react";
import { DateOnlyPickerField } from "@/components/date-only-picker-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { NumericInput } from "@/components/ui/numeric-input";
import { useI18n } from "@/i18n/I18nProvider";
import { formatCompactCurrencyAmount, formatCurrencySymbolAmount } from "@/lib/currency";
import { canonicalizeMoneyString } from "@renewlet/shared/money";
import { computePhysicalAssetMetrics } from "@renewlet/shared/physical-assets";
import type { PhysicalAsset, PhysicalAssetUpdateBody } from "@renewlet/shared/schemas/physical-assets";

interface AssetTransitionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset: PhysicalAsset | null;
  targetStatus: "retired" | "sold";
  todayDate: string;
  isSubmitting: boolean;
  onConfirm: (assetId: string, payload: PhysicalAssetUpdateBody) => Promise<void>;
}

export default function AssetTransitionDialog({
  open,
  onOpenChange,
  asset,
  targetStatus,
  todayDate,
  isSubmitting,
  onConfirm,
}: AssetTransitionDialogProps) {
  const { locale, t } = useI18n();
  const [date, setDate] = useState<string | undefined>(todayDate);
  const [soldPrice, setSoldPrice] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || !asset) return;
    if (targetStatus === "retired") {
      setDate(asset.retiredDate ?? (todayDate >= asset.purchaseDate ? todayDate : asset.purchaseDate));
    } else {
      setDate(asset.soldDate ?? (todayDate >= asset.purchaseDate ? todayDate : asset.purchaseDate));
      setSoldPrice(asset.soldPrice ?? "");
    }
    setErrors({});
  }, [asset, open, targetStatus, todayDate]);

  const previewMetrics = useMemo(() => {
    if (!asset || !date || date < asset.purchaseDate) return null;
    if (targetStatus === "retired") {
      return computePhysicalAssetMetrics(
        { ...asset, status: "retired", retiredDate: date },
        todayDate,
      );
    }
    const canonical = canonicalizeMoneyString(soldPrice);
    if (!canonical) return null;
    return computePhysicalAssetMetrics(
      { ...asset, status: "sold", soldDate: date, soldPrice: canonical },
      todayDate,
    );
  }, [asset, date, soldPrice, targetStatus, todayDate]);

  if (!asset) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!date) {
      nextErrors["date"] = targetStatus === "retired"
        ? t("physicalAssets.form.validation.retiredDateRequired")
        : t("physicalAssets.form.validation.soldDateRequired");
    } else if (date < asset.purchaseDate) {
      nextErrors["date"] = targetStatus === "retired"
        ? t("physicalAssets.form.validation.retiredDateBeforePurchase")
        : t("physicalAssets.form.validation.soldDateBeforePurchase");
    }

    let canonicalSold: string | null = null;
    if (targetStatus === "sold") {
      canonicalSold = canonicalizeMoneyString(soldPrice);
      if (!canonicalSold) {
        nextErrors["soldPrice"] = t("physicalAssets.form.validation.soldPriceInvalid");
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !date) return;

    if (targetStatus === "retired") {
      await onConfirm(asset.id, { status: "retired", retiredDate: date });
    } else if (canonicalSold) {
      await onConfirm(asset.id, { status: "sold", soldDate: date, soldPrice: canonicalSold });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("common.close")} className="border-border bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {targetStatus === "retired"
              ? t("physicalAssets.transition.retireTitle")
              : t("physicalAssets.transition.sellTitle")}
          </DialogTitle>
          <DialogDescription>
            {targetStatus === "retired"
              ? t("physicalAssets.transition.retireDescription", { name: asset.name })
              : t("physicalAssets.transition.sellDescription", { name: asset.name })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(event) => void handleSubmit(event)} className="grid gap-4">
          <FormField
            id="transition-date"
            label={
              targetStatus === "retired"
                ? t("physicalAssets.form.retiredDateLabel")
                : t("physicalAssets.form.soldDateLabel")
            }
            error={errors["date"]}
          >
            {(field) => (
              <DateOnlyPickerField
                id={field.id}
                value={date}
                onChange={setDate}
                minDate={asset.purchaseDate}
                placeholder={t("common.selectPlaceholder")}
                invalid={field.invalid}
                describedBy={field.describedBy}
              />
            )}
          </FormField>

          {targetStatus === "sold" ? (
            <FormField
              id="transition-sold-price"
              label={t("physicalAssets.form.soldPriceLabel")}
              error={errors["soldPrice"]}
            >
              {(field) => (
                <NumericInput
                  id={field.id}
                  value={soldPrice}
                  onRawValueChange={setSoldPrice}
                  allowNegative={false}
                  placeholder="0.00"
                  aria-invalid={field.invalid}
                  aria-describedby={field.describedBy}
                />
              )}
            </FormField>
          ) : null}

          {previewMetrics ? (
            <div className="rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5 text-xs font-medium text-foreground">
              {previewMetrics.isProfit ? (
                <span className="text-emerald-700 dark:text-emerald-300">
                  {t("physicalAssets.transition.previewProfit", {
                    amount: formatCurrencySymbolAmount(previewMetrics.profitAmount, asset.currency, locale),
                  })}
                </span>
              ) : previewMetrics.isBreakEven ? (
                <span className="text-emerald-700 dark:text-emerald-300">
                  {t("physicalAssets.transition.previewBreakEven")}
                </span>
              ) : (
                <span>
                  {t("physicalAssets.transition.previewDaily", {
                    amount: formatCompactCurrencyAmount(previewMetrics.dailyCost, asset.currency, locale),
                    days: previewMetrics.usedDays,
                  })}
                </span>
              )}
            </div>
          ) : null}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t("common.saving") : t("physicalAssets.transition.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
