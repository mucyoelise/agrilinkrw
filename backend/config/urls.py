from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

api_v1 = [
    path("", include("apps.core.urls")),
    path("auth/", include("apps.accounts.urls")),
    path("farms/", include("apps.farms.urls")),
    path("farms/<int:farm_id>/", include("apps.crops.urls")),
    path("farms/<int:farm_id>/", include("apps.livestock.urls")),
    path("finance/", include("apps.farms.finance_urls")),
    path("locations/", include("apps.locations.urls")),
    path("marketplace/", include("apps.marketplace.urls")),
    path("marketplace/", include("apps.commerce.urls")),
    path("transport/", include("apps.transport.urls")),
    path("community/", include("apps.community.urls")),
    path("cooperatives/", include("apps.cooperatives.urls")),
    path("monitoring/", include("apps.monitoring.urls")),
]
# The OpenAPI schema and Swagger UI describe every endpoint; public only in development or
# when explicitly enabled (Phase 7 hardening).
if settings.API_DOCS_PUBLIC:
    api_v1 += [
        path("schema/", SpectacularAPIView.as_view(), name="schema"),
        path("docs/", SpectacularSwaggerView.as_view(url_name="v1:schema"), name="docs"),
    ]

urlpatterns = [
    path(settings.ADMIN_URL, admin.site.urls),
    path("api/v1/", include((api_v1, "v1"), namespace="v1")),
]

if settings.DEBUG:
    # Development only: serve uploaded listing photos. Production storage is a Phase 7 decision.
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# JSON 404s for API paths when DEBUG is off (the debug page is shown otherwise).
handler404 = "apps.core.views.not_found"
handler500 = "apps.core.views.server_error"
