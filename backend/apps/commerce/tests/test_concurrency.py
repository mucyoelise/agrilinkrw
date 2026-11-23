"""Simultaneous requests must not oversell stock, create two orders or post finance twice."""

import threading
from decimal import Decimal

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.exceptions import APIException

from apps.commerce import services, stock
from apps.commerce.models import Offer, Order, StockMovement
from apps.farms.models import FinancialTransaction
from apps.marketplace.models import Inquiry, Listing, SellerProfile

# serialized_rollback restores the seeded districts that transaction tests flush.
pytestmark = pytest.mark.django_db(transaction=True, serialized_rollback=True)


def run_together(fn, count=2) -> list[str]:
    barrier = threading.Barrier(count)
    outcomes: list[str] = []

    def worker(i):
        try:
            barrier.wait()
            fn(i)
            outcomes.append("ok")
        except APIException as exc:
            outcomes.append(type(exc).__name__)
        finally:
            connection.close()

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(count)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return outcomes


@pytest.fixture
def setup(make_user, district):
    seller = make_user()
    shop = SellerProfile.objects.create(
        user=seller, shop_name="Shop", seller_type="producer", district=district
    )
    listing = Listing.objects.create(
        seller=shop,
        category="crop_produce",
        title="Maize",
        quantity=Decimal("100"),
        unit="kg",
        price_rwf=Decimal("300"),
        district=district,
        status="published",
        published_at=timezone.now(),
    )
    stock.record_opening(listing, seller)
    return seller, shop, listing


def _offer(listing, shop, buyer, quantity) -> Offer:
    now = timezone.now()
    inquiry = Inquiry.objects.create(
        listing=listing, buyer=buyer, seller=shop, last_sender=buyer, last_message_at=now
    )
    return Offer.objects.create(
        inquiry=inquiry, proposed_by=buyer, quantity=quantity, unit_price_rwf=Decimal("300")
    )


def test_two_accepts_cannot_oversell(setup, make_user) -> None:
    seller, shop, listing = setup
    offers = [_offer(listing, shop, make_user(), Decimal("60")) for _ in range(2)]

    outcomes = run_together(lambda i: services.accept_offer(offers[i], seller))

    assert sorted(outcomes) == ["ValidationError", "ok"]
    listing.refresh_from_db()
    assert listing.quantity == Decimal("40")
    assert Order.objects.count() == 1
    assert stock.reconcile() == []


def test_double_accept_creates_one_order(setup, make_user) -> None:
    seller, shop, listing = setup
    offer = _offer(listing, shop, make_user(), Decimal("10"))

    created: list[bool] = []
    outcomes = run_together(
        lambda i: created.append(services.accept_offer(offer, seller)[1]), count=3
    )

    assert outcomes == ["ok", "ok", "ok"]  # repeats return the existing order
    assert sorted(created) == [False, False, True]  # only one request reports "created"
    assert Order.objects.count() == 1
    assert StockMovement.objects.filter(kind="order_reserved").count() == 1
    listing.refresh_from_db()
    assert listing.quantity == Decimal("90")


def test_double_cancel_releases_once(setup, make_user) -> None:
    seller, shop, listing = setup
    order, _ = services.accept_offer(_offer(listing, shop, make_user(), Decimal("30")), seller)

    outcomes = run_together(lambda i: services.cancel(order, seller, "Out of stock"), count=3)

    assert outcomes == ["ok", "ok", "ok"]
    assert StockMovement.objects.filter(kind="order_released").count() == 1
    listing.refresh_from_db()
    assert listing.quantity == Decimal("100")


def test_double_finance_post_creates_one_entry(setup, make_user, make_farm) -> None:
    seller, shop, listing = setup
    buyer = make_user()
    order, _ = services.accept_offer(_offer(listing, shop, buyer, Decimal("5")), seller)
    services.fulfil(order, seller)
    services.complete(order, buyer)
    farm = make_farm(seller)

    outcomes = run_together(lambda i: services.post_to_finance(order, seller, farm.pk), count=3)

    assert outcomes == ["ok", "ok", "ok"]
    assert FinancialTransaction.objects.filter(source="marketplace").count() == 1
