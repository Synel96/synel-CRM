"""The CRM's settings, with defaults: a project only sets what it changes.

    CRM_ORIGINS        the CRM's address(es), e.g. ["https://app.ugyfel.hu"];
                       the first one is used in invitation links
    CRM_BRAND_NAME     the CRM's name in e-mails ("Synel CRM")
    CRM_ROLES          roles offered besides admin (manager, employee, editor)
    CRM_MEDIA_FOLDER   Cloudinary folder of the uploads ("synel-crm")
    CRM_LOG_DAYS       how long the log keeps entries (365)
    CRM_PUSH_SUBJECT   contact of the push sender ("mailto:…" or https URL)
    CRM_HANDLERS       collections stored in the project's own tables, see hooks.py
    CRM_BEFORE_LOAD    functions run before the CRM loads its data, see hooks.py
    CRM_ON_CONTENT_CHANGE  function called after a change that the website shows
    CRM_ADDON_AREAS        {"addon-id": "content" | "finance" | "business"} for own add-ons
"""

from django.conf import settings

DEFAULTS = {
    "CRM_ORIGINS": [],
    "CRM_BRAND_NAME": "Synel CRM",
    "CRM_ROLES": ["manager", "employee", "editor"],
    "CRM_MEDIA_FOLDER": "synel-crm",
    "CRM_LOG_DAYS": 365,
    "CRM_PUSH_SUBJECT": "",
    "CRM_HANDLERS": {},
    "CRM_BEFORE_LOAD": [],
    "CRM_ON_CONTENT_CHANGE": None,
    "CRM_ADDON_AREAS": {},
}

# Sign-in and invitation attempts per IP; a project may override them in
# REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"].
THROTTLE_RATES = {"crm_login": "10/hour", "crm_invite": "30/hour", "crm_push_test": "10/hour"}


def setting(name):
    return getattr(settings, name, DEFAULTS[name])


def push_subject():
    """The push sender's contact (Web Push requires one)."""
    subject = setting("CRM_PUSH_SUBJECT")
    if subject:
        return subject
    sender = getattr(settings, "DEFAULT_FROM_EMAIL", "") or ""
    address = sender.rsplit("<", 1)[-1].rstrip(">").strip()
    return f"mailto:{address}" if "@" in address else "mailto:admin@localhost"


def media_folder():
    return str(setting("CRM_MEDIA_FOLDER")).strip("/")
