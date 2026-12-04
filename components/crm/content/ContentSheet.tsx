import { ArrowLeftIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import crmConfig from "@/crm.config";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { PhotoManager } from "@/components/crm/PhotoManager";
import { RecordForm } from "@/components/crm/RecordForm";
import { contentFields } from "@/src/crm/content/fields";
import {
  removeContentItem,
  saveContentItem,
  slugify,
  joinCoverImages,
  splitCoverImages,
  validateSlug,
  type ContentItem,
} from "@/src/crm/content/logic";
import type { ContentTypeDef } from "@/src/crm/content/types";
import { fromFormValues, toFormValues } from "@/src/crm/fields";
import { t } from "@/src/crm/i18n";
import { altOf, folderSegment, type MediaImage } from "@/src/crm/media";
import { newId } from "@/src/crm/operations";
import type { Id } from "@/src/crm/types";
import { useContent } from "./useContent";

export type ContentTarget =
  | { mode: "new"; defaults?: Record<string, unknown> }
  | { mode: "edit"; id: Id };

type Props = { def: ContentTypeDef; target: ContentTarget | null; onClose: () => void };

export function ContentSheet({ def, target, onClose }: Props) {
  const { data, content, update } = useContent(def);
  // Bezáráskor a tartalom a kicsúszó animáció végéig látható marad.
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== null && target !== lastTarget) setLastTarget(target);
  const active = target ?? lastTarget;

  const labels = def.labels();
  const item =
    active?.mode === "edit" ? (content.items.find((i) => i.id === active.id) ?? null) : null;
  const isNew = active?.mode === "new";

  // Új elemnél a képek a mentésig itt várnak, és az elemmel együtt mentődnek
  // (így a képek már létrehozáskor feltölthetők és beszúrhatók).
  const [draft, setDraft] = useState<{
    for: ContentTarget | null;
    key: string;
    images: MediaImage[];
  }>(() => ({ for: null, key: newId(), images: [] }));
  if (isNew && draft.for !== active) setDraft({ for: active, key: newId(), images: [] });
  const images = item ? item.images : isNew ? draft.images : [];

  const insertable = def.coverImage ? splitCoverImages(images).inline : images;
  const fields = contentFields(def, crmConfig, data, item).map((f) =>
    !item && f.type === "markdown" && f.images !== undefined
      ? { ...f, images: insertable.map((img) => ({ id: img.id, url: img.url, alt: altOf(img) })) }
      : f
  );
  const source: object | null =
    item ??
    (active?.mode === "new"
      ? { custom: {}, status: "draft", ...def.defaults?.(), ...active.defaults }
      : null);

  const folder = item
    ? `${crmConfig.media.folder}/${def.addonId}/${folderSegment(item.slug || slugify(item.title) || item.id)}`
    : `${crmConfig.media.folder}/${def.addonId}/uj-${draft.key}`;
  const limit = def.maxImages + (def.coverImage ? 1 : 0);
  const updateImages = (fn: (images: ContentItem["images"]) => ContentItem["images"]) => {
    if (!item) {
      setDraft((d) => ({ ...d, images: fn(d.images).slice(0, limit) }));
      return;
    }
    update((d) => ({
      items: d.items.map((i) =>
        i.id === item.id ? { ...i, images: fn(i.images).slice(0, limit) } : i
      ),
    }));
  };

  // Teljes oldalas szerkesztő (pl. blog): széles szöveg, a képek mellette.
  const page = def.editor === "page";
  const title = item?.title ?? `${t("content.new")} ${labels.singular}`;

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        showCloseButton={!page}
        className={
          page
            ? "w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:border-l-0 data-[side=right]:sm:max-w-none"
            : "w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl"
        }
      >
        {page ? (
          <SheetHeader className="bg-popover/90 sticky top-0 z-20 flex-row items-center gap-3 border-b px-4 py-3 backdrop-blur sm:px-8">
            <Button variant="ghost" size="sm" onClick={onClose}>
              <ArrowLeftIcon /> {labels.plural}
            </Button>
            <SheetTitle className="min-w-0 truncate">{title}</SheetTitle>
            <SheetDescription className="sr-only">{t("common.details")}</SheetDescription>
          </SheetHeader>
        ) : (
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="sr-only">{t("common.details")}</SheetDescription>
          </SheetHeader>
        )}
        {source && (
          <div
            className={cn(
              page
                ? "mx-auto grid w-full max-w-6xl gap-8 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
                : "flex flex-col gap-6 px-4 pb-6"
            )}
          >
            <RecordForm
              key={item?.id ?? "new"}
              fields={fields}
              initialValues={toFormValues(source as Record<string, unknown>, fields)}
              onCancel={onClose}
              extraValidate={(values): Record<string, string> => {
                const own = def.validate?.(values) ?? {};
                if (!def.hasPage) return own;
                const raw = String(values.slug ?? "").trim();
                if (!raw) return own;
                const err = validateSlug(raw, content.items, item?.id);
                return err
                  ? {
                      ...own,
                      slug: t(err === "format" ? "content.slugFormat" : "content.slugTaken"),
                    }
                  : own;
              }}
              onDelete={
                item
                  ? () => {
                      update((d, core) => removeContentItem(d, core, def.entity, item.id));
                      onClose();
                    }
                  : undefined
              }
              onSubmit={(values) => {
                let patch = fromFormValues(values, fields);
                if (def.transform) patch = def.transform(patch);
                const input = {
                  ...patch,
                  title: String(patch.title),
                  custom: { ...item?.custom, ...(patch.custom as object) },
                  // Új elemnél a már feltöltött képek is vele mentődnek.
                  ...(item ? {} : { images: draft.images }),
                } as Parameters<typeof saveContentItem>[1];
                update(
                  (d) => saveContentItem(d, input, item?.id ?? null, { hasPage: def.hasPage }).data
                );
                onClose();
              }}
            />

            <div
              className={cn(
                "flex flex-col gap-6",
                page && "lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
              )}
            >
              {(item || isNew) && def.coverImage && (
                <>
                  <PhotoManager
                    title={t("photos.coverTitle")}
                    coverBadge={false}
                    photos={splitCoverImages(images).cover}
                    max={1}
                    folder={folder}
                    onAdd={(added) =>
                      updateImages((current) =>
                        joinCoverImages(added.slice(0, 1), splitCoverImages(current).inline)
                      )
                    }
                    onChange={(cover) =>
                      updateImages((current) =>
                        joinCoverImages(cover, splitCoverImages(current).inline)
                      )
                    }
                  />
                  {def.maxImages > 0 && (
                    <PhotoManager
                      title={t("photos.inline")}
                      coverBadge={false}
                      photos={splitCoverImages(images).inline}
                      max={def.maxImages}
                      folder={folder}
                      onAdd={(added) =>
                        updateImages((current) => {
                          const { cover, inline } = splitCoverImages(current);
                          return joinCoverImages(cover, [...inline, ...added]);
                        })
                      }
                      onChange={(inline) =>
                        updateImages((current) =>
                          joinCoverImages(splitCoverImages(current).cover, inline)
                        )
                      }
                    />
                  )}
                </>
              )}
              {(item || isNew) && !def.coverImage && def.maxImages > 0 && (
                <PhotoManager
                  photos={images}
                  max={def.maxImages}
                  folder={folder}
                  onAdd={(images) => updateImages((current) => [...current, ...images])}
                  onChange={(images) => updateImages(() => images)}
                />
              )}
              {item && def.Extra && <def.Extra item={item} />}
              {item && <ActivityLog related={{ type: def.entity, id: item.id }} />}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
