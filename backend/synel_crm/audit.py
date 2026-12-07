"""The CRM's log: who created, changed, deleted or commented on what, and when.

SyncView calls record_change() for every change it saved; LoginView calls
record_login(). LogView lists the entries for the people allowed to see
them (admins and managers, see crm/roles.py).
"""

import logging
from datetime import timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .conf import setting
from .models import AuditEntry
from .roles import can_view_log
from .views import CrmSessionAuthentication

logger = logging.getLogger(__name__)

# Edits of the same record by the same person within this time are one line.
MERGE_WINDOW = timedelta(minutes=10)
SKIP_KEYS = {"id", "createdAt", "updatedAt"}
MAX_FIELDS = 50
EXCERPT = 200
PAGE = 50
MAX_PAGE = 200


def display_name(user):
    return (user.get_full_name() or user.get_username())[:150] if user else ""


def record_title(collection, record):
    if not isinstance(record, dict):
        return ""
    if collection == "contacts":
        name = " ".join(
            str(record.get(k) or "").strip() for k in ("lastName", "firstName") if str(record.get(k) or "").strip()
        )
        if name:
            return name[:200]
    for key in ("title", "name", "question", "client", "lastName"):
        value = record.get(key)
        if isinstance(value, dict):  # localized text: { hu, en, de }
            value = next((v for v in value.values() if isinstance(v, str) and v.strip()), "")
        if isinstance(value, str) and value.strip():
            return value.strip()[:200]
    if collection == "activities" and isinstance(record.get("body"), str):
        return record["body"].strip()[:80]
    return ""


def changed_fields(before, after):
    """Keys whose value changed (custom fields as "custom.<key>")."""
    if not isinstance(before, dict) or not isinstance(after, dict):
        return []
    keys = []
    for key in after:
        if key in SKIP_KEYS:
            continue
        old, new = before.get(key), after.get(key)
        if key == "custom" and isinstance(old, dict) and isinstance(new, dict):
            keys += [f"custom.{k}" for k in sorted(set(old) | set(new)) if old.get(k) != new.get(k)]
        elif old != new:
            keys.append(key)
    return keys[:MAX_FIELDS]


def activity_detail(record):
    if not isinstance(record, dict):
        return {}
    detail = {}
    if isinstance(record.get("kind"), str):
        detail["kind"] = record["kind"][:20]
    if isinstance(record.get("body"), str):
        detail["excerpt"] = record["body"].strip()[:EXCERPT]
    related = record.get("related")
    if isinstance(related, dict) and isinstance(related.get("type"), str) and isinstance(related.get("id"), str):
        detail["related"] = {"type": related["type"][:50], "id": related["id"][:100]}
    return detail


def record_change(user, collection, record_id, op, before, after):
    """Log one saved change; never lets a logging error fail the sync."""
    try:
        _record_change(user, collection, record_id, op, before, after)
    except Exception:
        logger.exception("Could not log the CRM change %s/%s", collection, record_id)


def _record_change(user, collection, record_id, op, before, after):
    now = timezone.now()
    is_activity = collection == "activities"
    if op == "delete":
        if before is None:
            return  # nothing was there
        action, fields, title = AuditEntry.DELETE, [], record_title(collection, before)
        detail = activity_detail(before) if is_activity else {}
    elif before is None:
        action, fields, title = (
            AuditEntry.COMMENT if is_activity else AuditEntry.CREATE,
            [],
            record_title(collection, after),
        )
        detail = activity_detail(after) if is_activity else {}
    else:
        fields = changed_fields(before, after)
        if not fields:
            return  # saved again unchanged
        action, title = AuditEntry.UPDATE, record_title(collection, after)
        detail = activity_detail(after) if is_activity else {}

    if action == AuditEntry.UPDATE:
        last = (
            AuditEntry.objects.filter(
                user=user, collection=collection, record_id=record_id, at__gte=now - MERGE_WINDOW
            )
            .order_by("-id")
            .first()
        )
        if last is not None and last.action == AuditEntry.UPDATE:
            last.fields = list(dict.fromkeys([*last.fields, *fields]))[:MAX_FIELDS]
            last.at = now
            last.title = title or last.title
            if detail:
                last.detail = detail
            last.save(update_fields=["fields", "at", "title", "detail"])
            return

    AuditEntry.objects.create(
        at=now,
        user=user,
        user_name=display_name(user),
        action=action,
        collection=collection,
        record_id=record_id,
        title=title,
        fields=fields,
        detail=detail,
    )


def record_login(user):
    try:
        AuditEntry.objects.create(
            at=timezone.now(), user=user, user_name=display_name(user), action=AuditEntry.LOGIN
        )
    except Exception:
        logger.exception("Could not log the CRM sign-in")


def entry_json(entry):
    user = entry.user
    profile = getattr(user, "crm_profile", None) if user else None
    return {
        "id": entry.pk,
        "at": entry.at.isoformat(),
        "user": (
            {"id": user.pk, "name": display_name(user), "avatar": getattr(profile, "avatar", "") or ""}
            if user
            else None
        ),
        "userName": entry.user_name,
        "action": entry.action,
        "collection": entry.collection,
        "recordId": entry.record_id,
        "title": entry.title,
        "fields": entry.fields,
        "detail": entry.detail,
    }


class CanViewLog(BasePermission):
    def has_permission(self, request, view):
        return can_view_log(request.user)


def int_param(request, name):
    value = request.query_params.get(name)
    try:
        return int(value) if value not in (None, "") else None
    except ValueError:
        return False


class LogView(APIView):
    """GET ?before=<id>&user=<id>&collection=<name>&action=<a>&limit=<n> → newest first."""

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [CanViewLog]

    def get(self, request):
        days = setting("CRM_LOG_DAYS")
        AuditEntry.objects.filter(at__lt=timezone.now() - timedelta(days=days)).delete()

        before, user, limit = (int_param(request, n) for n in ("before", "user", "limit"))
        if False in (before, user, limit):
            return Response({"detail": "Érvénytelen szűrő."}, status=status.HTTP_400_BAD_REQUEST)
        limit = min(max(limit or PAGE, 1), MAX_PAGE)

        entries = AuditEntry.objects.select_related("user__crm_profile").order_by("-id")
        if before:
            entries = entries.filter(id__lt=before)
        if user:
            entries = entries.filter(user_id=user)
        collection = request.query_params.get("collection")
        if collection:
            entries = entries.filter(collection=collection)
        action = request.query_params.get("action")
        if action:
            entries = entries.filter(action=action)
        page = list(entries[: limit + 1])
        return Response({"entries": [entry_json(e) for e in page[:limit]], "more": len(page) > limit})
