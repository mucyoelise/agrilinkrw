from django.urls import path

from apps.locations.views import AdministrativeAreaListView

urlpatterns = [path("", AdministrativeAreaListView.as_view(), name="location-list")]
