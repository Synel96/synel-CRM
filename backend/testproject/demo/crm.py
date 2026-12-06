"""Example project hooks, wired up with CRM_HANDLERS & co. in the tests."""

from synel_crm.handlers import MappedHandler, text

from .models import Note

calls = []
rebuilds = []
fail = False


class NoteHandler(MappedHandler):
    model = Note
    prefix = "note-"
    needs_deploy = True  # a change here shows on the public site

    def queryset(self):
        return Note.objects.order_by("pk")

    def to_record(self, obj, extra):
        return {"title": obj.title, "body": obj.body}

    def apply(self, obj, record):
        obj.title = text(record, "title", 100, required=True, label="Cím")
        obj.body = text(record, "body")
        obj.save()


def before_load():
    if fail:
        raise RuntimeError("boom")
    calls.append("before_load")


def rebuild(reason):
    rebuilds.append(reason)
