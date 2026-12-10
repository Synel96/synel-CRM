/*
 * Ingatlan: részletező oldal (PropertyDetail) és szerkesztő / új ingatlan
 * modal (PropertyDialog).
 */
import { PencilIcon } from "lucide-react";
import { useState } from "react";
import crmConfig from "@/crm.config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActivityLog } from "@/components/crm/ActivityLog";
import { AsideCard, DetailLayout } from "@/components/crm/DetailLayout";
import { PhotoManager } from "@/components/crm/PhotoManager";
import { RecordDialog } from "@/components/crm/RecordDialog";
import { RecordForm } from "@/components/crm/RecordForm";
import { RecordView } from "@/components/crm/RecordView";
import { recordHref } from "@/components/crm/useUrlTarget";
import { useSticky } from "@/components/crm/useSticky";
import { fromFormValues, toFormValues } from "@/src/crm/fields";
import { formatMoney, navLabel, t } from "@/src/crm/i18n";
import { folderSegment } from "@/src/crm/media";
import { contactName } from "@/src/crm/operations";
import type { Id } from "@/src/crm/types";
import { propertyFields } from "../fields";
import { formatPrice } from "../format";
import { rt } from "../i18n";
import {
  generateOwnId,
  matchingSearches,
  removeProperty,
  saveProperty,
  shortAddress,
  validateOwnId,
} from "../logic";
import { MAX_PHOTOS, type Property } from "../types";
import { useRealEstate } from "../useRealEstate";
import { StatusBadge } from "./PropertyCard";
import {
  CommissionSummary,
  InterestedContacts,
  PriceHistory,
  PropertyDeals,
  PropertyViewings,
  Section,
} from "./PropertySections";

export type PropertyTarget = { mode: "new"; ownerContactId?: Id } | { mode: "edit"; id: Id };

type DialogProps = {
  target: PropertyTarget | null;
  onClose: () => void;
  /** Új ingatlan mentése után (pl. a részletező oldal megnyitása). */
  onCreated?: (id: Id) => void;
  onDeleted?: () => void;
};

/** Ingatlan szerkesztése vagy felvétele modalban. */
export function PropertyDialog({ target, onClose, onCreated, onDeleted }: DialogProps) {
  const { data, re, update } = useRealEstate();
  const active = useSticky(target);
  const property =
    active?.mode === "edit" ? (re.properties.find((p) => p.id === active.id) ?? null) : null;
  const fields = propertyFields(data);
  const source: object | null =
    property ??
    (active?.mode === "new"
      ? {
          custom: {},
          listingType: "sale",
          propertyType: "flat",
          status: "draft",
          hideAddress: true,
          ownerContactId: active.ownerContactId ?? null,
          ownId: generateOwnId(re.properties),
        }
      : null);

  return (
    <RecordDialog
      open={target !== null}
      onClose={onClose}
      size="lg"
      title={
        property
          ? `${t("common.edit")}: ${property.title}`
          : `${t("common.new")}: ${rt("nav.properties").toLowerCase()}`
      }
    >
      {source && (
        <RecordForm
          key={property?.id ?? "new"}
          fields={fields}
          initialValues={toFormValues(source as Record<string, unknown>, fields)}
          onCancel={onClose}
          extraValidate={(values): Record<string, string> => {
            const err = validateOwnId(String(values.ownId).trim(), re.properties, property?.id);
            return err ? { ownId: rt(err === "format" ? "f.ownIdFormat" : "f.ownIdTaken") } : {};
          }}
          onDelete={
            property
              ? () => {
                  update((d, core) => removeProperty(d, core, property.id));
                  onClose();
                  onDeleted?.();
                }
              : undefined
          }
          onSubmit={(values) => {
            const patch = fromFormValues(values, fields) as Partial<Property>;
            const input = {
              ...(property ?? { photos: [] }),
              ...patch,
              ownId: String(patch.ownId).trim(),
              custom: { ...property?.custom, ...patch.custom },
            } as Property;
            let createdId = null as Id | null;
            update((d) => {
              const res = saveProperty(d, input, property?.id ?? null);
              createdId = res.property.id;
              return res.data;
            });
            onClose();
            if (!property && createdId) onCreated?.(createdId);
          }}
        />
      )}
    </RecordDialog>
  );
}

type DetailProps = { id: Id; onBack: () => void };

/** Az ingatlan részletező oldala. */
export function PropertyDetail({ id, onBack }: DetailProps) {
  const { data, re, update } = useRealEstate();
  const [editing, setEditing] = useState(false);
  const property = re.properties.find((p) => p.id === id) ?? null;
  const backLabel = navLabel("properties", rt("nav.properties"));
  if (!property)
    return <DetailLayout backHref="/properties" backLabel={backLabel} title="" missing />;
  const owner = data.contacts.find((c) => c.id === property.ownerContactId);

  return (
    <DetailLayout
      backHref="/properties"
      backLabel={backLabel}
      title={property.title}
      meta={
        <>
          <StatusBadge status={property.status} />
          <Badge variant="outline">{rt(`listing.${property.listingType}`)}</Badge>
          <span className="text-foreground font-semibold tabular-nums">
            {formatPrice(property)}
          </span>
          <span>{shortAddress(property)}</span>
          <span className="font-mono text-xs">{property.ownId}</span>
          {owner && (
            <a href={recordHref("/contacts", owner.id)} className="hover:underline">
              {rt("f.owner").split(" (")[0]}: {contactName(owner, crmConfig.locale)}
            </a>
          )}
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <PencilIcon /> {t("common.edit")}
        </Button>
      }
      aside={
        <>
          <AsideCard>
            <CommissionSummary property={property} />
          </AsideCard>
          <AsideCard>
            <PhotoManager
              photos={property.photos}
              max={MAX_PHOTOS}
              title={rt("photos.propertyTitle")}
              folder={`${crmConfig.media.folder}/properties/${folderSegment(property.ownId)}`}
              onAdd={(photos) =>
                // A legfrissebb adatra fűzünk, így a párhuzamos feltöltések nem vesznek el.
                update((d) => {
                  const current = d.properties.find((p) => p.id === property.id);
                  if (!current) return d;
                  const next = [...current.photos, ...photos].slice(0, MAX_PHOTOS);
                  return saveProperty(d, { ...current, photos: next }, current.id).data;
                })
              }
              onChange={(photos) =>
                update((d) => {
                  const current = d.properties.find((p) => p.id === property.id);
                  return current ? saveProperty(d, { ...current, photos }, current.id).data : d;
                })
              }
            />
          </AsideCard>
          {property.priceHistory.length > 1 && (
            <AsideCard>
              <PriceHistory property={property} />
            </AsideCard>
          )}
        </>
      }
    >
      <RecordView
        fields={propertyFields(data)}
        record={property as unknown as Record<string, unknown>}
      />
      <InterestedContacts property={property} />
      <Interested property={property} />
      <PropertyViewings property={property} />
      <PropertyDeals property={property} />
      <ActivityLog related={{ type: "property", id: property.id }} />
      <PropertyDialog
        target={editing ? { mode: "edit", id: property.id } : null}
        onClose={() => setEditing(false)}
        onDeleted={onBack}
      />
    </DetailLayout>
  );
}

function Interested({ property }: { property: Property }) {
  const { data, re } = useRealEstate();
  const found = matchingSearches(re, property);
  const name = (id: Id | null) => {
    const c = data.contacts.find((x) => x.id === id);
    return c ? contactName(c, crmConfig.locale) : t("common.none");
  };
  return (
    <Section title={rt("match.interested")} count={found.length}>
      {found.length === 0 ? (
        <p className="text-muted-foreground text-sm">{rt("match.none")}</p>
      ) : (
        <ul className="divide-y text-sm">
          {found.map((s) => (
            <li key={s.id} className="flex justify-between gap-3 py-1.5">
              <a href={recordHref("/searches", s.id)} className="hover:underline">
                {name(s.contactId)}
              </a>
              <span className="text-muted-foreground">
                {s.priceMax !== null ? `≤ ${formatMoney(s.priceMax)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
