"""Phase 6a: transport providers, requests, quotes, statuses and finance."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.core import mail
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import UserRole
from apps.farms.models import FarmRole, FinancialTransaction
from apps.locations.models import AdministrativeArea
from apps.transport.models import TransportEvent, TransportProvider, TransportRequest

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _mail(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


def u(name, *args):
    return reverse(f"v1:{name}", args=args)


@pytest.fixture
def driver(make_user):
    return make_user(
        roles=["transporter"],
        first_name="Claude",
        last_name="Nshimiyimana",
        email="driver@example.com",
    )


@pytest.fixture
def farmer(make_user):
    return make_user(first_name="Aline", last_name="Uwase", email="aline@example.com")


@pytest.fixture
def stranger(make_user):
    return make_user(roles=["transporter"])


@pytest.fixture
def far_district(db):
    return AdministrativeArea.objects.get(level="district", name="Rusizi")


@pytest.fixture
def provider(client_for, driver, district, other_district) -> dict:
    response = client_for(driver).post(
        u("transport-my-provider"),
        {
            "business_name": "Musanze Movers",
            "description": "Pickups and small trucks.",
            "base_district": district.pk,
            "service_districts": [district.pk, other_district.pk],
            "vehicle_types": ["small_truck", "car", "car"],
            "max_load_kg": 3000,
        },
        format="json",
    )
    assert response.status_code == 201, response.json()
    return response.json()


def tomorrow() -> str:
    return (timezone.localdate() + timedelta(days=1)).isoformat()


def request_payload(district, other_district, **extra):
    return {
        "pickup_district": district.pk,
        "pickup_details": "Kinigi market, gate 2",
        "dropoff_district": other_district.pk,
        "preferred_date": tomorrow(),
        "load_description": "20 bags of potatoes",
        "load_weight_kg": "2000",
        **extra,
    }


@pytest.fixture
def job(client_for, farmer, provider, district, other_district) -> dict:
    response = client_for(farmer).post(
        u("transport-create-request", provider["id"]),
        request_payload(district, other_district),
        format="json",
    )
    assert response.status_code == 201, response.json()
    return response.json()


def advance_to_delivered(client_for, driver, farmer, rid, price="25000") -> None:
    assert (
        client_for(driver).post(u("transport-quote", rid), {"price_rwf": price}).status_code == 200
    )
    assert client_for(farmer).post(u("transport-accept", rid)).status_code == 200
    assert client_for(driver).post(u("transport-pickup", rid)).status_code == 200
    assert client_for(driver).post(u("transport-deliver", rid)).status_code == 200


# --- Providers --------------------------------------------------------------------------------
def test_provider_profile_rules(client_for, make_user, provider, district) -> None:
    assert provider["vehicle_types"] == ["car", "small_truck"]  # de-duplicated, sorted
    unverified = make_user(verified=False, roles=["transporter"])
    payload = {
        "business_name": "Other",
        "base_district": district.pk,
        "service_districts": [district.pk],
        "vehicle_types": ["car"],
    }
    assert client_for(unverified).post(u("transport-my-provider"), payload).status_code == 403
    other = client_for(make_user(roles=["transporter"]))
    bad = [
        {**payload, "business_name": "musanze movers"},  # name taken
        {**payload, "vehicle_types": []},
        {**payload, "vehicle_types": ["rocket"]},
        {**payload, "service_districts": []},
        {**payload, "max_load_kg": 0},
    ]
    for item in bad:
        assert other.post(u("transport-my-provider"), item, format="json").status_code == 400, item


def test_public_directory_has_no_contact_details(api, provider, district, far_district) -> None:
    body = api.get(u("transport-providers")).json()
    assert body["count"] == 1
    item = body["results"][0]
    assert set(item) == {
        "id",
        "business_name",
        "description",
        "base_district",
        "service_districts",
        "vehicle_types",
        "max_load_kg",
        "accepting_requests",
        "reviewed",
        "completed_jobs",
    }
    text = str(item)
    assert "driver@example.com" not in text and "Nshimiyimana" not in text
    # Filters
    assert api.get(u("transport-providers") + f"?district={district.pk}").json()["count"] == 1
    assert api.get(u("transport-providers") + f"?district={far_district.pk}").json()["count"] == 0
    assert api.get(u("transport-providers") + "?vehicle=car").json()["count"] == 1
    assert api.get(u("transport-providers") + "?vehicle=refrigerated").json()["count"] == 0
    assert api.get(u("transport-providers") + "?q=movers trucks").json()["count"] == 1
    assert api.get(u("transport-providers") + "?q=movers boats").json()["count"] == 0
    assert api.get(u("transport-providers") + "?vehicle=rocket").status_code == 400


def test_suspended_provider_is_hidden(api, client_for, farmer, provider, district, other_district):
    TransportProvider.objects.filter(pk=provider["id"]).update(suspended_at=timezone.now())
    assert api.get(u("transport-provider", provider["id"])).status_code == 404
    assert api.get(u("transport-providers")).json()["count"] == 0
    response = client_for(farmer).post(
        u("transport-create-request", provider["id"]),
        request_payload(district, other_district),
        format="json",
    )
    assert response.status_code == 404


# --- Requests ---------------------------------------------------------------------------------
def test_request_rules(
    client_for, driver, farmer, provider, district, other_district, far_district
):
    farmer_client = client_for(farmer)
    path = u("transport-create-request", provider["id"])
    # Not served at either end; date in the past; empty load; own provider profile.
    outside = request_payload(far_district, far_district)
    assert farmer_client.post(path, outside, format="json").status_code == 400
    yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
    past = request_payload(district, other_district, preferred_date=yesterday)
    assert farmer_client.post(path, past, format="json").status_code == 400
    empty = request_payload(district, other_district, load_description="  ")
    assert farmer_client.post(path, empty, format="json").status_code == 400
    mine = request_payload(district, other_district)
    assert client_for(driver).post(path, mine, format="json").status_code == 400
    # Served at one end is enough.
    one_end = request_payload(far_district, district)
    assert farmer_client.post(path, one_end, format="json").status_code == 201
    # Not accepting new requests.
    TransportProvider.objects.filter(pk=provider["id"]).update(accepting_requests=False)
    assert farmer_client.post(path, mine, format="json").status_code == 409


def test_full_lifecycle_and_privacy(
    client_for, driver, farmer, stranger, job, django_capture_on_commit_callbacks
) -> None:
    rid = job["id"]
    driver_client, farmer_client = client_for(driver), client_for(farmer)
    seen = driver_client.get(u("transport-request", rid)).json()
    assert seen["counterpart"] == "Aline U." and "aline@example.com" not in str(seen)
    assert seen["pickup_details"] == "Kinigi market, gate 2"
    assert seen["actions"] == ["quote", "decline"]
    assert driver_client.get(u("transport-notifications")).json()["provider"] == 1
    # Strangers see nothing.
    assert client_for(stranger).get(u("transport-request", rid)).status_code == 404
    for name in ("transport-quote", "transport-accept", "transport-pickup", "transport-cancel"):
        assert client_for(stranger).post(u(name, rid), {}).status_code == 404

    # Wrong side / wrong order.
    assert farmer_client.post(u("transport-quote", rid), {"price_rwf": "1"}).status_code == 403
    assert farmer_client.post(u("transport-accept", rid)).status_code == 409  # no quote yet
    assert driver_client.post(u("transport-pickup", rid)).status_code == 409

    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        quoted = driver_client.post(
            u("transport-quote", rid), {"price_rwf": "25000", "note": "Leaves at 7:00"}
        )
    assert quoted.status_code == 200 and quoted.json()["status"] == "quoted"
    assert len(mail.outbox) == 1 and "25000" not in mail.outbox[0].body
    assert farmer_client.get(u("transport-notifications")).json()["requester"] == 1
    # Changing the quote is allowed before scheduling; the same quote again adds no event.
    driver_client.post(u("transport-quote", rid), {"price_rwf": "24000"})
    driver_client.post(u("transport-quote", rid), {"price_rwf": "24000"})
    assert TransportEvent.objects.filter(request_id=rid, event="quoted").count() == 2

    assert driver_client.post(u("transport-accept", rid)).status_code == 403
    assert farmer_client.post(u("transport-accept", rid)).json()["status"] == "scheduled"
    assert farmer_client.post(u("transport-accept", rid)).status_code == 200  # repeat no-op
    assert driver_client.post(u("transport-quote", rid), {"price_rwf": "1"}).status_code == 409
    assert driver_client.post(u("transport-deliver", rid)).status_code == 409  # pickup first
    assert farmer_client.post(u("transport-pickup", rid)).status_code == 403
    assert driver_client.post(u("transport-pickup", rid)).json()["status"] == "picked_up"
    cancel = farmer_client.post(u("transport-cancel", rid), {"reason": "Too late"})
    assert cancel.status_code == 409  # no cancelling after pickup
    done = driver_client.post(u("transport-deliver", rid)).json()
    assert done["status"] == "delivered" and done["quote_rwf"] == "24000.00"
    assert [e["event"] for e in done["events"]] == [
        "requested",
        "quoted",
        "quoted",
        "accepted",
        "picked_up",
        "delivered",
    ]
    # No GPS or tracking fields anywhere.
    assert not any(k in str(done).lower() for k in ("latitude", "longitude", "gps", "tracking"))


def test_decline_and_cancel_rules(client_for, driver, farmer, job) -> None:
    rid = job["id"]
    driver_client, farmer_client = client_for(driver), client_for(farmer)
    # The provider declines (not cancels) before scheduling; a reason is required.
    assert driver_client.post(u("transport-cancel", rid), {"reason": "Busy"}).status_code == 403
    assert driver_client.post(u("transport-decline", rid), {"reason": ""}).status_code == 400
    declined = driver_client.post(u("transport-decline", rid), {"reason": "No truck that day"})
    assert declined.json()["status"] == "declined"
    assert declined.json()["close_reason"] == "No truck that day"
    assert farmer_client.post(u("transport-accept", rid)).status_code == 409
    assert farmer_client.post(u("transport-cancel", rid), {"reason": "Ok then"}).status_code == 409


def test_provider_can_cancel_scheduled_job(client_for, driver, farmer, job) -> None:
    rid = job["id"]
    client_for(driver).post(u("transport-quote", rid), {"price_rwf": "9000"})
    client_for(farmer).post(u("transport-accept", rid))
    response = client_for(driver).post(u("transport-cancel", rid), {"reason": "Truck broke down"})
    assert response.status_code == 200 and response.json()["status"] == "cancelled"
    assert client_for(driver).post(u("transport-pickup", rid)).status_code == 409


def _make_order(seller, buyer, district):
    from apps.commerce.models import Offer, Order
    from apps.marketplace.models import Inquiry, Listing, SellerProfile

    shop = SellerProfile.objects.create(
        user=seller, shop_name="Shop", seller_type="producer", district=district
    )
    listing = Listing.objects.create(
        seller=shop,
        category="crop_produce",
        title="Potatoes",
        quantity=Decimal("10"),
        unit="kg",
        price_rwf=Decimal("1"),
        district=district,
    )
    inquiry = Inquiry.objects.create(
        listing=listing,
        buyer=buyer,
        seller=shop,
        last_sender=buyer,
        last_message_at=timezone.now(),
    )
    offer = Offer.objects.create(
        inquiry=inquiry,
        proposed_by=seller,
        quantity=1,
        unit_price_rwf=1,
        status="accepted",
        responded_at=timezone.now(),
    )
    return Order.objects.create(
        offer=offer,
        inquiry=inquiry,
        listing=listing,
        buyer=buyer,
        seller=shop,
        title="Potatoes",
        category="crop_produce",
        unit="kg",
        quantity=1,
        unit_price_rwf=1,
        total_rwf=1,
    )


def test_order_link_must_be_own_order(
    client_for, farmer, stranger, provider, district, other_district, make_user
) -> None:
    order = _make_order(make_user(), farmer, district)
    path = u("transport-create-request", provider["id"])
    theirs = request_payload(district, other_district, order=order.pk)
    assert client_for(stranger).post(path, theirs, format="json").status_code == 400
    created = client_for(farmer).post(path, theirs, format="json").json()
    assert created["order"] == {"id": order.pk, "title": "Potatoes"}
    # The provider is not a party to the order, so they don't see it.
    provider_user = TransportProvider.objects.get(pk=provider["id"]).user
    assert (
        client_for(provider_user).get(u("transport-request", created["id"])).json()["order"] is None
    )


# --- Finance ----------------------------------------------------------------------------------
def test_finance_posting(client_for, make_farm, add_member, make_user, driver, farmer, job) -> None:
    rid = job["id"]
    farmer_farm = make_farm(farmer, name="Aline Farm")
    driver_farm = make_farm(driver, name="Driver Farm")
    path = u("transport-finance", rid)
    assert client_for(farmer).post(path, {"farm": farmer_farm.pk}).status_code == 409
    advance_to_delivered(client_for, driver, farmer, rid)
    assert FinancialTransaction.objects.count() == 0  # opt-in only

    assert client_for(farmer).post(path, {"farm": driver_farm.pk}).status_code == 404
    worker_farm = make_farm(make_user(), name="Other")
    add_member(worker_farm, farmer, FarmRole.WORKER)
    assert client_for(farmer).post(path, {"farm": worker_farm.pk}).status_code == 403

    expense = client_for(farmer).post(path, {"farm": farmer_farm.pk}).json()["finance"]
    assert expense["kind"] == "expense" and expense["category"] == "transport"
    assert expense["amount_rwf"] == "25000.00"
    assert client_for(farmer).post(path, {"farm": farmer_farm.pk}).status_code == 200
    second = make_farm(farmer, name="Aline Second")
    assert client_for(farmer).post(path, {"farm": second.pk}).status_code == 409

    income = client_for(driver).post(path, {"farm": driver_farm.pk}).json()["finance"]
    assert income["kind"] == "income" and income["category"] == "service_income"
    txn = (
        client_for(farmer)
        .get(reverse("v1:transaction-detail", args=[farmer_farm.pk, expense["transaction_id"]]))
        .json()
    )
    assert txn["source"] == "transport"
    assert txn["origin"] == {
        "kind": "transport_request",
        "id": rid,
        "label": f"transport request #{rid}",
    }
    detail_path = reverse("v1:transaction-detail", args=[farmer_farm.pk, txn["id"]])
    assert client_for(farmer).patch(detail_path, {"amount_rwf": "1"}).status_code == 400

    removed = client_for(farmer).delete(path).json()
    assert removed["finance"] is None
    assert FinancialTransaction.objects.active().filter(source="transport").count() == 1
    assert TransportRequest.objects.get(pk=rid).requester_transaction is None


# --- Transport company portal and choosing a company for an order (DEC-62) ---------------------
def _deliver(client_for, driver, farmer, job_id) -> None:
    company = client_for(driver)
    company.post(u("transport-quote", job_id), {"price_rwf": "25000"}, format="json")
    client_for(farmer).post(u("transport-accept", job_id))
    company.post(u("transport-pickup", job_id))
    assert company.post(u("transport-deliver", job_id)).json()["status"] == "delivered"


def test_dashboard_needs_a_profile(client_for, stranger, api) -> None:
    assert client_for(stranger).get(u("transport-my-dashboard")).status_code == 404
    assert api.get(u("transport-my-dashboard")).status_code in (401, 403)


def test_dashboard_shows_only_my_jobs(client_for, driver, farmer, job, district) -> None:
    body = client_for(driver).get(u("transport-my-dashboard")).json()
    assert body["provider"]["business_name"] == "Musanze Movers"
    assert body["counts"] == {
        "requested": 1,
        "scheduled": 0,
        "picked_up": 0,
        "quoted": 0,
        "delivered": 0,
    }
    assert [r["id"] for r in body["to_do"]] == [job["id"]]
    assert body["to_do"][0]["role"] == "provider"
    assert "aline@example.com" not in str(body)

    # Another company sees none of it.
    UserRole.objects.create(user=farmer, role="transporter")
    rival = client_for(farmer)
    created = rival.post(
        u("transport-my-provider"),
        {
            "business_name": "Rival",
            "base_district": district.pk,
            "service_districts": [district.pk],
            "vehicle_types": ["car"],
        },
        format="json",
    )
    assert created.status_code == 201
    body = rival.get(u("transport-my-dashboard")).json()
    assert body["to_do"] == [] and body["counts"]["requested"] == 0


def test_delivered_jobs_count_in_dashboard_and_directory(
    client_for, api, driver, farmer, job, district
) -> None:
    _deliver(client_for, driver, farmer, job["id"])
    body = client_for(driver).get(u("transport-my-dashboard")).json()
    assert body["counts"]["delivered"] == body["delivered_last_30_days"] == 1
    assert body["value_last_30_days_rwf"] == "25000.00"
    assert body["to_do"] == []
    listed = api.get(u("transport-providers") + f"?district={district.pk}").json()
    assert listed["count"] == 1
    assert listed["results"][0]["completed_jobs"] == 1


def test_directory_lists_companies_taking_requests_first(
    client_for, api, driver, stranger, provider, district
) -> None:
    client_for(stranger).post(
        u("transport-my-provider"),
        {
            "business_name": "A Busy Company",
            "base_district": district.pk,
            "service_districts": [district.pk],
            "vehicle_types": ["car"],
            "accepting_requests": False,
        },
        format="json",
    )
    names = [p["business_name"] for p in api.get(u("transport-providers")).json()["results"]]
    assert names == ["Musanze Movers", "A Busy Company"]


def test_requests_for_an_order_are_only_shown_to_the_sender(
    client_for, driver, farmer, stranger, provider, district, other_district
) -> None:
    order = _make_order(farmer, stranger, district)
    sent = client_for(farmer).post(
        u("transport-create-request", provider["id"]),
        request_payload(district, other_district, order=order.pk),
        format="json",
    )
    assert sent.status_code == 201, sent.json()
    url = u("transport-requests") + f"?order={order.pk}"
    assert [r["id"] for r in client_for(farmer).get(url).json()["results"]] == [sent.json()["id"]]
    assert client_for(stranger).get(url).json()["count"] == 0  # the buyer
    assert client_for(driver).get(url).json()["count"] == 0  # the company can't probe orders


def test_order_suggests_the_listing_district_as_pickup(
    client_for, farmer, stranger, district
) -> None:
    order = _make_order(farmer, stranger, district)
    body = client_for(farmer).get(u("market-order", order.pk)).json()
    assert body["listing_district"] == {
        "id": district.pk,
        "name": district.name,
        "province": district.parent_id,
    }
