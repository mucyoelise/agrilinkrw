import pytest
from django.urls import reverse

from apps.farms.models import Farm, FarmMembership
from apps.locations.models import AdministrativeArea

LIST = reverse("v1:farm-list")


def detail(farm_id):
    return reverse("v1:farm-detail", args=[farm_id])


# --- Create -----------------------------------------------------------------------------------
@pytest.mark.django_db
def test_create_farm_makes_creator_owner(make_user, client_for, district) -> None:
    user = make_user(roles=["farmer"])
    response = client_for(user).post(
        LIST,
        {
            "name": "  Ubumwe Farm ",
            "farm_type": "mixed",
            "district": district.pk,
            "area_hectares": "2.5",
            "location_details": "Near the market",
        },
        format="json",
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Ubumwe Farm"
    assert body["my_role"] == "owner"
    assert body["member_count"] == 1
    assert body["district"] == {"id": district.pk, "name": "Musanze"}
    assert body["province"]["name"] == "Northern Province"
    assert body["area_hectares"] == "2.5000"
    membership = FarmMembership.objects.get(farm_id=body["id"])
    assert membership.user == user and membership.role == "owner"


@pytest.mark.django_db
@pytest.mark.parametrize("farm_type", ["crop", "livestock", "mixed"])
def test_supported_farm_types(make_user, client_for, district, farm_type) -> None:
    response = client_for(make_user(roles=["farmer"])).post(
        LIST, {"name": "F", "farm_type": farm_type, "district": district.pk}, format="json"
    )
    assert response.status_code == 201


@pytest.mark.django_db
def test_create_requires_authentication(api, district) -> None:
    response = api.post(LIST, {"name": "F", "farm_type": "crop", "district": district.pk})
    assert response.status_code == 403
    assert not Farm.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"name": "  "}, "name"),
        ({"farm_type": "fishery"}, "farm_type"),
        ({"district": None}, "district"),
        ({"district": 999999}, "district"),
        ({"area_hectares": "0"}, "area_hectares"),
        ({"area_hectares": "-3"}, "area_hectares"),
    ],
)
def test_create_validation(make_user, client_for, district, payload, field) -> None:
    data = {"name": "F", "farm_type": "crop", "district": district.pk, **payload}
    response = client_for(make_user(roles=["farmer"])).post(LIST, data, format="json")
    assert response.status_code == 400
    assert field in response.json()


@pytest.mark.django_db
def test_district_field_rejects_a_province(make_user, client_for) -> None:
    province = AdministrativeArea.objects.get(level="province", name="Kigali City")
    response = client_for(make_user(roles=["farmer"])).post(
        LIST, {"name": "F", "farm_type": "crop", "district": province.pk}, format="json"
    )
    assert response.status_code == 400 and "district" in response.json()


@pytest.mark.django_db
def test_location_chain_must_be_consistent(make_user, client_for, district, other_district):
    sector = AdministrativeArea.objects.create(level="sector", name="Muhoza", parent=district)
    cell = AdministrativeArea.objects.create(level="cell", name="Cell A", parent=sector)
    client = client_for(make_user(roles=["farmer"]))
    base = {"name": "F", "farm_type": "crop"}

    wrong = client.post(LIST, {**base, "district": other_district.pk, "sector": sector.pk})
    assert wrong.status_code == 400 and "sector" in wrong.json()

    skipped = client.post(LIST, {**base, "district": district.pk, "cell": cell.pk})
    assert skipped.status_code == 400 and "cell" in skipped.json()

    ok = client.post(
        LIST, {**base, "district": district.pk, "sector": sector.pk, "cell": cell.pk}, format="json"
    )
    assert ok.status_code == 201
    assert ok.json()["cell"]["name"] == "Cell A"


# --- List / multiple farms / archive ----------------------------------------------------------
@pytest.mark.django_db
def test_list_shows_only_my_farms_with_my_role(make_user, client_for, make_farm, add_member):
    me, other = make_user(), make_user()
    mine = make_farm(me, name="Mine")
    shared = make_farm(other, name="Shared")
    add_member(shared, me, "worker")
    make_farm(other, name="Not mine")

    body = client_for(me).get(LIST).json()

    assert body["count"] == 2
    roles = {f["name"]: f["my_role"] for f in body["results"]}
    assert roles == {"Mine": "owner", "Shared": "worker"}
    assert mine.pk in {f["id"] for f in body["results"]}


@pytest.mark.django_db
def test_archived_farms_disappear(make_user, client_for, make_farm) -> None:
    owner = make_user()
    farm = make_farm(owner)
    client = client_for(owner)

    assert client.delete(detail(farm.pk)).status_code == 204
    farm.refresh_from_db()
    assert farm.archived_at is not None  # soft delete, records kept
    assert client.get(LIST).json()["count"] == 0
    assert client.get(detail(farm.pk)).status_code == 404


# --- Cross-farm isolation ---------------------------------------------------------------------
@pytest.mark.django_db
def test_non_member_cannot_read_update_or_archive(make_user, client_for, make_farm) -> None:
    farm = make_farm(make_user(), name="Private")
    outsider = client_for(make_user())

    assert outsider.get(detail(farm.pk)).status_code == 404
    assert outsider.patch(detail(farm.pk), {"name": "Hacked"}, format="json").status_code == 404
    assert outsider.delete(detail(farm.pk)).status_code == 404
    farm.refresh_from_db()
    assert farm.name == "Private" and farm.archived_at is None


@pytest.mark.django_db
def test_unknown_and_foreign_farm_ids_look_identical(make_user, client_for, make_farm) -> None:
    farm = make_farm(make_user())
    outsider = client_for(make_user())

    foreign = outsider.get(detail(farm.pk))
    missing = outsider.get(detail(farm.pk + 1000))
    assert foreign.status_code == missing.status_code == 404
    assert foreign.json() == missing.json()


@pytest.mark.django_db
def test_anonymous_cannot_read_farms(api, make_user, make_farm) -> None:
    farm = make_farm(make_user())
    assert api.get(LIST).status_code == 403
    assert api.get(detail(farm.pk)).status_code == 403


# --- Role permissions on the farm -------------------------------------------------------------
@pytest.mark.django_db
@pytest.mark.parametrize(
    ("role", "patch_status", "delete_status"),
    [("owner", 200, 204), ("manager", 200, 403), ("worker", 403, 403)],
)
def test_farm_edit_permissions_by_role(
    make_user, client_for, make_farm, add_member, role, patch_status, delete_status
):
    farm = make_farm(make_user())
    member = make_user()
    add_member(farm, member, role)
    client = client_for(member)

    assert client.get(detail(farm.pk)).status_code == 200
    assert client.patch(detail(farm.pk), {"name": "Renamed"}, format="json").status_code == (
        patch_status
    )
    assert client.delete(detail(farm.pk)).status_code == delete_status


@pytest.mark.django_db
def test_update_farm_type_and_location(make_user, client_for, make_farm, other_district):
    owner = make_user()
    farm = make_farm(owner, farm_type="crop")

    response = client_for(owner).patch(
        detail(farm.pk), {"farm_type": "livestock", "district": other_district.pk}, format="json"
    )
    assert response.status_code == 200
    assert response.json()["farm_type"] == "livestock"
    assert response.json()["province"]["name"] == "Southern Province"
