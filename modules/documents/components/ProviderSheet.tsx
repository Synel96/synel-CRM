import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { accentButton } from "@/components/crm/Page";
import { t } from "@/src/crm/i18n";
import { dt } from "../i18n";
import { setProvider } from "../logic";
import { configProvider, providerKeys, providerLabel } from "../settings";
import type { Provider } from "../types";
import { useDocuments } from "../useDocuments";
import { Field } from "./Editors";

function ProviderForm({ initial, onDone }: { initial: Provider; onDone: () => void }) {
  const { update } = useDocuments();
  const [values, setValues] = useState(initial);
  const defaults = configProvider();
  return (
    <form
      className="flex flex-col gap-4 px-4 pb-6"
      onSubmit={(e) => {
        e.preventDefault();
        update((d) => setProvider(d, values));
        onDone();
      }}
    >
      <p className="text-muted-foreground text-xs">{dt("providerHint")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {providerKeys().map((key) => (
          <Field
            key={key}
            id={`provider-${key}`}
            label={providerLabel(key)}
            hint={`{{provider.${key}}}`}
          >
            <Input
              id={`provider-${key}`}
              value={values[key] ?? ""}
              placeholder={defaults[key]}
              onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" className={accentButton}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

/** A kiállító (saját cég) adatai a dokumentumokhoz. */
export function ProviderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { docs } = useDocuments();
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{dt("provider")}</SheetTitle>
          <SheetDescription className="sr-only">{dt("providerHint")}</SheetDescription>
        </SheetHeader>
        {open && <ProviderForm initial={docs.provider} onDone={onClose} />}
      </SheetContent>
    </Sheet>
  );
}
