"""Where a project plugs its own code into the CRM backend.

All three are optional settings with dotted paths, so the CRM package never
imports the project:

    # Collections stored in the project's own tables instead of the generic
    # JSON store (e.g. the website's blog posts). A handler is a class with
    # load(), current(record_id, lock=False), upsert(record_id, record) and
    # delete(record_id); MappedHandler in handlers.py does most of it.
    CRM_HANDLERS = {"addon:articles:items": "site.crm.ArticleHandler"}

    # Run before every data load (e.g. importing new contact-form requests).
    CRM_BEFORE_LOAD = ["site.crm.import_pending_quotes"]

    # Called (after commit) when a saved collection's handler has
    # needs_deploy = True, e.g. to rebuild a static website.
    CRM_ON_CONTENT_CHANGE = "site.deploy.rebuild"   # fn(reason: str)
"""

from functools import lru_cache

from django.utils.module_loading import import_string

from .conf import setting


@lru_cache(maxsize=None)
def _load(path):
    return import_string(path)


def handler_classes():
    """{collection: handler class} from CRM_HANDLERS."""
    return {collection: _load(path) for collection, path in (setting("CRM_HANDLERS") or {}).items()}


def before_load():
    return [_load(path) for path in setting("CRM_BEFORE_LOAD") or []]


def on_content_change():
    path = setting("CRM_ON_CONTENT_CHANGE")
    return _load(path) if path else None


def reset():
    """Forget the loaded hooks (tests that change the settings)."""
    _load.cache_clear()
