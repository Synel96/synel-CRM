/*
 * „+ Új kapcsolat” / „+ Új cég” a kapcsolat-mezők alatt (pl. az üzlet
 * űrlapján új ügyfél felvétele anélkül, hogy el kellene hagyni az űrlapot).
 */
import crmConfig from "@/crm.config";
import type { FormField } from "@/src/crm/fields";
import { t } from "@/src/crm/i18n";
import type { CrmStore } from "@/src/crm/store";

export function withQuickCreate(fields: FormField[], store: CrmStore): FormField[] {
  return fields.map((f) => {
    if (f.type !== "relation") return f;
    if (f.name === "contactId") {
      return {
        ...f,
        quickCreate: {
          label: t("quickCreate.contact"),
          fields: [
            { name: "lastName", label: t("field.lastName"), required: true },
            { name: "firstName", label: t("field.firstName") },
            { name: "email", label: t("field.email"), type: "email" },
            { name: "phone", label: t("field.phone"), type: "tel" },
          ],
          // Ha az űrlapon már van cég választva, az új kapcsolat ahhoz tartozik.
          create: (v, form) =>
            store.create("contacts", {
              lastName: v.lastName ?? "",
              firstName: v.firstName ?? "",
              email: v.email ?? "",
              phone: v.phone ?? "",
              jobTitle: "",
              companyId:
                typeof form.companyId === "string" && form.companyId ? form.companyId : null,
              tags: [],
              notes: "",
              custom: {},
            }).id,
        },
      };
    }
    if (f.name === "companyId" && crmConfig.modules.companies) {
      return {
        ...f,
        quickCreate: {
          label: t("quickCreate.company"),
          fields: [
            { name: "name", label: t("quickCreate.companyName"), required: true },
            { name: "email", label: t("field.email"), type: "email" },
            { name: "phone", label: t("field.phone"), type: "tel" },
          ],
          create: (v) =>
            store.create("companies", {
              name: v.name ?? "",
              email: v.email ?? "",
              phone: v.phone ?? "",
              website: "",
              address: "",
              industry: "",
              notes: "",
              custom: {},
            }).id,
        },
      };
    }
    return f;
  });
}
