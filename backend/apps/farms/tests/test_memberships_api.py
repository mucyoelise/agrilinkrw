import pytest
from django.urls import reverse

from apps.farms.models import FarmMembership


def members(farm_id):
    return reverse("v1:farm-member-list", args=[farm_id])


def member(farm_id, membership_id):
    return reverse("v1:farm-member-detail", args=[farm_id, membership_id])


@pytest.fixture
def team(make_user, make_farm, add_member):
    owner, manager, worker = make_user(), make_user(), make_user()
    farm = make_farm(owner)
    return {
        "farm": farm,
        "owner": owner,
        "manager": manager,
        "worker": worker,
        "owner_m": farm.memberships.get(user=owner),
        "manager_m": add_member(farm, manager, "manager"),
        "worker_m": add_member(farm, worker, "worker"),
    }


@pytest.mark.django_db
def test_members_can_list_members(team, client_for) -> None:
    body = client_for(team["worker"]).get(members(team["farm"].pk)).json()
    assert body["count"] == 3
    assert {m["role"] for m in body["results"]} == {"owner", "manager", "worker"}
    assert set(body["results"][0]["user"]) == {"id", "email", "full_name"}


@pytest.mark.django_db
def test_non_members_cannot_list_or_add_members(team, make_user, client_for) -> None:
    outsider = client_for(make_user())
    farm_id = team["farm"].pk
    assert outsider.get(members(farm_id)).status_code == 404
    response = outsider.post(members(farm_id), {"email": "x@example.com", "role": "worker"})
    assert response.status_code == 404


# --- Adding members ---------------------------------------------------------------------------
@pytest.mark.django_db
@pytest.mark.parametrize(
    ("actor", "role", "expected"),
    [
        ("owner", "owner", 201),
        ("owner", "manager", 201),
        ("owner", "worker", 201),
        ("manager", "worker", 201),
        ("manager", "manager", 403),
        ("manager", "owner", 403),
        ("worker", "worker", 403),
        ("worker", "owner", 403),
    ],
)
def test_add_member_role_rules(team, make_user, client_for, actor, role, expected) -> None:
    newcomer = make_user()
    response = client_for(team[actor]).post(
        members(team["farm"].pk), {"email": newcomer.email.upper(), "role": role}, format="json"
    )
    assert response.status_code == expected
    exists = FarmMembership.objects.filter(farm=team["farm"], user=newcomer).exists()
    assert exists is (expected == 201)


@pytest.mark.django_db
def test_add_member_requires_existing_verified_account(team, make_user, client_for) -> None:
    owner = client_for(team["owner"])
    unverified = make_user(verified=False)
    url = members(team["farm"].pk)

    for email in ["nobody@example.com", unverified.email]:
        response = owner.post(url, {"email": email, "role": "worker"}, format="json")
        assert response.status_code == 400 and "email" in response.json()


@pytest.mark.django_db
def test_add_member_rejects_duplicates(team, client_for) -> None:
    response = client_for(team["owner"]).post(
        members(team["farm"].pk), {"email": team["worker"].email, "role": "manager"}, format="json"
    )
    assert response.status_code == 400
    assert FarmMembership.objects.get(user=team["worker"], farm=team["farm"]).role == "worker"


@pytest.mark.django_db
def test_added_member_gains_access(team, make_user, client_for) -> None:
    newcomer = make_user()
    client = client_for(newcomer)
    farm_url = reverse("v1:farm-detail", args=[team["farm"].pk])
    assert client.get(farm_url).status_code == 404

    client_for(team["owner"]).post(
        members(team["farm"].pk), {"email": newcomer.email, "role": "worker"}, format="json"
    )
    assert client.get(farm_url).json()["my_role"] == "worker"


# --- Changing roles ---------------------------------------------------------------------------
@pytest.mark.django_db
def test_only_owners_change_roles(team, client_for) -> None:
    farm_id = team["farm"].pk
    target = member(farm_id, team["worker_m"].pk)

    manager = client_for(team["manager"]).patch(target, {"role": "manager"}, format="json")
    assert manager.status_code == 403
    owner = client_for(team["owner"]).patch(target, {"role": "manager"}, format="json")
    assert owner.status_code == 200 and owner.json()["role"] == "manager"


@pytest.mark.django_db
def test_last_owner_cannot_be_demoted(team, client_for) -> None:
    owner = client_for(team["owner"])
    url = member(team["farm"].pk, team["owner_m"].pk)

    response = owner.patch(url, {"role": "manager"}, format="json")
    assert response.status_code == 400
    assert "at least one owner" in response.json()["role"][0]

    # With a second owner, demotion is allowed.
    owner.patch(member(team["farm"].pk, team["manager_m"].pk), {"role": "owner"}, format="json")
    assert owner.patch(url, {"role": "worker"}, format="json").status_code == 200


# --- Removing members / leaving ---------------------------------------------------------------
@pytest.mark.django_db
def test_removal_rules(team, client_for) -> None:
    farm_id = team["farm"].pk
    manager = client_for(team["manager"])
    worker = client_for(team["worker"])

    # Workers cannot remove others; managers cannot remove owners.
    assert worker.delete(member(farm_id, team["manager_m"].pk)).status_code == 403
    assert manager.delete(member(farm_id, team["owner_m"].pk)).status_code == 403
    # Managers can remove workers.
    assert manager.delete(member(farm_id, team["worker_m"].pk)).status_code == 204
    assert not FarmMembership.objects.filter(pk=team["worker_m"].pk).exists()


@pytest.mark.django_db
def test_members_can_leave_and_lose_access(team, client_for) -> None:
    worker = client_for(team["worker"])
    farm_id = team["farm"].pk

    assert worker.delete(member(farm_id, team["worker_m"].pk)).status_code == 204
    assert worker.get(reverse("v1:farm-detail", args=[farm_id])).status_code == 404


@pytest.mark.django_db
def test_last_owner_cannot_leave_or_be_removed(team, client_for) -> None:
    response = client_for(team["owner"]).delete(member(team["farm"].pk, team["owner_m"].pk))
    assert response.status_code == 400
    assert FarmMembership.objects.filter(pk=team["owner_m"].pk).exists()


@pytest.mark.django_db
def test_membership_ids_from_other_farms_are_not_reachable(team, make_user, make_farm, client_for):
    other_owner = make_user()
    other_farm = make_farm(other_owner, name="Other")
    other_m = other_farm.memberships.get()
    owner = client_for(team["owner"])

    # Using my farm id with another farm's membership id.
    assert owner.delete(member(team["farm"].pk, other_m.pk)).status_code == 404
    assert owner.patch(member(team["farm"].pk, other_m.pk), {"role": "worker"}).status_code == 404
    assert FarmMembership.objects.get(pk=other_m.pk).role == "owner"
