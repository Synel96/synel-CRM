"""CRM users: own profile, invitations and roles.

There is no sign-up: an admin invites people by e-mail. The link in the
e-mail opens the CRM's invite page, where the invited person gives their
name and a password; they sign in with their e-mail address from then on.
"""

import hashlib
import logging
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model, login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.mail import EmailMessage
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, BasePermission, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .conf import setting
from .models import CrmInvite, CrmProfile, PushSubscription
from .roles import ROLES, available_roles, can_manage_users, role_of
from .team import avatar_of, is_online
from .throttling import CrmThrottle
from .views import CrmSessionAuthentication, enforce_csrf, session_payload

logger = logging.getLogger(__name__)

INVITE_DAYS = 7
MAX_NAME = 150


class CanManageUsers(BasePermission):
    def has_permission(self, request, view):
        return can_manage_users(request.user)


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def clean_name(value):
    if not isinstance(value, str):
        return None
    name = " ".join(value.split())
    return name if 1 <= len(name) <= MAX_NAME else None


def user_json(user):
    return {
        "id": user.pk,
        "username": user.get_username(),
        "name": user.get_full_name(),
        "email": user.email,
        "role": role_of(user),
        "active": user.is_active,
        "owner": user.is_superuser,
        "lastLogin": user.last_login.isoformat() if user.last_login else None,
        "avatar": avatar_of(user),
        "online": is_online(getattr(user, "crm_profile", None)),
    }


def invite_json(invite):
    return {
        "id": invite.pk,
        "email": invite.email,
        "role": invite.role,
        "expiresAt": invite.expires_at.isoformat(),
    }


def roles_json():
    return [{"id": r, "label": ROLES[r]["label"]} for r in available_roles()]


def crm_url(path):
    origins = setting("CRM_ORIGINS") or ["http://localhost:3000"]
    origin = origins[0].rstrip("/")
    return f"{origin}{path}"


def send_invite(invite, link, inviter):
    who = inviter.get_full_name() or inviter.get_username()
    brand = setting("CRM_BRAND_NAME")
    body = "\n".join(
        [
            "Szia!",
            "",
            f"{who} meghívott a(z) {brand} rendszerbe ({ROLES[invite.role]['label']} szerepkörrel).",
            "",
            "A fiókod itt hozhatod létre:",
            link,
            "",
            f"A link {INVITE_DAYS} napig érvényes, és egyszer használható.",
            "Bejelentkezéskor a felhasználóneved ez az e-mail-cím lesz.",
            "",
            "Ha nem számítottál erre a levélre, nyugodtan hagyd figyelmen kívül.",
        ]
    )
    try:
        EmailMessage(subject=f"Meghívó: {brand}", body=body, to=[invite.email]).send(fail_silently=False)
        return True
    except Exception:  # noqa: BLE001 - the admin can still copy the link
        logger.exception("Could not send the CRM invite to invite %s", invite.pk)
        return False


class UsersView(APIView):
    """The CRM's users and open invitations (admin)."""

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser, CanManageUsers]

    def get(self, request):
        users = get_user_model().objects.filter(is_staff=True).select_related("crm_profile").order_by("first_name", "username")
        invites = CrmInvite.objects.filter(accepted_at__isnull=True, expires_at__gt=timezone.now()).order_by("-created_at")
        return Response(
            {
                "users": [user_json(u) for u in users],
                "invites": [invite_json(i) for i in invites],
                "roles": roles_json(),
            }
        )


class InviteCreateView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser, CanManageUsers]

    def post(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        email = data.get("email")
        role = data.get("role")
        email = email.strip().lower() if isinstance(email, str) else ""
        try:
            validate_email(email)
        except ValidationError:
            return Response({"detail": "Érvénytelen e-mail-cím."}, status=status.HTTP_400_BAD_REQUEST)
        if role not in available_roles():
            return Response({"detail": "Érvénytelen szerepkör."}, status=status.HTTP_400_BAD_REQUEST)
        users = get_user_model().objects
        if users.filter(email__iexact=email).exists() or users.filter(username__iexact=email).exists():
            return Response({"detail": "Ezzel az e-mail-címmel már van felhasználó."}, status=status.HTTP_400_BAD_REQUEST)

        token = secrets.token_urlsafe(32)
        with transaction.atomic():
            # A new invitation replaces an earlier open one to the same address.
            CrmInvite.objects.filter(email__iexact=email, accepted_at__isnull=True).delete()
            invite = CrmInvite.objects.create(
                email=email,
                role=role,
                token_hash=hash_token(token),
                invited_by=request.user,
                expires_at=timezone.now() + timedelta(days=INVITE_DAYS),
            )
        link = crm_url(f"/invite?token={token}")
        sent = send_invite(invite, link, request.user)
        return Response({**invite_json(invite), "link": link, "emailSent": sent}, status=status.HTTP_201_CREATED)


class InviteDeleteView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser, CanManageUsers]

    def delete(self, request, pk):
        CrmInvite.objects.filter(pk=pk, accepted_at__isnull=True).delete()
        return Response({"ok": True})


class UserUpdateView(APIView):
    """An admin changes someone's role or turns their access off/on."""

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser, CanManageUsers]

    def patch(self, request, pk):
        user = get_user_model().objects.filter(pk=pk, is_staff=True).first()
        if user is None:
            return Response({"detail": "Nincs ilyen felhasználó."}, status=status.HTTP_404_NOT_FOUND)
        if user.pk == request.user.pk:
            return Response({"detail": "A saját szerepköröd és hozzáférésed nem módosíthatod."}, status=status.HTTP_400_BAD_REQUEST)
        if user.is_superuser:
            return Response({"detail": "A rendszer tulajdonosa nem módosítható."}, status=status.HTTP_400_BAD_REQUEST)
        data = request.data if isinstance(request.data, dict) else {}
        role = data.get("role")
        active = data.get("active")
        if role is not None and role not in available_roles():
            return Response({"detail": "Érvénytelen szerepkör."}, status=status.HTTP_400_BAD_REQUEST)
        if active is not None and not isinstance(active, bool):
            return Response({"detail": "Érvénytelen érték."}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            if role is not None:
                CrmProfile.objects.update_or_create(user=user, defaults={"role": role})
            if active is not None and active != user.is_active:
                user.is_active = active
                user.save(update_fields=["is_active"])
                if not active:
                    # No more notifications to a switched-off user's devices.
                    PushSubscription.objects.filter(user=user).delete()
        user.refresh_from_db()
        return Response(user_json(user))


def open_invite(token):
    if not isinstance(token, str) or not 20 <= len(token) <= 100:
        return None
    return CrmInvite.objects.filter(
        token_hash=hash_token(token), accepted_at__isnull=True, expires_at__gt=timezone.now()
    ).first()


class InviteAcceptView(APIView):
    """The invite page: what the link is for, then creating the account."""

    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [AllowAny]
    throttle_classes = [CrmThrottle]
    throttle_scope = "crm_invite"

    def get(self, request, token):
        invite = open_invite(token)
        if invite is None:
            return Response({"valid": False})
        return Response(
            {"valid": True, "email": invite.email, "role": invite.role, "roleLabel": ROLES[invite.role]["label"]}
        )

    def post(self, request, token):
        enforce_csrf(request)
        invite = open_invite(token)
        if invite is None:
            return Response({"detail": "A meghívó lejárt vagy már felhasználták."}, status=status.HTTP_400_BAD_REQUEST)
        data = request.data if isinstance(request.data, dict) else {}
        name = clean_name(data.get("name"))
        password = data.get("password")
        if name is None:
            return Response({"detail": "Add meg a neved."}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(password, str) or not password:
            return Response({"detail": "Adj meg egy jelszót."}, status=status.HTTP_400_BAD_REQUEST)
        users = get_user_model()
        candidate = users(username=invite.email, email=invite.email, first_name=name)
        try:
            validate_password(password, candidate)
        except ValidationError as exc:
            return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            invite = CrmInvite.objects.select_for_update().filter(pk=invite.pk, accepted_at__isnull=True).first()
            if invite is None or users.objects.filter(username__iexact=candidate.username).exists():
                return Response({"detail": "A meghívó lejárt vagy már felhasználták."}, status=status.HTTP_400_BAD_REQUEST)
            candidate.is_staff = True
            candidate.set_password(password)
            candidate.save()
            CrmProfile.objects.create(user=candidate, role=invite.role)
            invite.accepted_at = timezone.now()
            invite.user = candidate
            invite.save(update_fields=["accepted_at", "user"])
        login(request, candidate, backend="django.contrib.auth.backends.ModelBackend")
        return Response(session_payload(request), status=status.HTTP_201_CREATED)
