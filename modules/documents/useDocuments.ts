import { useCrm } from "@/src/crm/store";
import { emptyDocuments } from "./logic";
import { ADDON_ID, type DocumentsData } from "./types";

/** A bővítmény adatai + módosító függvény (a CRM store-ra épül). */
export function useDocuments() {
  const crm = useCrm();
  const docs = (crm.data.addons[ADDON_ID] as DocumentsData | undefined) ?? emptyDocuments();
  const update = (fn: (data: DocumentsData) => DocumentsData) =>
    crm.store.updateAddon<DocumentsData>(ADDON_ID, fn);
  return { ...crm, docs, update };
}
