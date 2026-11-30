/*
 * Dokumentumok bővítmény: árajánlat-, szerződés- és egyéb sablonok
 * {{változókkal}}, ügyfelenként kitölthető és átírható dokumentumok, közös,
 * a configban megadott fejléccel; nyomtatás / mentés PDF-ként a böngészőből.
 *
 * Bekapcsolás: crm.config.ts → addons: [..., "documents"]
 * Beállítás: addonSettings: { documents: { letterhead, provider, templates } }
 * (részletek: modules/documents/settings.ts)
 */
import { FileTextIcon } from "lucide-react";
import { defineAddon } from "@/src/crm/addons";
import { CompanyDocuments, ContactDocuments } from "./components/Widgets";
import { dt } from "./i18n";
import { documentsOf, emptyDocuments, normalizeDocuments, onCoreRemove } from "./logic";
import { ADDON_ID, type DocumentsData } from "./types";

export default defineAddon<DocumentsData>({
  id: ADDON_ID,
  name: dt("nav.documents"),
  group: "business",
  nav: () => [
    { id: "documents", href: "/documents", label: dt("nav.documents"), icon: FileTextIcon },
  ],
  emptyData: emptyDocuments,
  normalize: normalizeDocuments,
  onCoreRemove,
  relatedLabel: (data, ref) =>
    ref.type === "document" ? data.documents.find((d) => d.id === ref.id)?.name : undefined,
  relatedHref: (ref) =>
    ref.type === "document" ? `/documents?id=${encodeURIComponent(ref.id)}` : undefined,
  summary: (data) => [
    { label: dt("documents"), count: data.documents.length },
    { label: dt("templates"), count: data.templates.length },
  ],
  recordStats: (data, _core, ref) =>
    ref.type === "contact" || ref.type === "company" || ref.type === "deal"
      ? [
          {
            label: dt("documents").toLowerCase(),
            count: documentsOf(data, {
              contactId: ref.type === "contact" ? ref.id : undefined,
              companyId: ref.type === "company" ? ref.id : undefined,
              dealId: ref.type === "deal" ? ref.id : undefined,
            }).length,
          },
        ]
      : [],
  ContactPanel: ContactDocuments,
  CompanyPanel: CompanyDocuments,
});
