from datetime import timedelta

import pytest
from django.core import mail
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import UserRole
from apps.crops.models import CropType, PlantingCycle
from apps.farms.models import Plot
from apps.livestock.models import Animal, Species
from apps.livestock.services import create_batch
from conftest import PASSWORD

pytestmark = pytest.mark.django_db


@pytest.fixture
def url() -> str:
    return reverse("v1:monitoring-overview")


@pytest.fixture
def admin(make_user):
    return make_user(email="sysadmin@example.com", is_staff=True, is_superuser=True)


def test_only_system_admins_have_access(api, make_user, client_for, admin) -> None:
    user, moderator = make_user(), make_user(is_staff=True)
    for name in ("overview", "report", "accounts", "farms"):
        address = reverse(f"v1:monitoring-{name}")
        assert api.get(address).status_code == 403
        assert client_for(user).get(address).status_code == 403
        assert client_for(moderator).get(address).status_code == 403
        assert client_for(admin).get(address).status_code == 200


def test_is_read_only(url, client_for, admin) -> None:
    client = client_for(admin)
    for method in ("post", "put", "patch", "delete"):
        assert getattr(client, method)(url, {}, format="json").status_code == 405


def test_counts_accounts_and_farms(url, make_user, make_farm, client_for, admin) -> None:
    old = make_user(verified=False)
    old.date_joined = timezone.now() - timedelta(days=60)
    old.save()
    make_user(is_active=False)
    make_farm(old, farm_type="crop")
    make_farm(old, name="Closed Farm", archived_at=timezone.now())

    body = client_for(admin).get(url).json()

    users = body["users"]
    assert users["total"] == 3
    assert users["new_last_7_days"] == 2
    assert users["unconfirmed_email"] == 1
    assert users["deactivated"] == 1
    assert users["administrators"] == 1
    assert body["farms"]["total"] == 1
    assert body["farms"]["by_type"] == {"crop": 1, "livestock": 0, "mixed": 0}
    assert len(body["signups"]) == 14
    assert body["signups"][-1] == {"date": timezone.localdate().isoformat(), "count": 2}
    assert sum(day["count"] for day in body["signups"]) == 2
    assert body["system"]["database_size_bytes"] > 0


def test_exposes_no_personal_or_farm_details(url, make_user, make_farm, client_for, admin) -> None:
    owner = make_user(email="private@example.com", first_name="Mugisha")
    make_farm(owner, name="Secret Valley")

    text = client_for(admin).get(url).content.decode()

    for private in ("private@example.com", "Mugisha", "Secret Valley"):
        assert private not in text


def test_profile_reports_admin_flag_but_never_accepts_it(make_user, client_for, admin) -> None:
    me = reverse("v1:auth-me")
    assert client_for(admin).get(me).json()["is_system_admin"] is True

    user = make_user()
    payload = {"is_system_admin": True, "is_superuser": True, "is_staff": True}
    response = client_for(user).patch(me, payload, format="json")
    assert response.json()["is_system_admin"] is False
    user.refresh_from_db()
    assert not user.is_superuser and not user.is_staff


# --- Registrations ----------------------------------------------------------------------------
LOGIN = "v1:auth-login"


@pytest.fixture
def pending(make_user):
    return make_user(
        email="new@example.com", verified=False, is_active=False, approval_status="pending"
    )


def decide(client, user, decision):
    address = reverse("v1:monitoring-decision", args=[user.pk])
    return client.post(address, {"decision": decision}, format="json")


def test_approval_lets_the_person_sign_in(api, client_for, admin, pending) -> None:
    creds = {"email": pending.email, "password": PASSWORD}
    assert api.post(reverse(LOGIN), creds, format="json").status_code == 403

    assert decide(client_for(admin), pending, "approve").status_code == 200

    pending.refresh_from_db()
    assert pending.approval_status == "approved" and pending.is_active
    assert pending.approval_decided_by == admin and pending.approval_decided_at
    assert [m.to for m in mail.outbox] == [["new@example.com"]]
    assert "/login?next=" in mail.outbox[0].body
    assert api.post(reverse(LOGIN), creds, format="json").status_code == 200


def test_rejection_can_be_reversed_but_decisions_are_not_repeated(
    api, client_for, admin, pending
) -> None:
    client = client_for(admin)
    assert decide(client, pending, "reject").status_code == 200
    creds = {"email": pending.email, "password": PASSWORD}
    refused = api.post(reverse(LOGIN), creds, format="json")
    assert refused.status_code == 403 and "not approved" in refused.json()["detail"]
    assert decide(client, pending, "reject").status_code == 409

    assert decide(client, pending, "approve").status_code == 200
    # An approved account can't be locked out through this endpoint.
    assert decide(client, pending, "reject").status_code == 409
    assert decide(client, admin, "reject").status_code == 409
    assert decide(client, pending, "delete").status_code == 400


def test_others_cannot_decide(api, make_user, client_for, pending) -> None:
    assert decide(api, pending, "approve").status_code == 403
    assert decide(client_for(make_user()), pending, "approve").status_code == 403
    assert decide(client_for(make_user(is_staff=True)), pending, "approve").status_code == 403
    pending.refresh_from_db()
    assert pending.approval_status == "pending"


def test_unapproved_accounts_can_never_be_active(pending) -> None:
    pending.is_active = True
    with pytest.raises(IntegrityError), transaction.atomic():
        pending.save()


# --- Accounts, farms and report ---------------------------------------------------------------
def test_accounts_list_filters_and_shows_farms(
    make_user, make_farm, client_for, admin, pending
) -> None:
    owner = make_user(email="owner@example.com", first_name="Mugisha")
    UserRole.objects.create(user=owner, role="farmer")
    make_farm(owner, name="Hill Farm")
    make_farm(owner, name="Old Farm", archived_at=timezone.now())
    client, address = client_for(admin), reverse("v1:monitoring-accounts")

    def emails(**params):
        return {row["email"] for row in client.get(address, params).json()["results"]}

    assert emails(status="pending") == {"new@example.com"}
    assert emails(role="farmer") == {"owner@example.com"}
    assert emails(q="mugi") == {"owner@example.com"}
    assert emails(email_verified="false") == {"new@example.com"}
    assert client.get(address, {"status": "nope"}).status_code == 400
    [row] = client.get(address, {"q": "owner@"}).json()["results"]
    assert [(f["name"], f["role"]) for f in row["farms"]] == [("Hill Farm", "owner")]
    assert "password" not in row


def test_farm_list_and_report_count_each_record_once(
    make_user, make_farm, add_member, client_for, admin
) -> None:
    owner, today = make_user(first_name="Mugisha"), timezone.localdate()
    farm = make_farm(owner)
    add_member(farm, make_user(), "worker")
    make_farm(owner, name="Closed", archived_at=timezone.now())
    cattle = Species.objects.get(name="Cattle", farm=None)
    chicken = Species.objects.get(name="Chicken", farm=None)
    for tag in ("A", "B"):
        Animal.objects.create(farm=farm, species=cattle, tag=tag)
    batch = {"farm": farm, "species": chicken, "name": "Layers", "started_on": today}
    create_batch(batch, "purchase", 50, None, owner)
    plots = [
        Plot.objects.create(farm=farm, name=n, area_value=1, area_unit="hectare") for n in "xyz"
    ]
    crop = CropType.objects.filter(farm=None).first()
    PlantingCycle.objects.create(
        farm=farm, plot=plots[0], crop_type=crop, planting_date=today, status="growing"
    )
    client = client_for(admin)

    [row] = client.get(reverse("v1:monitoring-farms"), {"q": "musanze"}).json()["results"]
    assert (row["members"], row["plots"], row["growing_cycles"], row["animals"]) == (2, 3, 1, 52)
    assert row["owners"] == ["Mugisha"]
    assert client.get(reverse("v1:monitoring-farms"), {"farm_type": "crop"}).json()["count"] == 0

    body = client.get(reverse("v1:monitoring-report")).json()
    assert body["farm_count"] == 1
    assert body["livestock"] == [
        {"species": "Chicken", "animals": 0, "in_batches": 50, "total": 50},
        {"species": "Cattle", "animals": 2, "in_batches": 0, "total": 2},
    ]
    assert body["crops"] == [{"crop": crop.name, "cycles": 1, "farms": 1}]
    assert [(d["district"], d["farms"], d["mixed"]) for d in body["districts"]] == [
        ("Musanze", 1, 1)
    ]


def test_lists_do_not_query_per_row(
    make_user, make_farm, client_for, admin, django_assert_max_num_queries
) -> None:
    for i in range(6):
        make_farm(make_user(), name=f"Farm {i}")
    client = client_for(admin)
    for name in ("accounts", "farms"):
        with django_assert_max_num_queries(5):
            client.get(reverse(f"v1:monitoring-{name}"))
