from django.urls import include, path

urlpatterns = [path("crm-api/", include("synel_crm.urls"))]
