import json

import cloudinary
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase, override_settings

from synel_crm import hooks
from synel_crm.models import CrmLink, CrmRecord
from testproject.demo.models import Note

NOW = "2026-11-01T10:00:00Z"


def base(record_id, **fields):
    record = {
        "id": record_id,
        "createdAt": NOW,
        "updatedAt": NOW,
        "custom": {},
        "status": "published",
        "publishedAt": NOW,
        "slug": "",
        "sortOrder": 0,
        "featured": False,
        "images": [],
        "seoTitle": "",
        "seoDescription": "",
    }
    record.update(fields)
    return record


@override_settings(SECURE_SSL_REDIRECT=False)
class CrmApiTestCase(TestCase):
    def setUp(self):
        cache.clear()  # sign-in throttle
        # Image URLs are built with the Cloudinary cloud name; without a
        # CLOUDINARY_URL (local runs with SKIP_CLOUDINARY_CHECK) use a fake one.
        config = cloudinary.config()
        if not getattr(config, "cloud_name", None):
            patcher = mock.patch.object(config, "cloud_name", "test-cloud", create=True)
            patcher.start()
            self.addCleanup(patcher.stop)
        users = get_user_model()
        self.staff = users.objects.create_user("admin", password="titok-12345", is_staff=True)
        self.client = Client(enforce_csrf_checks=True)

    def csrf(self):
        return self.client.get("/crm-api/auth/me/").json()["csrfToken"]

    def sign_in(self, username="admin", password="titok-12345"):
        token = self.csrf()
        return self.client.post(
            "/crm-api/auth/login/",
            data=json.dumps({"username": username, "password": password}),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
        )

    def sync(self, *changes):
        response = self.client.post(
            "/crm-api/sync/",
            data=json.dumps({"changes": list(changes)}),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.client.cookies["csrftoken"].value,
        )
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]

    def upsert(self, collection, record):
        return self.sync({"op": "upsert", "collection": collection, "id": record["id"], "record": record})

    def load(self):
        response = self.client.get("/crm-api/data/")
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["collections"]


class AuthTests(CrmApiTestCase):
    def test_signed_out_session_has_csrf_token(self):
        payload = self.client.get("/crm-api/auth/me/").json()
        self.assertFalse(payload["authenticated"])
        self.assertTrue(payload["csrfToken"])

    def test_staff_signs_in_with_the_admin_password(self):
        response = self.sign_in()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["username"], "admin")
        self.assertTrue(self.client.get("/crm-api/auth/me/").json()["authenticated"])

    def test_wrong_password_and_non_staff_are_rejected(self):
        self.assertEqual(self.sign_in(password="rossz").status_code, 400)
        get_user_model().objects.create_user("vendeg", password="titok-12345")
        self.assertEqual(self.sign_in("vendeg").status_code, 400)

    def test_sign_in_needs_the_csrf_token(self):
        self.client.get("/crm-api/auth/me/")
        response = self.client.post(
            "/crm-api/auth/login/",
            data=json.dumps({"username": "admin", "password": "titok-12345"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)

    def test_data_needs_sign_in(self):
        self.assertEqual(self.client.get("/crm-api/data/").status_code, 401)

    def test_sign_out(self):
        self.sign_in()
        token = self.client.cookies["csrftoken"].value
        self.client.post("/crm-api/auth/logout/", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(self.client.get("/crm-api/data/").status_code, 401)


class GenericCollectionTests(CrmApiTestCase):
    def setUp(self):
        super().setUp()
        self.sign_in()

    def test_upsert_load_delete(self):
        contact = {"id": "c1", "firstName": "Péter", "lastName": "Kovács", "email": "p@example.hu"}
        [result] = self.upsert("contacts", contact)
        self.assertEqual({k: result[k] for k in ("collection", "id", "ok")}, {"collection": "contacts", "id": "c1", "ok": True})
        self.assertEqual(self.load()["contacts"], [contact])
        contact["firstName"] = "Pál"
        self.upsert("contacts", contact)
        self.assertEqual(self.load()["contacts"][0]["firstName"], "Pál")
        self.sync({"op": "delete", "collection": "contacts", "id": "c1"})
        self.assertEqual(self.load()["contacts"], [])

    def test_unknown_addon_collections_are_kept_too(self):
        self.upsert("addon:x:items", {"id": "a", "n": 1})
        self.assertEqual(self.load()["addon:x:items"], [{"id": "a", "n": 1}])

    def test_invalid_change_is_reported_not_stored(self):
        results = self.sync({"op": "upsert", "collection": "../x", "id": "a", "record": {"id": "a"}})
        self.assertFalse(results[0]["ok"])
        self.assertFalse(CrmRecord.objects.exists())


DEMO = {
    "CRM_HANDLERS": {"addon:notes:items": "testproject.demo.crm.NoteHandler"},
    "CRM_BEFORE_LOAD": ["testproject.demo.crm.before_load"],
    "CRM_ON_CONTENT_CHANGE": "testproject.demo.crm.rebuild",
    "CRM_ADDON_AREAS": {"notes": "content"},
}


@override_settings(**DEMO)
class ProjectHookTests(CrmApiTestCase):
    """A project's own tables, load hooks and rebuilds (CRM_HANDLERS & co.)."""

    def setUp(self):
        super().setUp()
        hooks.reset()
        self.addCleanup(hooks.reset)
        self.sign_in()

    def test_existing_rows_get_stable_ids_and_round_trip(self):
        note = Note.objects.create(title="Első", body="Szöveg")
        [record] = self.load()["addon:notes:items"]
        self.assertEqual(record["id"], f"note-{note.pk}")
        self.assertEqual(self.load()["addon:notes:items"][0]["id"], record["id"])
        record["title"] = "Átnevezve"
        self.assertTrue(self.upsert("addon:notes:items", record)[0]["ok"])
        note.refresh_from_db()
        self.assertEqual(note.title, "Átnevezve")

    def test_created_validated_and_deleted_in_the_projects_table(self):
        [bad] = self.upsert("addon:notes:items", base("n1", title=""))
        self.assertFalse(bad["ok"])
        self.assertIn("Cím", bad["error"])
        self.assertTrue(self.upsert("addon:notes:items", base("n1", title="Új", body="x"))[0]["ok"])
        self.assertEqual(Note.objects.get().title, "Új")
        self.assertFalse(CrmRecord.objects.filter(collection="addon:notes:items").exists())
        self.sync({"op": "delete", "collection": "addon:notes:items", "id": "n1"})
        self.assertFalse(Note.objects.exists())
        self.assertFalse(CrmLink.objects.exists())

    def test_before_load_runs_and_a_failing_hook_does_not_block(self):
        from testproject.demo import crm

        crm.calls.clear()
        self.load()
        self.assertEqual(crm.calls, ["before_load"])
        with mock.patch.object(crm, "fail", True):
            self.assertIn("contacts", self.load())

    def test_content_change_triggers_the_rebuild_after_commit(self):
        from testproject.demo import crm

        crm.rebuilds.clear()
        with self.captureOnCommitCallbacks(execute=True):
            self.upsert("addon:notes:items", base("n1", title="Új"))
        self.assertEqual(crm.rebuilds, ["crm content changed"])
        with self.captureOnCommitCallbacks(execute=True):
            self.upsert("contacts", {"id": "c1", "firstName": "A"})
        self.assertEqual(len(crm.rebuilds), 1)  # the generic store needs no rebuild


@override_settings(
    CLOUDINARY_STORAGE={"CLOUD_NAME": "synel", "API_KEY": "123", "API_SECRET": "titok"},
    CRM_MEDIA_FOLDER="synelweb",
)
class UploadSignatureTests(CrmApiTestCase):
    def sign(self, folder):
        return self.client.post(
            "/crm-api/media/sign/",
            data=json.dumps({"folder": folder}),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.client.cookies["csrftoken"].value,
        )

    def test_signed_in_staff_gets_a_valid_signature(self):
        from cloudinary.utils import api_sign_request

        self.sign_in()
        payload = self.sign("synelweb/portfolio/bisztro-52").json()
        self.assertEqual(payload["cloudName"], "synel")
        self.assertEqual(payload["apiKey"], "123")
        params = payload["params"]
        self.assertEqual(params["folder"], "synelweb/portfolio/bisztro-52")
        self.assertIn("webp", params["allowed_formats"])
        self.assertEqual(payload["signature"], api_sign_request(params, "titok"))

    def test_folder_stays_under_the_crm_folder(self):
        self.sign_in()
        self.assertEqual(self.sign("masik/mappa").json()["params"]["folder"], "synelweb/masik/mappa")
        self.assertEqual(self.sign("../titkos").json()["params"]["folder"], "synelweb")
        self.assertEqual(self.sign("").json()["params"]["folder"], "synelweb")

    def test_needs_sign_in(self):
        self.client.get("/crm-api/auth/me/")
        self.assertEqual(self.sign("synelweb").status_code, 401)


@override_settings(
    CLOUDINARY_STORAGE={"CLOUD_NAME": "synel", "API_KEY": "123", "API_SECRET": "titok"},
    CRM_MEDIA_FOLDER="synelweb",
)
class DocumentTests(CrmApiTestCase):
    def post(self, path, payload):
        return self.client.post(
            path,
            data=json.dumps(payload),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.client.cookies["csrftoken"].value,
        )

    def test_document_upload_is_private(self):
        from cloudinary.utils import api_sign_request

        self.sign_in()
        payload = self.post("/crm-api/media/sign/", {"folder": "synelweb/contracts/x", "kind": "document"}).json()
        self.assertEqual(payload["resourceType"], "raw")
        self.assertEqual(payload["params"]["type"], "authenticated")
        self.assertEqual(payload["params"]["folder"], "synelweb/contracts/x")
        self.assertEqual(payload["signature"], api_sign_request(payload["params"], "titok"))

    def test_short_lived_download_link(self):
        self.sign_in()
        response = self.post("/crm-api/media/document-url/", {"publicId": "synelweb/contracts/x/szerzodes.pdf"})
        self.assertEqual(response.status_code, 200)
        url = response.json()["url"]
        self.assertIn("api.cloudinary.com/v1_1/synel/raw/download", url)
        self.assertIn("type=authenticated", url)
        self.assertIn("expires_at=", url)

    def test_only_crm_documents(self):
        self.sign_in()
        for public_id in ("masik/szerzodes.pdf", "synelweb/../x.pdf", "", None):
            self.assertEqual(
                self.post("/crm-api/media/document-url/", {"publicId": public_id}).status_code, 400, public_id
            )

    def test_needs_sign_in(self):
        self.client.get("/crm-api/auth/me/")
        self.assertEqual(
            self.post("/crm-api/media/document-url/", {"publicId": "synelweb/contracts/x.pdf"}).status_code, 401
        )
