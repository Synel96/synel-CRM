import { PencilIcon, PrinterIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import crmConfig from "@/crm.config";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { DetailLayout } from "@/components/crm/DetailLayout";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { useSticky } from "@/components/crm/useSticky";
import { Documents, folderOf } from "@/components/crm/billing/Documents";
import { MarkdownEditor } from "@/components/crm/MarkdownEditor";
import { accentButton } from "@/components/crm/Page";
import { formatDate, navLabel, t } from "@/src/crm/i18n";
import { useCan } from "@/src/crm/permissions";
import { contactName } from "@/src/crm/operations";
import type { CrmData, Id } from "@/src/crm/types";
import { dt } from "../i18n";
import {
  addClient,
  allTemplates,
  documentFromTemplate,
  emptyNewClient,
  hasNewClient,
  removeDocument,
  saveDocument,
  updateDocument,
  type ClientRef,
  type NewClientInput,
} from "../logic";
import { builtInTemplates } from "../settings";
import {
  ADDON_ID,
  DOC_STATUSES,
  type CrmDocument,
  type DocStatus,
  type DocumentsData,
} from "../types";
import { useDocuments } from "../useDocuments";
import { Field, FieldInput, Tabs, VariableHelp } from "./Editors";
import { DocumentPreview, printHtml, useDocumentHtml } from "./Preview";
import { clientLabel, DocStatusBadge } from "./Widgets";

export type DocumentTarget =
  | { mode: "new"; defaults?: ClientRef & { templateId?: Id } }
  | { mode: "edit"; id: Id };

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);

function clientOptions(core: CrmData) {
  return {
    companies: core.companies.map((c) => ({ value: c.id, label: c.name })).sort(byLabel),
    contacts: core.contacts
      .map((c) => ({ value: c.id, label: contactName(c, crmConfig.locale) }))
      .sort(byLabel),
    deals: core.deals.map((d) => ({ value: d.id, label: d.title })).sort(byLabel),
  };
}

function RelationSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: Id | null;
  options: { value: string; label: string }[];
  onChange: (v: Id | null) => void;
}) {
  return (
    <Field id={id} label={label}>
      <NativeSelect id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{dt("none")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** Ügyfél választása (cég, kapcsolattartó, üzlet) – új és meglévő dokumentumnál is. */
function ClientFields({
  core,
  value,
  onChange,
}: {
  core: CrmData;
  value: ClientRef;
  onChange: (patch: ClientRef) => void;
}) {
  const o = clientOptions(core);
  const contacts =
    value.companyId && o.contacts.length
      ? [
          ...o.contacts.filter(
            (c) => core.contacts.find((x) => x.id === c.value)?.companyId === value.companyId
          ),
          ...o.contacts.filter(
            (c) => core.contacts.find((x) => x.id === c.value)?.companyId !== value.companyId
          ),
        ]
      : o.contacts;
  return (
    <>
      {crmConfig.modules.companies && (
        <RelationSelect
          id="doc-company"
          label={dt("company")}
          value={value.companyId ?? null}
          options={o.companies}
          onChange={(companyId) => {
            // Cégváltáskor a cég első kapcsolattartója kerül be (ha nincs más választva).
            const current = core.contacts.find((c) => c.id === value.contactId);
            const keep = current && (!companyId || current.companyId === companyId);
            const first = companyId ? core.contacts.find((c) => c.companyId === companyId) : null;
            onChange({ companyId, contactId: keep ? value.contactId : (first?.id ?? null) });
          }}
        />
      )}
      <RelationSelect
        id="doc-contact"
        label={dt("contact")}
        value={value.contactId ?? null}
        options={contacts}
        onChange={(contactId) => onChange({ contactId })}
      />
      {crmConfig.modules.deals && (
        <RelationSelect
          id="doc-deal"
          label={dt("deal")}
          value={value.dealId ?? null}
          options={o.deals}
          onChange={(dealId) => onChange({ dealId })}
        />
      )}
    </>
  );
}

/** Új ügyfél adatai közvetlenül az űrlapon: cég és kapcsolattartó. */
function NewClientFields({
  value,
  onChange,
}: {
  value: NewClientInput;
  onChange: (v: NewClientInput) => void;
}) {
  const company = (patch: Partial<NewClientInput["company"]>) =>
    onChange({ ...value, company: { ...value.company, ...patch } });
  const contact = (patch: Partial<NewClientInput["contact"]>) =>
    onChange({ ...value, contact: { ...value.contact, ...patch } });
  const customFields = crmConfig.customFields.company.filter(
    (f) => f.type === "text" || f.type === "number"
  );
  const input = (id: string, label: string, v: string, set: (v: string) => void, type = "text") => (
    <Field key={id} id={id} label={label}>
      <Input id={id} type={type} value={v} onChange={(e) => set(e.target.value)} />
    </Field>
  );
  return (
    <>
      <p className="text-muted-foreground text-xs sm:col-span-2">{dt("newClientHint")}</p>
      {crmConfig.modules.companies && (
        <>
          <h3 className="text-sm font-semibold sm:col-span-2">{dt("company")}</h3>
          {input("nc-company", dt("companyName"), value.company.name, (name) => company({ name }))}
          {input("nc-address", dt("companyAddress"), value.company.address, (address) =>
            company({ address })
          )}
          {input("nc-website", dt("website"), value.company.website, (website) =>
            company({ website })
          )}
          {customFields.map((f) =>
            input(`nc-custom-${f.key}`, f.label, value.company.custom[f.key] ?? "", (v) =>
              company({ custom: { ...value.company.custom, [f.key]: v } })
            )
          )}
        </>
      )}
      <h3 className="text-sm font-semibold sm:col-span-2">{dt("contact")}</h3>
      {input("nc-last", dt("lastName"), value.contact.lastName, (lastName) =>
        contact({ lastName })
      )}
      {input("nc-first", dt("firstName"), value.contact.firstName, (firstName) =>
        contact({ firstName })
      )}
      {input("nc-job", dt("jobTitle"), value.contact.jobTitle, (jobTitle) => contact({ jobTitle }))}
      {input("nc-email", dt("email"), value.contact.email, (email) => contact({ email }), "email")}
      {input("nc-phone", dt("phone"), value.contact.phone, (phone) => contact({ phone }), "tel")}
    </>
  );
}

/** Új dokumentum: sablon + ügyfél választása, majd megnyílik a szerkesztő. */
function NewDocument({
  defaults,
  onCreated,
  onCancel,
}: {
  defaults: ClientRef & { templateId?: Id };
  onCreated: (id: Id) => void;
  onCancel: () => void;
}) {
  const { data, docs, update, store } = useDocuments();
  const templates = allTemplates(docs, builtInTemplates());
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [newClient, setNewClient] = useState<NewClientInput>(emptyNewClient);
  const [error, setError] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState(defaults.templateId ?? templates[0]?.id ?? "");
  const [ref, setRef] = useState<ClientRef>({
    companyId: defaults.companyId ?? null,
    contactId:
      defaults.contactId ??
      (defaults.companyId
        ? (data.contacts.find((c) => c.companyId === defaults.companyId)?.id ?? null)
        : null),
    dealId: defaults.dealId ?? null,
  });
  const template = templates.find((t) => t.id === templateId);
  const client =
    mode === "new"
      ? newClient.company.name.trim() ||
        [newClient.contact.lastName, newClient.contact.firstName]
          .map((x) => x.trim())
          .filter(Boolean)
          .join(" ")
      : clientLabel(data, ref);
  const name = template ? [template.name, client].filter(Boolean).join(" – ") : "";

  if (templates.length === 0) {
    return <p className="text-muted-foreground px-4 text-sm">{dt("noTemplates")}</p>;
  }
  return (
    <form
      className="flex flex-col gap-4 px-4 pb-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!template) return;
        if (mode === "existing") {
          const doc = documentFromTemplate(template, ref, name);
          update((d) => saveDocument(d, doc));
          onCreated(doc.id);
          return;
        }
        if (!hasNewClient(newClient)) {
          setError(dt("newClientRequired"));
          return;
        }
        // Cég, kapcsolattartó és dokumentum egyetlen mentéssel.
        let id = "";
        store.updateAddon<DocumentsData>(ADDON_ID, (d, core) => {
          const added = addClient(core, newClient);
          const doc = documentFromTemplate(
            template,
            { companyId: added.companyId, contactId: added.contactId, dealId: ref.dealId },
            name
          );
          id = doc.id;
          return [saveDocument(d, doc), added.core];
        });
        onCreated(id);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="doc-template" label={dt("template")} wide>
          <NativeSelect
            id="doc-template"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({dt(`kind.${t.kind}`)})
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="sm:col-span-2">
          <Tabs<"existing" | "new">
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
            tabs={[
              { id: "existing", label: dt("existingClient") },
              { id: "new", label: dt("newClient") },
            ]}
          />
        </div>
        {mode === "existing" ? (
          <ClientFields core={data} value={ref} onChange={(p) => setRef((r) => ({ ...r, ...p }))} />
        ) : (
          <NewClientFields
            value={newClient}
            onChange={(v) => {
              setNewClient(v);
              setError(null);
            }}
          />
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" className={accentButton} disabled={!template}>
          {dt("create")}
        </Button>
      </div>
    </form>
  );
}

type Tab = "fill" | "text" | "preview";

/** Egy dokumentum szerkesztése: kitöltés, szöveg, előnézet, PDF. */
/** Az összevetéshez: a feltöltött fájlok és az időbélyeg nem számít módosításnak. */
const editable = ({ documents: _d, updatedAt: _u, ...rest }: CrmDocument) => JSON.stringify(rest);

function EditDocument({
  doc,
  onClose,
  onDirty,
  onDeleted,
}: {
  doc: CrmDocument;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
  onDeleted?: () => void;
}) {
  const { data, docs, update } = useDocuments();
  const canDelete = useCan("delete");
  const [draft, setDraft] = useState(doc);
  const [base, setBase] = useState(doc);
  const [tab, setTab] = useState<Tab>("fill");
  const dirty = editable(draft) !== editable(base);
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  const html = useDocumentHtml(draft, data, docs);
  const set = (patch: Partial<CrmDocument>) => setDraft((d) => ({ ...d, ...patch }));

  const save = () => {
    // A feltöltött fájlok listája a tárolt változatból jön (közben is változhatott).
    update((d) =>
      saveDocument(d, {
        ...draft,
        documents: d.documents.find((x) => x.id === draft.id)?.documents ?? draft.documents,
      })
    );
    setBase(draft);
  };

  return (
    <div className="flex flex-col gap-5 px-4 pb-6">
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]">
        <Field id="doc-name" label={dt("name")}>
          <Input id="doc-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field id="doc-status" label={dt("status")}>
          <NativeSelect
            id="doc-status"
            value={draft.status}
            onChange={(e) => set({ status: e.target.value as DocStatus })}
          >
            {DOC_STATUSES.map((s) => (
              <option key={s} value={s}>
                {dt(`status.${s}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="doc-date" label={dt("date")}>
          <Input
            id="doc-date"
            type="date"
            value={draft.date}
            onChange={(e) => set({ date: e.target.value })}
          />
        </Field>
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "fill", label: dt("fill") },
          { id: "text", label: dt("text") },
          { id: "preview", label: dt("preview") },
        ]}
      />

      {tab === "fill" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ClientFields core={data} value={draft} onChange={(p) => set(p)} />
          {draft.fields.map((f) => (
            <FieldInput
              key={f.key}
              field={f}
              value={draft.values[f.key] ?? ""}
              onChange={(v) => set({ values: { ...draft.values, [f.key]: v } })}
            />
          ))}
          <Field id="doc-title" label={dt("title")} hint={dt("titleHint")}>
            <Input
              id="doc-title"
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field id="doc-meta" label={dt("headerMeta")} hint={dt("headerMetaHint")}>
            <Textarea
              id="doc-meta"
              value={draft.headerMeta}
              onChange={(e) => set({ headerMeta: e.target.value })}
              className="min-h-16 font-mono text-xs"
            />
          </Field>
        </div>
      )}
      {tab === "text" && (
        <div className="flex flex-col gap-3">
          <VariableHelp fields={draft.fields} />
          <MarkdownEditor
            id="doc-body"
            label={dt("body")}
            value={draft.body}
            onChange={(body) => set({ body })}
          />
        </div>
      )}
      {tab === "preview" && <DocumentPreview html={html} title={draft.name} />}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        {canDelete ? (
          <Button
            variant="ghost"
            className="text-destructive mr-auto"
            onClick={() => {
              if (!window.confirm(dt("confirmDelete"))) return;
              update((d) => removeDocument(d, doc.id));
              onClose();
              onDeleted?.();
            }}
          >
            <Trash2Icon /> {t("common.delete")}
          </Button>
        ) : (
          <span className="mr-auto" />
        )}
        <span className="text-muted-foreground text-xs" aria-live="polite">
          {dirty ? dt("unsaved") : dt("saved")}
        </span>
        <Button
          variant="outline"
          disabled={!html}
          title={dt("printHint")}
          onClick={() => html && printHtml(html)}
        >
          <PrinterIcon /> {dt("print")}
        </Button>
        <Button className={accentButton} disabled={!dirty} onClick={save}>
          {dt("save")}
        </Button>
      </div>
      <p className="text-muted-foreground -mt-3 text-right text-xs">{dt("printHint")}</p>
    </div>
  );
}

/**
 * Dokumentum modal: újnál sablon- és ügyfélválasztás, meglévőnél a szerkesztő
 * (kitöltés, szöveg, előnézet). Mentetlen változásnál bezárás előtt rákérdez.
 */
export function DocumentDialog({
  target,
  onTarget,
  onCreated,
  onDeleted,
}: {
  target: DocumentTarget | null;
  onTarget: (t: DocumentTarget | null) => void;
  /** Új dokumentum létrejöttekor (pl. a részletező oldalra lép); nélküle a modal szerkesztőre vált. */
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
}) {
  const { docs } = useDocuments();
  const active = useSticky(target);
  const doc = active?.mode === "edit" ? docs.documents.find((d) => d.id === active.id) : undefined;
  const dirty = useRef(false);
  const close = () => {
    if (dirty.current && !window.confirm(dt("discard"))) return;
    dirty.current = false;
    onTarget(null);
  };

  return (
    <RecordDialog
      open={target !== null}
      onClose={close}
      size={doc ? "xl" : "lg"}
      title={doc ? `${t("common.edit")}: ${doc.name}` : dt("newDocument")}
    >
      {active?.mode === "new" && (
        <NewDocument
          key={JSON.stringify(active.defaults ?? {})}
          defaults={active.defaults ?? {}}
          onCancel={close}
          onCreated={(id) => (onCreated ? onCreated(id) : onTarget({ mode: "edit", id }))}
        />
      )}
      {doc && (
        <EditDocument
          key={doc.id}
          doc={doc}
          onClose={() => {
            dirty.current = false;
            onTarget(null);
          }}
          onDirty={(d) => (dirty.current = d)}
          onDeleted={onDeleted}
        />
      )}
    </RecordDialog>
  );
}

/** A dokumentum részletező oldala: előnézet, nyomtatás, mellékletek. */
export function DocumentDetail({ id, onBack }: { id: Id; onBack: () => void }) {
  const { data, docs, update } = useDocuments();
  // Új dokumentum után (`?edit=1`) rögtön a szerkesztő nyílik.
  const [editing, setEditing] = useState(
    () => typeof window !== "undefined" && new URL(window.location.href).searchParams.has("edit")
  );
  const stopEditing = () => {
    setEditing(false);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("edit")) return;
    url.searchParams.delete("edit");
    window.history.replaceState(window.history.state, "", url);
  };
  const doc = docs.documents.find((d) => d.id === id) ?? null;
  const html = useDocumentHtml(doc, data, docs);
  const backLabel = navLabel("documents", dt("documents"));
  if (!doc) return <DetailLayout backHref="/documents" backLabel={backLabel} title="" missing />;
  return (
    <DetailLayout
      backHref="/documents"
      backLabel={backLabel}
      title={doc.name}
      meta={
        <>
          <DocStatusBadge status={doc.status} />
          <span>{clientLabel(data, doc)}</span>
          {doc.date && <span>{formatDate(doc.date)}</span>}
        </>
      }
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={!html}
            title={dt("printHint")}
            onClick={() => html && printHtml(html)}
          >
            <PrinterIcon /> {dt("print")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon /> {t("common.edit")}
          </Button>
        </>
      }
    >
      <DocumentPreview html={html} title={doc.name} />
      <Documents
        item={doc}
        title={dt("attachments")}
        hint={dt("attachmentsHint")}
        folder={folderOf("documents", doc)}
        onChange={(fn) =>
          update((d) =>
            updateDocument(d, doc.id, (x) => ({
              ...x,
              documents: fn(x.documents),
              updatedAt: new Date().toISOString(),
            }))
          )
        }
      />
      <DocumentDialog
        target={editing ? { mode: "edit", id: doc.id } : null}
        onTarget={(next) => (next?.mode === "edit" ? setEditing(true) : stopEditing())}
        onDeleted={onBack}
      />
    </DetailLayout>
  );
}
