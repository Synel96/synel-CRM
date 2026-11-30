import { FileTextIcon, Trash2Icon, UploadIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDate, locale } from "@/src/crm/i18n";
import { folderSegment, getDocumentStore, UploadError } from "@/src/crm/media";
import { newId } from "@/src/crm/operations";
import type { Billable, StoredDocument } from "@/src/crm/billing";
import { t } from "@/src/crm/i18n";

/** Egy tétel fájljainak mappája (Cloudinary), pl. „synelweb/contracts/<id>/invoices”. */
export const folderOf = (area: string, item: Pick<Billable, "id">, sub?: string) =>
  [crmConfig.media.folder, area, folderSegment(item.id), sub].filter(Boolean).join("/");

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}

/** Megnyitás: privát fájlnál a backendtől kér rövid ideig érvényes linket. */
async function openDocument(doc: StoredDocument): Promise<boolean> {
  // Az ablakot rögtön megnyitjuk (különben a böngésző felugró ablakként tiltaná).
  const win = window.open("", "_blank");
  try {
    const url = await getDocumentStore().open(doc);
    if (win) {
      win.opener = null;
      win.location.href = url;
    } else window.location.assign(url);
    return true;
  } catch {
    win?.close();
    return false;
  }
}

/** Fájlfeltöltő gomb (egy vagy több fájl); a feltöltött dokumentumokat visszaadja. */
export function UploadButton({
  folder,
  label,
  onUploaded,
  onError,
  compact,
}: {
  folder: string;
  label: string;
  onUploaded: (doc: StoredDocument) => void;
  onError: (message: string) => void;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);

  async function upload(files: FileList) {
    for (const file of Array.from(files)) {
      setProgress(0);
      try {
        const res = await getDocumentStore().upload(file, { folder, onProgress: setProgress });
        onUploaded({ ...res, id: newId(), uploadedAt: new Date().toISOString() });
      } catch (err) {
        const message =
          err instanceof UploadError && (err.code === "not-image" || err.code === "too-large")
            ? t("billing.badFile")
            : err instanceof Error
              ? err.message
              : String(err);
        onError(`${t("billing.uploadError")} ${file.name} – ${message}`);
      }
    }
    setProgress(null);
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={cn(compact && "h-7 px-2 text-xs")}
        disabled={progress !== null}
        onClick={() => input.current?.click()}
      >
        <UploadIcon /> {progress !== null ? `${progress}%` : label}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.odt,.jpg,.jpeg,.png,.webp,.heic"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void upload(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** Kis fájl-címke (pl. számla a befizetés sorában): kattintásra megnyílik. */
export function DocumentChip({
  doc,
  onRemove,
  onError,
}: {
  doc: StoredDocument;
  onRemove: () => void;
  onError: (message: string) => void;
}) {
  return (
    <span className="bg-muted inline-flex max-w-full items-center gap-1 rounded-md py-0.5 pr-0.5 pl-1.5 text-xs">
      <FileTextIcon className="text-muted-foreground size-3 shrink-0" aria-hidden />
      <button
        type="button"
        title={t("billing.open")}
        className="min-w-0 truncate hover:text-(--crm-accent) hover:underline"
        onClick={() => void openDocument(doc).then((ok) => ok || onError(t("billing.openError")))}
      >
        {doc.name}
      </button>
      <button
        type="button"
        aria-label={`${t("billing.removeDocument")}: ${doc.name}`}
        className="text-muted-foreground hover:text-destructive rounded p-0.5"
        onClick={() => window.confirm(t("billing.confirmRemoveDocument")) && onRemove()}
      >
        <XIcon className="size-3" />
      </button>
    </span>
  );
}

/** A tételhez feltöltött dokumentumok: feltöltés, megnyitás, törlés. */
export function Documents({
  item,
  folder,
  onChange,
  title,
  hint,
}: {
  /** Bármi, aminek dokumentumlistája van (szerződés, kiadás, dokumentum). */
  item: Pick<Billable, "documents">;
  title?: string;
  hint?: string;
  folder: string;
  /** A tétel dokumentumlistájának módosítása. */
  onChange: (fn: (docs: StoredDocument[]) => StoredDocument[]) => void;
}) {
  const store = getDocumentStore();
  const [error, setError] = useState<string | null>(null);
  const setDocuments = onChange;

  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">
            {title ?? t("billing.documents")}{" "}
            <span className="text-muted-foreground font-normal">({item.documents.length})</span>
          </h3>
          <p className="text-muted-foreground text-xs">{hint ?? t("billing.documentsHint")}</p>
        </div>
        <UploadButton
          folder={folder}
          label={t("billing.upload")}
          onUploaded={(doc) => setDocuments((docs) => [...docs, doc])}
          onError={setError}
        />
      </div>
      {item.documents.length > 0 && (
        <ul className="flex flex-col divide-y text-sm">
          {item.documents.map((doc) => (
            <li key={doc.id} className="flex items-center gap-2 py-1.5">
              <FileTextIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              <button
                type="button"
                onClick={() =>
                  void openDocument(doc).then((ok) => ok || setError(t("billing.openError")))
                }
                className="min-w-0 flex-1 truncate text-left hover:text-(--crm-accent) hover:underline"
                title={t("billing.open")}
              >
                {doc.name}
              </button>
              <span className="text-muted-foreground shrink-0 text-xs">
                {fileSize(doc.size)} · {formatDate(doc.uploadedAt)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`${t("billing.removeDocument")}: ${doc.name}`}
                onClick={() => {
                  if (window.confirm(t("billing.confirmRemoveDocument")))
                    setDocuments((docs) => docs.filter((d) => d.id !== doc.id));
                }}
              >
                <Trash2Icon className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
      <p className="text-muted-foreground text-xs">
        {store.provider === "private"
          ? t("billing.privateNote")
          : store.provider === "local"
            ? t("billing.localNote")
            : null}
      </p>
    </section>
  );
}
