"""DEC-65: cooperatives, their members and what managers may see."""

import pytest
from django.core import mail
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import UserRole
from apps.cooperatives.models import Announcement, Cooperative, CooperativeMembership
from apps.farms.models import FinancialTransaction

pytestmark = pytest.mark.django_db

MEMBER_FIELDS = {
    "id",
    "name",
    "phone_number",
    "district",
    "role",
    "status",
    "requested_at",
    "is_me",
}
LIST, MINE = reverse("v1:coop-list"), reverse("v1:coop-mine")
ADMIN_LIST = reverse("v1:monitoring-cooperatives")


def url(name, *args):
    return reverse(f"v1:coop-{name}", args=[getattr(a, "pk", a) for a in args])


@pytest.fixture
def make_coop(district):
    def _make(manager, name="Abahuzamugambi", **extra) -> Cooperative:
        coop = Cooperative.objects.create(
            name=name,
            district=extra.pop("district", district),
            applicant=manager,
            status="approved",
            decided_at=timezone.now(),
            **extra,
        )
        add(coop, manager, role="manager")
        return coop

    return _make


def add(coop, user, status="active", role="member", **extra) -> CooperativeMembership:
    return CooperativeMembership.objects.create(
        cooperative=coop, user=user, district=coop.district, status=status, role=role, **extra
    )


@pytest.fixture
def world(make_user, make_coop):
    """A cooperative with a manager, a member and a person who asked to join."""
    people = {
        "manager": make_user(first_name="Manzi"),
        "member": make_user(
            email="secret@example.com",
            first_name="Aline",
            last_name="Uwase",
            phone_number="+250788000111",
        ),
        "asking": make_user(first_name="Eric"),
        "outsider": make_user(first_name="Other"),
    }
    coop = make_coop(people["manager"])
    rows = {
        "manager": coop.memberships.get(),
        "member": add(coop, people["member"]),
        "asking": add(coop, people["asking"], status="pending"),
    }
    return coop, people, rows


@pytest.fixture
def admin(make_user):
    return make_user(email="sysadmin@example.com", is_staff=True, is_superuser=True)


def application(district, **extra):
    return {"name": "Twitezimbere", "district": district.pk, "description": "Maize", **extra}


# --- Privacy --------------------------------------------------------------------------------------
@pytest.mark.parametrize("status", ["active", "pending"])
def test_managers_see_only_name_phone_and_district(client_for, world, status) -> None:
    coop, people, _ = world
    response = client_for(people["manager"]).get(url("manage-members", coop), {"status": status})
    for row in response.json()["results"]:
        assert set(row) == MEMBER_FIELDS
    assert "@example.com" not in response.content.decode()
    if status == "active":
        aline = next(r for r in response.json()["results"] if r["name"] == "Aline Uwase")
        assert (aline["phone_number"], aline["district"]) == ("+250788000111", "Musanze")


def test_managers_get_nothing_from_a_members_farm(client_for, world, make_farm) -> None:
    coop, people, _ = world
    farm = make_farm(people["member"], name="Hidden Farm")
    FinancialTransaction.objects.create(
        farm=farm, kind="income", category="crop_sale", amount_rwf=1000, date=timezone.localdate()
    )
    client = client_for(people["manager"])
    for name in ("farm-detail", "farm-dashboard", "transaction-list", "financial-summary"):
        assert client.get(reverse(f"v1:{name}", args=[farm.pk])).status_code == 404, name
    assert client.get(reverse("v1:my-transaction-list")).json()["count"] == 0
    assert client.get(reverse("v1:farm-list")).json()["count"] == 0
    for name in ("manage", "manage-members", "detail"):
        assert "Hidden Farm" not in client.get(url(name, coop)).content.decode()


@pytest.mark.parametrize("how", ["leave", "remove"])
def test_details_disappear_when_someone_is_no_longer_a_member(client_for, world, how) -> None:
    coop, people, rows = world
    manager = client_for(people["manager"])
    if how == "leave":
        assert client_for(people["member"]).post(url("leave", coop)).status_code == 204
    else:
        path = url("manage-member", coop, rows["member"])
        assert manager.delete(path).status_code == 204
    for status in ("active", "pending"):
        body = manager.get(url("manage-members", coop), {"status": status}).content.decode()
        assert "Aline" not in body and "+250788000111" not in body
    assert client_for(people["member"]).get(url("detail", coop)).status_code == 404
    rows["member"].refresh_from_db()
    assert rows["member"].ended_at is not None  # the history stays
    bad = manager.get(url("manage-members", coop), {"status": "left"})
    assert bad.status_code == 400


def test_members_never_see_each_other(client_for, world) -> None:
    coop, people, _ = world
    client = client_for(people["member"])
    body = client.get(url("detail", coop))
    assert body.status_code == 200 and "Manzi" not in body.content.decode()
    assert client.get(url("manage-members", coop)).status_code == 403


# --- Access ---------------------------------------------------------------------------------------
READ = ["detail", "announcements"]
MANAGE = [
    ("manage", "get", {}),
    ("manage", "patch", {"description": "x"}),
    ("manage-members", "get", {}),
    ("manage-centres", "get", {}),
    ("manage-centres", "post", {"name": "x"}),
    ("manage-announcements", "post", {"title": "x", "body": "y"}),
]


def test_access_by_role_on_every_page(
    api, client_for, make_user, make_coop, world, admin, district
) -> None:
    coop, people, rows = world
    other_manager = make_user()
    make_coop(other_manager, name="Other Coop")
    centre = coop.centres.create(name="Centre", district=district, address="Main road")
    note = coop.announcements.create(title="Hello", body="Text")
    targets = [(name, [coop], method, data) for name, method, data in MANAGE] + [
        ("manage-member", [coop, rows["member"]], "patch", {"role": "manager"}),
        ("manage-member", [coop, rows["member"]], "delete", {}),
        ("manage-request", [coop, rows["asking"]], "post", {"decision": "approve"}),
        ("manage-centre", [coop, centre], "patch", {"name": "y"}),
        ("manage-centre", [coop, centre], "delete", {}),
        ("manage-announcement", [coop, note], "patch", {"title": "y"}),
        ("manage-announcement", [coop, note], "delete", {}),
    ]
    strangers = [people["asking"], people["outsider"], other_manager, admin]
    for name, args, method, data in targets:
        path = url(name, *args)
        assert getattr(api, method)(path, data, format="json").status_code == 403, name
        for user in strangers:
            response = getattr(client_for(user), method)(path, data, format="json")
            assert response.status_code == 404, (name, method, user)
        response = getattr(client_for(people["member"]), method)(path, data, format="json")
        assert response.status_code == 403, (name, method)
    for name in READ:
        assert api.get(url(name, coop)).status_code == 403
        for user in strangers:
            assert client_for(user).get(url(name, coop)).status_code == 404
        for who in ("member", "manager"):
            assert client_for(people[who]).get(url(name, coop)).status_code == 200


def test_managers_cannot_reach_rows_of_another_cooperative(
    client_for, make_user, make_coop, world, district
) -> None:
    coop, people, rows = world
    stranger = make_user()
    other = make_coop(stranger, name="Other Coop")
    centre = coop.centres.create(name="Centre", district=district, address="Road")
    note = coop.announcements.create(title="Hello", body="Text")
    client = client_for(stranger)
    assert client.delete(url("manage-member", other, rows["member"])).status_code == 404
    request = client.post(
        url("manage-request", other, rows["asking"]), {"decision": "approve"}, format="json"
    )
    assert request.status_code == 404
    assert client.delete(url("manage-centre", other, centre)).status_code == 404
    assert client.delete(url("manage-announcement", other, note)).status_code == 404


@pytest.mark.parametrize("state", ["suspended", "pending", "rejected"])
def test_only_approved_and_active_cooperatives_open(
    client_for, world, make_user, district, state
) -> None:
    coop, people, _ = world
    now = timezone.now()
    changes = {
        "suspended": {"suspended_at": now},
        "pending": {"status": "pending", "decided_at": None},
        "rejected": {"status": "rejected"},
    }[state]
    Cooperative.objects.filter(pk=coop.pk).update(**changes)
    manager = client_for(people["manager"])
    assert manager.get(url("detail", coop)).status_code == 404
    assert manager.get(url("manage", coop)).status_code == 404
    assert manager.get(LIST).json()["count"] == 0
    joining = client_for(make_user()).post(
        url("join", coop), {"district": district.pk}, format="json"
    )
    assert joining.status_code == 404
    assert manager.get(reverse("v1:auth-me")).json()["portals"] == ["user"]


def test_portal_follows_managing_not_membership(client_for, world, make_user) -> None:
    _, people, _ = world
    me = reverse("v1:auth-me")
    assert client_for(people["manager"]).get(me).json()["portals"] == ["user", "coop"]
    for who in ("member", "asking", "outsider"):
        assert "coop" not in client_for(people[who]).get(me).json()["portals"]
    UserRole.objects.create(user=people["manager"], role="transporter")
    assert client_for(people["manager"]).get(me).json()["portals"] == ["transport", "coop"]
    response = client_for(people["member"]).patch(
        me, {"roles": ["coop"], "portals": ["coop"]}, format="json"
    )
    assert response.json()["portals"] == ["user"]  # both are read-only


# --- Searching, joining and leaving ---------------------------------------------------------------
def test_search_by_district_and_name(
    client_for, make_user, make_coop, district, other_district
) -> None:
    me = make_user()
    here = make_coop(make_user(), name="Musanze Potatoes", address="Private road 5")
    make_coop(make_user(), name="Huye Coffee", district=other_district)
    client = client_for(me)

    def names(**params):
        return [c["name"] for c in client.get(LIST, params).json()["results"]]

    assert names() == ["Huye Coffee", "Musanze Potatoes"]
    assert names(district=district.pk) == ["Musanze Potatoes"]
    assert names(q="coffee") == ["Huye Coffee"]
    add(here, me, status="pending")
    row = client.get(LIST, {"q": "potatoes"}).json()["results"][0]
    assert row["my_status"] == "pending"
    assert set(row) == {"id", "name", "description", "district", "my_status"}


def test_join_accept_and_leave(client_for, world, district) -> None:
    coop, people, _ = world
    client = client_for(people["outsider"])
    data = {"district": district.pk}
    assert client.post(url("join", coop), {}, format="json").status_code == 400
    assert client.post(url("join", coop), data, format="json").status_code == 201
    assert client.post(url("join", coop), data, format="json").status_code == 400
    assert client.get(url("detail", coop)).status_code == 404  # still waiting

    row = coop.memberships.get(user=people["outsider"])
    manager = client_for(people["manager"])
    path = url("manage-request", coop, row)
    assert manager.post(path, {"decision": "approve"}, format="json").status_code == 200
    assert manager.post(path, {"decision": "reject"}, format="json").status_code == 409
    assert client.get(url("detail", coop)).json()["my_role"] == "member"
    row.refresh_from_db()
    assert row.decided_by == people["manager"]

    assert client.post(url("leave", coop)).status_code == 204
    assert client.post(url("leave", coop)).status_code == 404
    assert client.post(url("join", coop), data, format="json").status_code == 201


def test_refused_people_are_told_and_can_ask_again(client_for, world, district) -> None:
    coop, people, rows = world
    client, manager = client_for(people["asking"]), client_for(people["manager"])
    path = url("manage-request", coop, rows["asking"])
    assert manager.post(path, {"decision": "reject"}, format="json").status_code == 200
    assert client.get(MINE).json()["memberships"][0]["status"] == "rejected"
    assert manager.post(path, {"decision": "approve"}, format="json").status_code == 404
    again = client.post(url("join", coop), {"district": district.pk}, format="json")
    assert again.status_code == 201
    assert [m["status"] for m in client.get(MINE).json()["memberships"]] == ["pending"]


def test_a_confirmed_email_is_needed(client_for, make_user, world, district) -> None:
    client = client_for(make_user(verified=False))
    data = {"district": district.pk}
    assert client.post(url("join", world[0]), data, format="json").status_code == 403
    assert client.post(LIST, application(district), format="json").status_code == 403


# --- Managing -------------------------------------------------------------------------------------
def test_the_last_manager_stays(client_for, world) -> None:
    coop, people, rows = world
    client = client_for(people["manager"])
    me = url("manage-member", coop, rows["manager"])
    assert client.patch(me, {"role": "member"}, format="json").status_code == 400
    assert client.delete(me).status_code == 400
    assert client.post(url("leave", coop)).status_code == 400

    promote = client.patch(
        url("manage-member", coop, rows["member"]), {"role": "manager"}, format="json"
    )
    assert promote.json()["role"] == "manager"
    assert client.post(url("leave", coop)).status_code == 204
    assert client.get(url("manage", coop)).status_code == 404
    assert client_for(people["member"]).get(url("manage", coop)).status_code == 200


def test_people_who_only_asked_cannot_get_a_role(client_for, world) -> None:
    coop, people, rows = world
    client = client_for(people["manager"])
    path = url("manage-member", coop, rows["asking"])
    assert client.patch(path, {"role": "manager"}, format="json").status_code == 400
    assert client.delete(path).status_code == 400


def test_overview_profile_and_member_search(client_for, world) -> None:
    coop, people, _ = world
    client = client_for(people["manager"])
    body = client.get(url("manage", coop)).json()
    assert (body["members"], body["managers"], body["pending_requests"]) == (2, 1, 1)
    changed = client.patch(
        url("manage", coop), {"address": "Near the market", "name": "Other"}, format="json"
    ).json()
    assert changed["address"] == "Near the market"
    assert changed["name"] == "Abahuzamugambi"  # the approved name is fixed
    found = client.get(url("manage-members", coop), {"q": "uwase"}).json()
    assert [m["name"] for m in found["results"]] == ["Aline Uwase"]
    assert client.get(MINE).json()["memberships"][0]["pending_requests"] == 1
    assert (
        client_for(people["member"]).get(MINE).json()["memberships"][0]["pending_requests"] is None
    )


def test_centres_and_announcements(client_for, world, district) -> None:
    coop, people, _ = world
    manager, member = client_for(people["manager"]), client_for(people["member"])
    centre = {"name": "Main centre", "district": district.pk, "address": "Market road"}
    created = manager.post(url("manage-centres", coop), centre, format="json")
    assert created.status_code == 201
    assert created.json()["district_detail"]["name"] == "Musanze"
    again = {**centre, "name": "MAIN centre"}
    assert manager.post(url("manage-centres", coop), again, format="json").status_code == 400
    assert member.get(url("detail", coop)).json()["centres"][0]["name"] == "Main centre"
    path = url("manage-centre", coop, created.json()["id"])
    assert manager.patch(path, {"address": "New road"}, format="json").status_code == 200
    assert manager.delete(path).status_code == 204
    assert member.get(url("detail", coop)).json()["centres"] == []
    assert manager.post(url("manage-centres", coop), centre, format="json").status_code == 201

    empty = manager.post(
        url("manage-announcements", coop), {"title": " ", "body": "x"}, format="json"
    )
    assert empty.status_code == 400
    note = manager.post(
        url("manage-announcements", coop), {"title": "Meeting", "body": "Friday"}, format="json"
    ).json()
    assert member.get(url("announcements", coop)).json()["results"][0]["title"] == "Meeting"
    path = url("manage-announcement", coop, note["id"])
    assert manager.patch(path, {"body": "Monday"}, format="json").json()["body"] == "Monday"
    assert manager.delete(path).status_code == 204
    assert member.get(url("announcements", coop)).json()["count"] == 0
    assert Announcement.objects.count() == 1


# --- Applications ---------------------------------------------------------------------------------
def decide(client, coop_id, decision, **extra):
    path = reverse("v1:monitoring-cooperative-decision", args=[coop_id])
    return client.post(path, {"decision": decision, **extra}, format="json")


def test_apply_approve_and_become_manager(client_for, make_user, admin, district) -> None:
    applicant = make_user()
    client = client_for(applicant)
    created = client.post(LIST, application(district, status="approved"), format="json")
    assert created.status_code == 201 and created.json()["status"] == "pending"
    coop_id = created.json()["id"]
    assert client.get(url("manage", coop_id)).status_code == 404
    second = client.post(LIST, application(district, name="Second"), format="json")
    assert second.status_code == 400

    overview = client_for(admin).get(reverse("v1:monitoring-overview")).json()
    totals = overview["cooperatives"]
    assert (totals["approved"], totals["pending"], totals["members"]) == (0, 1, 0)
    row = client_for(admin).get(ADMIN_LIST, {"status": "pending", "q": "twite"}).json()["results"]
    assert row[0]["applicant"]["email"] == applicant.email

    assert decide(client_for(admin), coop_id, "approve", note="Welcome").status_code == 200
    assert decide(client_for(admin), coop_id, "reject").status_code == 409
    membership = CooperativeMembership.objects.get()
    assert (membership.user, membership.role, membership.status) == (
        applicant,
        "manager",
        "active",
    )
    assert client.get(url("manage", coop_id)).status_code == 200
    assert mail.outbox[-1].to == [applicant.email]
    assert "/coop" in mail.outbox[-1].body and "Welcome" in mail.outbox[-1].body


def test_rejected_applicants_can_apply_again_with_the_same_name(
    client_for, make_user, admin, district
) -> None:
    client = client_for(make_user())
    coop_id = client.post(LIST, application(district), format="json").json()["id"]
    assert decide(client_for(admin), coop_id, "reject", note="Add your number").status_code == 200
    assert not CooperativeMembership.objects.exists()
    mine = client.get(MINE).json()["applications"][0]
    assert (mine["status"], mine["decision_note"]) == ("rejected", "Add your number")
    assert "Add your number" in mail.outbox[-1].body
    assert client.post(LIST, application(district), format="json").status_code == 201


def test_names_are_unique_ignoring_case(client_for, make_user, make_coop, district) -> None:
    make_coop(make_user(), name="TWITEZIMBERE")
    response = client_for(make_user()).post(LIST, application(district), format="json")
    assert response.status_code == 400 and "name" in response.json()


def test_no_approval_without_an_active_applicant(client_for, make_user, admin, district) -> None:
    applicant = make_user()
    coop_id = client_for(applicant).post(LIST, application(district), format="json").json()["id"]
    applicant.is_active = False
    applicant.save()
    assert decide(client_for(admin), coop_id, "approve").status_code == 400
    assert Cooperative.objects.get().status == "pending"
    assert decide(client_for(admin), coop_id, "reject").status_code == 200


def test_only_system_admins_decide_and_they_see_no_members(
    api, client_for, make_user, admin, world
) -> None:
    coop, people, _ = world
    for client in (api, client_for(people["manager"]), client_for(make_user(is_staff=True))):
        assert client.get(ADMIN_LIST).status_code == 403
        assert decide(client, coop.pk, "approve").status_code == 403
    text = client_for(admin).get(ADMIN_LIST).content.decode()
    assert "Aline" not in text and "+250788000111" not in text


def test_admin_totals_count_without_naming_members(
    client_for, make_user, make_coop, admin, world, other_district, django_assert_max_num_queries
) -> None:
    coop, people, _ = world
    second = make_coop(people["manager"], name="Second", district=other_district)
    Cooperative.objects.filter(pk=second.pk).update(suspended_at=timezone.now())
    add(coop, make_user(), status="left", ended_at=timezone.now())
    for name in ("One", "Two", "Closed"):
        coop.centres.create(
            name=name,
            district=coop.district,
            address="Road",
            archived_at=timezone.now() if name == "Closed" else None,
        )
    coop.announcements.create(title="Hello", body="Text")
    client = client_for(admin)
    assert client.get(reverse("v1:monitoring-overview")).json()["cooperatives"] == {
        "approved": 2,
        "new_last_7_days": 2,
        "pending": 0,
        "suspended": 1,
        "members": 2,  # the manager of both counts once
        "centres": 2,
        "districts": 2,
    }
    with django_assert_max_num_queries(4):
        response = client.get(ADMIN_LIST, {"status": "approved", "suspended": "false"})
    (row,) = response.json()["results"]
    counts = ("members", "managers", "join_requests", "centres", "announcements")
    assert [row[key] for key in counts] == [2, 1, 1, 2, 1]
    assert "Aline" not in response.content.decode()
    suspended = client.get(ADMIN_LIST, {"suspended": "true"}).json()["results"]
    assert [c["name"] for c in suspended] == ["Second"]


def suspend(client, coop_id, suspended):
    path = reverse("v1:monitoring-cooperative-suspension", args=[coop_id])
    return client.post(path, {"suspended": suspended}, format="json")


def test_suspending_closes_a_cooperative_and_lifting_restores_it(
    client_for, admin, world, caplog
) -> None:
    coop, people, _ = world
    manager, member = client_for(people["manager"]), client_for(people["member"])
    with caplog.at_level("INFO", logger="agrilink.audit"):
        assert suspend(client_for(admin), coop.pk, True).status_code == 200
    assert f"cooperative.suspended cooperative={coop.pk} by={admin.pk}" in caplog.text
    assert suspend(client_for(admin), coop.pk, True).status_code == 409
    assert manager.get(url("manage", coop)).status_code == 404
    assert member.get(url("announcements", coop)).status_code == 404
    assert member.get(LIST).json()["count"] == 0
    assert member.get(MINE).json()["memberships"][0]["suspended"] is True

    assert suspend(client_for(admin), coop.pk, False).status_code == 200
    assert suspend(client_for(admin), coop.pk, False).status_code == 409
    assert manager.get(url("manage", coop)).json()["members"] == 2
    assert member.get(url("detail", coop)).status_code == 200


def test_only_system_admins_suspend_and_only_approved_cooperatives(
    api, client_for, make_user, admin, world, district
) -> None:
    coop, people, _ = world
    for client in (api, client_for(people["manager"]), client_for(make_user(is_staff=True))):
        assert suspend(client, coop.pk, True).status_code == 403
    coop.refresh_from_db()
    assert coop.suspended_at is None
    waiting = Cooperative.objects.create(name="W", district=district, applicant=people["asking"])
    assert suspend(client_for(admin), waiting.pk, True).status_code == 404
    path = reverse("v1:monitoring-cooperative-suspension", args=[coop.pk])
    assert client_for(admin).post(path, {}, format="json").status_code == 400


# --- Database rules -------------------------------------------------------------------------------
def test_database_constraints(world, make_user, district) -> None:
    coop, people, rows = world
    bad = [
        lambda: add(coop, people["member"], status="pending"),
        lambda: add(coop, make_user(), status="pending", role="manager"),
        lambda: add(coop, make_user(), status="left"),
        lambda: Cooperative.objects.create(name="X", district=district, status="approved"),
        lambda: Cooperative.objects.create(name=coop.name.upper(), district=district),
        lambda: coop.announcements.create(title="", body="x"),
    ]
    for create in bad:
        with pytest.raises(IntegrityError), transaction.atomic():
            create()


def test_query_counts_do_not_grow(client_for, world, make_user, django_assert_max_num_queries):
    coop, people, _ = world
    for _ in range(10):
        add(coop, make_user())
    client = client_for(people["manager"])
    with django_assert_max_num_queries(5):
        client.get(url("manage-members", coop))
    with django_assert_max_num_queries(4):
        client.get(MINE)
