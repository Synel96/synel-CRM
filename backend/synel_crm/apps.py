from django.apps import AppConfig


class CrmConfig(AppConfig):
    # The label stays "crm": the tables and migrations of existing installs
    # (e.g. the Synelweb backend, where this began as the "crm" app) are kept.
    name = "synel_crm"
    label = "crm"
    verbose_name = "CRM"
    default_auto_field = "django.db.models.BigAutoField"
