import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crop, ImagePlus, Link2, Sparkles, Trash2 } from "lucide-react";
import { AuthorizedImage } from "@/components/authorized-image";
import { DateOnlyPickerField } from "@/components/date-only-picker-field";
import { DeferredImageCropDialog } from "@/components/image-crop-dialog-loader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField, FormFieldRow } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { useCustomConfigState } from "@/contexts/CustomConfigContext";
import { useI18n } from "@/i18n/I18nProvider";
import {
  getIntlCurrencyName,
  orderCurrencyItemsByCommonPriority,
  SUPPORTED_EXCHANGE_RATE_CURRENCIES,
} from "@/lib/currency-data";
import { validateCustomLogoUrlInput } from "@/lib/logo-url";
import { cn } from "@/lib/utils";
import { canonicalizeMoneyString } from "@renewlet/shared/money";
import { resolvePhysicalAssetVisualStyle } from "@renewlet/shared/physical-assets";
import {
  PHYSICAL_ASSET_IMAGE_STYLES,
  PHYSICAL_ASSET_STATUSES,
  type PhysicalAsset,
  type PhysicalAssetCreateBody,
  type PhysicalAssetGroup,
  type PhysicalAssetImageStyle,
  type PhysicalAssetStatus,
  type PhysicalAssetUpdateBody,
} from "@renewlet/shared/schemas/physical-assets";
import {
  dataUrlToPreparedPhysicalAssetImage,
  preparePhysicalAssetImage,
  validatePhysicalAssetImageFile,
} from "./image-utils";

export interface AssetFormSubmitPayload {
  mode: "create" | "edit";
  assetId?: string;
  createBody?: PhysicalAssetCreateBody;
  updateBody?: PhysicalAssetUpdateBody;
  imageFile: File | null;
  removeImage: boolean;
  hasTransparency: boolean;
  imageStyle: PhysicalAssetImageStyle;
}

interface AssetFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset: PhysicalAsset | null;
  groups: readonly PhysicalAssetGroup[];
  defaultCurrency: string;
  todayDate: string;
  isSubmitting: boolean;
  onSubmit: (payload: AssetFormSubmitPayload) => Promise<void>;
}

const UNGROUPED_SELECT_VALUE = "__ungrouped__";

export default function AssetFormDialog({
  open,
  onOpenChange,
  asset,
  groups,
  defaultCurrency,
  todayDate,
  isSubmitting,
  onSubmit,
}: AssetFormDialogProps) {
  const { locale, t } = useI18n();
  const { config } = useCustomConfigState();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState<string>(UNGROUPED_SELECT_VALUE);
  const [purchasePrice, setPurchasePrice] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency || "CNY");
  const [purchaseDate, setPurchaseDate] = useState<string | undefined>(todayDate);
  const [status, setStatus] = useState<PhysicalAssetStatus>("active");
  const [retiredDate, setRetiredDate] = useState<string | undefined>(undefined);
  const [soldDate, setSoldDate] = useState<string | undefined>(undefined);
  const [soldPrice, setSoldPrice] = useState("");
  const [notes, setNotes] = useState("");

  const [imageStyle, setImageStyle] = useState<PhysicalAssetImageStyle>("auto");
  const [hasTransparency, setHasTransparency] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [cropSourceUrl, setCropSourceUrl] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (asset) {
      setName(asset.name);
      setGroupId(asset.groupId ?? UNGROUPED_SELECT_VALUE);
      setPurchasePrice(asset.purchasePrice);
      setCurrency(asset.currency);
      setPurchaseDate(asset.purchaseDate);
      setStatus(asset.status);
      setRetiredDate(asset.retiredDate);
      setSoldDate(asset.soldDate);
      setSoldPrice(asset.soldPrice ?? "");
      setNotes(asset.notes ?? "");
      setImageStyle(asset.imageStyle);
      setHasTransparency(asset.hasTransparency);
      setImageUrl(asset.imageUrl ?? "");
      setShowUrlInput(Boolean(asset.imageUrl && !asset.image));
    } else {
      setName("");
      setGroupId(UNGROUPED_SELECT_VALUE);
      setPurchasePrice("");
      setCurrency(defaultCurrency || "CNY");
      setPurchaseDate(todayDate);
      setStatus("active");
      setRetiredDate(undefined);
      setSoldDate(undefined);
      setSoldPrice("");
      setNotes("");
      setImageStyle("auto");
      setHasTransparency(false);
      setImageUrl("");
      setShowUrlInput(false);
    }
    setPendingFile(null);
    setPendingPreviewUrl(null);
    setRemoveExistingImage(false);
    setCropSourceUrl(null);
    setCropOpen(false);
    setErrors({});
  }, [asset, defaultCurrency, open, todayDate]);

  const currencyOptions = useMemo(() => {
    const custom = config.currencies
      .filter((item) => item.enabled !== false)
      .map((item) => item.value.toUpperCase());
    const merged = Array.from(new Set([...custom, ...SUPPORTED_EXCHANGE_RATE_CURRENCIES, currency]));
    return orderCurrencyItemsByCommonPriority(
      merged.map((code) => ({
        value: code,
        label: `${code} · ${getIntlCurrencyName(code, locale)}`,
      })),
    );
  }, [config.currencies, currency, locale]);

  const handleIncomingFile = useCallback(async (file: File, fromPaste = false) => {
    const validationErr = validatePhysicalAssetImageFile(file);
    if (validationErr === "unsupported") {
      toast.error(t("physicalAssets.form.validation.imageUnsupported"));
      return;
    }
    if (validationErr === "tooLarge") {
      toast.error(t("physicalAssets.form.validation.imageTooLarge"));
      return;
    }
    try {
      const prepared = await preparePhysicalAssetImage(file, file.name || "asset-image.png");
      setPendingFile(prepared.file);
      setPendingPreviewUrl(prepared.previewUrl);
      setHasTransparency(prepared.hasTransparency);
      setRemoveExistingImage(false);
      setImageUrl("");
      setShowUrlInput(false);
      if (fromPaste) {
        toast.success(t("physicalAssets.toast.imagePasted"));
      }
    } catch {
      toast.error(t("common.uploadFailed"));
    }
  }, [t]);

  useEffect(() => {
    if (!open) return;
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            void handleIncomingFile(file, true);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleIncomingFile, open]);

  const handleCropComplete = async (croppedDataUrl: string) => {
    try {
      const prepared = await dataUrlToPreparedPhysicalAssetImage(croppedDataUrl);
      setPendingFile(prepared.file);
      setPendingPreviewUrl(prepared.previewUrl);
      setHasTransparency(prepared.hasTransparency);
      setRemoveExistingImage(false);
    } catch {
      toast.error(t("common.uploadFailed"));
    }
  };

  const activePreviewSrc = pendingPreviewUrl
    ?? (!removeExistingImage ? asset?.image : undefined)
    ?? (imageUrl.trim() || undefined);

  const resolvedPreviewStyle = resolvePhysicalAssetVisualStyle(imageStyle, hasTransparency);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors["name"] = t("physicalAssets.form.validation.nameRequired");
    }

    const canonicalPrice = canonicalizeMoneyString(purchasePrice);
    if (!canonicalPrice) {
      nextErrors["purchasePrice"] = t("physicalAssets.form.validation.priceInvalid");
    }

    if (!purchaseDate) {
      nextErrors["purchaseDate"] = t("physicalAssets.form.validation.purchaseDateRequired");
    }

    let canonicalSoldPrice: string | null = null;
    if (status === "retired") {
      if (!retiredDate) {
        nextErrors["retiredDate"] = t("physicalAssets.form.validation.retiredDateRequired");
      } else if (purchaseDate && retiredDate < purchaseDate) {
        nextErrors["retiredDate"] = t("physicalAssets.form.validation.retiredDateBeforePurchase");
      }
    } else if (status === "sold") {
      if (!soldDate) {
        nextErrors["soldDate"] = t("physicalAssets.form.validation.soldDateRequired");
      } else if (purchaseDate && soldDate < purchaseDate) {
        nextErrors["soldDate"] = t("physicalAssets.form.validation.soldDateBeforePurchase");
      }
      canonicalSoldPrice = canonicalizeMoneyString(soldPrice);
      if (!canonicalSoldPrice) {
        nextErrors["soldPrice"] = t("physicalAssets.form.validation.soldPriceInvalid");
      }
    }

    const trimmedImageUrl = imageUrl.trim();
    if (!pendingFile && showUrlInput && trimmedImageUrl) {
      const urlResult = validateCustomLogoUrlInput(trimmedImageUrl);
      if (!urlResult.ok) {
        nextErrors["imageUrl"] = t("physicalAssets.form.validation.imageUrlInvalid");
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !canonicalPrice || !purchaseDate) return;

    const normalizedGroupId = groupId === UNGROUPED_SELECT_VALUE ? null : groupId;
    const normalizedNotes = notes.trim() || null;
    const normalizedImageUrl = pendingFile ? null : (trimmedImageUrl || null);

    if (asset) {
      const updateBody: PhysicalAssetUpdateBody = {
        name: trimmedName,
        purchasePrice: canonicalPrice,
        currency,
        purchaseDate,
        groupId: normalizedGroupId,
        status,
        retiredDate: status === "retired" ? (retiredDate ?? null) : null,
        soldDate: status === "sold" ? (soldDate ?? null) : null,
        soldPrice: status === "sold" ? canonicalSoldPrice : null,
        notes: normalizedNotes,
        imageStyle,
        hasTransparency,
        imageUrl: normalizedImageUrl,
      };
      await onSubmit({
        mode: "edit",
        assetId: asset.id,
        updateBody,
        imageFile: pendingFile,
        removeImage: removeExistingImage || Boolean(normalizedImageUrl && asset.image),
        hasTransparency,
        imageStyle,
      });
    } else {
      const createBody: PhysicalAssetCreateBody = {
        name: trimmedName,
        purchasePrice: canonicalPrice,
        currency,
        purchaseDate,
        groupId: normalizedGroupId,
        status,
        retiredDate: status === "retired" ? (retiredDate ?? null) : null,
        soldDate: status === "sold" ? (soldDate ?? null) : null,
        soldPrice: status === "sold" ? canonicalSoldPrice : null,
        notes: normalizedNotes,
        imageStyle,
        hasTransparency,
        imageUrl: normalizedImageUrl,
      };
      await onSubmit({
        mode: "create",
        createBody,
        imageFile: pendingFile,
        removeImage: false,
        hasTransparency,
        imageStyle,
      });
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          closeLabel={t("common.close")}
          className="max-h-screen overflow-y-auto border-border bg-card sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>
              {asset ? t("physicalAssets.form.editTitle") : t("physicalAssets.form.createTitle")}
            </DialogTitle>
            <DialogDescription>{t("physicalAssets.form.description")}</DialogDescription>
          </DialogHeader>

          <form onSubmit={(event) => void handleSubmit(event)} className="grid gap-4">
            {/* 图片上传/粘贴/风格预览区 */}
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  {t("physicalAssets.form.imageLabel")}
                </span>
                <button
                  type="button"
                  onClick={() => setShowUrlInput((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("physicalAssets.form.imageUrlToggle")}</span>
                </button>
              </div>

              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const file = event.dataTransfer.files[0];
                  if (file) void handleIncomingFile(file);
                }}
                className="physical-asset-stage flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-4"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleIncomingFile(file);
                    event.target.value = "";
                  }}
                />

                {activePreviewSrc ? (
                  <div className="flex h-36 w-full items-center justify-center">
                    {resolvedPreviewStyle === "sticker" ? (
                      <AuthorizedImage
                        src={activePreviewSrc}
                        alt={name || t("physicalAssets.form.imageLabel")}
                        className="physical-asset-sticker-image max-h-32 max-w-full object-contain"
                      />
                    ) : (
                      <div className="h-32 w-44 overflow-hidden rounded-xl bg-card shadow-xs ring-1 ring-border">
                        <AuthorizedImage
                          src={activePreviewSrc}
                          alt={name || t("physicalAssets.form.imageLabel")}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 py-3 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-card text-primary shadow-xs">
                      <ImagePlus className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="text-xs font-medium text-foreground">
                      {t("physicalAssets.form.imageDropHint")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("physicalAssets.form.imageFormatHint")}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("physicalAssets.form.uploadImage")}
                  </Button>
                  {pendingPreviewUrl ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setCropSourceUrl(pendingPreviewUrl);
                        setCropOpen(true);
                      }}
                    >
                      <Crop className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("physicalAssets.form.cropImage")}
                    </Button>
                  ) : null}
                  {activePreviewSrc ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setPendingFile(null);
                        setPendingPreviewUrl(null);
                        setImageUrl("");
                        setRemoveExistingImage(true);
                        setHasTransparency(false);
                      }}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("physicalAssets.form.removeImage")}
                    </Button>
                  ) : null}
                </div>

                {activePreviewSrc ? (
                  <div className="flex w-full flex-col gap-2 border-t border-border/60 pt-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {hasTransparency
                        ? t("physicalAssets.form.transparencyDetected")
                        : t("physicalAssets.form.opaqueDetected")}
                    </span>
                    <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
                      {PHYSICAL_ASSET_IMAGE_STYLES.map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => setImageStyle(style)}
                          className={cn(
                            "rounded-md px-2 py-0.5 text-xs font-medium transition-colors",
                            imageStyle === style
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {t(`physicalAssets.form.imageStyle.${style}`)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {showUrlInput ? (
                <FormField
                  id="asset-image-url"
                  label={t("physicalAssets.form.imageUrlLabel")}
                  error={errors["imageUrl"]}
                >
                  {(field) => (
                    <Input
                      id={field.id}
                      type="url"
                      value={imageUrl}
                      onChange={(event) => {
                        setImageUrl(event.target.value);
                        setPendingFile(null);
                        setPendingPreviewUrl(null);
                      }}
                      placeholder={t("physicalAssets.form.imageUrlPlaceholder")}
                      aria-invalid={field.invalid}
                      aria-describedby={field.describedBy}
                    />
                  )}
                </FormField>
              ) : null}
            </div>

            <FormFieldRow
              alignAt="sm"
              rowClassName="sm:grid-cols-2"
              errors={[{ id: "asset-name-error", message: errors["name"] }]}
            >
              <FormField
                id="asset-name"
                label={t("physicalAssets.form.nameLabel")}
                error={errors["name"]}
                renderError={false}
              >
                {(field) => (
                  <Input
                    id={field.id}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t("physicalAssets.form.namePlaceholder")}
                    maxLength={120}
                    aria-invalid={field.invalid}
                    aria-describedby={field.describedBy}
                  />
                )}
              </FormField>

              <FormField id="asset-group" label={t("physicalAssets.form.groupLabel")}>
                {(field) => (
                  <Select value={groupId} onValueChange={setGroupId}>
                    <SelectTrigger id={field.id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={UNGROUPED_SELECT_VALUE}>
                        {t("physicalAssets.form.groupNone")}
                      </SelectItem>
                      {groups.map((group) => (
                        <SelectItem key={group.id} value={group.id}>
                          {group.icon ? `${group.icon} ${group.name}` : group.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </FormFieldRow>

            <FormFieldRow
              alignAt="sm"
              rowClassName="sm:grid-cols-2"
              errors={[{ id: "asset-price-error", message: errors["purchasePrice"] }]}
            >
              <FormField
                id="asset-purchase-price"
                label={t("physicalAssets.form.purchasePriceLabel")}
                error={errors["purchasePrice"]}
                renderError={false}
              >
                {(field) => (
                  <NumericInput
                    id={field.id}
                    value={purchasePrice}
                    onRawValueChange={setPurchasePrice}
                    allowNegative={false}
                    placeholder="0.00"
                    aria-invalid={field.invalid}
                    aria-describedby={field.describedBy}
                  />
                )}
              </FormField>

              <FormField id="asset-currency" label={t("physicalAssets.form.currencyLabel")}>
                {(field) => (
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger id={field.id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {currencyOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </FormFieldRow>

            <FormFieldRow
              alignAt="sm"
              rowClassName="sm:grid-cols-2"
              errors={[{ id: "asset-purchase-date-error", message: errors["purchaseDate"] }]}
            >
              <FormField
                id="asset-purchase-date"
                label={t("physicalAssets.form.purchaseDateLabel")}
                error={errors["purchaseDate"]}
                renderError={false}
              >
                {(field) => (
                  <DateOnlyPickerField
                    id={field.id}
                    value={purchaseDate}
                    onChange={setPurchaseDate}
                    placeholder={t("common.selectPlaceholder")}
                    invalid={field.invalid}
                    describedBy={field.describedBy}
                  />
                )}
              </FormField>

              <FormField id="asset-status" label={t("physicalAssets.form.statusLabel")}>
                {(field) => (
                  <Select
                    value={status}
                    onValueChange={(value) => {
                      const next = value as PhysicalAssetStatus;
                      setStatus(next);
                      if (next === "retired" && !retiredDate) setRetiredDate(todayDate);
                      if (next === "sold" && !soldDate) setSoldDate(todayDate);
                    }}
                  >
                    <SelectTrigger id={field.id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PHYSICAL_ASSET_STATUSES.map((item) => (
                        <SelectItem key={item} value={item}>
                          {t(`physicalAssets.status.${item}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </FormFieldRow>

            {status === "retired" ? (
              <FormField
                id="asset-retired-date"
                label={t("physicalAssets.form.retiredDateLabel")}
                error={errors["retiredDate"]}
              >
                {(field) => (
                  <DateOnlyPickerField
                    id={field.id}
                    value={retiredDate}
                    onChange={setRetiredDate}
                    minDate={purchaseDate}
                    placeholder={t("common.selectPlaceholder")}
                    invalid={field.invalid}
                    describedBy={field.describedBy}
                  />
                )}
              </FormField>
            ) : null}

            {status === "sold" ? (
              <FormFieldRow
                alignAt="sm"
                rowClassName="sm:grid-cols-2"
                errors={[
                  { id: "asset-sold-date-error", message: errors["soldDate"] },
                  { id: "asset-sold-price-error", message: errors["soldPrice"] },
                ]}
              >
                <FormField
                  id="asset-sold-date"
                  label={t("physicalAssets.form.soldDateLabel")}
                  error={errors["soldDate"]}
                  renderError={false}
                >
                  {(field) => (
                    <DateOnlyPickerField
                      id={field.id}
                      value={soldDate}
                      onChange={setSoldDate}
                      minDate={purchaseDate}
                      placeholder={t("common.selectPlaceholder")}
                      invalid={field.invalid}
                      describedBy={field.describedBy}
                    />
                  )}
                </FormField>

                <FormField
                  id="asset-sold-price"
                  label={t("physicalAssets.form.soldPriceLabel")}
                  error={errors["soldPrice"]}
                  renderError={false}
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
              </FormFieldRow>
            ) : null}

            <FormField id="asset-notes" label={t("physicalAssets.form.notesLabel")}>
              {(field) => (
                <Textarea
                  id={field.id}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={t("physicalAssets.form.notesPlaceholder")}
                  rows={2}
                  maxLength={2000}
                />
              )}
            </FormField>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? t("common.saving") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {cropSourceUrl ? (
        <DeferredImageCropDialog
          open={cropOpen}
          onOpenChange={setCropOpen}
          imageSrc={cropSourceUrl}
          onCropComplete={(cropped) => void handleCropComplete(cropped)}
          aspectRatio={1}
          maxOutputSize={1024}
        />
      ) : null}
    </>
  );
}
