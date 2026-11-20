from rest_framework import serializers

from apps.locations.models import AdministrativeArea


class AdministrativeAreaSerializer(serializers.ModelSerializer):
    has_children = serializers.BooleanField(read_only=True)

    class Meta:
        model = AdministrativeArea
        fields = ["id", "name", "level", "parent", "has_children"]


class AreaRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = AdministrativeArea
        fields = ["id", "name"]
