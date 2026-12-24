"""Phase 7: list endpoints must not run one extra query per row (N+1).

Each list endpoint is called with 2 rows and with 12 rows of data; the number of database
queries must be the same. This is the regression guard for the performance notes in
docs/production-readiness.md.
"""

from datetime import date, timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.commerce.models import Offer, Order
from apps.community.models import Answer, Article, ExpertProfile, Question
from apps.crops.models import CropType, PlantingCycle
from apps.farms.models import FarmActivity, FinancialTransaction, Plot
from apps.livestock.models import Animal, Species
from apps.livestock.services import create_batch
from apps.marketplace.models import Inquiry, Listing, SellerProfile
from apps.transport.models import TransportChat, TransportProvider, TransportRequest

pytestmark = pytest.mark.django_db


class World:
    """N rows of each kind, owned by one user (and some by a second user)."""

    def __init__(self, make_user, make_farm, district, n: int):
        self.owner = make_user()
        self.buyer = make_user()
        self.farm = make_farm(self.owner)
        today = timezone.localdate()
        crop = CropType.objects.filter(farm__isnull=True).first()
        cattle = Species.objects.get(name="Cattle", farm=None)
        chicken = Species.objects.get(name="Chicken", farm=None)
        shop = SellerProfile.objects.create(
            user=self.owner, shop_name=f"Shop {n}", seller_type="both", district=district
        )
        provider = TransportProvider.objects.create(
            user=self.owner,
            business_name=f"Movers {n}",
            base_district=district,
            vehicle_types=["car"],
        )
        provider.service_districts.set([district])
        ExpertProfile.objects.create(user=self.owner, field="agronomist")
        for i in range(n):
            plot = Plot.objects.create(
                farm=self.farm, name=f"Plot {i}", area_value=1, area_unit="hectare"
            )
            FarmActivity.objects.create(
                farm=self.farm, category="planting", title=f"Task {i}", date=today, plot=plot
            )
            FinancialTransaction.objects.create(
                farm=self.farm,
                kind="expense",
                category="seeds",
                amount_rwf=100,
                date=today,
                plot=plot,
            )
            PlantingCycle.objects.create(
                farm=self.farm, plot=plot, crop_type=crop, planting_date=today
            )
            Animal.objects.create(farm=self.farm, species=cattle, tag=f"C-{i}")
            create_batch(
                {
                    "farm": self.farm,
                    "species": chicken,
                    "name": f"Flock {i}",
                    "started_on": today - timedelta(days=3),
                },
                "purchase",
                10,
                None,
                self.owner,
            )
            listing = Listing.objects.create(
                seller=shop,
                category="crop_produce",
                title=f"Maize {i}",
                quantity=100,
                unit="kg",
                price_rwf=300,
                district=district,
                status="published",
                published_at=timezone.now(),
            )
            inquiry = Inquiry.objects.create(
                listing=listing,
                buyer=self.buyer,
                seller=shop,
                last_sender=self.buyer,
                last_message_at=timezone.now(),
            )
            offer = Offer.objects.create(
                inquiry=inquiry,
                proposed_by=self.buyer,
                quantity=1,
                unit_price_rwf=300,
                status="accepted",
                responded_at=timezone.now(),
            )
            Order.objects.create(
                offer=offer,
                inquiry=inquiry,
                listing=listing,
                buyer=self.buyer,
                seller=shop,
                title=listing.title,
                category="crop_produce",
                unit="kg",
                quantity=1,
                unit_price_rwf=300,
                total_rwf=300,
            )
            customer = make_user()
            TransportChat.objects.create(
                customer=customer,
                provider=provider,
                last_sender=customer,
                last_message_at=timezone.now(),
            )
            TransportRequest.objects.create(
                requester=self.buyer,
                provider=provider,
                pickup_district=district,
                dropoff_district=district,
                preferred_date=date.today(),
                load_description="x",
            )
            Article.objects.create(
                author=self.owner,
                title=f"A{i}",
                summary="s",
                body="b",
                topics=["crops"],
                status="published",
                published_at=timezone.now(),
            )
            question = Question.objects.create(
                author=self.buyer,
                title=f"Q{i}",
                body="b",
                topics=["crops"],
                last_activity_at=timezone.now(),
            )
            Answer.objects.create(question=question, author=self.owner, body="a")


def _farm(name, world):
    return reverse(f"v1:{name}", args=[world.farm.pk])


ENDPOINTS = [
    # (label, who, url builder)
    ("farms", "owner", lambda w: reverse("v1:farm-list")),
    ("plots", "owner", lambda w: _farm("plot-list", w)),
    ("activities", "owner", lambda w: _farm("activity-list", w)),
    ("transactions", "owner", lambda w: _farm("transaction-list", w)),
    ("dashboard", "owner", lambda w: _farm("farm-dashboard", w)),
    ("cycles", "owner", lambda w: _farm("cycle-list", w)),
    ("animals", "owner", lambda w: _farm("animal-list", w)),
    ("batches", "owner", lambda w: _farm("batch-list", w)),
    ("care reminders", "owner", lambda w: _farm("care-reminders", w)),
    ("public listings", "anon", lambda w: reverse("v1:market-listings")),
    ("my listings", "owner", lambda w: reverse("v1:market-my-listings")),
    ("inquiries (seller)", "owner", lambda w: reverse("v1:market-inquiries")),
    ("orders (buyer)", "buyer", lambda w: reverse("v1:market-orders")),
    ("providers", "anon", lambda w: reverse("v1:transport-providers")),
    ("transport requests", "buyer", lambda w: reverse("v1:transport-requests")),
    ("transport chats", "owner", lambda w: reverse("v1:transport-chats")),
    ("articles", "anon", lambda w: reverse("v1:community-articles")),
    ("questions", "anon", lambda w: reverse("v1:community-questions")),
]


def _count(client, url) -> int:
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(url)
    assert response.status_code == 200, (url, response.status_code)
    return len(ctx.captured_queries)


def _measure(make_user, make_farm, district, client_for, api, n) -> dict:
    world = World(make_user, make_farm, district, n)
    clients = {"owner": client_for(world.owner), "buyer": client_for(world.buyer), "anon": api}
    return {label: _count(clients[who], build(world)) for label, who, build in ENDPOINTS}


def test_list_queries_do_not_grow_with_rows(make_user, make_farm, district, client_for, api):
    small = _measure(make_user, make_farm, district, client_for, api, 2)
    large = _measure(make_user, make_farm, district, client_for, api, 12)
    grows = {k: (small[k], large[k]) for k in small if large[k] != small[k]}
    assert grows == {}, f"queries grow with rows (2 rows, 12 rows): {grows}"
