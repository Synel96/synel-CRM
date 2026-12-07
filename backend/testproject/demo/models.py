from django.db import models


class Note(models.Model):
    """A project's own table, edited from the CRM through NoteHandler."""

    title = models.CharField(max_length=100)
    body = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
