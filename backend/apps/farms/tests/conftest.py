import pytest

from apps.farms.models import Farm, FarmMembership, FarmRole


@pytest.fixture
def make_farm(district):
    def _make(owner, name="Ubumwe Farm", farm_type="mixed", **extra) -> Farm:
        farm = Farm.objects.create(
            name=name,
            farm_type=farm_type,
            district=extra.pop("district", district),
            created_by=owner,
            **extra,
        )
        FarmMembership.objects.create(farm=farm, user=owner, role=FarmRole.OWNER, added_by=owner)
        return farm

    return _make


@pytest.fixture
def add_member():
    def _add(farm, user, role) -> FarmMembership:
        return FarmMembership.objects.create(farm=farm, user=user, role=role)

    return _add
