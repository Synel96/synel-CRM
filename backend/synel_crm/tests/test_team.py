from datetime import timedelta
from unittest import mock

from django.test import override_settings
from django.utils import timezone

from ..models import AuditEntry, CrmProfile
from .test_users import UsersTestCase, make_user

CLOUD = ("demo-cloud", "key", "secret")
AVATAR = "https://res.cloudinary.com/demo-cloud/image/upload/v17/synelweb/avatars/anna.jpg"


def deal(record_id="D1", **fields):
    return {
        "id": record_id,
        "createdAt": "2026-12-01T10:00:00Z",
        "updatedAt": "2026-12-01T10:00:00Z",
        "custom": {},
        "title": "Weboldal",
        "value": 100,
        "stageId": "lead",
        **fields,
    }


def upsert(collection, record):
    return {"op": "upsert", "collection": collection, "id": record["id"], "record": record}


@override_settings(CRM_MEDIA_FOLDER="synelweb")
@mock.patch("synel_crm.team.cloudinary_credentials", return_value=CLOUD)
class AvatarTests(UsersTestCase):
    def test_user_sets_and_removes_own_picture(self, _):
        self.sign_in()  # legacy admin without a profile
        user = self.call("patch", "/crm-api/auth/me/", {"avatar": AVATAR}).json()["user"]
        self.assertEqual(user["avatar"], AVATAR)
        self.assertEqual(user["permissions"]["role"], "admin")  # the new profile kept the role
        self.assertEqual(CrmProfile.objects.get(user=self.staff).role, "admin")
        self.assertEqual(self.call("patch", "/crm-api/auth/me/", {"avatar": ""}).json()["user"]["avatar"], "")

    def test_only_pictures_uploaded_to_this_crm(self, _):
        self.sign_in()
        for bad in (
            "https://evil.example/x.jpg",
            "https://res.cloudinary.com/other-cloud/image/upload/synelweb/a.jpg",
            "https://res.cloudinary.com/demo-cloud/image/upload/other-folder/a.jpg",
            "javascript:alert(1)",
            42,
        ):
            self.assertEqual(self.call("patch", "/crm-api/auth/me/", {"avatar": bad}).status_code, 400, bad)
        self.assertEqual(self.call("patch", "/crm-api/auth/me/", {}).status_code, 400)


class TeamTests(UsersTestCase):
    def test_who_is_online(self):
        anna = make_user("anna", "employee", first_name="Anna")
        peter = make_user("peter", "manager", first_name="Péter")
        CrmProfile.objects.filter(user=peter).update(last_seen=timezone.now() - timedelta(minutes=10))
        make_user("old", "employee", is_active=False)

        self.sign_in_as(anna)
        users = {u["name"]: u for u in self.client.get("/crm-api/team/").json()["users"]}
        self.assertEqual(set(users), {"admin", "Anna", "Péter"})
        self.assertTrue(users["Anna"]["online"] and users["Anna"]["me"])
        self.assertFalse(users["Péter"]["online"])
        self.assertNotIn("email", users["Anna"])

        self.sign_in_as(peter)
        users = {u["name"]: u for u in self.client.get("/crm-api/team/").json()["users"]}
        self.assertTrue(users["Anna"]["online"])  # Anna was seen just now

        # Signing out ends it at once.
        self.sign_in_as(anna)
        self.call("post", "/crm-api/auth/logout/")
        self.assertIsNone(CrmProfile.objects.get(user=anna).last_seen)

    def test_signed_out_gets_nothing(self):
        self.assertIn(self.client.get("/crm-api/team/").status_code, (401, 403))


class AuditTests(UsersTestCase):
    def test_create_edit_comment_delete_are_logged_with_who_and_when(self):
        anna = make_user("anna", "employee", first_name="Kiss Anna")
        self.sign_in_as(anna)
        self.sync(upsert("deals", deal()))
        self.sync(upsert("deals", deal()))  # unchanged: no line
        self.sync(upsert("deals", deal(stageId="won", custom={"source": "Web"})))
        self.sync(upsert("deals", deal(stageId="won", value=200, custom={"source": "Web"})))
        self.sync(
            upsert(
                "activities",
                {
                    "id": "A1",
                    "createdAt": "2026-12-01T10:00:00Z",
                    "updatedAt": "2026-12-01T10:00:00Z",
                    "custom": {},
                    "kind": "note",
                    "body": "Felhívtam, jövő héten dönt.",
                    "at": "2026-12-01T10:00:00Z",
                    "related": {"type": "task", "id": "T1"},
                },
            )
        )

        self.sign_in()  # admin
        log = self.client.get("/crm-api/log/").json()
        actions = [(e["action"], e["collection"], e["userName"]) for e in log["entries"]]
        self.assertEqual(
            actions,
            [
                ("login", "", "admin"),
                ("comment", "activities", "Kiss Anna"),
                ("update", "deals", "Kiss Anna"),
                ("create", "deals", "Kiss Anna"),
                ("login", "", "Kiss Anna"),
            ],
        )
        comment, update = log["entries"][1], log["entries"][2]
        self.assertEqual(comment["detail"]["related"], {"type": "task", "id": "T1"})
        self.assertEqual(comment["detail"]["excerpt"], "Felhívtam, jövő héten dönt.")
        self.assertEqual(update["fields"], ["custom.source", "stageId", "value"])  # two edits, one line
        self.assertEqual(update["title"], "Weboldal")
        self.assertEqual(update["user"]["name"], "Kiss Anna")

        # Deleting keeps the title; renamed records are logged with the new one.
        self.sync({"op": "delete", "collection": "deals", "id": "D1"})
        entry = self.client.get("/crm-api/log/?limit=1").json()["entries"][0]
        self.assertEqual((entry["action"], entry["title"], entry["userName"]), ("delete", "Weboldal", "admin"))

    def test_filters_and_paging(self):
        self.sign_in()
        for i in range(5):
            self.sync(upsert("deals", deal(f"D{i}", title=f"Ajánlat {i}")))
        page = self.client.get("/crm-api/log/?limit=2&collection=deals").json()
        self.assertEqual([e["title"] for e in page["entries"]], ["Ajánlat 4", "Ajánlat 3"])
        self.assertTrue(page["more"])
        rest = self.client.get(f"/crm-api/log/?collection=deals&before={page['entries'][-1]['id']}").json()
        self.assertEqual(len(rest["entries"]), 3)
        self.assertFalse(rest["more"])
        self.assertEqual(self.client.get(f"/crm-api/log/?user={self.staff.pk}&action=login").json()["entries"][0]["action"], "login")
        self.assertEqual(self.client.get("/crm-api/log/?before=x").status_code, 400)

    def test_old_entries_are_dropped(self):
        AuditEntry.objects.create(at=timezone.now() - timedelta(days=400), action="create", collection="deals")
        self.sign_in()
        self.assertEqual([e["action"] for e in self.client.get("/crm-api/log/").json()["entries"]], ["login"])

    def test_only_admins_and_managers_see_the_log(self):
        for role, allowed in (("employee", False), ("editor", False), ("manager", True)):
            user = make_user(role, role)
            self.sign_in_as(user)
            self.assertEqual(self.client.get("/crm-api/log/").status_code == 200, allowed, role)
            self.assertEqual(self.client.get("/crm-api/auth/me/").json()["user"]["permissions"]["log"], allowed)


class ConflictTests(UsersTestCase):
    def load(self):
        body = self.client.get("/crm-api/data/").json()
        return body["versions"]

    def test_versions_are_loaded_and_returned_after_saving(self):
        self.sign_in()
        [result] = self.sync(upsert("deals", deal()))
        self.assertTrue(result["ok"])
        self.assertEqual(self.load()["deals"]["D1"], result["version"])

    def test_an_edit_on_an_old_version_is_refused_and_says_who_changed_it(self):
        anna = make_user("anna", "employee", first_name="Kiss Anna")
        self.sign_in()
        [created] = self.sync(upsert("deals", deal()))
        base = created["version"]

        self.sign_in_as(anna)  # Anna changes it in the meantime
        [first] = self.sync({**upsert("deals", deal(value=300)), "base": base})
        self.assertTrue(first["ok"])

        self.sign_in()  # the admin still edits the version loaded before
        [late] = self.sync({**upsert("deals", deal(title="Más cím")), "base": base})
        self.assertFalse(late["ok"])
        self.assertEqual(late["conflict"]["by"], "Kiss Anna")
        self.assertEqual(late["conflict"]["record"]["value"], 300)
        self.assertEqual(late["conflict"]["version"], first["version"])
        self.assertIn("Kiss Anna módosította", late["error"])
        self.assertEqual(self.client.get("/crm-api/data/").json()["collections"]["deals"][0]["title"], "Weboldal")

        # With the fresh version it goes through.
        [retry] = self.sync({**upsert("deals", deal(title="Más cím", value=300)), "base": late["conflict"]["version"]})
        self.assertTrue(retry["ok"])

    def test_deleted_meanwhile(self):
        self.sign_in()
        [created] = self.sync(upsert("deals", deal()))
        self.sync({"op": "delete", "collection": "deals", "id": "D1", "base": created["version"]})
        [late] = self.sync({**upsert("deals", deal(value=5)), "base": created["version"]})
        self.assertFalse(late["ok"])
        self.assertIsNone(late["conflict"]["record"])
        self.assertIn("törölte", late["error"])
        # Deleting what is already gone is fine.
        [again] = self.sync({"op": "delete", "collection": "deals", "id": "D1", "base": created["version"]})
        self.assertTrue(again["ok"])

    def test_new_record_and_old_clients(self):
        self.sign_in()
        [new] = self.sync({**upsert("deals", deal()), "base": None})
        self.assertTrue(new["ok"])
        # The same id again as "new": someone created it first.
        [dup] = self.sync({**upsert("deals", deal(value=1)), "base": None})
        self.assertFalse(dup["ok"])
        # Without "base" (older CRM versions) nothing is checked.
        [old] = self.sync(upsert("deals", deal(value=2)))
        self.assertTrue(old["ok"])
