import logging

from django.conf import settings
from django.db import DatabaseError, connection
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from django.views.defaults import page_not_found
from django.views.defaults import server_error as server_error_page
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.core.proxy import ORIGINAL_XFF

logger = logging.getLogger(__name__)


def _database_ok() -> bool:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except DatabaseError:
        logger.exception("Health check: database unreachable")
        return False
    return True


class HealthView(APIView):
    """Public liveness/readiness probe. Exposes no configuration or personal data."""

    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes: list = []

    @extend_schema(
        summary="Service health",
        responses={
            200: inline_serializer(
                name="HealthResponse",
                fields={
                    "status": serializers.ChoiceField(choices=["ok", "degraded"]),
                    "database": serializers.ChoiceField(choices=["ok", "unavailable"]),
                    "version": serializers.CharField(),
                    "time": serializers.DateTimeField(),
                },
            ),
            503: None,
        },
    )
    def get(self, request: Request) -> Response:
        db_ok = _database_ok()
        body = {
            "status": "ok" if db_ok else "degraded",
            "database": "ok" if db_ok else "unavailable",
            "version": settings.SPECTACULAR_SETTINGS["VERSION"],
            "time": timezone.localtime().isoformat(),
        }
        return Response(
            body, status=status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE
        )


def server_error(request: HttpRequest) -> HttpResponse:
    """API clients get JSON without any detail; the traceback goes to the server log only."""
    if request.path.startswith("/api/"):
        return JsonResponse(
            {"detail": _("Something went wrong on our side. Please try again.")}, status=500
        )
    return server_error_page(request)


def not_found(request: HttpRequest, exception: Exception) -> HttpResponse:
    if request.path.startswith("/api/"):
        return JsonResponse({"detail": _("Not found.")}, status=404)
    return page_not_found(request, exception)


class ClientAddressView(APIView):
    """Staff only: how the API sees the caller's address, to verify proxy settings (DEC-59).

    Shows only the requesting staff member's own addresses, never other users' data.
    """

    permission_classes = [IsAdminUser]

    @extend_schema(
        summary="Caller address as seen by the API (staff only)",
        responses={
            200: inline_serializer(
                name="ClientAddressResponse",
                fields={
                    "remote_addr": serializers.CharField(),
                    "x_forwarded_for": serializers.CharField(),
                    "x_nf_client_connection_ip": serializers.CharField(),
                    "signed_proxy": serializers.BooleanField(),
                    "throttle_identity": serializers.CharField(),
                },
            )
        },
    )
    def get(self, request: Request) -> Response:
        meta = request.META
        return Response(
            {
                "remote_addr": meta.get("REMOTE_ADDR", ""),
                "x_forwarded_for": meta.get(ORIGINAL_XFF, meta.get("HTTP_X_FORWARDED_FOR", "")),
                "x_nf_client_connection_ip": meta.get("HTTP_X_NF_CLIENT_CONNECTION_IP", ""),
                "signed_proxy": getattr(request._request, "via_signed_proxy", False),
                "throttle_identity": AnonRateThrottle().get_ident(request),
            }
        )
