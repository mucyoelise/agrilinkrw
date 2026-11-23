import logging

from django.conf import settings
from django.db import DatabaseError, connection
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.utils import timezone
from django.views.defaults import page_not_found
from django.views.defaults import server_error as server_error_page
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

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
            {"detail": "Something went wrong on our side. Please try again."}, status=500
        )
    return server_error_page(request)


def not_found(request: HttpRequest, exception: Exception) -> HttpResponse:
    if request.path.startswith("/api/"):
        return JsonResponse({"detail": "Not found."}, status=404)
    return page_not_found(request, exception)
