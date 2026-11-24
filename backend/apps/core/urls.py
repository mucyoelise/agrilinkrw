from django.urls import path

from apps.core.views import ClientAddressView, HealthView

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("health/client/", ClientAddressView.as_view(), name="health-client"),
]
