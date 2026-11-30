import { CheckIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { dt } from "../i18n";
import { variableCatalog } from "../settings";
import { FIELD_TYPES, type TemplateField } from "../types";

/** Fülek (Kitöltés / Szöveg / Előnézet). */
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { id: T; label: string }[];
}) {
  return (
    <div role="tablist" className="bg-muted inline-flex w-fit gap-1 rounded-lg p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "rounded-md px-3 py-1 text-sm",
            value === t.id
              ? "bg-background font-medium shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Field({
  id,
  label,
  hint,
  children,
  wide,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", wide && "sm:col-span-2")}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}

/** Egy sablonmező kitöltése a típusának megfelelő beviteli mezővel. */
export function FieldInput({
  field,
  value,
  onChange,
}: {
  field: TemplateField;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = `doc-field-${field.key}`;
  return (
    <Field id={id} label={field.label} wide={field.type === "textarea"}>
      {field.type === "textarea" ? (
        <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input
          id={id}
          type={field.type === "date" ? "date" : "text"}
          inputMode={field.type === "money" ? "numeric" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/** A sablon saját mezőinek szerkesztése (kulcs, felirat, típus, alapérték). */
export function FieldsEditor({
  fields,
  onChange,
}: {
  fields: TemplateField[];
  onChange: (fields: TemplateField[]) => void;
}) {
  const set = (i: number, patch: Partial<TemplateField>) =>
    onChange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h3 className="text-sm font-semibold">{dt("fields")}</h3>
        <p className="text-muted-foreground text-xs">{dt("fieldsHint")}</p>
      </div>
      {fields.map((f, i) => (
        <div
          key={i}
          className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1.4fr_1fr_1fr_auto]"
        >
          <Field id={`fk-${i}`} label={dt("fieldKey")}>
            <Input
              id={`fk-${i}`}
              value={f.key}
              onChange={(e) => set(i, { key: e.target.value.replace(/[^\w]/g, "") })}
              className="font-mono text-xs"
            />
          </Field>
          <Field id={`fl-${i}`} label={dt("fieldLabel")}>
            <Input
              id={`fl-${i}`}
              value={f.label}
              onChange={(e) => set(i, { label: e.target.value })}
            />
          </Field>
          <Field id={`ft-${i}`} label={dt("fieldType")}>
            <NativeSelect
              id={`ft-${i}`}
              value={f.type}
              onChange={(e) => set(i, { type: e.target.value as TemplateField["type"] })}
            >
              {FIELD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {dt(`fieldType.${t}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id={`fd-${i}`} label={dt("fieldDefault")}>
            <Input
              id={`fd-${i}`}
              value={f.default}
              placeholder={f.type === "date" ? "+6m" : undefined}
              onChange={(e) => set(i, { default: e.target.value })}
            />
          </Field>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${dt("removeField")}: ${f.label || f.key}`}
            onClick={() => onChange(fields.filter((_, j) => j !== i))}
          >
            <Trash2Icon className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() =>
          onChange([
            ...fields,
            { key: `field${fields.length + 1}`, label: "", type: "text", default: "" },
          ])
        }
      >
        <PlusIcon /> {dt("addField")}
      </Button>
    </section>
  );
}

/** A használható változók listája; kattintásra a {{kulcs}} a vágólapra kerül. */
export function VariableHelp({ fields }: { fields: TemplateField[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">{dt("variables")}</summary>
      <p className="text-muted-foreground mt-1 text-xs">{dt("variablesHint")}</p>
      <div className="mt-2 flex flex-col gap-2">
        {variableCatalog(fields).map((g) => (
          <div key={g.group}>
            <p className="text-muted-foreground text-xs">{g.group}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {g.vars.map((v) => {
                const token = `{{${v.key}}}`;
                return (
                  <button
                    key={v.key}
                    type="button"
                    title={v.label}
                    onClick={() => {
                      void navigator.clipboard?.writeText(token);
                      setCopied(v.key);
                    }}
                    className="bg-muted hover:bg-accent inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs"
                  >
                    {copied === v.key && <CheckIcon className="size-3" aria-label={dt("copied")} />}
                    {token}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
