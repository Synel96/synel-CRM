"""Storage behind the CRM.

The CRM talks to /crm-api/ in "collections" of records (see handlers.py).
Its own data (contacts, deals, tasks, …) lives in CrmRecord as JSON. A
project may keep some collections in its own tables (CRM_HANDLERS, e.g. a
website's blog posts); CrmLink then remembers which CRM record id belongs to
which row, plus the CRM-only extras the site does not use (e.g. image alt
texts, SEO fields).
"""

from django.conf import settings
from django.db import models


class CrmRecord(models.Model):
    collection = models.CharField(max_length=100, db_index=True)
    record_id = models.CharField(max_length=100)
    data = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["collection", "record_id"], name="uniq_crm_record"),
        ]
        verbose_name = "CRM-rekord"
        verbose_name_plural = "CRM-rekordok"

    def __str__(self):
        return f"{self.collection}/{self.record_id}"


class CrmLink(models.Model):
    collection = models.CharField(max_length=100)
    record_id = models.CharField(max_length=100)
    object_id = models.BigIntegerField()
    extra = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["collection", "record_id"], name="uniq_crm_link_record"),
            models.UniqueConstraint(fields=["collection", "object_id"], name="uniq_crm_link_object"),
        ]
        verbose_name = "CRM-kapcsolat"
        verbose_name_plural = "CRM-kapcsolatok"

    def __str__(self):
        return f"{self.collection}/{self.record_id} → {self.object_id}"


class PushSubscription(models.Model):
    """A CRM user's device that asked for push notifications (Web Push)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="crm_push_subscriptions"
    )
    endpoint = models.CharField(max_length=1000, unique=True)
    p256dh = models.CharField(max_length=200)
    auth = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Push-feliratkozás"
        verbose_name_plural = "Push-feliratkozások"

    def __str__(self):
        return f"{self.user} – {self.endpoint[:60]}"


class PushKeys(models.Model):
    """The server's VAPID key pair, made on first use (one row).

    The browsers' push services only accept messages signed with the key
    that the device subscribed with, so it must not change afterwards.
    """

    public_key = models.CharField(max_length=200)
    private_key = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Push-kulcspár"
        verbose_name_plural = "Push-kulcspár"

    def __str__(self):
        return f"VAPID {self.public_key[:16]}…"


class CrmProfile(models.Model):
    """A CRM user's role (see synel_crm/roles.py); no profile means admin."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="crm_profile")
    role = models.CharField(max_length=30, default="employee")
    avatar = models.URLField(max_length=500, blank=True, default="")
    # Updated while the CRM is open (see crm/team.py): who is online now.
    last_seen = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "CRM-szerep"
        verbose_name_plural = "CRM-szerepek"

    def __str__(self):
        return f"{self.user} – {self.role}"


class CrmInvite(models.Model):
    """An invitation to the CRM, sent by an admin to an e-mail address.

    Only a hash of the link's token is stored; the link works once, until
    it expires or the admin withdraws it.
    """

    email = models.EmailField()
    role = models.CharField(max_length=30)
    token_hash = models.CharField(max_length=64, unique=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        verbose_name = "CRM-meghívó"
        verbose_name_plural = "CRM-meghívók"

    def __str__(self):
        return f"{self.email} ({self.role})"


class AuditEntry(models.Model):
    """One line of the CRM's log: who created, changed, deleted or commented on what.

    The record's title is kept as it was, so the line still reads well after
    the record is renamed or deleted. Several edits of the same record by
    the same person in a short while are merged into one line.
    """

    CREATE, UPDATE, DELETE, COMMENT, LOGIN = "create", "update", "delete", "comment", "login"

    at = models.DateTimeField(db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    user_name = models.CharField(max_length=150, blank=True)
    action = models.CharField(max_length=20)
    collection = models.CharField(max_length=100, blank=True, db_index=True)
    record_id = models.CharField(max_length=100, blank=True)
    title = models.CharField(max_length=200, blank=True)
    fields = models.JSONField(default=list, blank=True)
    detail = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-id"]
        verbose_name = "CRM-napló"
        verbose_name_plural = "CRM-napló"

    def __str__(self):
        return f"{self.at:%Y-%m-%d %H:%M} {self.user_name} {self.action} {self.collection}/{self.record_id}"
