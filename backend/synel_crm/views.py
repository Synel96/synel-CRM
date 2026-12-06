"""The CRM API (/crm-api/): sign-in with the Django users, load and sync.

Only active staff users may use it – the same people who could use the
admin. The session cookie and the CSRF check are Django's own; the CSRF
token is also returned in the JSON body, because the CRM runs on another
subdomain and cannot read the API's cookies.
"""

import hashlib
import json
import logging
import re
import time

from cloudinary.utils import api_sign_request, private_download_url
from django.conf import settings

from django.contrib.auth import authenticate, login, logout
from django.db import transaction
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from django.utils.decorators import method_decorator
from rest_framework import status
from rest_framework.authentication import CSRFCheck, SessionAuthentication
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView


from . import hooks
from .conf import media_folder
from .handlers import GenericHandler, RecordError
from .throttling import CrmThrottle

logger = logging.getLogger(__name__)

COLLECTION_PATTERN = re.compile(r"^[a-z][a-z0-9_-]*(:[a-z0-9_-]+){0,2}$")
ID_PATTERN = re.compile(r"^[A-Za-z0-9@._:-]{1,100}$")
MAX_CHANGES = 500
CORE_COLLECTIONS = ("contacts", "companies", "deals", "tasks", "activities")


def record_version(record):
    """A short fingerprint of a record as the server has it (None: no record).

    The CRM sends back the version it edited ("base"); if the record has
    changed on the server since, the change is refused as a conflict instead
    of silently overwriting someone else's edit.
    """
    if record is None:
        return None
    raw = json.dumps(record, sort_keys=True, ensure_ascii=False, default=str, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def last_editor(collection, record_id):
    from .models import AuditEntry

    entry = (
        AuditEntry.objects.filter(collection=collection, record_id=record_id)
        .exclude(action=AuditEntry.LOGIN)
        .order_by("-id")
        .first()
    )
    return (entry.user_name, entry.at.isoformat()) if entry else ("", None)


def handler_for(collection):
    mapped = hooks.handler_classes().get(collection)
    return mapped(collection) if mapped else GenericHandler(collection)


def session_payload(request):
    user = request.user
    payload = {"authenticated": False, "csrfToken": get_token(request)}
    if user.is_authenticated and user.is_active and user.is_staff:
        from .roles import permissions
        from .team import avatar_of

        payload["authenticated"] = True
        payload["user"] = {
            "id": user.pk,
            "username": user.get_username(),
            "name": user.get_full_name(),
            "email": user.email,
            "avatar": avatar_of(user),
            "permissions": permissions(user),
        }
    return payload


class CrmSessionAuthentication(SessionAuthentication):
    """Session auth that answers 401 (not 403) when signed out."""

    def authenticate_header(self, request):
        return "Session"


def enforce_csrf(request):
    """CSRF check for the sign-in/out views, which run signed out as well.

    DRF only checks CSRF for signed-in users; without this a third-party
    page could sign the visitor in to an account of its own.
    """
    check = CSRFCheck(lambda req: None)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise PermissionDenied(f"CSRF: {reason}")


@method_decorator(ensure_csrf_cookie, name="dispatch")
class SessionView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [AllowAny]

    def get(self, request):
        from .team import touch

        touch(request.user)
        return Response(session_payload(request))

    def patch(self, request):
        """The signed-in user changes their own name and/or profile picture."""
        from .roles import profile_for
        from .team import clean_avatar
        from .users import clean_name

        user = request.user
        if not (user.is_authenticated and user.is_active and user.is_staff):
            return Response({"detail": "invalid"}, status=status.HTTP_401_UNAUTHORIZED)
        data = request.data if isinstance(request.data, dict) else {}
        if "name" not in data and "avatar" not in data:
            return Response({"detail": "Nincs mit menteni."}, status=status.HTTP_400_BAD_REQUEST)
        name = clean_name(data["name"]) if "name" in data else user.get_full_name()
        if name is None:
            return Response({"detail": "Érvénytelen név."}, status=status.HTTP_400_BAD_REQUEST)
        avatar = clean_avatar(data["avatar"]) if "avatar" in data else None
        if "avatar" in data and avatar is None:
            return Response({"detail": "Érvénytelen profilkép."}, status=status.HTTP_400_BAD_REQUEST)
        if "name" in data:
            user.first_name, user.last_name = name, ""
            user.save(update_fields=["first_name", "last_name"])
        if avatar is not None:
            profile = profile_for(user)
            profile.avatar = avatar
            profile.save(update_fields=["avatar"])
        return Response(session_payload(request))


@method_decorator(ensure_csrf_cookie, name="dispatch")
class LoginView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [AllowAny]
    throttle_classes = [CrmThrottle]
    throttle_scope = "crm_login"

    def post(self, request):
        enforce_csrf(request)
        username = request.data.get("username")
        password = request.data.get("password")
        if not isinstance(username, str) or not isinstance(password, str) or not username or not password:
            return Response({"detail": "invalid"}, status=status.HTTP_400_BAD_REQUEST)
        user = authenticate(request, username=username, password=password)
        if user is None and "@" in username and username != username.lower():
            # Invited users sign in with their e-mail address (stored lower-case).
            user = authenticate(request, username=username.lower(), password=password)
        if user is None or not user.is_active or not user.is_staff:
            return Response({"detail": "invalid"}, status=status.HTTP_400_BAD_REQUEST)
        login(request, user)
        from .audit import record_login
        from .team import touch

        record_login(user)
        touch(user)
        return Response(session_payload(request))


class LogoutView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [AllowAny]

    def post(self, request):
        enforce_csrf(request)
        if request.user.is_authenticated:
            from .team import sign_out

            sign_out(request.user)
        logout(request)
        return Response(session_payload(request))


class DataView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]

    def get(self, request):
        for hook in hooks.before_load():
            # E.g. importing new contact-form requests; never blocks the load.
            try:
                hook()
            except Exception:
                logger.exception("CRM before-load hook %s failed", getattr(hook, "__name__", hook))
        names = set(CORE_COLLECTIONS) | set(hooks.handler_classes())
        from .models import CrmRecord

        names |= set(CrmRecord.objects.values_list("collection", flat=True).distinct())
        collections = {}
        versions = {}
        errors = []
        from .roles import can

        names = {name for name in names if can(request.user, name, "read")}
        for name in sorted(names):
            # One broken table (e.g. a missing migration) must not keep the
            # CRM from loading; that collection is left out and reported.
            try:
                with transaction.atomic():
                    collections[name] = handler_for(name).load()
                versions[name] = {
                    r["id"]: record_version(r) for r in collections[name] if isinstance(r, dict) and "id" in r
                }
            except Exception:
                logger.exception("Loading CRM collection %s failed", name)
                errors.append(name)
        return Response({"collections": collections, "versions": versions, "errors": errors})


class SyncView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]

    def post(self, request):
        from .audit import record_change
        from .roles import can

        changes = request.data.get("changes") if isinstance(request.data, dict) else None
        if not isinstance(changes, list) or len(changes) > MAX_CHANGES:
            return Response({"detail": "changes: lista kell"}, status=status.HTTP_400_BAD_REQUEST)

        results = []
        deploy = False
        for change in changes:
            collection = change.get("collection") if isinstance(change, dict) else None
            record_id = change.get("id") if isinstance(change, dict) else None
            op = change.get("op") if isinstance(change, dict) else None
            result = {"collection": collection, "id": record_id, "ok": False}
            if not (
                isinstance(collection, str)
                and COLLECTION_PATTERN.match(collection)
                and isinstance(record_id, str)
                and ID_PATTERN.match(record_id)
                and op in ("upsert", "delete")
            ):
                result["error"] = "Érvénytelen módosítás"
                results.append(result)
                continue
            if not can(request.user, collection, op):
                result["error"] = f"{record_title(change)}: ehhez nincs jogosultságod"
                results.append(result)
                continue
            handler = handler_for(collection)
            try:
                with transaction.atomic():
                    before = handler.current(record_id, lock=True)
                    record = None
                    if op == "delete" and before is None:
                        pass  # already gone (e.g. someone else deleted it)
                    elif "base" in change and change["base"] != record_version(before):
                        raise Conflict(before)
                    elif op == "delete":
                        handler.delete(record_id)
                    else:
                        record = change.get("record")
                        if not isinstance(record, dict) or record.get("id") != record_id:
                            raise RecordError("Érvénytelen rekord")
                        handler.upsert(record_id, record)
                    result["version"] = None if op == "delete" else record_version(handler.current(record_id))
                result["ok"] = True
                deploy = deploy or getattr(handler, "needs_deploy", False)
                record_change(request.user, collection, record_id, op, before, record)
            except Conflict as exc:
                by, at = last_editor(collection, record_id)
                title = record_title(change if exc.record is None else {"record": exc.record, "id": record_id})
                who = by or "valaki más"
                what = "törölte" if exc.record is None else "módosította"
                result["error"] = f"{title}: közben {who} {what}, ezért a módosításod nem lett mentve"
                result["conflict"] = {
                    "record": exc.record,
                    "version": record_version(exc.record),
                    "by": by,
                    "at": at,
                }
            except RecordError as exc:
                result["error"] = f"{record_title(change)}: {exc}"
            except Exception:
                logger.exception("CRM sync failed for %s/%s", collection, record_id)
                result["error"] = f"{record_title(change)}: szerverhiba"
            results.append(result)
        rebuild = hooks.on_content_change()
        if deploy and rebuild:
            transaction.on_commit(lambda: rebuild("crm content changed"))
        return Response({"results": results})


class Conflict(Exception):
    """The record changed on the server since the CRM loaded it."""

    def __init__(self, record):
        super().__init__("conflict")
        self.record = record


def record_title(change):
    record = change.get("record") if isinstance(change, dict) else None
    if isinstance(record, dict):
        for key in ("title", "name", "lastName"):
            if isinstance(record.get(key), str) and record[key].strip():
                return record[key].strip()[:60]
    return change.get("id") if isinstance(change, dict) else "?"


# Image formats the CRM may upload; part of the signature, so Cloudinary
# refuses anything else.
UPLOAD_FORMATS = "jpg,jpeg,png,webp,avif,heic,gif"
FOLDER_PATTERN = re.compile(r"^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$")


class UploadSignatureView(APIView):
    """A signed Cloudinary upload for a signed-in CRM user.

    The browser uploads straight to Cloudinary (no file passes through the
    API), but only with this signature: the API secret stays on the server,
    and the signature only covers the CRM's media folder and image formats.
    It is valid for an hour (Cloudinary checks the timestamp).

    `kind: "document"` (e.g. signed contracts) signs a raw upload of type
    "authenticated": the file has no public URL, it opens only through a
    short-lived link from DocumentUrlView.
    """

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]

    def post(self, request):
        cloud_name, api_key, api_secret = cloudinary_credentials()
        if not (cloud_name and api_key and api_secret):
            return Response({"detail": "A Cloudinary nincs beállítva."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        document = isinstance(request.data, dict) and request.data.get("kind") == "document"
        root = media_folder()
        folder = request.data.get("folder") if isinstance(request.data, dict) else None
        folder = folder.strip("/") if isinstance(folder, str) else ""
        if not folder or len(folder) > 200 or not FOLDER_PATTERN.match(folder):
            folder = root
        elif folder != root and not folder.startswith(f"{root}/"):
            folder = f"{root}/{folder}"

        if document:
            params = {"folder": folder, "type": "authenticated", "timestamp": int(time.time())}
        else:
            params = {"folder": folder, "allowed_formats": UPLOAD_FORMATS, "timestamp": int(time.time())}
        return Response(
            {
                "cloudName": cloud_name,
                "apiKey": api_key,
                "signature": api_sign_request(params, api_secret),
                "params": {key: str(value) for key, value in params.items()},
                "resourceType": "raw" if document else "image",
            }
        )


def cloudinary_credentials():
    storage = getattr(settings, "CLOUDINARY_STORAGE", {}) or {}
    return tuple(storage.get(k) for k in ("CLOUD_NAME", "API_KEY", "API_SECRET"))


PUBLIC_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+)+$")
DOCUMENT_LINK_SECONDS = 600


class DocumentUrlView(APIView):
    """A short-lived download link for a private CRM document (10 minutes).

    Only for files under the CRM's media folder, and only for a signed-in
    staff user: the link itself works for whoever has it until it expires.
    """

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]

    def post(self, request):
        cloud_name, api_key, api_secret = cloudinary_credentials()
        if not (cloud_name and api_key and api_secret):
            return Response({"detail": "A Cloudinary nincs beállítva."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        public_id = request.data.get("publicId") if isinstance(request.data, dict) else None
        root = media_folder()
        if (
            not isinstance(public_id, str)
            or not PUBLIC_ID_PATTERN.match(public_id)
            or ".." in public_id
            or not public_id.startswith(f"{root}/")
        ):
            return Response({"detail": "Érvénytelen dokumentum."}, status=status.HTTP_400_BAD_REQUEST)
        url = private_download_url(
            public_id,
            "",
            resource_type="raw",
            type="authenticated",
            expires_at=int(time.time()) + DOCUMENT_LINK_SECONDS,
            attachment=False,
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
        )
        return Response({"url": url})


KEY_PATTERN = re.compile(r"^[A-Za-z0-9_-]+={0,2}$")
MAX_ENDPOINT = 1000


def subscription_from(data):
    """{endpoint, keys: {p256dh, auth}} as the browser gives it, or None."""
    sub = data.get("subscription") if isinstance(data, dict) else None
    if not isinstance(sub, dict):
        return None
    endpoint = sub.get("endpoint")
    keys = sub.get("keys")
    if not isinstance(endpoint, str) or not endpoint.startswith("https://") or len(endpoint) > MAX_ENDPOINT:
        return None
    if not isinstance(keys, dict):
        return None
    p256dh, auth = keys.get("p256dh"), keys.get("auth")
    for value, limit in ((p256dh, 200), (auth, 100)):
        if not isinstance(value, str) or not value or len(value) > limit or not KEY_PATTERN.match(value):
            return None
    return {"endpoint": endpoint, "p256dh": p256dh, "auth": auth}


class PushView(APIView):
    """This device's push notifications: the server key, on and off."""

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]

    def get(self, request):
        from .push import public_key

        return Response({"publicKey": public_key()})

    def post(self, request):
        from .models import PushSubscription

        sub = subscription_from(request.data)
        if sub is None:
            return Response({"detail": "invalid"}, status=status.HTTP_400_BAD_REQUEST)
        PushSubscription.objects.update_or_create(
            endpoint=sub["endpoint"],
            defaults={"user": request.user, "p256dh": sub["p256dh"], "auth": sub["auth"]},
        )
        return Response({"ok": True}, status=status.HTTP_201_CREATED)

    def delete(self, request):
        from .models import PushSubscription

        endpoint = request.data.get("endpoint") if isinstance(request.data, dict) else None
        if not isinstance(endpoint, str) or not endpoint:
            return Response({"detail": "invalid"}, status=status.HTTP_400_BAD_REQUEST)
        PushSubscription.objects.filter(endpoint=endpoint, user=request.user).delete()
        return Response({"ok": True})


class PushTestView(APIView):
    """A test notification to the signed-in user's own devices."""

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]
    throttle_classes = [CrmThrottle]
    throttle_scope = "crm_push_test"

    def post(self, request):
        from .push import send

        sent = send(
            {
                "title": "Próbaértesítés",
                "body": "Így jelzi a CRM az új ajánlatkéréseket.",
                "url": "/deals",
                "tag": "crm-push-test",
            },
            request.user.crm_push_subscriptions.all(),
        )
        return Response({"sent": sent})
