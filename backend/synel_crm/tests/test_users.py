import json
import re
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.utils import timezone

from ..models import CrmInvite, CrmProfile, CrmRecord, PushSubscription
from .test_api import CrmApiTestCase

PASSWORD = "Hosszu-Jelszo-2026!"


def make_user(username, role=None, **fields):
    user = get_user_model().objects.create_user(username, email=f"{username}@example.hu", password=PASSWORD, is_staff=True, **fields)
    if role:
        CrmProfile.objects.create(user=user, role=role)
    return user


class UsersTestCase(CrmApiTestCase):
    def call(self, method, path, body=None):
        return getattr(self.client, method)(
            path,
            data=json.dumps(body) if body is not None else None,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.client.cookies["csrftoken"].value,
        )

    def sign_in_as(self, user):
        self.client = type(self.client)(enforce_csrf_checks=True)
        return self.sign_in(user.username, PASSWORD)

    def invite(self, email="uj.kollega@example.hu", role="employee"):
        response = self.call("post", "/crm-api/users/invite/", {"email": email, "role": role})
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()


class SessionTests(UsersTestCase):
    def test_session_tells_who_is_signed_in_and_what_they_may_do(self):
        self.sign_in()
        user = self.client.get("/crm-api/auth/me/").json()["user"]
        self.assertEqual(user["username"], "admin")
        self.assertEqual(user["permissions"]["role"], "admin")  # staff from before roles
        self.assertTrue(user["permissions"]["users"])

        employee = make_user("anna", "employee")
        self.sign_in_as(employee)
        permissions = self.client.get("/crm-api/auth/me/").json()["user"]["permissions"]
        self.assertEqual(
            permissions,
            {
                "role": "employee",
                "areas": {"business": "edit", "finance": "none", "content": "none"},
                "export": False,
                "users": False,
                "log": False,
            },
        )

    def test_user_edits_own_name(self):
        employee = make_user("anna", "employee")
        self.sign_in_as(employee)
        response = self.call("patch", "/crm-api/auth/me/", {"name": "  Kiss   Anna "})
        self.assertEqual(response.json()["user"]["name"], "Kiss Anna")
        employee.refresh_from_db()
        self.assertEqual(employee.get_full_name(), "Kiss Anna")
        self.assertEqual(self.call("patch", "/crm-api/auth/me/", {"name": ""}).status_code, 400)
        self.assertEqual(self.call("patch", "/crm-api/auth/me/", {"name": "x" * 151}).status_code, 400)

    def test_signed_out_cannot_rename(self):
        self.csrf()
        self.assertEqual(self.call("patch", "/crm-api/auth/me/", {"name": "Valaki"}).status_code, 401)


class InviteTests(UsersTestCase):
    @override_settings(CRM_ORIGINS=["https://app.example.hu"], CRM_BRAND_NAME="Teszt CRM")
    def test_admin_invites_by_email_and_the_link_creates_the_account(self):
        self.sign_in()
        invite = self.invite("Uj.Kollega@Example.hu", "manager")
        self.assertTrue(invite["emailSent"])
        self.assertEqual(invite["email"], "uj.kollega@example.hu")
        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, ["uj.kollega@example.hu"])
        self.assertIn("Teszt CRM", message.subject)
        link = re.search(r"https://app\.example\.hu/invite\?token=(\S+)", message.body)
        self.assertIsNotNone(link)
        self.assertEqual(invite["link"], link.group(0))
        token = link.group(1)
        # Only a hash of the token is stored.
        self.assertNotIn(token, CrmInvite.objects.get().token_hash)
        self.assertIn("Üzletvezető", message.body)

        # The invited person, signed out.
        self.client = type(self.client)(enforce_csrf_checks=True)
        info = self.client.get(f"/crm-api/invite/{token}/").json()
        self.assertEqual(info, {"valid": True, "email": "uj.kollega@example.hu", "role": "manager", "roleLabel": "Üzletvezető"})
        self.csrf()
        self.assertEqual(self.call("post", f"/crm-api/invite/{token}/", {"name": "Új Kolléga", "password": "123"}).status_code, 400)
        response = self.call("post", f"/crm-api/invite/{token}/", {"name": "Új Kolléga", "password": PASSWORD})
        self.assertEqual(response.status_code, 201, response.content)
        session = response.json()
        self.assertTrue(session["authenticated"])
        self.assertEqual(session["user"]["permissions"]["role"], "manager")
        user = get_user_model().objects.get(username="uj.kollega@example.hu")
        self.assertTrue(user.is_staff)
        self.assertFalse(user.is_superuser)

        # The link works once.
        self.assertEqual(self.client.get(f"/crm-api/invite/{token}/").json(), {"valid": False})
        # From now on they sign in with their e-mail address (any case).
        self.client = type(self.client)(enforce_csrf_checks=True)
        self.assertEqual(self.sign_in("Uj.Kollega@example.hu", PASSWORD).status_code, 200)

    def test_expired_or_withdrawn_invite_does_not_work(self):
        self.sign_in()
        with mock.patch("synel_crm.users.secrets.token_urlsafe", return_value="t" * 43):
            invite = self.invite()
        CrmInvite.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        self.assertEqual(self.client.get(f"/crm-api/invite/{'t' * 43}/").json(), {"valid": False})
        CrmInvite.objects.update(expires_at=timezone.now() + timedelta(days=1))
        self.assertTrue(self.client.get(f"/crm-api/invite/{'t' * 43}/").json()["valid"])
        self.call("delete", f"/crm-api/users/invites/{invite['id']}/")
        self.assertEqual(self.client.get(f"/crm-api/invite/{'t' * 43}/").json(), {"valid": False})

    def test_invite_checks(self):
        self.sign_in()
        make_user("anna", "employee")
        for body in (
            {"email": "nem-email", "role": "employee"},
            {"email": "x@example.hu", "role": "kiraly"},
            {"email": "anna@example.hu", "role": "employee"},  # already a user
        ):
            self.assertEqual(self.call("post", "/crm-api/users/invite/", body).status_code, 400, body)
        with override_settings(CRM_ROLES=["employee"]):
            self.assertEqual(
                self.call("post", "/crm-api/users/invite/", {"email": "x@example.hu", "role": "editor"}).status_code, 400
            )
            roles = self.client.get("/crm-api/users/").json()["roles"]
            self.assertEqual([r["id"] for r in roles], ["admin", "employee"])

    def test_link_still_given_when_the_mail_fails(self):
        self.sign_in()
        with mock.patch("synel_crm.users.EmailMessage.send", side_effect=OSError("smtp down")):
            invite = self.invite()
        self.assertFalse(invite["emailSent"])
        self.assertIn("/invite?token=", invite["link"])

    def test_only_admins_manage_users(self):
        for role in ("manager", "employee", "editor"):
            self.sign_in_as(make_user(f"u-{role}", role))
            self.assertEqual(self.client.get("/crm-api/users/").status_code, 403, role)
            self.assertEqual(
                self.call("post", "/crm-api/users/invite/", {"email": "x@example.hu", "role": "admin"}).status_code,
                403,
            )


class UserAdminTests(UsersTestCase):
    def test_admin_lists_users_and_changes_role_and_access(self):
        anna = make_user("anna", "employee", first_name="Kiss Anna")
        PushSubscription.objects.create(user=anna, endpoint="https://push.example/a", p256dh="p", auth="a")
        self.sign_in()
        data = self.client.get("/crm-api/users/").json()
        listed = {u["username"]: u for u in data["users"]}
        self.assertEqual(listed["anna"]["role"], "employee")
        self.assertEqual(listed["anna"]["name"], "Kiss Anna")
        self.assertEqual(listed["admin"]["role"], "admin")

        response = self.call("patch", f"/crm-api/users/{anna.pk}/", {"role": "manager"})
        self.assertEqual(response.json()["role"], "manager")
        response = self.call("patch", f"/crm-api/users/{anna.pk}/", {"active": False})
        self.assertFalse(response.json()["active"])
        self.assertFalse(PushSubscription.objects.exists())
        # A switched-off user cannot sign in.
        self.client = type(self.client)(enforce_csrf_checks=True)
        self.assertEqual(self.sign_in("anna", PASSWORD).status_code, 400)

    def test_no_lockout(self):
        self.sign_in()
        self.assertEqual(self.call("patch", f"/crm-api/users/{self.staff.pk}/", {"role": "employee"}).status_code, 400)
        owner = get_user_model().objects.create_superuser("tulaj", "t@example.hu", PASSWORD)
        self.assertEqual(self.call("patch", f"/crm-api/users/{owner.pk}/", {"active": False}).status_code, 400)
        self.assertEqual(self.call("patch", f"/crm-api/users/{owner.pk}/", {"role": "kiraly"}).status_code, 400)


class PermissionTests(UsersTestCase):
    def test_employee_works_with_business_data_only_and_cannot_delete(self):
        CrmRecord.objects.create(collection="addon:expenses:items", record_id="e1", data={"id": "e1"})
        CrmRecord.objects.create(collection="contacts", record_id="c1", data={"id": "c1", "lastName": "Kovács"})
        self.sign_in_as(make_user("anna", "employee"))
        collections = self.load()
        self.assertIn("contacts", collections)
        self.assertNotIn("addon:expenses:items", collections)
        self.assertNotIn("addon:articles:items", collections)

        record = {"id": "c2", "lastName": "Nagy", "createdAt": "2026-12-01T10:00:00Z", "updatedAt": "2026-12-01T10:00:00Z"}
        ok, = self.upsert("contacts", record)
        self.assertTrue(ok["ok"], ok)
        denied = self.sync(
            {"op": "delete", "collection": "contacts", "id": "c1"},
            {"op": "upsert", "collection": "addon:expenses:items", "id": "e2", "record": {"id": "e2"}},
        )
        self.assertEqual([r["ok"] for r in denied], [False, False])
        self.assertIn("jogosultság", denied[0]["error"])
        self.assertTrue(CrmRecord.objects.filter(record_id="c1").exists())
        self.assertFalse(CrmRecord.objects.filter(record_id="e2").exists())

    def test_editor_sees_only_content(self):
        CrmRecord.objects.create(collection="addon:blog:items", record_id="b1", data={"id": "b1"})
        self.sign_in_as(make_user("szerk", "editor"))
        collections = self.load()
        self.assertNotIn("contacts", collections)
        self.assertNotIn("deals", collections)
        self.assertIn("addon:blog:items", collections)

    @override_settings(CRM_ADDON_AREAS={"notes": "content", "blog": "finance"})
    def test_projects_place_their_own_add_ons(self):
        for collection in ("addon:notes:items", "addon:blog:items"):
            CrmRecord.objects.create(collection=collection, record_id="x", data={"id": "x"})
        self.sign_in_as(make_user("szerk", "editor"))
        collections = self.load()
        self.assertIn("addon:notes:items", collections)
        self.assertNotIn("addon:blog:items", collections)

    def test_push_only_to_users_who_see_the_area(self):
        from ..push import area_subscriptions

        for name, role in (("anna", "employee"), ("szerk", "editor"), ("vez", "manager")):
            user = make_user(name, role)
            PushSubscription.objects.create(user=user, endpoint=f"https://push.example/{name}", p256dh="p", auth="a")
        self.assertEqual(sorted(s.user.username for s in area_subscriptions()), ["anna", "vez"])
        self.assertEqual(sorted(s.user.username for s in area_subscriptions("content")), ["szerk", "vez"])
