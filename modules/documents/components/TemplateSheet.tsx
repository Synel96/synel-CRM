import { CopyIcon, FilePlusIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { MarkdownEditor } from "@/components/crm/MarkdownEditor";
import { accentButton } from "@/components/crm/Page";
import { t } from "@/src/crm/i18n";
import { useCan } from "@/src/crm/permissions";
import type { Id } from "@/src/crm/types";
import { dt } from "../i18n";
import { allTemplates, removeTemplate, saveTemplate, type TemplateInput } from "../logic";
import { builtInTemplates, templateAsDocument } from "../settings";
import { DOC_KINDS, type DocKind } from "../types";
import { useDocuments } from "../useDocuments";
import { Field, FieldsEditor, Tabs, VariableHelp } from "./Editors";
import { DocumentPreview, useDocumentHtml } from "./Preview";

export type TemplateTarget = { mode: "new"; from?: TemplateInput } | { mode: "edit"; id: Id };

const EMPTY: TemplateInput = {
  name: "",
  kind: "offer",
  title: "",
  headerMeta: "",
  fields: [],
  body: "",
};

const inputOf = ({ name, kind, title, headerMeta, fields, body }: TemplateInput) => ({
  name,
  kind,
  title,
  headerMeta,
  fields,
  body,
});

type Tab = "text" | "fields" | "preview";

function TemplateEditor({
  id,
  initial,
  builtIn,
  modified,
  onDone,
  onUse,
  onDuplicate,
  onDirty,
}: {
  id: Id | null;
  initial: TemplateInput;
  builtIn: boolean;
  modified: boolean;
  onDone: () => void;
  onUse: (id: Id) => void;
  onDuplicate: (from: TemplateInput) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const canDelete = useCan("delete");
  const { data, docs, update } = useDocuments();
  const [draft, setDraft] = useState(initial);
  const [tab, setTab] = useState<Tab>("text");
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  const set = (patch: Partial<TemplateInput>) => setDraft((d) => ({ ...d, ...patch }));
  const previewDoc = useMemo(() => {
    const now = new Date().toISOString();
    return templateAsDocument({ ...draft, id: id ?? "new", createdAt: now, updatedAt: now });
  }, [draft, id]);
  const html = useDocumentHtml(previewDoc, data, docs, tab === "preview");

  return (
    <div className="flex flex-col gap-5 px-4 pb-6">
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <Field id="tpl-name" label={dt("name")}>
          <Input
            id="tpl-name"
            required
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </Field>
        <Field id="tpl-kind" label={dt("kind")}>
          <NativeSelect
            id="tpl-kind"
            value={draft.kind}
            onChange={(e) => set({ kind: e.target.value as DocKind })}
          >
            {DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {dt(`kind.${k}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="tpl-title" label={dt("title")} hint={dt("titleHint")}>
          <Input
            id="tpl-title"
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </Field>
        <Field id="tpl-meta" label={dt("headerMeta")} hint={dt("headerMetaHint")}>
          <Textarea
            id="tpl-meta"
            value={draft.headerMeta}
            onChange={(e) => set({ headerMeta: e.target.value })}
            className="min-h-16 font-mono text-xs"
          />
        </Field>
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "text", label: dt("text") },
          { id: "fields", label: dt("fields") },
          { id: "preview", label: dt("preview") },
        ]}
      />
      {tab === "text" && (
        <div className="flex flex-col gap-3">
          <VariableHelp fields={draft.fields} />
          <MarkdownEditor
            id="tpl-body"
            label={dt("body")}
            value={draft.body}
            onChange={(body) => set({ body })}
          />
        </div>
      )}
      {tab === "fields" && (
        <FieldsEditor fields={draft.fields} onChange={(fields) => set({ fields })} />
      )}
      {tab === "preview" && <DocumentPreview html={html} title={draft.name} />}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        {id && canDelete && (!builtIn || modified) && (
          <Button
            variant="ghost"
            className="text-destructive mr-auto"
            onClick={() => {
              if (!window.confirm(builtIn ? `${dt("resetTemplate")}?` : dt("confirmDelete")))
                return;
              update((d) => removeTemplate(d, id));
              onDone();
            }}
          >
            {builtIn ? <RotateCcwIcon /> : <Trash2Icon />}{" "}
            {builtIn ? dt("resetTemplate") : t("common.delete")}
          </Button>
        )}
        {id && (
          <>
            <Button
              variant="outline"
              onClick={() => onDuplicate({ ...draft, name: `${draft.name} ${dt("copySuffix")}` })}
            >
              <CopyIcon /> {dt("duplicate")}
            </Button>
            <Button variant="outline" disabled={dirty} onClick={() => onUse(id)}>
              <FilePlusIcon /> {dt("useTemplate")}
            </Button>
          </>
        )}
        <Button
          className={accentButton}
          disabled={!dirty || !draft.name.trim()}
          onClick={() => {
            update((d) => saveTemplate(d, { ...draft, name: draft.name.trim() }, id).data);
            onDone();
          }}
        >
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}

export function TemplateSheet({
  target,
  onTarget,
  onUse,
}: {
  target: TemplateTarget | null;
  onTarget: (t: TemplateTarget | null) => void;
  onUse: (templateId: Id) => void;
}) {
  const { docs } = useDocuments();
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== null && target !== lastTarget) setLastTarget(target);
  const active = target ?? lastTarget;
  const entry =
    active?.mode === "edit"
      ? allTemplates(docs, builtInTemplates()).find((x) => x.id === active.id)
      : undefined;
  const dirty = useRef(false);
  const close = (force = false) => {
    if (!force && dirty.current && !window.confirm(dt("discard"))) return;
    dirty.current = false;
    onTarget(null);
  };

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-4xl data-[side=right]:sm:max-w-4xl">
        <SheetHeader>
          <SheetTitle>{entry?.name ?? dt("newTemplate")}</SheetTitle>
          <SheetDescription className={entry?.builtIn ? "text-xs" : "sr-only"}>
            {entry?.builtIn
              ? `${dt("builtIn")}${entry.modified ? ` · ${dt("modified")}` : ""}`
              : dt("templates")}
          </SheetDescription>
        </SheetHeader>
        {active && (active.mode === "new" || entry) && (
          <TemplateEditor
            key={
              active.mode === "edit"
                ? `${active.id}:${entry?.updatedAt}`
                : `new:${active.from?.name ?? ""}`
            }
            id={active.mode === "edit" ? active.id : null}
            initial={entry ? inputOf(entry) : (active.mode === "new" && active.from) || EMPTY}
            builtIn={!!entry?.builtIn}
            modified={!!entry?.modified}
            onDirty={(d) => (dirty.current = d)}
            onDone={() => close(true)}
            onUse={(id) => {
              close(true);
              onUse(id);
            }}
            onDuplicate={(from) => {
              dirty.current = false;
              onTarget({ mode: "new", from });
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
