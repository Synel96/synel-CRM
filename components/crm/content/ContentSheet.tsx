/*
 * Tartalomelem (szolgáltatás, projekt, blogbejegyzés, …): részletező oldal
 * (ContentDetail) és szerkesztő / új elem modal (ContentDialog).
 */
import { PencilIcon, StarIcon } from "lucide-react";
import { useEffect, useState } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { AsideCard, DetailLayout } from "@/components/crm/DetailLayout";
import { PhotoManager } from "@/components/crm/PhotoManager";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { RecordForm } from "@/components/crm/RecordForm";
import { RecordView } from "@/components/crm/RecordView";
import { useSticky } from "@/components/crm/useSticky";
import { contentFields } from "@/src/crm/content/fields";
import {
  isScheduled,
  removeContentItem,
  saveContentItem,
  slugify,
  joinCoverImages,
  splitCoverImages,
  validateSlug,
  type ContentItem,
} from "@/src/crm/content/logic";
import type { ContentTypeDef } from "@/src/crm/content/types";
import { fromFormValues, toFormValues, type FormField } from "@/src/crm/fields";
import { formatDateTime, navLabel, t } from "@/src/crm/i18n";
import { renderMarkdown } from "@/src/crm/markdown";
import { altOf, folderSegment, type MediaImage } from "@/src/crm/media";
import { newId } from "@/src/crm/operations";
import type { Id } from "@/src/crm/types";
import { useContent } from "./useContent";

export type ContentTarget =
  | { mode: "new"; defaults?: Record<string, unknown> }
  | { mode: "edit"; id: Id };

const folderOf = (def: ContentTypeDef, item: ContentItem | null, draftKey: string) =>
  item
    ? `${crmConfig.media.folder}/${def.addonId}/${folderSegment(item.slug || slugify(item.title) || item.id)}`
    : `${crmConfig.media.folder}/${def.addonId}/uj-${draftKey}`;

/** A tartalomelem képei: borítókép + beszúrható képek, vagy egy képlista. */
function ImageManagers({
  def,
  images,
  folder,
  update,
}: {
  def: ContentTypeDef;
  images: MediaImage[];
  folder: string;
  update: (fn: (images: MediaImage[]) => MediaImage[]) => void;
}) {
  if (def.coverImage) {
    return (
      <>
        <PhotoManager
          title={t("photos.coverTitle")}
          coverBadge={false}
          photos={splitCoverImages(images).cover}
          max={1}
          folder={folder}
          onAdd={(added) =>
            update((current) =>
              joinCoverImages(added.slice(0, 1), splitCoverImages(current).inline)
            )
          }
          onChange={(cover) =>
            update((current) => joinCoverImages(cover, splitCoverImages(current).inline))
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
              update((current) => {
                const { cover, inline } = splitCoverImages(current);
                return joinCoverImages(cover, [...inline, ...added]);
              })
            }
            onChange={(inline) =>
              update((current) => joinCoverImages(splitCoverImages(current).cover, inline))
            }
          />
        )}
      </>
    );
  }
  if (def.maxImages <= 0) return null;
  return (
    <PhotoManager
      photos={images}
      max={def.maxImages}
      folder={folder}
      onAdd={(added) => update((current) => [...current, ...added])}
      onChange={(next) => update(() => next)}
    />
  );
}

type DialogProps = {
  def: ContentTypeDef;
  target: ContentTarget | null;
  onClose: () => void;
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
};

/**
 * Tartalomelem szerkesztése vagy felvétele modalban. Új elemnél a képek is
 * itt tölthetők fel (a mentésig várnak, és az elemmel együtt mentődnek).
 */
export function ContentDialog({ def, target, onClose, onCreated, onDeleted }: DialogProps) {
  const { data, content, update } = useContent(def);
  const active = useSticky(target);
  const labels = def.labels();
  const item =
    active?.mode === "edit" ? (content.items.find((i) => i.id === active.id) ?? null) : null;
  const isNew = active?.mode === "new";

  const [draft, setDraft] = useState<{
    for: ContentTarget | null;
    key: string;
    images: MediaImage[];
  }>(() => ({ for: null, key: newId(), images: [] }));
  if (isNew && draft.for !== active) setDraft({ for: active, key: newId(), images: [] });

  const insertable = def.coverImage ? splitCoverImages(draft.images).inline : draft.images;
  const fields = contentFields(def, crmConfig, data, item).map((f) =>
    !item && f.type === "markdown" && f.images !== undefined
      ? { ...f, images: insertable.map((img) => ({ id: img.id, url: img.url, alt: altOf(img) })) }
      : f
  );
  const source: object | null =
    item ??
    (isNew ? { custom: {}, status: "draft", ...def.defaults?.(), ...active.defaults } : null);
  const limit = def.maxImages + (def.coverImage ? 1 : 0);
  // Teljes szélességű szerkesztő (pl. blog): széles szöveg, a képek mellette.
  const wide = def.editor === "page";
  const showDraftImages = isNew && (def.coverImage || def.maxImages > 0);

  return (
    <RecordDialog
      open={target !== null}
      onClose={onClose}
      size={wide ? "xl" : showDraftImages ? "lg" : "md"}
      title={item ? `${t("common.edit")}: ${item.title}` : `${t("content.new")} ${labels.singular}`}
    >
      {source && (
        <div
          className={cn(
            "grid gap-6",
            showDraftImages && "lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start"
          )}
        >
          <RecordForm
            key={item?.id ?? draft.key}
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
                ? { ...own, slug: t(err === "format" ? "content.slugFormat" : "content.slugTaken") }
                : own;
            }}
            onDelete={
              item
                ? () => {
                    update((d, core) => removeContentItem(d, core, def.entity, item.id));
                    onClose();
                    onDeleted?.();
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
                ...(item ? {} : { images: draft.images }),
              } as Parameters<typeof saveContentItem>[1];
              let createdId = null as Id | null;
              update((d) => {
                const res = saveContentItem(d, input, item?.id ?? null, { hasPage: def.hasPage });
                createdId = res.item.id;
                return res.data;
              });
              onClose();
              if (!item && createdId) onCreated?.(createdId);
            }}
          />
          {showDraftImages && (
            <div className="flex flex-col gap-6">
              <ImageManagers
                def={def}
                images={draft.images}
                folder={folderOf(def, null, draft.key)}
                update={(fn) => setDraft((d) => ({ ...d, images: fn(d.images).slice(0, limit) }))}
              />
            </div>
          )}
        </div>
      )}
    </RecordDialog>
  );
}

/** Markdown-mező megjelenítése (biztonságos HTML-re alakítva). */
function MarkdownView({ field, item }: { field: FormField; item: ContentItem }) {
  const raw = (item as unknown as Record<string, unknown>)[field.name];
  const md = typeof raw === "string" ? raw : "";
  const [html, setHtml] = useState("");
  useEffect(() => {
    let alive = true;
    void renderMarkdown(md, item.images).then((h) => alive && setHtml(h));
    return () => {
      alive = false;
    };
  }, [md, item.images]);
  if (!md.trim()) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-xs">{field.label}</h3>
      {/* A HTML a DOMPurify-jal tisztított Markdown-kimenet. */}
      <div className="markdown-body text-sm" dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}

/** A tartalomelem részletező oldala. */
export function ContentDetail({
  def,
  id,
  backHref,
  onBack,
}: {
  def: ContentTypeDef;
  id: Id;
  backHref: string;
  onBack: () => void;
}) {
  const { data, content, update } = useContent(def);
  const [editing, setEditing] = useState(false);
  const labels = def.labels();
  const backLabel = navLabel(def.addonId, labels.plural);
  const item = content.items.find((i) => i.id === id) ?? null;
  if (!item) return <DetailLayout backHref={backHref} backLabel={backLabel} title="" missing />;

  const fields = contentFields(def, crmConfig, data, item);
  const markdown = fields.filter((f) => f.type === "markdown");
  const limit = def.maxImages + (def.coverImage ? 1 : 0);
  const hasImages = def.coverImage || def.maxImages > 0;

  return (
    <DetailLayout
      backHref={backHref}
      backLabel={backLabel}
      title={item.title}
      meta={
        <>
          {isScheduled(item) ? (
            <Badge variant="accent">
              {t("content.scheduled")} · {formatDateTime(item.publishedAt!)}
            </Badge>
          ) : (
            <Badge variant={item.status === "published" ? "success" : "outline"}>
              {item.status === "published" ? t("content.published") : t("content.draft")}
            </Badge>
          )}
          {item.featured && (
            <span className="flex items-center gap-1">
              <StarIcon className="size-3.5 fill-amber-400 text-amber-400" />
              {t("content.featured")}
            </span>
          )}
          {def.hasPage && item.slug && <span className="font-mono text-xs">/{item.slug}</span>}
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <PencilIcon /> {t("common.edit")}
        </Button>
      }
      aside={
        hasImages ? (
          <AsideCard>
            <ImageManagers
              def={def}
              images={item.images}
              folder={folderOf(def, item, "")}
              update={(fn) =>
                update((d) => ({
                  items: d.items.map((i) =>
                    i.id === item.id ? { ...i, images: fn(i.images).slice(0, limit) } : i
                  ),
                }))
              }
            />
          </AsideCard>
        ) : undefined
      }
    >
      <RecordView
        fields={fields.filter((f) => f.type !== "markdown")}
        record={item as unknown as Record<string, unknown>}
      />
      {markdown.map((f) => (
        <MarkdownView key={f.name} field={f} item={item} />
      ))}
      {def.Extra && <def.Extra item={item} />}
      <ActivityLog related={{ type: def.entity, id: item.id }} />
      <ContentDialog
        def={def}
        target={editing ? { mode: "edit", id: item.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onBack}
      />
    </DetailLayout>
  );
}
