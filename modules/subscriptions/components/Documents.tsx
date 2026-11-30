import { FileTextIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/src/crm/i18n";
import { folderSegment, getDocumentStore, UploadError } from "@/src/crm/media";
import { newId } from "@/src/crm/operations";
import { st } from "../i18n";
import { fileSize } from "../format";
import type { StoredDocument, Subscription } from "../types";
import { useSubscriptions } from "../useSubscriptions";

/** A szerződéshez feltöltött dokumentumok: feltöltés, megnyitás, törlés. */
export function Documents({ item }: { item: Subscription }) {
  const { update } = useSubscriptions();
  const store = getDocumentStore();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setDocuments = (fn: (docs: StoredDocument[]) => StoredDocument[]) =>
    update((d) => ({
      subscriptions: d.subscriptions.map((s) =>
        s.id === item.id
          ? { ...s, documents: fn(s.documents), updatedAt: new Date().toISOString() }
          : s
      ),
    }));

  async function upload(files: FileList) {
    setError(null);
    for (const file of Array.from(files)) {
      setProgress(0);
      try {
        const res = await store.upload(file, {
          folder: `${crmConfig.media.folder}/contracts/${folderSegment(item.id)}`,
          onProgress: setProgress,
        });
        const doc: StoredDocument = { ...res, id: newId(), uploadedAt: new Date().toISOString() };
        setDocuments((docs) => [...docs, doc]);
      } catch (err) {
        const message =
          err instanceof UploadError && (err.code === "not-image" || err.code === "too-large")
            ? st("badFile")
            : err instanceof Error
              ? err.message
              : String(err);
        setError(`${st("uploadError")} ${file.name} – ${message}`);
      }
    }
    setProgress(null);
  }

  async function open(doc: StoredDocument) {
    // Az ablakot rögtön megnyitjuk (különben a böngésző felugró ablakként tiltaná).
    const win = window.open("", "_blank");
    try {
      const url = await store.open(doc);
      if (win) {
        win.opener = null;
        win.location.href = url;
      } else window.location.assign(url);
    } catch {
      win?.close();
      setError(st("openError"));
    }
  }

  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">
            {st("documents")}{" "}
            <span className="text-muted-foreground font-normal">({item.documents.length})</span>
          </h3>
          <p className="text-muted-foreground text-xs">{st("documentsHint")}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={progress !== null}
          onClick={() => input.current?.click()}
        >
          <UploadIcon /> {progress !== null ? `${st("uploading")} ${progress}%` : st("upload")}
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
      </div>
      {item.documents.length > 0 && (
        <ul className="flex flex-col divide-y text-sm">
          {item.documents.map((doc) => (
            <li key={doc.id} className="flex items-center gap-2 py-1.5">
              <FileTextIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              <button
                type="button"
                onClick={() => void open(doc)}
                className="min-w-0 flex-1 truncate text-left hover:text-(--crm-accent) hover:underline"
                title={st("open")}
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
                aria-label={`${st("removeDocument")}: ${doc.name}`}
                onClick={() => {
                  if (window.confirm(st("confirmRemoveDocument")))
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
          ? st("privateNote")
          : store.provider === "local"
            ? st("localNote")
            : null}
      </p>
    </section>
  );
}
