"""Collections of the CRM API and where each one is stored.

A collection is a list of records with a string "id" (see the CRM's
src/crm/remote.ts). Each has a handler that loads, upserts and deletes:

- GenericHandler: the CRM's own data, as JSON in CrmRecord.
- MappedHandler: an existing table of the site (services, blog, …); the
  subclasses in crm/mappers.py translate between the CRM record and the row.
"""

from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import CrmLink, CrmRecord


class RecordError(ValueError):
    """A record the handler cannot store; the message is shown in the CRM."""


def iso(value):
    if value is None:
        return None
    return value.isoformat().replace("+00:00", "Z")


def parse_iso(value):
    if not value or not isinstance(value, str):
        return None
    parsed = parse_datetime(value.replace("Z", "+00:00"))
    if parsed is not None and timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


class GenericHandler:
    def __init__(self, collection):
        self.collection = collection

    def load(self):
        return [r.data for r in CrmRecord.objects.filter(collection=self.collection).order_by("id")]

    def current(self, record_id, lock=False):
        """The stored record (for the log and the conflict check), or None."""
        records = CrmRecord.objects.filter(collection=self.collection, record_id=record_id)
        if lock:
            records = records.select_for_update()
        return records.values_list("data", flat=True).first()

    def upsert(self, record_id, record):
        CrmRecord.objects.update_or_create(
            collection=self.collection, record_id=record_id, defaults={"data": record}
        )

    def delete(self, record_id):
        CrmRecord.objects.filter(collection=self.collection, record_id=record_id).delete()


class MappedHandler:
    """Base for a collection stored in one of the site's tables.

    Subclasses set `model` and `prefix` and implement `to_record(obj, extra)`
    and `apply(obj, record)`. Rows without a link get the id "<prefix><pk>"
    the first time the CRM loads them.
    """

    model = None
    prefix = ""
    # Record keys that only the CRM uses; kept in CrmLink.extra.
    extra_keys = ("featured", "seoTitle", "seoDescription", "custom")
    # Changes to the row trigger the site's rebuild through the models'
    # signals; set this when a change would not (e.g. un-approving a review).
    needs_deploy = False

    def __init__(self, collection):
        self.collection = collection

    def queryset(self):
        return self.model.objects.all()

    def _links(self):
        return {link.object_id: link for link in CrmLink.objects.filter(collection=self.collection)}

    def load(self):
        links = self._links()
        records = []
        for obj in self.queryset():
            link = links.get(obj.pk)
            if link is None:
                link = CrmLink.objects.create(
                    collection=self.collection, record_id=f"{self.prefix}{obj.pk}", object_id=obj.pk
                )
            records.append(self._record(obj, link))
        return records

    def _record(self, obj, link):
        record = {
            "id": link.record_id,
            "createdAt": iso(getattr(obj, "created_at", None)) or "1970-01-01T00:00:00Z",
            "updatedAt": iso(getattr(obj, "updated_at", None) or getattr(obj, "created_at", None))
            or "1970-01-01T00:00:00Z",
            "custom": {},
            "featured": False,
            "seoTitle": "",
            "seoDescription": "",
            **{k: v for k, v in (link.extra or {}).items() if k in self.extra_keys},
        }
        record.update(self.to_record(obj, link.extra or {}))
        return record

    def current(self, record_id, lock=False):
        """The record as the CRM would load it (for the log and the conflict check), or None."""
        if lock:
            list(CrmLink.objects.select_for_update().filter(collection=self.collection, record_id=record_id))
        link, obj = self._find(record_id)
        return self._record(obj, link) if obj is not None and link is not None else None

    def _find(self, record_id):
        link = CrmLink.objects.filter(collection=self.collection, record_id=record_id).first()
        if link is None:
            return None, None
        obj = self.model.objects.filter(pk=link.object_id).first()
        return link, obj

    def upsert(self, record_id, record):
        link, obj = self._find(record_id)
        if obj is None:
            obj = self.model()
        extra = self.apply(obj, record) or {}
        extra.update({k: record[k] for k in self.extra_keys if k in record})
        if link is None or link.object_id != obj.pk:
            CrmLink.objects.filter(collection=self.collection, record_id=record_id).delete()
            CrmLink.objects.create(
                collection=self.collection, record_id=record_id, object_id=obj.pk, extra=extra
            )
        else:
            link.extra = extra
            link.save(update_fields=["extra"])

    def delete(self, record_id):
        link, obj = self._find(record_id)
        if obj is not None:
            obj.delete()
        if link is not None:
            link.delete()


# ─── helpers for the mappers ─────────────────────────────────────────────


def text(record, key, max_length=None, required=False, label=None):
    value = record.get(key)
    value = value.strip() if isinstance(value, str) else ""
    if required and not value:
        raise RecordError(f"{label or key}: kötelező mező")
    if max_length and len(value) > max_length:
        raise RecordError(f"{label or key}: legfeljebb {max_length} karakter")
    return value


def localized(record, key, languages=("hu", "en", "de")):
    value = record.get(key)
    if isinstance(value, str):
        value = {languages[0]: value}
    if not isinstance(value, dict):
        value = {}
    return {lang: (value.get(lang) or "").strip() if isinstance(value.get(lang), str) else "" for lang in languages}


def number(record, key, label=None, integer=False, minimum=None, maximum=None):
    value = record.get(key)
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise RecordError(f"{label or key}: érvénytelen szám")
    if integer:
        if int(value) != value:
            raise RecordError(f"{label or key}: egész szám kell")
        value = int(value)
    if (minimum is not None and value < minimum) or (maximum is not None and value > maximum):
        raise RecordError(f"{label or key}: {minimum}–{maximum} közötti szám kell")
    return value


def choice(record, key, choices, default=None, label=None):
    value = record.get(key) or default
    allowed = [c[0] for c in choices]
    if value not in allowed:
        raise RecordError(f"{label or key}: érvénytelen érték ({value})")
    return value


def string_list(record, key):
    value = record.get(key)
    if not isinstance(value, list):
        return []
    return [v.strip() for v in value if isinstance(v, str) and v.strip()]


def is_published(record):
    return record.get("status") == "published"


def sort_order(record, default=0):
    value = record.get("sortOrder")
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else default
