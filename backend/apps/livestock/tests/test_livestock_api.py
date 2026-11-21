"""Phase 3b: species, individual animals, batches, the movement ledger and Finance postings."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone

from apps.farms.models import FinancialTransaction
from apps.livestock.models import Animal, AnimalBatch, LivestockMovement, Species

pytestmark = pytest.mark.django_db

TODAY = timezone.localdate()
EARLIER = TODAY - timedelta(days=60)


def url(name, farm, *args):
    return reverse(f"v1:{name}", args=[farm.pk, *args])


@pytest.fixture
def owner(make_user):
    return make_user(first_name="Owner")


@pytest.fixture
def farm(make_farm, owner):
    return make_farm(owner, name="Ubumwe Farm", farm_type="livestock")


@pytest.fixture
def other_owner(make_user):
    return make_user(first_name="Other")


@pytest.fixture
def other_farm(make_farm, other_owner):
    return make_farm(other_owner, name="Other Farm")


@pytest.fixture
def worker(make_user, add_member, farm):
    user = make_user(first_name="Worker")
    add_member(farm, user, "worker")
    return user


@pytest.fixture
def cattle():
    return Species.objects.get(name="Cattle", farm=None)


@pytest.fixture
def chicken():
    return Species.objects.get(name="Chicken", farm=None)


def cow_payload(cattle, **extra):
    return {
        "species": cattle.pk,
        "tag": "015",
        "name": "Gatare",
        "breed": "Friesian",
        "sex": "female",
        "birth_date": str(EARLIER - timedelta(days=700)),
        "origin": "purchase",
        "arrived_on": str(EARLIER),
        "price_rwf": "450000",
        **extra,
    }


def flock_payload(chicken, **extra):
    return {
        "species": chicken.pk,
        "name": "Layers house 1",
        "purpose": "Eggs",
        "started_on": str(EARLIER),
        "origin": "purchase",
        "initial_count": 200,
        "price_rwf": "300000",
        **extra,
    }


def make_cow(client, farm, cattle, **extra):
    response = client.post(url("animal-list", farm), cow_payload(cattle, **extra), format="json")
    assert response.status_code == 201, response.json()
    return response.json()


def make_flock(client, farm, chicken, **extra):
    response = client.post(url("batch-list", farm), flock_payload(chicken, **extra), format="json")
    assert response.status_code == 201, response.json()
    return response.json()


def move(client, farm, batch_id, **data):
    return client.post(
        url("batch-movement-list", farm, batch_id), {"date": str(TODAY), **data}, format="json"
    )


def count(client, farm, batch_id) -> int:
    return client.get(url("batch-detail", farm, batch_id)).json()["current_count"]


# --- Species ----------------------------------------------------------------------------------
def test_species_catalog_and_farm_species(client_for, owner, farm, other_owner, other_farm) -> None:
    client = client_for(owner)
    names = {s["name"] for s in client.get(url("species-list", farm)).json()}
    assert {"Cattle", "Goat", "Sheep", "Pig", "Chicken", "Rabbit"} <= names
    created = client.post(
        url("species-list", farm), {"name": "Guinea fowl", "default_tracking": "batch"}
    )
    assert created.status_code == 201 and created.json()["custom"] is True
    assert (
        client.post(
            url("species-list", farm), {"name": "cattle", "default_tracking": "individual"}
        ).status_code
        == 400
    )
    other = {s["name"] for s in client_for(other_owner).get(url("species-list", other_farm)).json()}
    assert "Guinea fowl" not in other


def test_catalog_species_cannot_be_changed(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    assert client.patch(url("species-detail", farm, cattle.pk), {"name": "Cows"}).status_code == 403
    assert client.delete(url("species-detail", farm, cattle.pk)).status_code == 403


# --- Individual animals -----------------------------------------------------------------------
def test_register_cow_015_with_purchase_price(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    cow = make_cow(client, farm, cattle)
    assert cow["tag"] == "015" and cow["status"] == "active"
    assert cow["arrival"]["movement_type"] == "purchase"
    assert cow["arrival"]["price_rwf"] == "450000.00"
    assert cow["departure"] is None

    txn = FinancialTransaction.objects.get()
    assert (txn.kind, txn.category, txn.amount_rwf, txn.source) == (
        "expense",
        "livestock_purchase",
        Decimal("450000"),
        "livestock",
    )
    assert txn.date == EARLIER and "Cattle #015" in txn.description
    listed = client.get(url("transaction-list", farm)).json()["results"][0]
    assert listed["origin"] == {"kind": "animal", "id": cow["id"], "label": "Cattle #015"}
    assert (
        client.patch(url("transaction-detail", farm, txn.pk), {"amount_rwf": "1"}).status_code
        == 400
    )


@pytest.mark.parametrize(
    ("extra", "field"),
    [
        ({"tag": "  "}, "tag"),
        ({"sex": "other"}, "sex"),
        ({"birth_date": str(TODAY + timedelta(days=1))}, "birth_date"),
        ({"arrived_on": str(EARLIER - timedelta(days=800))}, "arrived_on"),
        ({"origin": "birth", "price_rwf": "10"}, "price_rwf"),
        ({"origin": "sale"}, "origin"),
        ({"price_rwf": "0"}, "price_rwf"),
    ],
)
def test_animal_validation(client_for, owner, farm, cattle, extra, field) -> None:
    response = client_for(owner).post(
        url("animal-list", farm), cow_payload(cattle, **extra), format="json"
    )
    assert response.status_code == 400
    assert field in response.json()
    assert not Animal.objects.exists() and not FinancialTransaction.objects.exists()


def test_tags_unique_per_farm(client_for, owner, farm, other_owner, other_farm, cattle) -> None:
    make_cow(client_for(owner), farm, cattle)
    duplicate = client_for(owner).post(
        url("animal-list", farm), cow_payload(cattle, tag=" 015 "), format="json"
    )
    assert duplicate.status_code == 400 and "tag" in duplicate.json()
    make_cow(client_for(other_owner), other_farm, cattle)  # another farm may use the same tag


def test_mother_rules(client_for, owner, farm, other_owner, other_farm, cattle) -> None:
    client = client_for(owner)
    mum = make_cow(client, farm, cattle)
    bull = make_cow(client, farm, cattle, tag="B1", sex="male")
    goat = make_cow(client, farm, Species.objects.get(name="Goat", farm=None), tag="G1")
    foreign = make_cow(client_for(other_owner), other_farm, cattle, tag="X1")
    calf = {
        "tag": "016",
        "origin": "birth",
        "arrived_on": str(TODAY),
        "price_rwf": None,
        "birth_date": str(TODAY),
    }

    for mother, expected in [
        (bull["id"], 400),
        (goat["id"], 400),
        (foreign["id"], 400),
        (mum["id"], 201),
    ]:
        response = client.post(
            url("animal-list", farm), cow_payload(cattle, **calf, mother=mother), format="json"
        )
        assert response.status_code == expected, (mother, response.json())
    assert (
        client.patch(
            url("animal-detail", farm, mum["id"]), {"mother": mum["id"]}, format="json"
        ).status_code
        == 400
    )


def test_sale_marks_animal_sold_and_posts_income(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    cow = make_cow(client, farm, cattle)
    sale = client.post(
        url("animal-movement-list", farm, cow["id"]),
        {"movement_type": "sale", "date": str(TODAY), "price_rwf": "600000"},
        format="json",
    )
    assert sale.status_code == 201, sale.json()
    body = client.get(url("animal-detail", farm, cow["id"])).json()
    assert body["status"] == "sold"
    assert body["departure"]["price_rwf"] == "600000.00"
    income = FinancialTransaction.objects.get(kind="income")
    assert (income.category, income.amount_rwf) == ("livestock_sale", Decimal("600000"))

    again = client.post(
        url("animal-movement-list", farm, cow["id"]),
        {"movement_type": "death", "date": str(TODAY)},
        format="json",
    )
    assert again.status_code == 400
    # The animal is no longer counted.
    assert client.get(url("animal-list", farm)).json()["count"] == 0
    assert client.get(url("animal-list", farm) + "?status=all").json()["count"] == 1


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"movement_type": "purchase"}, "movement_type"),
        ({"movement_type": "death", "date": str(EARLIER - timedelta(days=1))}, "date"),
        ({"movement_type": "death", "date": str(TODAY + timedelta(days=1))}, "date"),
        ({"movement_type": "death", "price_rwf": "5"}, "price_rwf"),
    ],
)
def test_departure_validation(client_for, owner, farm, cattle, payload, field) -> None:
    client = client_for(owner)
    cow = make_cow(client, farm, cattle)
    response = client.post(
        url("animal-movement-list", farm, cow["id"]), {"date": str(TODAY), **payload}, format="json"
    )
    assert response.status_code == 400 and field in response.json()
    assert Animal.objects.get().status == "active"


def test_undo_departure_brings_animal_back(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    cow = make_cow(client, farm, cattle)
    sale = client.post(
        url("animal-movement-list", farm, cow["id"]),
        {"movement_type": "sale", "date": str(TODAY), "price_rwf": "600000"},
        format="json",
    ).json()
    assert (
        client.delete(url("animal-movement-detail", farm, cow["id"], sale["id"])).status_code == 204
    )
    assert Animal.objects.get().status == "active"
    assert FinancialTransaction.objects.active().filter(kind="income").count() == 0
    assert FinancialTransaction.objects.filter(kind="income").count() == 1  # kept, voided
    arrival_id = cow["arrival"]["id"]
    assert (
        client.delete(url("animal-movement-detail", farm, cow["id"], arrival_id)).status_code == 400
    )


def test_correcting_purchase_price_updates_same_entry(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    cow = make_cow(client, farm, cattle)
    detail = url("animal-movement-detail", farm, cow["id"], cow["arrival"]["id"])
    assert (
        client.patch(
            detail, {"price_rwf": "460000", "date": str(EARLIER + timedelta(days=1))}, format="json"
        ).status_code
        == 200
    )
    txn = FinancialTransaction.objects.get()
    assert txn.amount_rwf == Decimal("460000") and txn.date == EARLIER + timedelta(days=1)
    assert client.patch(detail, {"price_rwf": None}, format="json").status_code == 200
    assert FinancialTransaction.objects.active().count() == 0
    assert client.patch(detail, {"count": 2}, format="json").status_code == 400


def test_delete_animal_only_without_departure(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    cow = make_cow(client, farm, cattle)
    sold = make_cow(client, farm, cattle, tag="020")
    client.post(
        url("animal-movement-list", farm, sold["id"]),
        {"movement_type": "death", "date": str(TODAY)},
        format="json",
    )
    assert client.delete(url("animal-detail", farm, sold["id"])).status_code == 400
    assert client.delete(url("animal-detail", farm, cow["id"])).status_code == 204
    # Both purchase entries remain as records; the deleted cow's is voided.
    assert FinancialTransaction.objects.count() == 2
    assert FinancialTransaction.objects.active().count() == 1


# --- Batches and the movement ledger ----------------------------------------------------------
def test_batch_count_is_the_sum_of_movements(client_for, owner, farm, chicken) -> None:
    """Acceptance: poultry batch whose count is never duplicated or overwritten."""
    client = client_for(owner)
    flock = make_flock(client, farm, chicken)
    assert flock["current_count"] == 200 and flock["movement_count"] == 1
    assert move(client, farm, flock["id"], movement_type="death", count=5).status_code == 201
    assert (
        move(
            client, farm, flock["id"], movement_type="sale", count=50, price_rwf="150000"
        ).status_code
        == 201
    )
    assert (
        move(
            client, farm, flock["id"], movement_type="correction", count=3, direction="decrease"
        ).status_code
        == 201
    )
    assert move(client, farm, flock["id"], movement_type="birth", count=10).status_code == 201
    assert count(client, farm, flock["id"]) == 152

    stored = LivestockMovement.objects.filter(batch_id=flock["id"]).values_list(
        "count_change", flat=True
    )
    assert sorted(stored) == [-50, -5, -3, 10, 200]
    assert FinancialTransaction.objects.get(kind="income").amount_rwf == Decimal("150000")
    assert FinancialTransaction.objects.get(kind="expense").amount_rwf == Decimal("300000")


def test_batch_count_never_goes_negative(client_for, owner, farm, chicken) -> None:
    client = client_for(owner)
    flock = make_flock(client, farm, chicken, initial_count=10)
    death = move(client, farm, flock["id"], movement_type="death", count=4).json()

    too_many = move(client, farm, flock["id"], movement_type="death", count=7)
    assert too_many.status_code == 400 and "count" in too_many.json()
    assert (
        move(
            client, farm, flock["id"], movement_type="correction", count=7, direction="decrease"
        ).status_code
        == 400
    )
    # Editing the death to 11 would also go below zero.
    detail = url("batch-movement-detail", farm, flock["id"], death["id"])
    assert client.patch(detail, {"count": 11}, format="json").status_code == 400
    assert client.patch(detail, {"count": 6}, format="json").status_code == 200
    assert count(client, farm, flock["id"]) == 4
    # Removing the first arrival would leave -6.
    first = LivestockMovement.objects.get(batch_id=flock["id"], count_change=10)
    assert (
        client.delete(url("batch-movement-detail", farm, flock["id"], first.pk)).status_code == 400
    )
    assert count(client, farm, flock["id"]) == 4


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"movement_type": "correction", "count": 2}, "direction"),
        ({"movement_type": "death", "count": 0}, "count"),
        ({"movement_type": "death", "count": 1, "date": str(EARLIER - timedelta(days=1))}, "date"),
        ({"movement_type": "death", "count": 1, "date": str(TODAY + timedelta(days=1))}, "date"),
        ({"movement_type": "birth", "count": 1, "price_rwf": "5"}, "price_rwf"),
        ({"movement_type": "fly_away", "count": 1}, "movement_type"),
    ],
)
def test_batch_movement_validation(client_for, owner, farm, chicken, payload, field) -> None:
    client = client_for(owner)
    flock = make_flock(client, farm, chicken)
    response = move(client, farm, flock["id"], **payload)
    assert response.status_code == 400 and field in response.json()
    assert count(client, farm, flock["id"]) == 200


def test_database_rejects_inconsistent_movements(farm, chicken, cattle) -> None:
    batch = AnimalBatch.objects.create(farm=farm, species=chicken, name="B", started_on=EARLIER)
    animal = Animal.objects.create(farm=farm, species=cattle, tag="T")
    bad = [
        {"batch": batch, "movement_type": "death", "count_change": 5},  # wrong sign
        {"batch": batch, "movement_type": "correction", "count_change": 0},
        {"movement_type": "birth", "count_change": 1},  # no target
        {"animal": animal, "batch": batch, "movement_type": "birth", "count_change": 1},
        {"animal": animal, "movement_type": "purchase", "count_change": 2},
    ]
    for values in bad:
        with pytest.raises(IntegrityError), transaction.atomic():
            LivestockMovement.objects.create(farm=farm, date=EARLIER, **values)
    LivestockMovement.objects.create(
        farm=farm, animal=animal, date=EARLIER, movement_type="birth", count_change=1
    )
    with pytest.raises(IntegrityError), transaction.atomic():
        LivestockMovement.objects.create(
            farm=farm, animal=animal, date=EARLIER, movement_type="purchase", count_change=1
        )


def test_delete_batch_only_when_untouched(client_for, owner, farm, chicken) -> None:
    client = client_for(owner)
    used = make_flock(client, farm, chicken)
    fresh = make_flock(client, farm, chicken, name="Broilers")
    move(client, farm, used["id"], movement_type="death", count=1)
    assert client.delete(url("batch-detail", farm, used["id"])).status_code == 400
    assert client.delete(url("batch-detail", farm, fresh["id"])).status_code == 204
    assert FinancialTransaction.objects.active().count() == 1


def test_batch_names_unique_per_farm(client_for, owner, farm, chicken) -> None:
    client = client_for(owner)
    make_flock(client, farm, chicken)
    response = client.post(
        url("batch-list", farm), flock_payload(chicken, name="layers HOUSE 1"), format="json"
    )
    assert response.status_code == 400 and "name" in response.json()


def test_active_batch_filter(client_for, owner, farm, chicken) -> None:
    client = client_for(owner)
    full = make_flock(client, farm, chicken)
    empty = make_flock(client, farm, chicken, name="Sold out", initial_count=5)
    move(client, farm, empty["id"], movement_type="sale", count=5)
    ids = [b["id"] for b in client.get(url("batch-list", farm) + "?active=true").json()["results"]]
    assert ids == [full["id"]]


# --- Workers ----------------------------------------------------------------------------------
def test_worker_livestock_rules(client_for, owner, worker, farm, cattle, chicken) -> None:
    owner_client = client_for(owner)
    cow = make_cow(owner_client, farm, cattle)
    flock = make_flock(owner_client, farm, chicken)
    client = client_for(worker)

    listed = client.get(url("animal-list", farm)).json()["results"][0]
    assert "price_rwf" not in listed["arrival"]
    assert (
        client.post(
            url("animal-list", farm), cow_payload(cattle, tag="X"), format="json"
        ).status_code
        == 403
    )
    assert (
        client.post(
            url("batch-list", farm), flock_payload(chicken, name="X"), format="json"
        ).status_code
        == 403
    )
    assert client.patch(url("animal-detail", farm, cow["id"]), {"name": "X"}).status_code == 403

    assert move(client, farm, flock["id"], movement_type="death", count=2).status_code == 201
    assert move(client, farm, flock["id"], movement_type="birth", count=3).status_code == 201
    assert move(client, farm, flock["id"], movement_type="sale", count=1).status_code == 403
    assert (
        move(
            client, farm, flock["id"], movement_type="correction", count=1, direction="increase"
        ).status_code
        == 403
    )
    death = LivestockMovement.objects.filter(batch_id=flock["id"], movement_type="death").first()
    assert (
        client.delete(url("batch-movement-detail", farm, flock["id"], death.pk)).status_code == 403
    )
    assert (
        client.patch(
            url("batch-movement-detail", farm, flock["id"], death.pk), {"count": 1}
        ).status_code
        == 403
    )

    sale = client.post(
        url("animal-movement-list", farm, cow["id"]),
        {"movement_type": "sale", "date": str(TODAY)},
        format="json",
    )
    assert sale.status_code == 403
    died = client.post(
        url("animal-movement-list", farm, cow["id"]),
        {"movement_type": "death", "date": str(TODAY)},
        format="json",
    )
    assert died.status_code == 201
    assert Animal.objects.get().status == "dead"
    assert count(owner_client, farm, flock["id"]) == 201


# --- Summary and dashboard --------------------------------------------------------------------
def test_counts_never_double_count(client_for, owner, worker, farm, cattle, chicken) -> None:
    client = client_for(owner)
    make_cow(client, farm, cattle)
    make_cow(client, farm, cattle, tag="016")
    gone = make_cow(client, farm, cattle, tag="017")
    client.post(
        url("animal-movement-list", farm, gone["id"]),
        {"movement_type": "sale", "date": str(TODAY)},
        format="json",
    )
    flock = make_flock(client, farm, chicken)
    move(client, farm, flock["id"], movement_type="death", count=20)
    make_flock(client, farm, chicken, name="Broilers", initial_count=50)

    summary = client_for(worker).get(url("livestock-summary", farm)).json()
    assert summary["by_species"] == [
        {"species": {"id": cattle.pk, "name": "Cattle"}, "animals": 2, "in_batches": 0, "total": 2},
        {
            "species": {"id": chicken.pk, "name": "Chicken"},
            "animals": 0,
            "in_batches": 230,
            "total": 230,
        },
    ]
    assert (summary["head_count"], summary["animals"], summary["active_batches"]) == (232, 2, 2)
    assert summary["last_30_days"]["death"] == 20
    dashboard = client.get(url("farm-dashboard", farm)).json()["livestock"]
    assert dashboard["head_count"] == 232


# --- Farm isolation ---------------------------------------------------------------------------
def _records(client, farm, cattle, chicken):
    cow = make_cow(client, farm, cattle)
    flock = make_flock(client, farm, chicken)
    death = move(client, farm, flock["id"], movement_type="death", count=1).json()
    return cow, flock, death


@pytest.mark.parametrize("method", ["get", "post", "patch", "delete"])
def test_non_members_get_404(client_for, make_user, owner, farm, cattle, chicken, method) -> None:
    cow, flock, death = _records(client_for(owner), farm, cattle, chicken)
    paths = {
        "get": [
            url("species-list", farm),
            url("animal-list", farm),
            url("animal-detail", farm, cow["id"]),
            url("animal-movement-list", farm, cow["id"]),
            url("batch-list", farm),
            url("batch-detail", farm, flock["id"]),
            url("batch-movement-list", farm, flock["id"]),
            url("livestock-summary", farm),
        ],
        "post": [
            url("species-list", farm),
            url("animal-list", farm),
            url("batch-list", farm),
            url("animal-movement-list", farm, cow["id"]),
            url("batch-movement-list", farm, flock["id"]),
        ],
        "patch": [
            url("animal-detail", farm, cow["id"]),
            url("batch-detail", farm, flock["id"]),
            url("batch-movement-detail", farm, flock["id"], death["id"]),
            url("animal-movement-detail", farm, cow["id"], cow["arrival"]["id"]),
        ],
        "delete": [
            url("animal-detail", farm, cow["id"]),
            url("batch-detail", farm, flock["id"]),
            url("batch-movement-detail", farm, flock["id"], death["id"]),
        ],
    }[method]
    outsider = client_for(make_user())
    payload = {"movement_type": "death", "date": str(TODAY), "count": 1, "name": "x"}
    for path in paths:
        call = getattr(outsider, method)
        response = call(path, payload, format="json") if method in ("post", "patch") else call(path)
        assert response.status_code == 404, (method, path)
    assert Animal.objects.get().status == "active"
    assert LivestockMovement.objects.count() == 3


def test_other_farms_ids_are_not_found(
    client_for, owner, farm, other_owner, other_farm, cattle, chicken
) -> None:
    cow, flock, _ = _records(client_for(owner), farm, cattle, chicken)
    t_cow, t_flock, t_death = _records(client_for(other_owner), other_farm, cattle, chicken)
    client = client_for(owner)
    for path in [
        url("animal-detail", farm, t_cow["id"]),
        url("batch-detail", farm, t_flock["id"]),
        url("animal-movement-list", farm, t_cow["id"]),
        url("batch-movement-list", farm, t_flock["id"]),
        # A movement id from another batch, through this farm's own batch.
        url("batch-movement-detail", farm, flock["id"], t_death["id"]),
        url("animal-movement-detail", farm, cow["id"], t_cow["arrival"]["id"]),
    ]:
        assert client.get(path).status_code in (404, 405), path
        assert client.delete(path).status_code in (404, 405), path
    assert LivestockMovement.objects.filter(farm=other_farm).count() == 3


def test_signed_out_requests_are_rejected(api, farm) -> None:
    for name in ("animal-list", "batch-list", "livestock-summary", "species-list"):
        assert api.get(url(name, farm)).status_code == 403


def test_birth_date_estimate_and_today_default(client_for, owner, farm, cattle) -> None:
    client = client_for(owner)
    cow = make_cow(
        client, farm, cattle, birth_date=str(date(2022, 1, 1)), birth_date_estimated=True
    )
    assert cow["birth_date_estimated"] is True
