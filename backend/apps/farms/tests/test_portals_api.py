"""DEC-63: farm type filter, finance across my farms, and which portals an account gets."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import UserRole
from apps.farms.models import FinancialTransaction
from apps.transport.models import TransportProvider

pytestmark = pytest.mark.django_db

FARMS = reverse("v1:farm-list")
TRANSACTIONS = reverse("v1:my-transaction-list")
SUMMARY = reverse("v1:my-financial-summary")
ME = reverse("v1:auth-me")


def txn(farm, amount, kind="income", category="crop_sale", **extra):
    return FinancialTransaction.objects.create(
        farm=farm,
        kind=kind,
        category=category,
        amount_rwf=Decimal(amount),
        date=extra.pop("date", timezone.localdate()),
        **extra,
    )


@pytest.fixture
def world(make_user, make_farm, add_member):
    """My crop, livestock and mixed farms, one where I only work, and a stranger's farm."""
    me, other = make_user(), make_user()
    farms = {
        "crop": make_farm(me, name="Crop", farm_type="crop"),
        "livestock": make_farm(me, name="Livestock", farm_type="livestock"),
        "mixed": make_farm(me, name="Mixed", farm_type="mixed"),
        "work": make_farm(other, name="Work", farm_type="crop"),
        "foreign": make_farm(other, name="Foreign", farm_type="mixed"),
    }
    add_member(farms["work"], me, "worker")
    return me, farms


# --- Farm type filter -------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("types", "names"),
    [
        ("crop,mixed", ["Crop", "Mixed", "Work"]),
        ("livestock,mixed", ["Livestock", "Mixed"]),
        ("mixed", ["Mixed"]),
        ("", ["Crop", "Livestock", "Mixed", "Work"]),
    ],
)
def test_farm_type_filter_only_returns_my_farms(client_for, world, types, names) -> None:
    me, _ = world
    body = client_for(me).get(FARMS, {"farm_type": types}).json()
    assert [f["name"] for f in body["results"]] == names


def test_farm_type_filter_rejects_unknown_types(client_for, world) -> None:
    response = client_for(world[0]).get(FARMS, {"farm_type": "crop,fish"})
    assert response.status_code == 400 and "farm_type" in response.json()


# --- Finance across my farms ------------------------------------------------------------------
def test_finance_covers_only_farms_i_own_or_manage(client_for, world, add_member) -> None:
    me, farms = world
    txn(farms["crop"], "1000")
    txn(farms["livestock"], "300", kind="expense", category="feed")
    txn(farms["mixed"], "50.25")
    txn(farms["mixed"], "9999", voided_at=timezone.now())
    txn(farms["work"], "7000")
    txn(farms["foreign"], "8000")
    client = client_for(me)

    body = client.get(TRANSACTIONS).json()
    assert body["count"] == 3
    assert {t["farm"]["name"] for t in body["results"]} == {"Crop", "Livestock", "Mixed"}
    summary = client.get(SUMMARY).json()
    assert (summary["income"], summary["expense"], summary["net"]) == (
        "1050.25",
        "300.00",
        "750.25",
    )
    assert summary["transaction_count"] == 3

    # Managers see it too, once and not once per member.
    farms["foreign"].memberships.create(user=me, role="manager")
    assert client.get(TRANSACTIONS).json()["count"] == 4


def test_finance_farm_filter_matches_the_farm_page(client_for, world) -> None:
    me, farms = world
    txn(farms["crop"], "1000")
    txn(farms["mixed"], "50")
    client = client_for(me)
    farm = farms["mixed"].pk
    assert client.get(TRANSACTIONS, {"farm": farm}).json()["count"] == 1
    per_farm = client.get(reverse("v1:financial-summary", args=[farm])).json()
    assert client.get(SUMMARY, {"farm": farm}).json() == per_farm


@pytest.mark.parametrize(
    ("types", "names", "income"),
    [
        ("crop,mixed", {"Crop", "Mixed"}, "1050.00"),
        ("livestock,mixed", {"Livestock", "Mixed"}, "350.00"),
        ("livestock", {"Livestock"}, "300.00"),
        ("", {"Crop", "Livestock", "Mixed"}, "1350.00"),
    ],
)
def test_finance_filters_by_farm_type(client_for, world, types, names, income) -> None:
    me, farms = world
    txn(farms["crop"], "1000")
    txn(farms["livestock"], "300")
    txn(farms["mixed"], "50")
    txn(farms["work"], "7000")
    txn(farms["foreign"], "8000")
    client = client_for(me)
    body = client.get(TRANSACTIONS, {"farm_type": types}).json()
    assert {t["farm"]["name"] for t in body["results"]} == names
    assert client.get(SUMMARY, {"farm_type": types}).json()["income"] == income


@pytest.mark.parametrize("path", [TRANSACTIONS, SUMMARY])
def test_finance_farm_type_is_validated_and_never_widens_access(client_for, world, path) -> None:
    me, farms = world
    client = client_for(me)
    response = client.get(path, {"farm_type": "crop,fish"})
    assert response.status_code == 400 and "farm_type" in response.json()
    foreign = {"farm": farms["foreign"].pk, "farm_type": "mixed"}
    assert client.get(path, foreign).status_code == 404
    assert client.get(path, {"farm": farms["work"].pk, "farm_type": "crop"}).status_code == 403


@pytest.mark.parametrize("path", [TRANSACTIONS, SUMMARY])
def test_finance_access_is_checked_on_the_server(client_for, api, world, path) -> None:
    me, farms = world
    client = client_for(me)
    assert client.get(path, {"farm": farms["work"].pk}).status_code == 403
    assert client.get(path, {"farm": farms["foreign"].pk}).status_code == 404
    assert client.get(path, {"farm": 999999}).status_code == 404
    farms["crop"].archived_at = timezone.now()
    farms["crop"].save()
    assert client.get(path, {"farm": farms["crop"].pk}).status_code == 404
    assert api.get(path).status_code in (401, 403)
    assert client.post(path, {}).status_code == 405


def test_finance_filters_by_date_and_kind(client_for, world) -> None:
    me, farms = world
    today = timezone.localdate()
    txn(farms["crop"], "100", date=today - timedelta(days=60))
    txn(farms["crop"], "200")
    txn(farms["crop"], "40", kind="expense", category="seeds")
    client = client_for(me)
    assert client.get(SUMMARY).json()["income"] == "200.00"  # last 30 days by default
    assert client.get(TRANSACTIONS, {"kind": "expense"}).json()["count"] == 1
    assert client.get(TRANSACTIONS, {"date_from": today.isoformat()}).json()["count"] == 2
    assert client.get(TRANSACTIONS, {"kind": "gift"}).status_code == 400


# --- Portals ----------------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("roles", "portals"),
    [
        ([], ["user"]),
        (["farmer"], ["user"]),
        (["buyer", "supplier"], ["user"]),
        (["transporter"], ["transport"]),
        (["farmer", "transporter"], ["user", "transport"]),
    ],
)
def test_portals_follow_roles(client_for, make_user, roles, portals) -> None:
    user = make_user()
    UserRole.objects.bulk_create(UserRole(user=user, role=r) for r in roles)
    assert client_for(user).get(ME).json()["portals"] == portals


def test_portals_follow_farm_teams_and_transport_profiles(
    client_for, make_user, make_farm, add_member, district
) -> None:
    driver = make_user()
    UserRole.objects.create(user=driver, role="transporter")
    farm = make_farm(make_user())
    add_member(farm, driver, "worker")
    assert client_for(driver).get(ME).json()["portals"] == ["user", "transport"]
    farm.archived_at = timezone.now()
    farm.save()
    assert client_for(driver).get(ME).json()["portals"] == ["transport"]

    farmer = make_user()
    UserRole.objects.create(user=farmer, role="farmer")
    TransportProvider.objects.create(
        user=farmer, business_name="Old profile", base_district=district, vehicle_types=["car"]
    )
    assert client_for(farmer).get(ME).json()["portals"] == ["user", "transport"]


def test_admins_get_only_the_admin_portal_and_portals_are_read_only(client_for, make_user) -> None:
    admin = make_user()
    admin.is_superuser = True
    admin.save()
    UserRole.objects.create(user=admin, role="farmer")
    assert client_for(admin).get(ME).json()["portals"] == ["system"]
    user = make_user()
    body = client_for(user).patch(ME, {"portals": ["system"]}, format="json").json()
    assert body["portals"] == ["user"]
