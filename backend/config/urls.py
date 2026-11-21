from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

api_v1 = [
    path("", include("apps.core.urls")),
    path("auth/", include("apps.accounts.urls")),
    path("farms/", include("apps.farms.urls")),
    path("farms/<int:farm_id>/", include("apps.crops.urls")),
    path("farms/<int:farm_id>/", include("apps.livestock.urls")),
    path("locations/", include("apps.locations.urls")),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="v1:schema"), name="docs"),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include((api_v1, "v1"), namespace="v1")),
]

# JSON 404s for API paths when DEBUG is off (the debug page is shown otherwise).
handler404 = "apps.core.views.not_found"
