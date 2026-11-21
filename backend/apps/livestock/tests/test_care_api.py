"""Phase 3c: health, feeding, production and breeding records, reminders and care totals."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.farms.models import FinancialTransaction
from apps.livestock import services
from apps.livestock.models import (
    Animal,
    FeedingRecord,
    HealthRecord,
    ProductionRecord,
    Species,
)

pytestmark = pytest.mark.django_db

TODAY = timezone.localdate()
ARRIVED = TODAY - timedelta(days=90)


def url(name, farm, *args):
    return reverse(f"v1:{name}", args=[farm.pk, *args])


@pytest.fixture
def owner(make_user):
    return make_user(first_name="Owner")


@pytest.fixture
def farm(make_farm, owner):
    return make_farm(owner, farm_type="livestock")


@pytest.fixture
def other_owner(make_user):
    return make_user(first_name="Other")


@pytest.fixture
def other_farm(make_farm, other_owner):
    return make_farm(other_owner, name="Other Farm", farm_type="livestock")


@pytest.fixture
def worker(make_user, add_member, farm):
    user = make_user(first_name="Worker")
    add_member(farm, user, "worker")
    return user


def animal(farm, owner, tag="015", sex="female", species="Cattle"):
    return services.register_animal(
        {
            "farm": farm,
            "species": Species.objects.get(name=species, farm=None),
            "tag": tag,
            "sex": sex,
        },
        "purchase",
        ARRIVED,
        None,
        owner,
    )


def flock(farm, owner, count=200, name="Layers house 1"):
    return services.create_batch(
        {
            "farm": farm,
            "species": Species.objects.get(name="Chicken", farm=None),
            "name": name,
            "started_on": ARRIVED,
        },
        "purchase",
        count,
        None,
        owner,
    )


def vaccination(**extra):
    return {
        "date": str(TODAY - timedelta(days=10)),
        "kind": "vaccination",
        "title": "Lumpy skin vaccine",
        "next_due_date": str(TODAY + timedelta(days=5)),
        **extra,
    }


# --- Health and reminders ---------------------------------------------------------------------
def test_cow_015_vaccination_creates_reminder_and_cost(client_for, owner, farm) -> None:
    """Acceptance: register Cow #015, record vaccination, see the next-due reminder."""
    cow = animal(farm, owner)
    client = client_for(owner)
    created = client.post(
        url("health-list", farm),
        vaccination(animal=cow.pk, given_by="Dr. Uwase", cost_rwf="5000"),
        format="json",
    )
    assert created.status_code == 201, created.json()
    body = created.json()
    assert body["target"] == {"kind": "animal", "id": cow.pk, "label": "Cattle #015"}
    assert body["reminder_open"] is True and body["cost_rwf"] == "5000.00"

    reminders = client.get(url("care-reminders", farm)).json()
    assert reminders == [
        {
            "type": "health",
            "record_id": body["id"],
            "due_date": str(TODAY + timedelta(days=5)),
            "kind": "vaccination",
            "title": "Lumpy skin vaccine",
            "target": {"kind": "animal", "id": cow.pk, "label": "Cattle #015"},
            "overdue": False,
        }
    ]
    dashboard = client.get(url("farm-dashboard", farm)).json()["care"]
    assert (dashboard["due_soon"], dashboard["overdue"]) == (1, 0)

    txn = FinancialTransaction.objects.get()
    assert (txn.category, txn.amount_rwf, txn.source) == (
        "veterinary",
        Decimal("5000"),
        "livestock",
    )
    listed = client.get(url("transaction-list", farm)).json()["results"][0]
    assert listed["origin"] == {"kind": "animal", "id": cow.pk, "label": "Cattle #015"}
    assert client.delete(url("transaction-detail", farm, txn.pk)).status_code == 400


def test_follow_up_resolves_earlier_reminder(client_for, owner, farm) -> None:
    cow = animal(farm, owner)
    client = client_for(owner)
    first = client.post(url("health-list", farm), vaccination(animal=cow.pk), format="json").json()
    follow_up = client.post(
        url("health-list", farm),
        vaccination(
            animal=cow.pk,
            title="lumpy SKIN vaccine",
            date=str(TODAY),
            next_due_date=str(TODAY + timedelta(days=365)),
        ),
        format="json",
    ).json()
    assert HealthRecord.objects.get(pk=first["id"]).reminder_resolved_at is not None
    ids = [r["record_id"] for r in client.get(url("care-reminders", farm) + "?days=400").json()]
    assert ids == [follow_up["id"]]


def test_overdue_dismiss_and_departed_animals(client_for, owner, farm) -> None:
    cow = animal(farm, owner)
    sold = animal(farm, owner, tag="020")
    client = client_for(owner)
    overdue = client.post(
        url("health-list", farm),
        vaccination(
            animal=cow.pk,
            date=str(TODAY - timedelta(days=30)),
            next_due_date=str(TODAY - timedelta(days=2)),
        ),
        format="json",
    ).json()
    client.post(url("health-list", farm), vaccination(animal=sold.pk), format="json")
    services.record_departure(sold, "sale", TODAY, None, "", owner)

    items = client.get(url("care-reminders", farm)).json()
    assert [(i["record_id"], i["overdue"]) for i in items] == [(overdue["id"], True)]
    assert client.post(url("health-resolve", farm, overdue["id"])).status_code == 204
    assert client.get(url("care-reminders", farm)).json() == []


def test_reminders_window(client_for, owner, farm) -> None:
    cow = animal(farm, owner)
    client = client_for(owner)
    client.post(
        url("health-list", farm),
        vaccination(animal=cow.pk, next_due_date=str(TODAY + timedelta(days=60))),
        format="json",
    )
    assert client.get(url("care-reminders", farm)).json() == []
    assert len(client.get(url("care-reminders", farm) + "?days=60").json()) == 1
    # The dashboard only shows the 7-day agenda window.
    assert client.get(url("farm-dashboard", farm)).json()["care"]["reminders"] == []


@pytest.mark.parametrize(
    ("extra", "field"),
    [
        ({"next_due_date": str(TODAY - timedelta(days=10))}, "next_due_date"),
        ({"date": str(ARRIVED - timedelta(days=1))}, "date"),
        ({"date": str(TODAY + timedelta(days=1)), "next_due_date": None}, "date"),
        ({"kind": "magic"}, "kind"),
        ({"title": "  "}, "title"),
        ({"cost_rwf": "0"}, "cost_rwf"),
    ],
)
def test_health_validation(client_for, owner, farm, extra, field) -> None:
    cow = animal(farm, owner)
    response = client_for(owner).post(
        url("health-list", farm), vaccination(animal=cow.pk, **extra), format="json"
    )
    assert response.status_code == 400 and field in response.json(), response.json()
    assert not HealthRecord.objects.exists() and not FinancialTransaction.objects.exists()


def test_target_rules(client_for, owner, farm, other_owner, other_farm) -> None:
    cow = animal(farm, owner)
    hens = flock(farm, owner)
    foreign = animal(other_farm, other_owner, tag="X")
    gone = animal(farm, owner, tag="021")
    services.record_departure(gone, "death", TODAY - timedelta(days=5), None, "", owner)
    client = client_for(owner)

    for payload in [
        vaccination(animal=cow.pk, batch=hens.pk),
        vaccination(),
        vaccination(animal=foreign.pk),
        vaccination(animal=gone.pk, date=str(TODAY - timedelta(days=1))),
    ]:
        response = client.post(url("health-list", farm), payload, format="json")
        assert response.status_code == 400, response.json()
    # Before it left the farm is fine.
    ok = client.post(
        url("health-list", farm),
        vaccination(animal=gone.pk, date=str(TODAY - timedelta(days=6)), next_due_date=None),
        format="json",
    )
    assert ok.status_code == 201
    # The target cannot be changed afterwards.
    client.patch(url("health-detail", farm, ok.json()["id"]), {"animal": cow.pk}, format="json")
    assert HealthRecord.objects.get(pk=ok.json()["id"]).animal_id == gone.pk


# --- Feeding, production and the poultry acceptance -------------------------------------------
def test_poultry_eggs_and_feed_costs(client_for, owner, worker, farm) -> None:
    """Acceptance: poultry batch, egg production and feed costs, with a non-duplicated count."""
    hens = flock(farm, owner)
    services.record_batch_movement(hens, "death", TODAY, -3, None, "", owner)
    client = client_for(owner)
    for day, eggs in [(2, "160"), (1, "172")]:
        response = client.post(
            url("production-list", farm),
            {
                "batch": hens.pk,
                "date": str(TODAY - timedelta(days=day)),
                "product": "eggs",
                "quantity": eggs,
                "unit": "egg",
            },
            format="json",
        )
        assert response.status_code == 201, response.json()
    client.post(
        url("production-list", farm),
        {"batch": hens.pk, "date": str(TODAY), "product": "eggs", "quantity": "5", "unit": "tray"},
        format="json",
    )
    for cost in ("28000", "28500.50"):
        response = client.post(
            url("feeding-list", farm),
            {
                "batch": hens.pk,
                "date": str(TODAY - timedelta(days=1)),
                "feed": "Layers mash",
                "quantity": "1",
                "unit": "bag",
                "cost_rwf": cost,
            },
            format="json",
        )
        assert response.status_code == 201, response.json()

    summary = client.get(url("care-summary", farm) + f"?batch={hens.pk}").json()
    assert summary["production"] == [
        {"product": "eggs", "unit": "egg", "quantity": "332"},
        {"product": "eggs", "unit": "tray", "quantity": "5"},
    ]
    assert summary["feed"] == [{"feed": "Layers mash", "unit": "bag", "quantity": "2"}]
    assert summary["costs"] == {
        "currency": "RWF",
        "feed": "56500.50",
        "health": "0.00",
        "total": "56500.50",
    }
    assert client.get(url("batch-detail", farm, hens.pk)).json()["current_count"] == 197
    assert FinancialTransaction.objects.filter(category="feed").count() == 2

    worker_summary = client_for(worker).get(url("care-summary", farm) + f"?batch={hens.pk}").json()
    assert worker_summary["costs"] is None and worker_summary["production"] == summary["production"]
    dashboard = client.get(url("farm-dashboard", farm)).json()["care"]
    assert dashboard["production_last_7_days"] == summary["production"]


@pytest.mark.parametrize(
    ("product", "unit", "ok"),
    [
        ("milk", "litre", True),
        ("milk", "egg", False),
        ("eggs", "litre", False),
        ("eggs", "tray", True),
        ("meat", "kg", True),
        ("other", "litre", True),
    ],
)
def test_production_units(client_for, owner, farm, product, unit, ok) -> None:
    cow = animal(farm, owner)
    response = client_for(owner).post(
        url("production-list", farm),
        {
            "animal": cow.pk,
            "date": str(TODAY),
            "product": product,
            "quantity": "12.5",
            "unit": unit,
        },
        format="json",
    )
    assert (response.status_code == 201) is ok, response.json()


def test_feeding_cost_lifecycle(client_for, owner, farm) -> None:
    hens = flock(farm, owner)
    client = client_for(owner)
    record = client.post(
        url("feeding-list", farm),
        {
            "batch": hens.pk,
            "date": str(TODAY),
            "feed": "Layers mash",
            "quantity": "2",
            "unit": "bag",
            "cost_rwf": "56000",
        },
        format="json",
    ).json()
    detail = url("feeding-detail", farm, record["id"])
    assert (
        client.patch(detail, {"cost_rwf": "57000", "quantity": "2.5"}, format="json").status_code
        == 200
    )
    assert FinancialTransaction.objects.count() == 1
    txn = FinancialTransaction.objects.get()
    assert txn.amount_rwf == Decimal("57000") and "2.5 bag" in txn.description
    assert client.patch(detail, {"cost_rwf": None}, format="json").json()["cost_rwf"] is None
    assert FinancialTransaction.objects.active().count() == 0
    client.patch(detail, {"cost_rwf": "100"}, format="json")
    assert client.delete(detail).status_code == 204
    assert FinancialTransaction.objects.active().count() == 0
    assert not FeedingRecord.objects.exists()


# --- Breeding ---------------------------------------------------------------------------------
def test_breeding_expected_birth_and_outcome(client_for, owner, farm) -> None:
    cow = animal(farm, owner)
    bull = animal(farm, owner, tag="B1", sex="male")
    client = client_for(owner)
    mated = TODAY - timedelta(days=280)
    response = client.post(
        url("breeding-list", farm),
        {
            "animal": cow.pk,
            "date": str(mated - timedelta(days=0)),
            "method": "natural",
            "sire": bull.pk,
        },
        format="json",
    )
    # Mated before the cow arrived is refused.
    assert response.status_code == 400
    mated = ARRIVED + timedelta(days=1)
    created = client.post(
        url("breeding-list", farm),
        {
            "animal": cow.pk,
            "date": str(mated),
            "method": "ai",
            "sire_details": "Friesian semen F-22",
        },
        format="json",
    )
    assert created.status_code == 201, created.json()
    assert created.json()["expected_birth_date"] == str(mated + timedelta(days=283))
    assert created.json()["outcome"] == "pending"

    items = client.get(url("care-reminders", farm) + "?days=366").json()
    assert [(i["type"], i["record_id"]) for i in items] == [("birth", created.json()["id"])]

    detail = url("breeding-detail", farm, created.json()["id"])
    assert client.patch(detail, {"outcome": "born"}, format="json").status_code == 400
    born = client.patch(
        detail, {"outcome": "born", "outcome_date": str(TODAY), "offspring_count": 1}, format="json"
    )
    assert born.status_code == 200 and born.json()["offspring_count"] == 1
    assert client.get(url("care-reminders", farm) + "?days=366").json() == []


@pytest.mark.parametrize("case", ["male_mother", "female_sire", "other_species_sire", "batch"])
def test_breeding_validation(client_for, owner, farm, case) -> None:
    cow = animal(farm, owner)
    payload = {"animal": cow.pk, "date": str(TODAY), "method": "natural"}
    if case == "male_mother":
        payload["animal"] = animal(farm, owner, tag="B2", sex="male").pk
    elif case == "female_sire":
        payload["sire"] = animal(farm, owner, tag="F2").pk
    elif case == "other_species_sire":
        payload["sire"] = animal(farm, owner, tag="G1", sex="male", species="Goat").pk
    else:
        payload = {"batch": flock(farm, owner).pk, "date": str(TODAY), "method": "natural"}
    assert (
        client_for(owner).post(url("breeding-list", farm), payload, format="json").status_code
        == 400
    )


# --- Workers ----------------------------------------------------------------------------------
def test_worker_care_rules(client_for, owner, worker, farm) -> None:
    cow = animal(farm, owner)
    client = client_for(worker)
    assert (
        client.post(
            url("health-list", farm), vaccination(animal=cow.pk, cost_rwf="500"), format="json"
        ).status_code
        == 403
    )
    own = client.post(url("health-list", farm), vaccination(animal=cow.pk), format="json")
    assert own.status_code == 201 and "cost_rwf" not in own.json()
    own_detail = url("health-detail", farm, own.json()["id"])
    assert client.patch(own_detail, {"given_by": "Me"}, format="json").status_code == 200
    assert client.patch(own_detail, {"cost_rwf": "5"}, format="json").status_code == 403

    owners = (
        client_for(owner)
        .post(
            url("health-list", farm),
            vaccination(animal=cow.pk, title="Deworm", kind="deworming"),
            format="json",
        )
        .json()
    )
    assert (
        client.patch(
            url("health-detail", farm, owners["id"]), {"title": "X"}, format="json"
        ).status_code
        == 403
    )
    assert client.delete(url("health-detail", farm, owners["id"])).status_code == 403
    # Workers may dismiss reminders and record production.
    assert client.post(url("health-resolve", farm, owners["id"])).status_code == 204
    assert (
        client.post(
            url("production-list", farm),
            {
                "animal": cow.pk,
                "date": str(TODAY),
                "product": "milk",
                "quantity": "11",
                "unit": "litre",
            },
            format="json",
        ).status_code
        == 201
    )
    listed = client.get(url("health-list", farm)).json()["results"]
    assert all("cost_rwf" not in row for row in listed)
    assert client.delete(own_detail).status_code == 204


def test_animal_with_care_records_cannot_be_deleted(client_for, owner, farm) -> None:
    cow = animal(farm, owner)
    ProductionRecord.objects.create(
        farm=farm, animal=cow, date=TODAY, product="milk", quantity=10, unit="litre"
    )
    assert client_for(owner).delete(url("animal-detail", farm, cow.pk)).status_code == 400
    assert Animal.objects.filter(pk=cow.pk).exists()


def test_list_filters(client_for, owner, farm) -> None:
    cow = animal(farm, owner)
    hens = flock(farm, owner)
    client = client_for(owner)
    client.post(
        url("production-list", farm),
        {
            "animal": cow.pk,
            "date": str(TODAY),
            "product": "milk",
            "quantity": "11",
            "unit": "litre",
        },
        format="json",
    )
    client.post(
        url("production-list", farm),
        {
            "batch": hens.pk,
            "date": str(TODAY - timedelta(days=3)),
            "product": "eggs",
            "quantity": "150",
            "unit": "egg",
        },
        format="json",
    )
    base = url("production-list", farm)
    assert client.get(base + f"?animal={cow.pk}").json()["count"] == 1
    assert client.get(base + f"?batch={hens.pk}").json()["count"] == 1
    assert client.get(base + "?product=eggs").json()["count"] == 1
    assert client.get(base + f"?date_from={TODAY}").json()["count"] == 1
    assert client.get(base + "?product=honey").status_code == 400


# --- Farm isolation ---------------------------------------------------------------------------
def _records(farm, user):
    cow = animal(farm, user, tag=f"C{farm.pk}")
    return {
        "health": HealthRecord.objects.create(
            farm=farm, animal=cow, date=TODAY, kind="checkup", title="Check", created_by=user
        ),
        "feeding": FeedingRecord.objects.create(
            farm=farm, animal=cow, date=TODAY, feed="Hay", quantity=1, unit="bale", created_by=user
        ),
        "production": ProductionRecord.objects.create(
            farm=farm,
            animal=cow,
            date=TODAY,
            product="milk",
            quantity=1,
            unit="litre",
            created_by=user,
        ),
        "cow": cow,
    }


@pytest.mark.parametrize("kind", ["health", "feeding", "production"])
def test_non_members_and_foreign_ids_get_404(
    client_for, make_user, owner, farm, other_owner, other_farm, kind
) -> None:
    mine = _records(farm, owner)
    theirs = _records(other_farm, other_owner)
    outsider = client_for(make_user())
    for method, path in [
        ("get", url(f"{kind}-list", farm)),
        ("post", url(f"{kind}-list", farm)),
        ("get", url(f"{kind}-detail", farm, mine[kind].pk)),
        ("patch", url(f"{kind}-detail", farm, mine[kind].pk)),
        ("delete", url(f"{kind}-detail", farm, mine[kind].pk)),
        ("get", url("care-reminders", farm)),
        ("get", url("care-summary", farm)),
    ]:
        call = getattr(outsider, method)
        response = (
            call(path, {"notes": "x"}, format="json") if method in ("post", "patch") else call(path)
        )
        assert response.status_code == 404, (method, path)
    client = client_for(owner)
    for method in ("get", "patch", "delete"):
        call = getattr(client, method)
        path = url(f"{kind}-detail", farm, theirs[kind].pk)
        response = call(path, {"notes": "x"}, format="json") if method == "patch" else call(path)
        assert response.status_code == 404
    assert client.get(url("care-summary", farm) + f"?animal={theirs['cow'].pk}").status_code == 404
    assert client.post(url("health-resolve", farm, theirs["health"].pk)).status_code == 404
    theirs[kind].refresh_from_db()
    assert theirs[kind].notes == ""
