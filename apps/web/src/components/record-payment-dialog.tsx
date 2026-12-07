import { useMemo, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { DateOnlyPickerField } from "@/components/date-only-picker-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField, FormFieldRow } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Switch } from "@/components/ui/switch";
import { useCustomConfigState } from "@/contexts/CustomConfigContext";
import { useManagedCurrencyOptions } from "@/hooks/use-managed-currency-options";
import { useRecordSubscriptionPayment } from "@/hooks/use-subscription-payments";
import { useI18n } from "@/i18n/I18nProvider";
import { getDisplayErrorMessage } from "@/lib/display-error";
import { isOneTimeBuyout } from "@/lib/subscription-billing";
import { parseMoneyInput } from "@/lib/subscription-form";
import { assertDateOnly, compareDateOnly, type DateOnly } from "@/lib/time/date-only";
import type { Subscription } from "@/types/subscription";
import { advanceBillingDateByOneCycle } from "@renewlet/shared/subscription-renewal";

interface RecordPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription | null;
  today: DateOnly | string;
}

interface RecordPaymentErrors {
  paidAt?: string | undefined;
  amount?: string | undefined;
  currency?: string | undefined;
  nextBillingDate?: string | undefined;
}

export function RecordPaymentDialog({
  open,
  onOpenChange,
  subscription,
  today,
}: RecordPaymentDialogProps) {
  if (!open || !subscription) return null;

  return (
    <RecordPaymentDialogInner
      key={`${subscription.id}-${subscription.updatedAt ?? subscription.nextBillingDate}`}
      open={open}
      onOpenChange={onOpenChange}
      subscription={subscription}
      today={today}
    />
  );
}

function RecordPaymentDialogInner({
  open,
  onOpenChange,
  subscription,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription;
  today: DateOnly | string;
}) {
  const { t, locale, formatDateOnly } = useI18n();
  const { config } = useCustomConfigState();
  const recordPayment = useRecordSubscriptionPayment();
  const isRecurring = subscription.billingCycle !== "one-time";
  const isBuyout = isOneTimeBuyout(subscription);
  const initialPaidAt = assertDateOnly(today);

  const [paidAt, setPaidAt] = useState<DateOnly | undefined>(initialPaidAt);
  const [periodDate, setPeriodDate] = useState<DateOnly | undefined>(
    isBuyout ? undefined : subscription.nextBillingDate,
  );
  const [amount, setAmount] = useState(subscription.price);
  const [currency, setCurrency] = useState(subscription.currency);
  const [note, setNote] = useState("");
  const [advanceNextBillingDate, setAdvanceNextBillingDate] = useState(isRecurring);
  const [manualNextBillingDate, setManualNextBillingDate] = useState<DateOnly | undefined>(undefined);
  const [errors, setErrors] = useState<RecordPaymentErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const currencyOptions = useManagedCurrencyOptions({
    currencies: config.currencies,
    includeDisabledCurrent: currency,
    locale,
  });

  const advancedPreviewDate = useMemo(() => {
    if (!isRecurring) return null;
    try {
      return advanceBillingDateByOneCycle({
        billingCycle: subscription.billingCycle,
        startDate: subscription.startDate,
        nextBillingDate: subscription.nextBillingDate,
        autoCalculateNextBillingDate: subscription.autoCalculateNextBillingDate,
        customDays: subscription.billingCycle === "custom" ? subscription.customDays : undefined,
        customCycleUnit: subscription.billingCycle === "custom" ? subscription.customCycleUnit : undefined,
      });
    } catch {
      return null;
    }
  }, [isRecurring, subscription]);

  const busy = recordPayment.isPending;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const nextErrors: RecordPaymentErrors = {};
    if (!paidAt) {
      nextErrors.paidAt = t("subscription.payments.validation.paidAtRequired");
    }
    const parsedAmount = parseMoneyInput(amount);
    if (parsedAmount === null) {
      nextErrors.amount = t("subscription.validation.amountInvalid");
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      nextErrors.currency = t("subscription.renew.validation.currencyRequired");
    }
    if (
      isRecurring
      && !advanceNextBillingDate
      && manualNextBillingDate
      && subscription.startDate
      && compareDateOnly(manualNextBillingDate, subscription.startDate) < 0
    ) {
      nextErrors.nextBillingDate = t("subscription.payments.validation.nextBillingDateBeforeStart");
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSubmitError(null);
      return;
    }

    setErrors({});
    setSubmitError(null);

    try {
      await recordPayment.mutateAsync({
        subscriptionId: subscription.id,
        payload: {
          paidAt: paidAt!,
          ...(periodDate ? { periodDate } : {}),
          amount: parsedAmount!,
          currency,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(isRecurring && advanceNextBillingDate
            ? { advanceNextBillingDate: true }
            : isRecurring && manualNextBillingDate
              ? { nextBillingDate: manualNextBillingDate }
              : {}),
        },
      });
      toast.success(t("subscription.payments.success"));
      onOpenChange(false);
    } catch (error) {
      setSubmitError(getDisplayErrorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!busy) onOpenChange(nextOpen); }}>
      <DialogContent
        layout="frame"
        closeLabel={t("common.close")}
        className="h5-dialog-frame gap-0 overflow-hidden border-border bg-card p-0 sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b border-border px-6 py-5 pr-14 text-left">
          <DialogTitle className="truncate text-lg">
            {t("subscription.payments.dialogTitle", { name: subscription.name })}
          </DialogTitle>
          <DialogDescription className="mt-1 text-left">
            {t("subscription.payments.dialogDescription")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden">
          <div className="h5-mobile-sheet-scroll grid min-w-0 content-start gap-4 px-6 py-4">
            <FormFieldRow
              alignAt="sm"
              rowClassName="sm:grid-cols-2"
              errors={[
                { id: "payment-paid-at-error", message: errors.paidAt },
                { id: "payment-period-date-error", message: undefined },
              ]}
            >
              <FormField
                id="payment-paid-at"
                label={t("subscription.payments.paidAt")}
                labelId="payment-paid-at-label"
                error={errors.paidAt}
                errorId="payment-paid-at-error"
                renderError={false}
              >
                {(field) => (
                  <DateOnlyPickerField
                    id={field.id}
                    labelId="payment-paid-at-label"
                    valueId="payment-paid-at-value"
                    value={paidAt}
                    onChange={(value) => {
                      setPaidAt(value);
                      setErrors((prev) => ({ ...prev, paidAt: undefined }));
                    }}
                    placeholder={t("subscription.placeholder.date")}
                    invalid={field.invalid}
                    describedBy={field.describedBy}
                    disabled={busy}
                  />
                )}
              </FormField>

              <FormField
                id="payment-period-date"
                label={t("subscription.payments.periodDate")}
                labelId="payment-period-date-label"
                renderError={false}
              >
                {(field) => (
                  <DateOnlyPickerField
                    id={field.id}
                    labelId="payment-period-date-label"
                    valueId="payment-period-date-value"
                    value={periodDate}
                    onChange={setPeriodDate}
                    clearable
                    clearLabel={t("subscription.payments.clearDate")}
                    placeholder={t("subscription.placeholder.date")}
                    describedBy={field.describedBy}
                    disabled={busy}
                  />
                )}
              </FormField>
            </FormFieldRow>

            <FormFieldRow
              alignAt="sm"
              rowClassName="sm:grid-cols-[minmax(0,1fr)_minmax(10rem,13rem)]"
              errors={[
                { id: "payment-amount-error", message: errors.amount },
                { id: "payment-currency-error", message: errors.currency },
              ]}
            >
              <FormField
                id="payment-amount"
                label={t("subscription.payments.amount")}
                error={errors.amount}
                errorId="payment-amount-error"
                renderError={false}
              >
                {(field) => (
                  <NumericInput
                    id={field.id}
                    name={field.id}
                    allowNegative={false}
                    allowedDecimalSeparators={[".", "。"]}
                    decimalScale={6}
                    inputMode="decimal"
                    thousandSeparator
                    placeholder="0.00"
                    value={amount}
                    onRawValueChange={(value: string) => {
                      setAmount(value);
                      setErrors((prev) => ({ ...prev, amount: undefined }));
                    }}
                    disabled={busy}
                    aria-invalid={field.invalid}
                    aria-describedby={field.describedBy}
                    className="border-border bg-secondary"
                  />
                )}
              </FormField>

              <FormField
                id="payment-currency"
                label={t("subscription.field.currency")}
                error={errors.currency}
                errorId="payment-currency-error"
                renderError={false}
              >
                {(field) => (
                  <SearchableSelect
                    id={field.id}
                    value={currency}
                    onValueChange={(value) => {
                      setCurrency(value);
                      setErrors((prev) => ({ ...prev, currency: undefined }));
                    }}
                    options={currencyOptions}
                    placeholder={t("subscription.placeholder.currency")}
                    searchPlaceholder={t("subscription.search.currency")}
                    emptyMessage={t("subscription.empty.currency")}
                    disabled={busy}
                    aria-invalid={field.invalid}
                    aria-describedby={field.describedBy}
                    className="border-border bg-secondary"
                  />
                )}
              </FormField>
            </FormFieldRow>

            <FormField id="payment-note" label={t("subscription.payments.note")}>
              {(field) => (
                <Input
                  id={field.id}
                  name={field.id}
                  maxLength={1000}
                  placeholder={t("subscription.payments.notePlaceholder")}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={busy}
                  aria-describedby={field.describedBy}
                  className="border-border bg-secondary"
                />
              )}
            </FormField>

            {isRecurring ? (
              <div className="grid gap-3 rounded-lg border border-border bg-secondary/30 p-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <Label htmlFor="payment-advance-next-billing" className="cursor-pointer text-sm font-medium">
                      {t("subscription.payments.advanceToggle")}
                    </Label>
                    {advanceNextBillingDate && advancedPreviewDate ? (
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {t("subscription.payments.advancePreview", {
                          from: formatDateOnly(subscription.nextBillingDate),
                          to: formatDateOnly(advancedPreviewDate),
                        })}
                      </p>
                    ) : null}
                  </div>
                  <Switch
                    id="payment-advance-next-billing"
                    checked={advanceNextBillingDate}
                    onCheckedChange={(checked) => {
                      setAdvanceNextBillingDate(checked);
                      if (checked) {
                        setManualNextBillingDate(undefined);
                        setErrors((prev) => ({ ...prev, nextBillingDate: undefined }));
                      }
                    }}
                    disabled={busy}
                    aria-label={t("subscription.payments.advanceToggle")}
                  />
                </div>

                {!advanceNextBillingDate ? (
                  <FormField
                    id="payment-next-billing-date"
                    label={t("subscription.payments.manualNextBillingDate")}
                    labelId="payment-next-billing-date-label"
                    description={t("subscription.payments.manualNextBillingDateHelp")}
                    error={errors.nextBillingDate}
                    errorId="payment-next-billing-date-error"
                  >
                    {(field) => (
                      <DateOnlyPickerField
                        id={field.id}
                        labelId="payment-next-billing-date-label"
                        valueId="payment-next-billing-date-value"
                        value={manualNextBillingDate}
                        onChange={(value) => {
                          setManualNextBillingDate(value);
                          setErrors((prev) => ({ ...prev, nextBillingDate: undefined }));
                        }}
                        clearable
                        clearLabel={t("subscription.payments.clearDate")}
                        placeholder={t("subscription.placeholder.date")}
                        invalid={field.invalid}
                        describedBy={field.describedBy}
                        disabled={busy}
                        {...(subscription.startDate ? { minDate: subscription.startDate } : {})}
                        defaultMonth={manualNextBillingDate ?? subscription.nextBillingDate}
                      />
                    )}
                  </FormField>
                ) : null}
              </div>
            ) : null}
          </div>

          <footer className="flex shrink-0 flex-col gap-2 border-t border-border bg-card px-6 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            {submitError ? (
              <p role="alert" className="w-full min-w-0 wrap-break-word text-center text-sm text-destructive sm:mr-auto sm:w-auto sm:text-left">
                {submitError}
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="w-full border-border sm:w-auto"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className="w-full bg-primary text-primary-foreground hover:bg-primary-glow sm:w-auto"
            >
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {t("subscription.payments.submit")}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
