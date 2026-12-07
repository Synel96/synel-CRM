"""Who is in the CRM right now, and the users' profile pictures.

While the CRM is open it asks GET /crm-api/team/ every minute; that call
marks the caller as seen, and answers with every active user and whether
they were seen in the last ONLINE_WINDOW. Signing out clears it.
"""

import re
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .conf import media_folder
from .roles import profile_for
from .views import CrmSessionAuthentication, cloudinary_credentials

ONLINE_WINDOW = timedelta(minutes=2)
# Do not write the profile on every request.
TOUCH_EVERY = timedelta(seconds=30)
MAX_AVATAR = 500


def touch(user):
    """Mark the user as seen now."""
    if not (user.is_authenticated and user.is_active and user.is_staff):
        return
    profile = profile_for(user)
    now = timezone.now()
    if profile.last_seen is None or now - profile.last_seen >= TOUCH_EVERY:
        profile.last_seen = now
        profile.save(update_fields=["last_seen"])


def sign_out(user):
    profile = getattr(user, "crm_profile", None)
    if profile is not None and profile.last_seen is not None:
        profile.last_seen = None
        profile.save(update_fields=["last_seen"])


def is_online(profile, now=None):
    seen = getattr(profile, "last_seen", None)
    return bool(seen and (now or timezone.now()) - seen < ONLINE_WINDOW)


def avatar_of(user):
    return getattr(getattr(user, "crm_profile", None), "avatar", "") or ""


def clean_avatar(value):
    """An uploaded picture's URL (in this CRM's Cloudinary folder), "" to remove, else None."""
    if value == "":
        return ""
    if not isinstance(value, str) or len(value) > MAX_AVATAR:
        return None
    cloud_name = cloudinary_credentials()[0]
    if not cloud_name:
        return None
    root = re.escape(media_folder())
    pattern = rf"^https://res\.cloudinary\.com/{re.escape(cloud_name)}/image/upload/(v\d+/)?{root}/[A-Za-z0-9_./-]+$"
    return value if re.match(pattern, value) else None


class TeamView(APIView):
    authentication_classes = [CrmSessionAuthentication]
    permission_classes = [IsAdminUser]

    def get(self, request):
        touch(request.user)
        now = timezone.now()
        users = (
            get_user_model()
            .objects.filter(is_active=True, is_staff=True)
            .select_related("crm_profile")
            .order_by("first_name", "username")
        )
        return Response(
            {
                "users": [
                    {
                        "id": u.pk,
                        "name": u.get_full_name() or u.get_username(),
                        "avatar": avatar_of(u),
                        "online": u.pk == request.user.pk or is_online(getattr(u, "crm_profile", None), now),
                        "lastSeen": (
                            u.crm_profile.last_seen.isoformat()
                            if getattr(u, "crm_profile", None) and u.crm_profile.last_seen
                            else None
                        ),
                        "me": u.pk == request.user.pk,
                    }
                    for u in users
                ]
            }
        )
