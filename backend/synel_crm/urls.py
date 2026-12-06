from django.urls import path

from .audit import LogView
from .team import TeamView
from .users import InviteAcceptView, InviteCreateView, InviteDeleteView, UsersView, UserUpdateView
from .views import (
    DataView,
    DocumentUrlView,
    LoginView,
    LogoutView,
    PushTestView,
    PushView,
    SessionView,
    SyncView,
    UploadSignatureView,
)

urlpatterns = [
    path("auth/me/", SessionView.as_view(), name="crm-session"),
    path("auth/login/", LoginView.as_view(), name="crm-login"),
    path("auth/logout/", LogoutView.as_view(), name="crm-logout"),
    path("data/", DataView.as_view(), name="crm-data"),
    path("sync/", SyncView.as_view(), name="crm-sync"),
    path("media/sign/", UploadSignatureView.as_view(), name="crm-media-sign"),
    path("users/", UsersView.as_view(), name="crm-users"),
    path("users/invite/", InviteCreateView.as_view(), name="crm-invite-create"),
    path("users/invites/<int:pk>/", InviteDeleteView.as_view(), name="crm-invite-delete"),
    path("users/<int:pk>/", UserUpdateView.as_view(), name="crm-user"),
    path("invite/<str:token>/", InviteAcceptView.as_view(), name="crm-invite"),
    path("team/", TeamView.as_view(), name="crm-team"),
    path("log/", LogView.as_view(), name="crm-log"),
    path("push/", PushView.as_view(), name="crm-push"),
    path("push/test/", PushTestView.as_view(), name="crm-push-test"),
    path("media/document-url/", DocumentUrlView.as_view(), name="crm-document-url"),
]
