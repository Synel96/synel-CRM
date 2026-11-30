import type { Billable } from "@/src/crm/billing";
import type { Id } from "@/src/crm/types";

export const ADDON_ID = "subscriptions";

export type {
  Billing,
  BillableStatus as SubscriptionStatus,
  PeriodRecord,
  StoredDocument,
} from "@/src/crm/billing";

/** Egy ügyfél egy igénybe vett szolgáltatása (szerződése) vagy egyszeri tétele. */
export interface Subscription extends Billable {
  /** Kapcsolódó tartalmi elem (pl. a Szolgáltatások egyike), ha van. */
  serviceId: Id | null;
  contactId: Id | null;
  companyId: Id | null;
}

export interface SubscriptionsData {
  subscriptions: Subscription[];
}
