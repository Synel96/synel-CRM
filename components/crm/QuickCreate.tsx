import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { t } from "@/src/crm/i18n";
import type { FormValues, QuickCreate as QuickCreateDef } from "@/src/crm/fields";

/** „+ Új …” a kapcsolat-mező alatt: kis űrlap, mentéskor a mező az új rekordra áll. */
export function QuickCreate({
  def,
  form,
  onCreated,
}: {
  def: QuickCreateDef;
  form: FormValues;
  onCreated: (id: string) => void;
}) {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-fit text-(--crm-accent)"
        onClick={() => setOpen(true)}
      >
        <PlusIcon /> {def.label}
      </Button>
    );
  }

  const save = () => {
    const missing = def.fields.find((f) => f.required && !values[f.name]?.trim());
    if (missing) {
      setError(`${missing.label}: ${t("common.required")}`);
      return;
    }
    const trimmed = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
    onCreated(def.create(trimmed, form));
    setValues({});
    setError(null);
    setOpen(false);
  };

  return (
    // Nem <form>: a külső űrlapba ágyazva a beküldés a külsőt mentené.
    <div
      role="group"
      aria-label={def.label}
      className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-3"
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        }
      }}
    >
      <p className="text-sm font-medium">{def.label}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {def.fields.map((f) => {
          const id = `${baseId}-${f.name}`;
          return (
            <div key={f.name} className="flex flex-col gap-1.5">
              <Label htmlFor={id}>
                {f.label}
                {f.required && <span className="text-destructive"> *</span>}
              </Label>
              <Input
                id={id}
                type={f.type ?? "text"}
                value={values[f.name] ?? ""}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.name]: e.target.value }));
                  setError(null);
                }}
              />
            </div>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={save}>
          {t("quickCreate.add")}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
