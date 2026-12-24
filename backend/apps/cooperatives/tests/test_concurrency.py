"""Two managers acting at the same moment must not leave a cooperative without a manager."""

import threading

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.cooperatives import services
from apps.cooperatives.models import Cooperative, CooperativeMembership
from apps.locations.models import AdministrativeArea


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_two_managers_leaving_together_leave_one_behind() -> None:
    province = AdministrativeArea.objects.create(name="Race Province", level="province")
    district = AdministrativeArea.objects.create(
        name="Race District", level="district", parent=province
    )
    coop = Cooperative.objects.create(
        name="Race", district=district, status="approved", decided_at=timezone.now()
    )
    users = [User.objects.create_user(email=f"race{n}@example.com") for n in range(2)]
    for user in users:
        CooperativeMembership.objects.create(
            cooperative=coop, user=user, district=district, role="manager", status="active"
        )
    barrier, results = threading.Barrier(2), []

    def leave(user):
        try:
            barrier.wait(timeout=10)
            services.leave(user, coop.pk)
            results.append("left")
        except ValidationError:
            results.append("kept")
        finally:
            connection.close()

    threads = [threading.Thread(target=leave, args=[user]) for user in users]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=20)
    assert sorted(results) == ["kept", "left"]
    assert coop.memberships.filter(role="manager", status="active").count() == 1
