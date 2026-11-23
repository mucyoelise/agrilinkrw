"""Simultaneous transport actions: one finance entry per side; cancel and pickup can't both win."""

import threading
from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.exceptions import APIException

from apps.farms.models import FinancialTransaction
from apps.locations.models import AdministrativeArea
from apps.transport import services
from apps.transport.models import TransportProvider, TransportRequest

# serialized_rollback restores the seeded districts that transaction tests flush.
pytestmark = pytest.mark.django_db(transaction=True, serialized_rollback=True)


def run_together(fns) -> list[str]:
    barrier = threading.Barrier(len(fns))
    outcomes: list[str] = []

    def worker(fn):
        try:
            barrier.wait()
            fn()
            outcomes.append("ok")
        except APIException as exc:
            outcomes.append(type(exc).__name__)
        finally:
            connection.close()

    threads = [threading.Thread(target=worker, args=(fn,)) for fn in fns]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return outcomes


@pytest.fixture
def scheduled(make_user):
    district = AdministrativeArea.objects.get(level="district", name="Musanze")
    driver, farmer = make_user(), make_user()
    provider = TransportProvider.objects.create(
        user=driver, business_name="Movers", base_district=district, vehicle_types=["car"]
    )
    provider.service_districts.set([district])
    req = services.create_request(
        provider,
        farmer,
        {
            "pickup_district": district,
            "dropoff_district": district,
            "preferred_date": timezone.localdate() + timedelta(days=1),
            "load_description": "Maize",
        },
    )
    services.quote(req, driver, Decimal("8000"), "")
    services.accept_quote(req, farmer)
    return driver, farmer, req


def test_cancel_and_pickup_race(scheduled) -> None:
    driver, farmer, req = scheduled
    outcomes = run_together(
        [
            lambda: services.cancel(req, farmer, "Changed plans"),
            lambda: services.mark_picked_up(req, driver),
        ]
    )
    assert sorted(outcomes) == ["Conflict", "ok"]
    req.refresh_from_db()
    assert req.status in ("cancelled", "picked_up")


def test_parallel_finance_posts_create_one_entry(scheduled, make_farm) -> None:
    driver, farmer, req = scheduled
    services.mark_picked_up(req, driver)
    services.mark_delivered(req, driver)
    farm = make_farm(farmer)
    outcomes = run_together([lambda: services.post_to_finance(req, farmer, farm.pk)] * 3)
    assert outcomes == ["ok", "ok", "ok"]
    assert FinancialTransaction.objects.filter(source="transport").count() == 1
    assert TransportRequest.objects.get(pk=req.pk).requester_transaction_id is not None
