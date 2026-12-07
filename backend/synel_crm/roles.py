"""Who may do what in the CRM: roles and their permissions.

The CRM's data is split into three areas: business (contacts, companies,
deals, tasks, activities, documents …), finance (contracts, expenses and the
charts built from them) and content (the website's content). A role gives
each area a level: none (not even shown), edit (view, create, change) or
full (also delete).

The core CRM itself only knows the admin; the other roles are standard
presets. Which ones a CRM offers is set per installation (CRM_ROLES).
Existing staff users without a role (from before roles) stay admins.
"""

from .conf import setting

AREAS = ("business", "finance", "content")
NONE, EDIT, FULL = "none", "edit", "full"

ROLES = {
    "admin": {
        "label": "Adminisztrátor",
        "areas": {"business": FULL, "finance": FULL, "content": FULL},
        "export": True,
        "users": True,
        "log": True,
    },
    "manager": {
        "label": "Üzletvezető",
        "areas": {"business": FULL, "finance": FULL, "content": FULL},
        "export": True,
        "users": False,
        "log": True,
    },
    "employee": {
        "label": "Alkalmazott",
        "areas": {"business": EDIT, "finance": NONE, "content": NONE},
        "export": False,
        "users": False,
        "log": False,
    },
    "editor": {
        "label": "Tartalomszerkesztő",
        "areas": {"business": NONE, "finance": NONE, "content": FULL},
        "export": False,
        "users": False,
        "log": False,
    },
}

CORE_COLLECTIONS = {"contacts", "companies", "deals", "tasks", "activities"}

# Add-ons outside the business area (an unknown add-on counts as business).
ADDON_AREAS = {
    "subscriptions": "finance",
    "expenses": "finance",
    "packages": "content",
    "portfolio": "content",
    "articles": "content",
    "certificates": "content",
    "reviews": "content",
    "news": "content",
    "blog": "content",
    "gallery": "content",
    "projects": "content",
    "services": "content",
    "testimonials": "content",
    "menu": "content",
    "offers": "content",
}


def available_roles():
    """The roles this CRM offers (the admin always)."""
    configured = setting("CRM_ROLES") or list(ROLES)
    return ["admin", *[r for r in configured if r in ROLES and r != "admin"]]


def role_of(user):
    if user.is_superuser:
        return "admin"
    profile = getattr(user, "crm_profile", None)
    if profile is not None and profile.role in ROLES:
        return profile.role
    return "admin"


def permissions(user):
    role = ROLES[role_of(user)]
    return {
        "role": role_of(user),
        "areas": dict(role["areas"]),
        "export": role["export"],
        "users": role["users"],
        "log": role["log"],
    }


def area_of(collection):
    if collection.startswith("addon:"):
        addon = collection.split(":")[1]
        return {**ADDON_AREAS, **setting("CRM_ADDON_AREAS")}.get(addon, "business")
    return "business"


def level(user, area):
    return ROLES[role_of(user)]["areas"].get(area, NONE)


def can(user, collection, op):
    """op: "read", "upsert" or "delete"."""
    current = level(user, area_of(collection))
    if op == "read":
        return current != NONE
    if op == "upsert":
        return current in (EDIT, FULL)
    return current == FULL


def can_manage_users(user):
    return bool(user.is_authenticated and user.is_active and user.is_staff and ROLES[role_of(user)]["users"])


def can_view_log(user):
    return bool(user.is_authenticated and user.is_active and user.is_staff and ROLES[role_of(user)]["log"])


def profile_for(user):
    """The user's CrmProfile, made on first need (keeping the current role)."""
    from .models import CrmProfile

    profile = getattr(user, "crm_profile", None)
    if profile is None:
        profile, _ = CrmProfile.objects.get_or_create(user=user, defaults={"role": role_of(user)})
        user.crm_profile = profile
    return profile
