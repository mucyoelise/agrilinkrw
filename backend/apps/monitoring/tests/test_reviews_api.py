"""DEC-64: reviewing shops and transport companies in the admin portal."""

from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone

from apps.marketplace.models import SellerProfile
from apps.monitoring.models import ReviewDecision
from apps.transport.models import TransportProvider

pytestmark = pytest.mark.django_db

LIST = reverse("v1:monitoring-reviews")


@pytest.fixture
def admin(make_user):
    return make_user(
        email="sysadmin@example.com", first_name="Sys", is_staff=True, is_superuser=True
    )


@pytest.fixture
def make_shop(make_user, district):
    def _make(name="Aline Shop", **extra):
        user = extra.pop("user", None) or make_user()
        return SellerProfile.objects.create(
            user=user, shop_name=name, seller_type="supplier", district=district, **extra
        )

    return _make


@pytest.fixture
def make_company(make_user, other_district):
    def _make(name="Fast Trucks", **extra):
        return TransportProvider.objects.create(
            user=make_user(),
            business_name=name,
            base_district=other_district,
            vehicle_types=["car"],
            **extra,
        )

    return _make


def decide(client, kind, profile_id, decision, **extra):
    address = reverse("v1:monitoring-review-decision", args=[kind, profile_id])
    return client.post(address, {"decision": decision, **extra}, format="json")


def names(client, **params):
    return [item["name"] for item in client.get(LIST, params).json()["results"]]


def test_only_system_admins_may_list_or_decide(
    api, make_user, client_for, admin, make_shop, make_company
) -> None:
    owner = make_user()
    shop, company = make_shop(user=owner), make_company()
    outsiders = [api, client_for(owner), client_for(make_user(is_staff=True))]
    for client in outsiders:
        assert client.get(LIST).status_code == 403
        assert decide(client, "shop", shop.pk, "approve").status_code == 403
        assert decide(client, "transport", company.pk, "approve").status_code == 403
    shop.refresh_from_db()
    company.refresh_from_db()
    assert shop.review_status == company.review_status == "not_reviewed"
    assert not ReviewDecision.objects.exists()
    assert client_for(admin).get(LIST).status_code == 200


def test_waiting_list_mixes_both_kinds_and_matches_the_overview(
    client_for, admin, make_shop, make_company
) -> None:
    now = timezone.now()
    make_shop("New Shop")
    old = make_company("Old Company")
    TransportProvider.objects.filter(pk=old.pk).update(created_at=now - timedelta(days=3))
    make_shop("Hidden Shop", suspended_at=now)
    make_shop("Done Shop", review_status="reviewed", reviewed_at=now)
    client = client_for(admin)

    assert names(client) == ["Old Company", "New Shop"]  # longest waiting first
    assert names(client, kind="shop") == ["New Shop"]
    assert names(client, status="reviewed") == ["Done Shop"]
    overview = client.get(reverse("v1:monitoring-overview")).json()
    assert overview["marketplace"]["shops"]["not_reviewed"] == 1
    assert overview["transport"]["providers"]["not_reviewed"] == 1


def test_search_covers_name_place_and_owner(
    client_for, admin, make_user, make_shop, make_company
) -> None:
    make_shop("Seeds Plus", user=make_user(email="claudine@example.com", first_name="Claudine"))
    make_company("Fast Trucks")
    client = client_for(admin)
    assert names(client, q="seeds") == ["Seeds Plus"]
    assert names(client, q="huye") == ["Fast Trucks"]
    assert names(client, q="Claudine Musanze") == ["Seeds Plus"]
    assert names(client, q="claudine@example.com") == ["Seeds Plus"]
    assert names(client, q="nobody") == []
    assert client.get(LIST, {"status": "other"}).status_code == 400
    assert client.get(LIST, {"kind": "farm"}).status_code == 400


def test_list_is_paginated_across_both_kinds(client_for, admin, make_shop, make_company) -> None:
    for n in range(11):
        make_shop(f"Shop {n}")
        make_company(f"Company {n}")
    client = client_for(admin)
    first, second = client.get(LIST).json(), client.get(LIST, {"page": 2}).json()
    assert first["count"] == 22
    assert (len(first["results"]), len(second["results"])) == (20, 2)
    seen = {(i["kind"], i["id"]) for i in first["results"] + second["results"]}
    assert len(seen) == 22


def test_query_count_does_not_grow_with_the_list(
    client_for, admin, make_shop, make_company, django_assert_max_num_queries
) -> None:
    for n in range(8):
        shop, company = make_shop(f"Shop {n}"), make_company(f"Company {n}")
        ReviewDecision.objects.create(shop=shop, approved=False, decided_at=timezone.now())
        ReviewDecision.objects.create(provider=company, approved=False, decided_at=timezone.now())
    with django_assert_max_num_queries(8):
        client_for(admin).get(LIST)


@pytest.mark.parametrize(
    ("kind", "public"),
    [("shop", "marketplace/sellers"), ("transport", "transport/providers")],
)
def test_approve_then_remove_drives_the_public_badge_and_keeps_history(
    api, client_for, admin, make_shop, make_company, kind, public
) -> None:
    profile = make_shop() if kind == "shop" else make_company()
    address = f"/api/v1/{public}/{profile.pk}/"
    client = client_for(admin)
    assert api.get(address).json()["reviewed"] is False

    response = decide(client, kind, profile.pk, "approve", note="  Visited the store  ")
    assert response.status_code == 200
    profile.refresh_from_db()
    assert profile.review_status == "reviewed"
    assert profile.reviewed_by == admin and profile.reviewed_at is not None
    assert api.get(address).json()["reviewed"] is True
    assert "Visited" not in api.get(address).content.decode()
    item = client.get(LIST, {"status": "reviewed"}).json()["results"][0]
    assert item["reviewed_by"] == admin.full_name
    assert item["history"][0]["note"] == "Visited the store"

    assert decide(client, kind, profile.pk, "remove").status_code == 200
    profile.refresh_from_db()
    assert (profile.review_status, profile.reviewed_at, profile.reviewed_by) == (
        "not_reviewed",
        None,
        None,
    )
    assert api.get(address).json()["reviewed"] is False
    history = client.get(LIST).json()["results"][0]["history"]
    assert [entry["approved"] for entry in history] == [False, True]
    assert all(entry["decided_by"] == admin.full_name for entry in history)


def test_repeated_decisions_conflict_and_change_nothing(client_for, admin, make_shop) -> None:
    shop = make_shop()
    client = client_for(admin)
    assert decide(client, "shop", shop.pk, "remove").status_code == 409
    assert decide(client, "shop", shop.pk, "approve").status_code == 200
    assert decide(client, "shop", shop.pk, "approve").status_code == 409
    assert ReviewDecision.objects.count() == 1


def test_bad_requests(client_for, admin, make_shop) -> None:
    shop = make_shop()
    client = client_for(admin)
    assert decide(client, "shop", 999999, "approve").status_code == 404
    assert decide(client, "farm", shop.pk, "approve").status_code == 404
    assert decide(client, "shop", shop.pk, "reject").status_code == 400
    assert decide(client, "shop", shop.pk, "approve", note="x" * 501).status_code == 400
    assert not ReviewDecision.objects.exists()


def test_badges_from_before_have_no_history(client_for, admin, make_shop) -> None:
    make_shop(review_status="reviewed", reviewed_at=timezone.now(), reviewed_by=admin)
    item = client_for(admin).get(LIST, {"status": "reviewed"}).json()["results"][0]
    assert item["history"] == [] and item["reviewed_by"] == admin.full_name


@pytest.mark.parametrize("kind", ["shop", "transport"])
def test_django_admin_still_works_and_keeps_the_same_history(
    client, admin, make_shop, make_company, kind
) -> None:
    profile = make_shop() if kind == "shop" else make_company()
    page = "marketplace_sellerprofile" if kind == "shop" else "transport_transportprovider"
    address = reverse(f"admin:{page}_changelist")
    client.force_login(admin)
    for action, status in (("mark_reviewed", "reviewed"), ("clear_review", "not_reviewed")):
        response = client.post(address, {"action": action, "_selected_action": [profile.pk]})
        assert response.status_code == 302
        profile.refresh_from_db()
        assert profile.review_status == status
    assert [d.approved for d in ReviewDecision.objects.all()] == [False, True]
    assert set(ReviewDecision.objects.values_list("decided_by", flat=True)) == {admin.pk}


def test_a_decision_belongs_to_exactly_one_profile(make_shop, make_company) -> None:
    now = timezone.now()
    for targets in ({}, {"shop": make_shop(), "provider": make_company()}):
        with pytest.raises(IntegrityError), transaction.atomic():
            ReviewDecision.objects.create(approved=True, decided_at=now, **targets)
