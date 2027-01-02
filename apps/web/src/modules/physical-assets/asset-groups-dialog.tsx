import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField, FormFieldRow } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { useI18n } from "@/i18n/I18nProvider";
import { ApiError } from "@/lib/api-client";
import type {
  PhysicalAssetGroup,
  PhysicalAssetGroupCreateBody,
  PhysicalAssetGroupUpdateBody,
} from "@renewlet/shared/schemas/physical-assets";

interface AssetGroupsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: readonly PhysicalAssetGroup[];
  onCreateGroup: (payload: PhysicalAssetGroupCreateBody) => Promise<void>;
  onUpdateGroup: (id: string, payload: PhysicalAssetGroupUpdateBody) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
}

export default function AssetGroupsDialog({
  open,
  onOpenChange,
  groups,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
}: AssetGroupsDialogProps) {
  const { t } = useI18n();
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingIcon, setEditingIcon] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PhysicalAssetGroup | null>(null);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setIsCreating(true);
    try {
      await onCreateGroup({
        name: trimmed,
        icon: newIcon.trim() || null,
        sortOrder: groups.length,
      });
      setNewName("");
      setNewIcon("");
      toast.success(t("physicalAssets.group.created"));
    } catch (error) {
      if (error instanceof ApiError && error.code === "PHYSICAL_ASSET_GROUP_NAME_EXISTS") {
        toast.error(t("physicalAssets.group.duplicateName"));
      } else {
        toast.error(t("error.generic"));
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveEdit = async (group: PhysicalAssetGroup) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    setSavingId(group.id);
    try {
      await onUpdateGroup(group.id, {
        name: trimmed,
        icon: editingIcon.trim() || null,
      });
      setEditingId(null);
      toast.success(t("physicalAssets.group.updated"));
    } catch (error) {
      if (error instanceof ApiError && error.code === "PHYSICAL_ASSET_GROUP_NAME_EXISTS") {
        toast.error(t("physicalAssets.group.duplicateName"));
      } else {
        toast.error(t("error.generic"));
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleSwapOrder = async (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    const current = groups[index];
    const target = groups[targetIndex];
    if (!current || !target) return;
    setSavingId(current.id);
    try {
      await Promise.all([
        onUpdateGroup(current.id, { sortOrder: targetIndex }),
        onUpdateGroup(target.id, { sortOrder: index }),
      ]);
    } catch {
      toast.error(t("error.generic"));
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const group = pendingDelete;
    setPendingDelete(null);
    try {
      await onDeleteGroup(group.id);
      toast.success(t("physicalAssets.group.deleted"));
    } catch {
      toast.error(t("error.generic"));
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent closeLabel={t("common.close")} className="border-border bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("physicalAssets.group.dialogTitle")}</DialogTitle>
            <DialogDescription>{t("physicalAssets.group.dialogDescription")}</DialogDescription>
          </DialogHeader>

          <form onSubmit={(event) => void handleCreate(event)} className="grid gap-3">
            <FormFieldRow alignAt="sm" rowClassName="sm:grid-cols-2">
              <FormField id="new-group-name" label={t("physicalAssets.group.nameLabel")}>
                {(field) => (
                  <Input
                    id={field.id}
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder={t("physicalAssets.group.namePlaceholder")}
                    maxLength={40}
                  />
                )}
              </FormField>
              <FormField id="new-group-icon" label={t("physicalAssets.group.iconLabel")}>
                {(field) => (
                  <Input
                    id={field.id}
                    value={newIcon}
                    onChange={(event) => setNewIcon(event.target.value)}
                    placeholder={t("physicalAssets.group.iconPlaceholder")}
                    maxLength={16}
                  />
                )}
              </FormField>
            </FormFieldRow>
            <Button type="submit" disabled={isCreating || !newName.trim()} className="w-full">
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {isCreating ? t("common.creating") : t("physicalAssets.group.addAction")}
            </Button>
          </form>

          <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-1">
            {groups.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                {t("physicalAssets.group.empty")}
              </p>
            ) : (
              groups.map((group, index) => {
                const isEditing = editingId === group.id;
                return (
                  <div
                    key={group.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2"
                  >
                    {isEditing ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <Input
                          value={editingIcon}
                          onChange={(event) => setEditingIcon(event.target.value)}
                          placeholder={t("physicalAssets.group.iconPlaceholder")}
                          maxLength={16}
                          className="h-8 w-14 shrink-0 bg-card px-2 text-center text-xs"
                        />
                        <Input
                          value={editingName}
                          onChange={(event) => setEditingName(event.target.value)}
                          maxLength={40}
                          className="h-8 min-w-0 flex-1 bg-card text-xs"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-emerald-600"
                          disabled={savingId === group.id || !editingName.trim()}
                          aria-label={t("common.save")}
                          onClick={() => void handleSaveEdit(group)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          aria-label={t("common.cancel")}
                          onClick={() => setEditingId(null)}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
                          {group.icon ? <span aria-hidden="true">{group.icon}</span> : null}
                          <span className="truncate">{group.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={index === 0 || savingId !== null}
                            aria-label={t("physicalAssets.group.moveUp")}
                            onClick={() => void handleSwapOrder(index, -1)}
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={index === groups.length - 1 || savingId !== null}
                            aria-label={t("physicalAssets.group.moveDown")}
                            onClick={() => void handleSwapOrder(index, 1)}
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            aria-label={t("common.edit")}
                            onClick={() => {
                              setEditingId(group.id);
                              setEditingName(group.name);
                              setEditingIcon(group.icon ?? "");
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            aria-label={t("common.delete")}
                            onClick={() => setPendingDelete(group)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(nextOpen) => { if (!nextOpen) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("physicalAssets.group.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("physicalAssets.group.deleteConfirmDescription", { name: pendingDelete?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleConfirmDelete()}>
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
