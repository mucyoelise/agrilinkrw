"""Two simultaneous departures must not push a batch below zero (row lock in services)."""

import threading
from datetime import timedelta

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.livestock import services
from apps.livestock.models import AnimalBatch, LivestockMovement, Species


# serialized_rollback restores seeded data (districts, species) flushed by other transaction tests.
@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_concurrent_deaths_cannot_overdraw_a_batch(make_user, make_farm) -> None:
    owner = make_user()
    farm = make_farm(owner, farm_type="livestock")
    chicken = Species.objects.get(name="Chicken", farm=None)
    start = timezone.localdate() - timedelta(days=5)
    batch = services.create_batch(
        {"farm": farm, "species": chicken, "name": "Flock", "started_on": start},
        "purchase",
        10,
        None,
        owner,
    )
    barrier = threading.Barrier(2)
    outcomes: list[str] = []

    def record_six_deaths():
        try:
            barrier.wait()
            services.record_batch_movement(
                AnimalBatch.objects.get(pk=batch.pk),
                "death",
                timezone.localdate(),
                -6,
                None,
                "",
                owner,
            )
            outcomes.append("ok")
        except ValidationError:
            outcomes.append("rejected")
        finally:
            connection.close()

    threads = [threading.Thread(target=record_six_deaths) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(outcomes) == ["ok", "rejected"]
    assert services.batch_count(batch) == 4
    assert LivestockMovement.objects.filter(batch=batch, movement_type="death").count() == 1
