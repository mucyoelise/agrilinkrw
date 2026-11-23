"""Phase 5: offers, orders, stock ledger and order-linked Finance entries."""

from decimal import Decimal

import pytest
from django.core import mail
from django.core.management import call_command
from django.urls import reverse

from apps.commerce.models import Offer, Order, OrderEvent, StockMovement
from apps.commerce.stock import reconcile
from apps.farms.models import FarmRole, FinancialTransaction
from apps.marketplace.models import Listing, SellerProfile

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _mail(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


def u(name, *args):
    return reverse(f"v1:{name}", args=args)


@pytest.fixture
def seller_user(make_user):
    return make_user(first_name="Jean", last_name="Habimana", email="jean@example.com")


@pytest.fixture
def buyer(make_user):
    return make_user(first_name="Aline", last_name="Uwase", email="aline@example.com")


@pytest.fixture
def stranger(make_user):
    return make_user(first_name="Eric")


@pytest.fixture
def shop(seller_user, district):
    return SellerProfile.objects.create(
        user=seller_user, shop_name="Jean's Farm", seller_type="both", district=district
    )


@pytest.fixture
def listing(client_for, seller_user, shop, district) -> dict:
    response = client_for(seller_user).post(
        u("market-my-listings"),
        {
            "title": "Irish potatoes",
            "category": "crop_produce",
            "quantity": "100",
            "unit": "kg",
            "price_rwf": "450",
            "district": district.pk,
            "status": "published",
        },
        format="json",
    )
    assert response.status_code == 201, response.json()
    return response.json()


@pytest.fixture
def inquiry(client_for, buyer, listing) -> dict:
    response = client_for(buyer).post(
        u("market-start-inquiry", listing["id"]), {"message": "Do you deliver?"}, format="json"
    )
    assert response.status_code == 201
    return response.json()


def offer(client, inquiry_id, quantity="40", price="420", note=""):
    return client.post(
        u("market-make-offer", inquiry_id),
        {"quantity": quantity, "unit_price_rwf": price, "note": note},
        format="json",
    )


def pending_offer_id(inquiry_body) -> int:
    return next(o["id"] for o in inquiry_body["offers"] if o["status"] == "pending")


def listing_quantity(listing_id) -> Decimal:
    return Listing.objects.get(pk=listing_id).quantity


@pytest.fixture
def order(client_for, buyer, seller_user, inquiry) -> dict:
    body = offer(client_for(buyer), inquiry["id"]).json()
    response = client_for(seller_user).post(u("market-offer-accept", pending_offer_id(body)))
    assert response.status_code == 201, response.json()
    return response.json()


# --- Stock ledger -----------------------------------------------------------------------------
def test_new_listing_has_opening_movement(listing) -> None:
    movements = list(StockMovement.objects.filter(listing_id=listing["id"]))
    assert [(m.kind, m.quantity_change, m.balance_after) for m in movements] == [
        ("initial", Decimal("100"), Decimal("100"))
    ]
    assert reconcile() == []


def test_editing_quantity_records_adjustment(client_for, seller_user, listing) -> None:
    client = client_for(seller_user)
    response = client.patch(
        u("market-my-listing", listing["id"]), {"quantity": "70"}, format="json"
    )
    assert response.status_code == 200 and response.json()["quantity"] == "70.000"
    history = client.get(u("market-my-stock", listing["id"])).json()["results"]
    assert [(h["kind"], h["quantity_change"]) for h in history] == [
        ("adjustment", "-30.000"),
        ("initial", "100.000"),
    ]
    # Editing other fields leaves the stock alone.
    client.patch(u("market-my-listing", listing["id"]), {"title": "Potatoes"}, format="json")
    assert StockMovement.objects.filter(listing_id=listing["id"]).count() == 2
    assert reconcile() == []


def test_new_listing_needs_quantity(client_for, seller_user, shop, district) -> None:
    response = client_for(seller_user).post(
        u("market-my-listings"),
        {
            "title": "Beans",
            "category": "crop_produce",
            "quantity": "0",
            "unit": "kg",
            "price_rwf": "800",
            "district": district.pk,
        },
        format="json",
    )
    assert response.status_code == 400 and "quantity" in response.json()


def test_restock_and_adjustment_rules(client_for, seller_user, stranger, listing) -> None:
    client = client_for(seller_user)
    path = u("market-my-stock", listing["id"])
    assert (
        client.post(path, {"kind": "restock", "quantity_change": "25"}, format="json").status_code
        == 201
    )
    assert listing_quantity(listing["id"]) == Decimal("125")
    bad = [
        {"kind": "restock", "quantity_change": "-5"},
        {"kind": "adjustment", "quantity_change": "0"},
        {"kind": "adjustment", "quantity_change": "-126"},  # would go negative
        {"kind": "order_reserved", "quantity_change": "-1"},  # reserved for orders
    ]
    for payload in bad:
        assert client.post(path, payload, format="json").status_code == 400, payload
    assert listing_quantity(listing["id"]) == Decimal("125")
    # Other users can neither read nor change the stock.
    other = client_for(stranger)
    assert other.get(path).status_code == 404
    assert other.post(path, {"kind": "restock", "quantity_change": "5"}).status_code == 404


def test_reconcile_command_reports_mismatch(listing) -> None:
    call_command("reconcile_listing_stock")  # all good: no exit
    Listing.objects.filter(pk=listing["id"]).update(quantity=Decimal("99"))
    with pytest.raises(SystemExit):
        call_command("reconcile_listing_stock")


# --- Offers -----------------------------------------------------------------------------------
def test_offer_counter_and_accept_flow(
    client_for, buyer, seller_user, inquiry, listing, django_capture_on_commit_callbacks
) -> None:
    buyer_client, seller_client = client_for(buyer), client_for(seller_user)
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        first = offer(buyer_client, inquiry["id"], "40", "400", "Pickup Saturday")
    assert first.status_code == 201
    body = first.json()
    assert body["offers"][0]["total_rwf"] == "16000.00"
    assert body["offers"][0]["from_me"] is True and body["offers"][0]["can_respond"] is False
    # The seller is notified without the terms.
    assert len(mail.outbox) == 1 and "400" not in mail.outbox[0].body
    assert seller_client.get(u("market-notifications")).json()["selling"] == 1

    # Seller counters: the buyer's offer becomes "countered".
    countered = offer(seller_client, inquiry["id"], "40", "430").json()
    assert [o["status"] for o in countered["offers"]] == ["countered", "pending"]
    seller_offer = pending_offer_id(countered)

    # Nobody accepts their own offer; the buyer accepts the seller's.
    assert seller_client.post(u("market-offer-accept", seller_offer)).status_code == 403
    accepted = buyer_client.post(u("market-offer-accept", seller_offer))
    assert accepted.status_code == 201
    order = accepted.json()
    assert order["status"] == "confirmed" and order["total_rwf"] == "17200.00"
    assert order["quantity"] == "40.000" and order["unit_price_rwf"] == "430.00"
    assert listing_quantity(listing["id"]) == Decimal("60")

    # Repeating the accept returns the same order and reserves nothing more.
    again = buyer_client.post(u("market-offer-accept", seller_offer))
    assert again.status_code == 200 and again.json()["id"] == order["id"]
    assert Order.objects.count() == 1
    assert listing_quantity(listing["id"]) == Decimal("60")
    assert reconcile() == []


def test_offer_rules(client_for, buyer, seller_user, stranger, inquiry, listing) -> None:
    buyer_client = client_for(buyer)
    # More than available, zero, negative price.
    assert offer(buyer_client, inquiry["id"], "101").status_code == 400
    assert offer(buyer_client, inquiry["id"], "0").status_code == 400
    assert offer(buyer_client, inquiry["id"], "1", "0").status_code == 400
    # Strangers get 404 everywhere.
    assert offer(client_for(stranger), inquiry["id"]).status_code == 404
    body = offer(buyer_client, inquiry["id"]).json()
    offer_id = pending_offer_id(body)
    for name in ("market-offer-accept", "market-offer-decline", "market-offer-withdraw"):
        assert client_for(stranger).post(u(name, offer_id)).status_code == 404
    # A second offer from the same side replaces the first.
    body = offer(buyer_client, inquiry["id"], "30").json()
    assert [o["status"] for o in body["offers"]] == ["withdrawn", "pending"]
    # Only the proposer withdraws; only the other side declines.
    offer_id = pending_offer_id(body)
    seller_client = client_for(seller_user)
    assert seller_client.post(u("market-offer-withdraw", offer_id)).status_code == 403
    assert buyer_client.post(u("market-offer-decline", offer_id)).status_code == 403
    declined = seller_client.post(u("market-offer-decline", offer_id))
    assert declined.status_code == 200
    assert declined.json()["offers"][-1]["status"] == "declined"
    # A finished offer can't be accepted.
    assert buyer_client.post(u("market-offer-accept", offer_id)).status_code == 403
    assert seller_client.post(u("market-offer-accept", offer_id)).status_code == 409


def test_closing_inquiry_withdraws_open_offer(client_for, buyer, seller_user, inquiry) -> None:
    body = offer(client_for(buyer), inquiry["id"]).json()
    offer_id = pending_offer_id(body)
    client_for(seller_user).post(u("market-inquiry-close", inquiry["id"]))
    assert Offer.objects.get(pk=offer_id).status == "withdrawn"
    assert client_for(seller_user).post(u("market-offer-accept", offer_id)).status_code == 409
    assert offer(client_for(buyer), inquiry["id"]).status_code == 409


def test_closed_listing_or_low_stock_blocks_accept(
    client_for, buyer, seller_user, inquiry, listing
) -> None:
    seller_client = client_for(seller_user)
    body = offer(client_for(buyer), inquiry["id"], "80").json()
    offer_id = pending_offer_id(body)
    # Stock went down after the offer was made.
    seller_client.patch(u("market-my-listing", listing["id"]), {"quantity": "50"}, format="json")
    response = seller_client.post(u("market-offer-accept", offer_id))
    assert response.status_code == 400 and "quantity" in response.json()
    assert Order.objects.count() == 0
    # Closed listings take no orders.
    seller_client.patch(u("market-my-listing", listing["id"]), {"status": "closed"}, format="json")
    assert seller_client.post(u("market-offer-accept", offer_id)).status_code == 409
    assert listing_quantity(listing["id"]) == Decimal("50")


# --- Orders -----------------------------------------------------------------------------------
def test_order_lifecycle_and_privacy(client_for, buyer, seller_user, stranger, order) -> None:
    buyer_client, seller_client = client_for(buyer), client_for(seller_user)
    oid = order["id"]
    # Privacy: buyer appears as "Aline U."; no emails; strangers get 404.
    seller_view = seller_client.get(u("market-order", oid)).json()
    assert seller_view["counterpart"] == "Aline U."
    assert "aline@example.com" not in str(seller_view)
    assert seller_view["actions"] == ["fulfil", "cancel", "mark_paid"]
    assert client_for(stranger).get(u("market-order", oid)).status_code == 404
    for name in ("market-order-fulfil", "market-order-complete"):
        assert client_for(stranger).post(u(name, oid)).status_code == 404
    assert buyer_client.get(u("market-orders") + "?role=buying").json()["count"] == 1
    assert seller_client.get(u("market-notifications")).json()["orders"]["selling"] == 1

    # Wrong side or wrong order of steps.
    assert buyer_client.post(u("market-order-fulfil", oid)).status_code == 403
    assert buyer_client.post(u("market-order-complete", oid)).status_code == 409
    assert buyer_client.post(u("market-order-paid", oid), {"paid": True}).status_code == 403

    assert seller_client.post(u("market-order-paid", oid), {"paid": True}).status_code == 200
    assert seller_client.post(u("market-order-fulfil", oid)).json()["status"] == "fulfilled"
    assert seller_client.post(u("market-order-fulfil", oid)).status_code == 200  # no-op repeat
    assert buyer_client.get(u("market-notifications")).json()["orders"]["buying"] == 1
    # No cancelling after hand-over.
    cancel = buyer_client.post(u("market-order-cancel", oid), {"reason": "Changed my mind"})
    assert cancel.status_code == 409
    done = buyer_client.post(u("market-order-complete", oid)).json()
    assert done["status"] == "completed"
    assert [e["event"] for e in done["events"]] == [
        "created",
        "marked_paid",
        "fulfilled",
        "completed",
    ]
    assert done["events"][0]["by"] == "seller" and done["events"][-1]["by"] == "me"


def test_cancel_releases_stock_once(client_for, buyer, seller_user, order, listing) -> None:
    buyer_client, seller_client = client_for(buyer), client_for(seller_user)
    oid = order["id"]
    assert listing_quantity(listing["id"]) == Decimal("60")
    assert buyer_client.post(u("market-order-cancel", oid), {"reason": ""}).status_code == 400
    # A paid order must be unmarked (refunded offline) before cancelling.
    seller_client.post(u("market-order-paid", oid), {"paid": True})
    assert (
        buyer_client.post(u("market-order-cancel", oid), {"reason": "Not now"}).status_code == 409
    )
    seller_client.post(u("market-order-paid", oid), {"paid": False})
    response = buyer_client.post(u("market-order-cancel", oid), {"reason": "Found closer"})
    assert response.status_code == 200 and response.json()["status"] == "cancelled"
    assert listing_quantity(listing["id"]) == Decimal("100")
    again = seller_client.post(u("market-order-cancel", oid), {"reason": "Again"})
    assert again.status_code == 200
    assert listing_quantity(listing["id"]) == Decimal("100")
    assert StockMovement.objects.filter(order_id=oid).count() == 2  # reserve + one release
    assert seller_client.post(u("market-order-fulfil", oid)).status_code == 409
    assert seller_client.post(u("market-order-paid", oid), {"paid": True}).status_code == 409
    assert OrderEvent.objects.filter(order_id=oid, event="cancelled").count() == 1
    assert reconcile() == []


def test_listing_with_orders_cannot_be_deleted(client_for, seller_user, order, listing) -> None:
    response = client_for(seller_user).delete(u("market-my-listing", listing["id"]))
    assert response.status_code == 400
    assert Listing.objects.filter(pk=listing["id"]).exists()


# --- Finance ----------------------------------------------------------------------------------
def _complete(client_for, buyer, seller_user, oid) -> None:
    client_for(seller_user).post(u("market-order-fulfil", oid))
    client_for(buyer).post(u("market-order-complete", oid))


def test_finance_posting_is_opt_in_and_idempotent(
    client_for, make_farm, add_member, make_user, buyer, seller_user, order
) -> None:
    oid = order["id"]
    seller_farm = make_farm(seller_user, name="Jean Farm")
    second_farm = make_farm(seller_user, name="Jean Second Farm")
    buyer_farm = make_farm(buyer, name="Aline Farm")
    seller_client, buyer_client = client_for(seller_user), client_for(buyer)

    # Not before completion.
    path = u("market-order-finance", oid)
    assert seller_client.post(path, {"farm": seller_farm.pk}).status_code == 409
    _complete(client_for, buyer, seller_user, oid)
    # Nothing posted until someone asks.
    assert FinancialTransaction.objects.count() == 0

    # Someone else's farm: 404. A farm where the user is only a worker: 403.
    assert seller_client.post(path, {"farm": buyer_farm.pk}).status_code == 404
    worker_farm = make_farm(make_user(), name="Other Farm")
    add_member(worker_farm, seller_user, FarmRole.WORKER)
    assert seller_client.post(path, {"farm": worker_farm.pk}).status_code == 403

    first = seller_client.post(path, {"farm": seller_farm.pk})
    assert first.status_code == 200
    finance = first.json()["finance"]
    assert finance["kind"] == "income" and finance["category"] == "crop_sale"
    assert finance["amount_rwf"] == "16800.00" and finance["farm_name"] == "Jean Farm"
    # Repeating is a no-op; a different farm is refused until removed.
    assert seller_client.post(path, {"farm": seller_farm.pk}).status_code == 200
    assert seller_client.post(path, {"farm": second_farm.pk}).status_code == 409
    assert FinancialTransaction.objects.filter(farm=seller_farm).count() == 1

    # Buyer side: one expense in the buyer's farm; each side sees only its own entry.
    bought = buyer_client.post(path, {"farm": buyer_farm.pk}).json()
    assert bought["finance"]["kind"] == "expense"
    assert bought["finance"]["category"] == "other_expense"
    assert bought["finance"]["farm_name"] == "Aline Farm"
    assert "Jean Farm" not in str(bought)

    # Linked entries point back to the order and can't be edited or voided in Finance.
    txn_id = finance["transaction_id"]
    finance_path = reverse("v1:transaction-detail", args=[seller_farm.pk, txn_id])
    entry = seller_client.get(finance_path).json()
    assert entry["source"] == "marketplace"
    assert entry["origin"] == {"kind": "marketplace_order", "id": oid, "label": f"order #{oid}"}
    assert seller_client.patch(finance_path, {"amount_rwf": "1"}).status_code == 400
    assert seller_client.delete(finance_path).status_code == 400

    # Removing voids the entry; posting again to another farm is then allowed.
    removed = seller_client.delete(path).json()
    assert removed["finance"] is None
    assert FinancialTransaction.objects.get(pk=txn_id).voided_at is not None
    moved = seller_client.post(path, {"farm": second_farm.pk}).json()
    assert moved["finance"]["farm_name"] == "Jean Second Farm"
    assert FinancialTransaction.objects.active().filter(source="marketplace").count() == 2


def test_input_purchase_maps_to_expense_category(
    client_for, make_farm, seller_user, buyer, shop, district
) -> None:
    created = (
        client_for(seller_user)
        .post(
            u("market-my-listings"),
            {
                "title": "NPK 17-17-17",
                "category": "fertilizer",
                "quantity": "20",
                "unit": "bag",
                "price_rwf": "30000",
                "district": district.pk,
                "status": "published",
            },
            format="json",
        )
        .json()
    )
    inquiry = (
        client_for(buyer)
        .post(u("market-start-inquiry", created["id"]), {"message": "Hi"}, format="json")
        .json()
    )
    body = offer(client_for(seller_user), inquiry["id"], "2", "29500").json()
    order = client_for(buyer).post(u("market-offer-accept", pending_offer_id(body))).json()
    _complete(client_for, buyer, seller_user, order["id"])
    farm = make_farm(buyer, name="Aline Farm")
    result = client_for(buyer).post(u("market-order-finance", order["id"]), {"farm": farm.pk})
    assert result.json()["finance"]["category"] == "fertilizer"
    assert result.json()["finance"]["amount_rwf"] == "59000.00"
