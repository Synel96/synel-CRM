import { EraserIcon } from "lucide-react";
import { useId, useState } from "react";
import { accentButton } from "./Page";
import { Button } from "@/components/ui/button";
import { HelpTip } from "@/components/ui/help-tip";
import { MarkdownEditor } from "./MarkdownEditor";
import { QuickCreate } from "./QuickCreate";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { t } from "@/src/crm/i18n";
import { useCan } from "@/src/crm/permissions";
import { langKey, validate, type FormField, type FormValues } from "@/src/crm/fields";

type Props = {
  fields: FormField[];
  initialValues: FormValues;
  onSubmit: (values: FormValues) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  /** Plusz ellenőrzés (pl. egyediség): mezőnév → hibaüzenet. */
  extraValidate?: (values: FormValues) => Record<string, string>;
};

const INPUT_TYPE: Record<string, string> = {
  text: "text",
  email: "email",
  phone: "tel",
  url: "url",
  date: "date",
  datetime: "datetime-local",
  number: "text",
  money: "text",
};

export function RecordForm({
  fields,
  initialValues,
  onSubmit,
  onCancel,
  onDelete,
  extraValidate,
}: Props) {
  // Törölni csak az oldal területén teljes joggal lehet (pl. alkalmazott nem).
  const canDelete = useCan("delete");
  const [values, setValues] = useState<FormValues>(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formId = useId();

  const set = (name: string, value: string | boolean) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors(({ [name]: _removed, ...rest }) => rest);
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const errs = { ...extraValidate?.(values), ...validate(values, fields) };
        setErrors(errs);
        if (Object.keys(errs).length === 0) onSubmit(values);
      }}
    >
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `${formId}-${f.name}`;
          if (f.languages) {
            return (
              <LocalizedField
                key={f.name}
                field={f}
                id={id}
                values={values}
                errors={errors}
                onChange={set}
              />
            );
          }
          const error = errors[f.name];
          const value = values[f.name];
          return (
            <div key={f.name} className={cn("flex flex-col gap-1.5", f.wide && "sm:col-span-2")}>
              {f.type === "boolean" ? (
                <span className="flex items-center gap-1.5">
                  <label htmlFor={id} className="flex items-center gap-2 text-sm">
                    <input
                      id={id}
                      type="checkbox"
                      checked={value === true}
                      onChange={(e) => set(f.name, e.target.checked)}
                      className="size-4 accent-(--crm-accent)"
                    />
                    {f.label}
                  </label>
                  {f.help && <HelpTip label={f.label}>{f.help}</HelpTip>}
                </span>
              ) : (
                <>
                  {/* A súgógomb a <label>-en kívül van, különben a kattintás a mezőre ugrana. */}
                  <span className="flex items-center gap-1.5">
                    <Label htmlFor={id}>
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </Label>
                    {f.help && <HelpTip label={f.label}>{f.help}</HelpTip>}
                    {CLEARABLE.has(f.type) && String(value ?? "") !== "" && (
                      <ClearButton label={f.label} onClear={() => set(f.name, "")} />
                    )}
                  </span>
                  <FieldInput field={f} id={id} value={String(value ?? "")} onChange={set} />
                  {f.quickCreate && (
                    <QuickCreate
                      def={f.quickCreate}
                      form={values}
                      onCreated={(newId) => set(f.name, newId)}
                    />
                  )}
                </>
              )}
              {f.hint && !error && <p className="text-muted-foreground text-xs">{f.hint}</p>}
              {error && <p className="text-destructive text-xs">{error}</p>}
            </div>
          );
        })}
      </div>

      {/* Ragadós műveletsáv: hosszú űrlapnál is mindig kéznél a Mentés. */}
      <div className="bg-popover/85 sticky -bottom-4 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 border-t px-4 py-3 backdrop-blur">
        <Button type="submit" className={accentButton}>
          {t("common.save")}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
        {onDelete && canDelete && (
          <Button
            type="button"
            variant="destructive"
            className="ml-auto"
            onClick={() => {
              if (window.confirm(t("common.confirmDelete"))) onDelete();
            }}
          >
            {t("common.delete")}
          </Button>
        )}
      </div>
    </form>
  );
}

/** Többnyelvű mező: nyelvi fülek, alattuk az aktív nyelv beviteli mezője. */
/** Hosszabb szöveges mezők: egy gombbal kiüríthetők (pl. új leírás bemásolása előtt). */
const CLEARABLE = new Set(["textarea", "markdown"]);

function ClearButton({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`${t("common.clear")}: ${label}`}
      title={t("common.clearHint")}
      className="text-muted-foreground hover:text-destructive inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs transition-colors"
    >
      <EraserIcon className="size-3.5" aria-hidden />
      {t("common.clear")}
    </button>
  );
}

function LocalizedField({
  field: f,
  id,
  values,
  errors,
  onChange,
}: {
  field: FormField;
  id: string;
  values: FormValues;
  errors: Record<string, string>;
  onChange: (name: string, value: string) => void;
}) {
  const languages = f.languages ?? [];
  const [active, setActive] = useState(languages[0]);
  const key = langKey(f.name, active);
  // Az aktív nyelv hibája, különben az első hibás nyelvé (nyelvjelzéssel).
  const errorLang = errors[key] ? active : languages.find((l) => errors[langKey(f.name, l)]);
  const error = errorLang
    ? `${errorLang === active ? "" : `${errorLang.toUpperCase()}: `}${errors[langKey(f.name, errorLang)]}`
    : undefined;
  const filled = (lang: string) => String(values[langKey(f.name, lang)] ?? "").trim() !== "";
  return (
    <div className={cn("flex flex-col gap-1.5", f.wide && "sm:col-span-2")}>
      <span className="flex flex-wrap items-center gap-1.5">
        <Label htmlFor={`${id}-${active}`}>
          {f.label}
          <span className="sr-only"> ({active.toUpperCase()})</span>
          {f.required && <span className="text-destructive"> *</span>}
        </Label>
        {f.help && <HelpTip label={f.label}>{f.help}</HelpTip>}
        {CLEARABLE.has(f.type) && filled(active) && (
          <ClearButton
            label={`${f.label} (${active.toUpperCase()})`}
            onClear={() => onChange(key, "")}
          />
        )}
        <span role="tablist" aria-label={f.label} className="ml-auto flex gap-1">
          {languages.map((lang) => (
            <button
              key={lang}
              type="button"
              role="tab"
              aria-selected={lang === active}
              onClick={() => setActive(lang)}
              className={cn(
                "rounded-md border px-2 py-0.5 text-xs font-medium uppercase transition-colors",
                lang === active
                  ? "border-transparent bg-(--crm-accent) text-white"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              {lang}
              {!filled(lang) && <span className="sr-only"> (üres)</span>}
              {!filled(lang) && lang !== active && <span aria-hidden> ·</span>}
            </button>
          ))}
        </span>
      </span>
      <FieldInput
        key={active}
        field={{ ...f, name: key, label: `${f.label} (${active.toUpperCase()})` }}
        id={`${id}-${active}`}
        value={String(values[key] ?? "")}
        onChange={onChange}
      />
      {f.hint && !error && <p className="text-muted-foreground text-xs">{f.hint}</p>}
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}

function FieldInput({
  field: f,
  id,
  value,
  onChange,
}: {
  field: FormField;
  id: string;
  value: string;
  onChange: (name: string, value: string) => void;
}) {
  if (f.type === "markdown") {
    return (
      <MarkdownEditor
        id={id}
        label={f.label}
        value={value}
        onChange={(v) => onChange(f.name, v)}
        images={f.images}
      />
    );
  }
  if (f.type === "textarea") {
    return <Textarea id={id} value={value} onChange={(e) => onChange(f.name, e.target.value)} />;
  }
  if (f.type === "select" || f.type === "relation") {
    return (
      <NativeSelect id={id} value={value} onChange={(e) => onChange(f.name, e.target.value)}>
        {(f.type === "relation" || !f.required) && <option value="">{t("common.none")}</option>}
        {f.type === "select" && f.required && value === "" && <option value="" disabled />}
        {f.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    );
  }
  if (f.type === "tags") {
    const selected = value
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const toggle = (tag: string) => {
      const next = selected.includes(tag) ? selected.filter((x) => x !== tag) : [...selected, tag];
      onChange(f.name, next.join(", "));
    };
    return (
      <div className="flex flex-col gap-2">
        {f.options && f.options.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {f.options.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={selected.includes(o.value)}
                onClick={() => toggle(o.value)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                  selected.includes(o.value)
                    ? "border-transparent bg-(--crm-accent) text-white"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        {!f.optionsOnly && (
          <Input id={id} value={value} onChange={(e) => onChange(f.name, e.target.value)} />
        )}
      </div>
    );
  }
  return (
    <Input
      id={id}
      type={INPUT_TYPE[f.type] ?? "text"}
      inputMode={f.type === "number" || f.type === "money" ? "decimal" : undefined}
      value={value}
      onChange={(e) => onChange(f.name, e.target.value)}
    />
  );
}
