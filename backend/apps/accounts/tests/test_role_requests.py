"""DEC-66: nobody changes how they use AgriLink without a system administrator."""

import pytest
from django.core import mail
from django.db import IntegrityError, transaction
from django.urls import reverse

from apps.accounts.models import RoleRequest, UserRole
from apps.farms.models import Farm
from apps.marketplace.models import SellerProfile
from apps.transport.models import TransportProvider

pytestmark = pytest.mark.django_db

ME, MINE = reverse("v1:auth-me"), reverse("v1:auth-role-requests")
QUEUE = reverse("v1:monitoring-role-requests")


@pytest.fixture
def admin(make_user):
    return make_user(email="sysadmin@example.com", is_staff=True, is_superuser=True)


@pytest.fixture
def farmer(make_user):
    user = make_user(first_name="Aline")
    UserRole.objects.create(user=user, role="farmer")
    return user


def ask(client, role="transporter", **extra):
    return client.post(MINE, {"role": role, **extra}, format="json")


def decide(client, request_id, decision, **extra):
    path = reverse("v1:monitoring-role-request-decision", args=[request_id])
    return client.post(path, {"decision": decision, **extra}, format="json")


@pytest.mark.parametrize("roles", [["transporter"], ["farmer", "transporter"], []])
def test_the_profile_cannot_change_roles(client_for, farmer, roles) -> None:
    response = client_for(farmer).patch(ME, {"roles": roles, "first_name": "New"}, format="json")
    assert response.status_code == 200
    assert (response.json()["roles"], response.json()["first_name"]) == (["farmer"], "New")
    assert response.json()["portals"] == ["user"]


def test_approval_adds_the_role_and_keeps_the_others(client_for, farmer, admin) -> None:
    client = client_for(farmer)
    created = ask(client, reason="I bought a truck", status="approved")
    assert created.status_code == 201 and created.json()["status"] == "pending"
    assert client.get(ME).json()["roles"] == ["farmer"]  # nothing changes yet
    assert ask(client).status_code == 400  # one waiting request per role
    assert ask(client, role="farmer").status_code == 400
    assert ask(client, role="admin").status_code == 400

    boss = client_for(admin)
    overview = boss.get(reverse("v1:monitoring-overview")).json()
    assert overview["users"]["role_requests"] == 1
    (row,) = boss.get(QUEUE, {"status": "pending"}).json()["results"]
    assert (row["current_roles"], row["role"], row["reason"]) == (
        ["farmer"],
        "transporter",
        "I bought a truck",
    )
    assert decide(boss, row["id"], "approve", note="Welcome").status_code == 200
    assert decide(boss, row["id"], "reject").status_code == 409

    me = client.get(ME).json()
    assert me["roles"] == ["farmer", "transporter"]
    assert me["portals"] == ["user", "transport"]
    assert mail.outbox[-1].to == [farmer.email]
    assert "Transport company" in mail.outbox[-1].body and "Welcome" in mail.outbox[-1].body
    assert RoleRequest.objects.get().decided_by == admin


def test_rejection_changes_nothing_and_can_be_asked_again(client_for, farmer, admin) -> None:
    client = client_for(farmer)
    request_id = ask(client).json()["id"]
    assert decide(client_for(admin), request_id, "reject", note="Send papers").status_code == 200
    assert client.get(ME).json()["roles"] == ["farmer"]
    mine = client.get(MINE).json()[0]
    assert (mine["status"], mine["decision_note"]) == ("rejected", "Send papers")
    assert ask(client).status_code == 201


def test_only_system_admins_decide(api, client_for, make_user, farmer, admin) -> None:
    request_id = ask(client_for(farmer)).json()["id"]
    assert api.get(MINE).status_code == 403
    assert client_for(make_user()).get(MINE).json() == []  # never someone else's
    for client in (api, client_for(farmer), client_for(make_user(is_staff=True))):
        assert client.get(QUEUE).status_code == 403
        assert decide(client, request_id, "approve").status_code == 403
    assert not UserRole.objects.filter(role="transporter").exists()
    assert ask(client_for(admin)).status_code == 403


def test_no_way_around_the_request(client_for, make_user, district, make_farm) -> None:
    """Farms, shops and transport profiles would otherwise work as a role nobody approved."""
    buyer = make_user()
    UserRole.objects.create(user=buyer, role="buyer")
    client = client_for(buyer)
    farm = {"name": "New Farm", "farm_type": "crop", "district_id": district.pk}
    for name in ("farm-list", "market-my-profile", "transport-my-provider"):
        response = client.post(reverse(f"v1:{name}"), farm, format="json")
        assert response.status_code == 403, name
        assert "Ask for it under Account" in response.json()["detail"]
    assert not Farm.objects.exists()
    assert not SellerProfile.objects.exists() and not TransportProvider.objects.exists()

    # With the role the same calls get as far as checking the form.
    for role, name in (
        ("supplier", "market-my-profile"),
        ("transporter", "transport-my-provider"),
        ("farmer", "farm-list"),
    ):
        UserRole.objects.create(user=buyer, role=role)
        assert client.post(reverse(f"v1:{name}"), {}, format="json").status_code == 400, name

    # People who already own a farm may add another, even without the role.
    owner = make_user()
    make_farm(owner)
    assert client_for(owner).post(reverse("v1:farm-list"), {}, format="json").status_code == 400


def test_database_rules(farmer) -> None:
    RoleRequest.objects.create(user=farmer, role="buyer")
    for bad in ({"role": "buyer"}, {"role": "x"}, {"role": "supplier", "status": "approved"}):
        with pytest.raises(IntegrityError), transaction.atomic():
            RoleRequest.objects.create(user=farmer, **bad)


def test_the_queue_does_not_query_per_row(
    client_for, make_user, admin, django_assert_max_num_queries
) -> None:
    for _ in range(8):
        RoleRequest.objects.create(user=make_user(), role="buyer")
    with django_assert_max_num_queries(4):
        assert client_for(admin).get(QUEUE).json()["count"] == 8
