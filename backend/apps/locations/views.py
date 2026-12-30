from django.db.models import Exists, OuterRef
from django.utils.translation import gettext_lazy as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny

from apps.locations.models import AdministrativeArea, AreaLevel
from apps.locations.serializers import AdministrativeAreaSerializer


class AdministrativeAreaListView(generics.ListAPIView):
    """Reference data. Requires ``level=province`` or ``parent=<id>`` to avoid huge listings.

    Public since Phase 4 (DEC-38): Rwanda's administrative areas contain no private data and
    the public marketplace filters by province and district.
    """

    permission_classes = [AllowAny]
    serializer_class = AdministrativeAreaSerializer
    pagination_class = None

    @extend_schema(
        summary="List Rwanda administrative areas",
        parameters=[
            OpenApiParameter("level", OpenApiTypes.STR, enum=["province"]),
            OpenApiParameter("parent", OpenApiTypes.INT),
        ],
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        params = self.request.query_params
        qs = AdministrativeArea.objects.annotate(
            has_children=Exists(AdministrativeArea.objects.filter(parent=OuterRef("pk")))
        )
        parent = params.get("parent")
        if parent:
            if not parent.isdigit():
                raise ValidationError({"parent": [_("Must be a numeric id.")]})
            return qs.filter(parent_id=int(parent))
        if params.get("level") == AreaLevel.PROVINCE:
            return qs.filter(level=AreaLevel.PROVINCE)
        raise ValidationError({"detail": _("Provide level=province or parent=<id>.")})
