"""Phase 3a: crop types, planting cycles, inputs (with Finance posting), harvests and summaries."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.crops.models import CropInput, CropType, Harvest, PlantingCycle
from apps.farms.models import FinancialTransaction, Plot

pytestmark = pytest.mark.django_db

PLANTED = date(2026, 9, 15)


def url(name, farm, *args):
    return reverse(f"v1:{name}", args=[farm.pk, *args])


@pytest.fixture
def owner(make_user):
    return make_user(first_name="Owner")


@pytest.fixture
def farm(make_farm, owner):
    return make_farm(owner, name="Ubumwe Farm")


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
def manager(make_user, add_member, farm):
    user = make_user(first_name="Manager")
    add_member(farm, user, "manager")
    return user


@pytest.fixture
def maize():
    return CropType.objects.get(name="Maize", farm=None)


def make_plot(farm, name="Valley plot", **extra) -> Plot:
    return Plot.objects.create(
        farm=farm, name=name, area_value=Decimal("0.5"), area_unit="hectare", **extra
    )


def make_cycle(farm, crop, plot=None, **extra) -> PlantingCycle:
    defaults = {"planting_date": PLANTED, "season_year": 2026, "season": "A", "status": "growing"}
    return PlantingCycle.objects.create(
        farm=farm, crop_type=crop, plot=plot or make_plot(farm), **{**defaults, **extra}
    )


def input_payload(**extra):
    return {
        "date": "2026-09-15",
        "input_type": "fertilizer",
        "product_name": "NPK 17-17-17",
        "quantity": "2",
        "unit": "bag",
        **extra,
    }


# --- Crop types -------------------------------------------------------------------------------
def test_catalog_is_seeded_and_farm_types_are_private(
    client_for, owner, farm, other_owner, other_farm
) -> None:
    client = client_for(owner)
    names = [c["name"] for c in client.get(url("crop-type-list", farm)).json()]
    assert {"Maize", "Beans", "Irish potato", "Cassava", "Coffee", "Tea"} <= set(names)

    created = client.post(url("crop-type-list", farm), {"name": " Chia ", "category": "other"})
    assert created.status_code == 201
    assert created.json() == {
        "id": created.json()["id"],
        "name": "Chia",
        "category": "other",
        "custom": True,
    }

    other_names = [
        c["name"] for c in client_for(other_owner).get(url("crop-type-list", other_farm)).json()
    ]
    assert "Chia" not in other_names


@pytest.mark.parametrize("name", ["maize", "MAIZE", "  Maize "])
def test_crop_type_duplicates_of_catalog_rejected(client_for, owner, farm, name) -> None:
    response = client_for(owner).post(
        url("crop-type-list", farm), {"name": name, "category": "cereal"}
    )
    assert response.status_code == 400
    assert "name" in response.json()


def test_catalog_types_cannot_be_changed_by_farms(client_for, owner, farm, maize) -> None:
    client = client_for(owner)
    assert (
        client.patch(url("crop-type-detail", farm, maize.pk), {"name": "Corn"}).status_code == 403
    )
    assert client.delete(url("crop-type-detail", farm, maize.pk)).status_code == 403
    maize.refresh_from_db()
    assert maize.name == "Maize"


def test_used_custom_crop_cannot_be_deleted(client_for, owner, farm) -> None:
    chia = CropType.objects.create(name="Chia", category="other", farm=farm)
    make_cycle(farm, chia)
    response = client_for(owner).delete(url("crop-type-detail", farm, chia.pk))
    assert response.status_code == 400
    assert CropType.objects.filter(pk=chia.pk).exists()


def test_worker_cannot_add_crop_types(client_for, worker, farm) -> None:
    response = client_for(worker).post(
        url("crop-type-list", farm), {"name": "Chia", "category": "other"}
    )
    assert response.status_code == 403


# --- Planting cycles --------------------------------------------------------------------------
def test_owner_starts_planting_cycle(client_for, owner, farm, maize) -> None:
    plot = make_plot(farm)
    response = client_for(owner).post(
        url("cycle-list", farm),
        {
            "crop_type": maize.pk,
            "variety": " ZM 607 ",
            "plot": plot.pk,
            "season_year": 2026,
            "season": "A",
            "planting_date": "2026-09-15",
            "expected_harvest_date": "2027-01-20",
        },
        format="json",
    )
    assert response.status_code == 201, response.json()
    body = response.json()
    assert body["crop_type"]["name"] == "Maize"
    assert body["variety"] == "ZM 607"
    assert body["season_label"] == "2026A"
    assert body["status"] == "growing"
    assert body["finance"] == {
        "currency": "RWF",
        "recorded_cost": "0.00",
        "recorded_income": "0.00",
        "profit": "0.00",
        "entry_count": 0,
    }
    assert body["harvest_totals"] == []


@pytest.mark.parametrize(
    ("extra", "field"),
    [
        ({"season_year": 2026, "season": ""}, "season"),
        ({"season_year": None, "season": "B"}, "season_year"),
        ({"season": "D", "season_year": 2026}, "season"),
        ({"season_year": 1990, "season": "A"}, "season_year"),
        ({"expected_harvest_date": "2026-08-01"}, "expected_harvest_date"),
        ({"ended_on": "2026-01-01"}, "ended_on"),
        ({"status": "sold"}, "status"),
    ],
)
def test_cycle_validation(client_for, owner, farm, maize, extra, field) -> None:
    plot = make_plot(farm)
    payload = {"crop_type": maize.pk, "plot": plot.pk, "planting_date": "2026-09-15", **extra}
    response = client_for(owner).post(url("cycle-list", farm), payload, format="json")
    assert response.status_code == 400
    assert field in response.json()


def test_cycle_rejects_other_farms_plot_and_crop(
    client_for, owner, farm, other_farm, maize
) -> None:
    foreign_plot = make_plot(other_farm)
    foreign_crop = CropType.objects.create(name="Chia", category="other", farm=other_farm)
    own_plot = make_plot(farm, name="Mine")
    client = client_for(owner)

    response = client.post(
        url("cycle-list", farm),
        {"crop_type": maize.pk, "plot": foreign_plot.pk, "planting_date": "2026-09-15"},
        format="json",
    )
    assert response.status_code == 400 and "plot" in response.json()
    response = client.post(
        url("cycle-list", farm),
        {"crop_type": foreign_crop.pk, "plot": own_plot.pk, "planting_date": "2026-09-15"},
        format="json",
    )
    assert response.status_code == 400 and "crop_type" in response.json()
    assert not PlantingCycle.objects.exists()


def test_cycle_plot_locked_once_records_exist(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    Harvest.objects.create(cycle=cycle, date=PLANTED, quantity=1, unit="kg")
    other = make_plot(farm, name="Hill")
    response = client_for(owner).patch(url("cycle-detail", farm, cycle.pk), {"plot": other.pk})
    assert response.status_code == 400


def test_cycle_with_records_cannot_be_deleted(client_for, owner, farm, maize) -> None:
    client = client_for(owner)
    empty = make_cycle(farm, maize)
    used = make_cycle(farm, maize, plot=empty.plot)
    Harvest.objects.create(cycle=used, date=PLANTED, quantity=1, unit="kg")

    assert client.delete(url("cycle-detail", farm, empty.pk)).status_code == 204
    assert client.delete(url("cycle-detail", farm, used.pk)).status_code == 400
    assert PlantingCycle.objects.filter(pk=used.pk).exists()


def test_cycle_filters(client_for, owner, farm, maize) -> None:
    beans = CropType.objects.get(name="Beans", farm=None)
    a = make_cycle(farm, maize, season="A", season_year=2026)
    b = make_cycle(farm, beans, plot=a.plot, season="B", season_year=2026, status="harvested")
    client = client_for(owner)

    def ids(query):
        return {row["id"] for row in client.get(url("cycle-list", farm) + query).json()["results"]}

    assert ids("") == {a.pk, b.pk}
    assert ids("?season=B&season_year=2026") == {b.pk}
    assert ids("?status=growing") == {a.pk}
    assert ids(f"?crop_type={beans.pk}") == {b.pk}
    assert client.get(url("cycle-list", farm) + "?season=Z").status_code == 400


def test_worker_reads_cycles_without_money(client_for, owner, worker, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(worker)
    body = client.get(url("cycle-detail", farm, cycle.pk)).json()
    assert body["finance"] is None
    assert (
        client.patch(url("cycle-detail", farm, cycle.pk), {"status": "failed"}).status_code == 403
    )
    assert client.post(url("cycle-list", farm), {}).status_code == 403
    assert client.delete(url("cycle-detail", farm, cycle.pk)).status_code == 403


# --- Inputs and the linked Finance entry ------------------------------------------------------
def test_input_cost_posts_one_linked_expense(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(owner)
    response = client.post(
        url("crop-input-list", farm, cycle.pk), input_payload(cost_rwf="30000"), format="json"
    )
    assert response.status_code == 201, response.json()
    assert response.json()["cost_rwf"] == "30000.00"

    txn = FinancialTransaction.objects.get()
    assert (txn.kind, txn.category, txn.amount_rwf) == ("expense", "fertilizer", Decimal("30000"))
    assert txn.planting_cycle == cycle and txn.plot == cycle.plot and txn.source == "crop_input"
    assert txn.date == date(2026, 9, 15)
    assert "NPK 17-17-17" in txn.description and "Maize" in txn.description
    assert CropInput.objects.get().transaction == txn


def test_editing_input_updates_same_entry(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(owner)
    item_id = client.post(
        url("crop-input-list", farm, cycle.pk), input_payload(cost_rwf="30000"), format="json"
    ).json()["id"]
    detail = url("crop-input-detail", farm, cycle.pk, item_id)

    assert client.patch(detail, {"cost_rwf": "32500.50", "date": "2026-09-20"}).status_code == 200
    assert client.patch(detail, {"quantity": "3"}).status_code == 200  # cost kept
    assert FinancialTransaction.objects.count() == 1
    txn = FinancialTransaction.objects.get()
    assert txn.amount_rwf == Decimal("32500.50")
    assert txn.date == date(2026, 9, 20)
    assert "3 bag" in txn.description


def test_removing_cost_voids_entry_and_readding_creates_new(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(owner)
    item_id = client.post(
        url("crop-input-list", farm, cycle.pk), input_payload(cost_rwf="30000"), format="json"
    ).json()["id"]
    detail = url("crop-input-detail", farm, cycle.pk, item_id)

    removed = client.patch(detail, {"cost_rwf": None}, format="json")
    assert removed.status_code == 200 and removed.json()["cost_rwf"] is None
    assert FinancialTransaction.objects.active().count() == 0
    assert FinancialTransaction.objects.count() == 1  # kept, voided

    client.patch(detail, {"cost_rwf": "1000"}, format="json")
    assert FinancialTransaction.objects.active().count() == 1
    assert FinancialTransaction.objects.active().get().amount_rwf == Decimal("1000")


def test_deleting_input_voids_its_entry(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(owner)
    item_id = client.post(
        url("crop-input-list", farm, cycle.pk), input_payload(cost_rwf="30000"), format="json"
    ).json()["id"]
    assert client.delete(url("crop-input-detail", farm, cycle.pk, item_id)).status_code == 204
    assert not CropInput.objects.exists()
    txn = FinancialTransaction.objects.get()
    assert txn.voided_at is not None and txn.voided_by == owner


def test_linked_entry_is_locked_in_finance(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(owner)
    client.post(
        url("crop-input-list", farm, cycle.pk), input_payload(cost_rwf="30000"), format="json"
    )
    txn = FinancialTransaction.objects.get()

    listed = client.get(url("transaction-list", farm)).json()["results"][0]
    assert listed["source"] == "crop_input"
    assert listed["planting_cycle"]["id"] == cycle.pk
    assert (
        client.patch(url("transaction-detail", farm, txn.pk), {"amount_rwf": "1"}).status_code
        == 400
    )
    assert client.delete(url("transaction-detail", farm, txn.pk)).status_code == 400
    txn.refresh_from_db()
    assert txn.amount_rwf == Decimal("30000") and txn.voided_at is None


@pytest.mark.parametrize(
    ("extra", "field"),
    [
        ({"quantity": "0"}, "quantity"),
        ({"quantity": "-1"}, "quantity"),
        ({"unit": "barrel"}, "unit"),
        ({"input_type": "magic"}, "input_type"),
        ({"product_name": "  "}, "product_name"),
        ({"cost_rwf": "0"}, "cost_rwf"),
        ({"cost_rwf": "10.555"}, "cost_rwf"),
    ],
)
def test_input_validation(client_for, owner, farm, maize, extra, field) -> None:
    cycle = make_cycle(farm, maize)
    response = client_for(owner).post(
        url("crop-input-list", farm, cycle.pk), input_payload(**extra), format="json"
    )
    assert response.status_code == 400
    assert field in response.json()
    assert not CropInput.objects.exists() and not FinancialTransaction.objects.exists()


def test_worker_input_rules(client_for, owner, worker, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(worker)
    base = url("crop-input-list", farm, cycle.pk)

    assert client.post(base, input_payload(cost_rwf="500"), format="json").status_code == 403
    own = client.post(base, input_payload(), format="json")
    assert own.status_code == 201 and "cost_rwf" not in own.json()
    own_detail = url("crop-input-detail", farm, cycle.pk, own.json()["id"])
    assert client.patch(own_detail, {"quantity": "1"}).status_code == 200
    assert client.patch(own_detail, {"cost_rwf": "5"}).status_code == 403

    # An owner's costed input: hidden cost, and workers cannot change it.
    owners = client_for(owner).post(base, input_payload(cost_rwf="9000"), format="json").json()
    listed = client.get(base).json()["results"]
    assert all("cost_rwf" not in row for row in listed)
    assert (
        client.patch(
            url("crop-input-detail", farm, cycle.pk, owners["id"]), {"quantity": "9"}
        ).status_code
        == 403
    )
    assert client.delete(url("crop-input-detail", farm, cycle.pk, owners["id"])).status_code == 403
    assert client.delete(own_detail).status_code == 204
    assert FinancialTransaction.objects.active().count() == 1


# --- Harvests ---------------------------------------------------------------------------------
def test_record_repeated_harvests(client_for, worker, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    client = client_for(worker)
    base = url("harvest-list", farm, cycle.pk)
    assert (
        client.post(base, {"date": "2027-01-20", "quantity": "450.5", "unit": "kg"}).status_code
        == 201
    )
    assert (
        client.post(base, {"date": "2027-01-27", "quantity": "120", "unit": "kg"}).status_code
        == 201
    )
    assert (
        client.post(base, {"date": "2027-01-27", "quantity": "3", "unit": "bag"}).status_code == 201
    )

    body = client.get(url("cycle-detail", farm, cycle.pk)).json()
    assert body["harvest_count"] == 3
    # Different units are never added together.
    assert body["harvest_totals"] == [
        {"unit": "bag", "quantity": "3"},
        {"unit": "kg", "quantity": "570.5"},
    ]


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"date": "2026-09-01", "quantity": "1", "unit": "kg"}, "date"),
        ({"date": "2027-01-20", "quantity": "0", "unit": "kg"}, "quantity"),
        ({"date": "2027-01-20", "quantity": "1", "unit": "litre"}, "unit"),
    ],
)
def test_harvest_validation(client_for, owner, farm, maize, payload, field) -> None:
    cycle = make_cycle(farm, maize)
    response = client_for(owner).post(url("harvest-list", farm, cycle.pk), payload)
    assert response.status_code == 400 and field in response.json()


def test_worker_changes_only_own_harvests(client_for, owner, worker, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    theirs = Harvest.objects.create(
        cycle=cycle, date=PLANTED, quantity=5, unit="kg", created_by=owner
    )
    client = client_for(worker)
    detail = url("harvest-detail", farm, cycle.pk, theirs.pk)
    assert client.patch(detail, {"quantity": "50"}).status_code == 403
    assert client.delete(detail).status_code == 403
    assert client_for(owner).patch(detail, {"quantity": "6"}).status_code == 200


# --- Recorded profit --------------------------------------------------------------------------
def test_recorded_profit_for_a_cycle(client_for, owner, farm, maize) -> None:
    """Acceptance: field + cycle, costs, harvest, transparent recorded profit estimate."""
    cycle = make_cycle(farm, maize)
    client = client_for(owner)
    inputs = url("crop-input-list", farm, cycle.pk)
    client.post(
        inputs,
        input_payload(
            input_type="seed", product_name="ZM 607", quantity="25", unit="kg", cost_rwf="37500"
        ),
        format="json",
    )
    client.post(inputs, input_payload(cost_rwf="30000.50"), format="json")
    client.post(
        url("harvest-list", farm, cycle.pk),
        {"date": "2027-01-20", "quantity": "1200", "unit": "kg"},
    )
    sale = client.post(
        url("transaction-list", farm),
        {
            "kind": "income",
            "category": "crop_sale",
            "amount_rwf": "420000",
            "date": "2027-01-25",
            "planting_cycle": cycle.pk,
        },
        format="json",
    )
    assert sale.status_code == 201
    assert sale.json()["plot"]["id"] == cycle.plot_id  # filled in from the cycle
    labour = client.post(
        url("transaction-list", farm),
        {
            "kind": "expense",
            "category": "labour",
            "amount_rwf": "50000",
            "date": "2026-10-01",
            "planting_cycle": cycle.pk,
        },
        format="json",
    )
    assert labour.status_code == 201
    # Unlinked farm costs do not count towards the cycle.
    client.post(
        url("transaction-list", farm),
        {"kind": "expense", "category": "transport", "amount_rwf": "999", "date": "2026-10-01"},
    )
    # A voided linked entry does not count either.
    client.delete(url("transaction-detail", farm, labour.json()["id"]))

    finance = client.get(url("cycle-detail", farm, cycle.pk)).json()["finance"]
    assert finance == {
        "currency": "RWF",
        "recorded_cost": "67500.50",
        "recorded_income": "420000.00",
        "profit": "352499.50",
        "entry_count": 3,
    }


def test_finance_entry_cycle_must_match_plot_and_farm(
    client_for, owner, farm, other_farm, maize
) -> None:
    cycle = make_cycle(farm, maize)
    other_plot = make_plot(farm, name="Hill")
    foreign_cycle = make_cycle(other_farm, maize)
    client = client_for(owner)
    payload = {"kind": "income", "category": "crop_sale", "amount_rwf": "1", "date": "2027-01-25"}

    mismatch = client.post(
        url("transaction-list", farm),
        {**payload, "planting_cycle": cycle.pk, "plot": other_plot.pk},
        format="json",
    )
    assert mismatch.status_code == 400 and "plot" in mismatch.json()
    foreign = client.post(
        url("transaction-list", farm),
        {**payload, "planting_cycle": foreign_cycle.pk},
        format="json",
    )
    assert foreign.status_code == 400 and "planting_cycle" in foreign.json()
    assert not FinancialTransaction.objects.exists()


def test_season_summary(client_for, owner, worker, farm, maize) -> None:
    beans = CropType.objects.get(name="Beans", farm=None)
    a1 = make_cycle(farm, maize)
    a2 = make_cycle(farm, beans, plot=a1.plot)
    b1 = make_cycle(
        farm, maize, plot=a1.plot, season="B", season_year=2027, planting_date=date(2027, 3, 1)
    )
    for cycle, amount in [(a1, "100"), (a2, "50"), (b1, "999")]:
        FinancialTransaction.objects.create(
            farm=farm,
            kind="expense",
            category="seeds",
            amount_rwf=Decimal(amount),
            date=PLANTED,
            planting_cycle=cycle,
        )
    FinancialTransaction.objects.create(
        farm=farm,
        kind="income",
        category="crop_sale",
        amount_rwf=Decimal("400"),
        date=PLANTED,
        planting_cycle=a1,
    )
    Harvest.objects.create(cycle=a1, date=PLANTED, quantity=Decimal("10"), unit="kg")
    Harvest.objects.create(cycle=a1, date=PLANTED, quantity=Decimal("5.5"), unit="kg")
    Harvest.objects.create(cycle=a2, date=PLANTED, quantity=Decimal("2"), unit="bag")

    body = client_for(owner).get(url("crop-summary", farm) + "?season_year=2026&season=A").json()
    assert body["totals"] == {
        "currency": "RWF",
        "recorded_cost": "150.00",
        "recorded_income": "400.00",
        "profit": "250.00",
        "cycle_count": 2,
    }
    assert body["harvest_by_crop"] == [
        {"crop": "Beans", "unit": "bag", "quantity": "2"},
        {"crop": "Maize", "unit": "kg", "quantity": "15.5"},
    ]
    assert [c["id"] for c in body["cycles"]] == [a2.pk, a1.pk]
    assert body["seasons"] == ["2027B", "2026A"]
    assert client_for(worker).get(url("crop-summary", farm)).status_code == 403


# --- Farm isolation ---------------------------------------------------------------------------
def _records(farm, user, crop):
    cycle = make_cycle(farm, crop, plot=make_plot(farm, name=f"P{farm.pk}"))
    item = CropInput.objects.create(
        cycle=cycle,
        date=PLANTED,
        input_type="seed",
        product_name="S",
        quantity=1,
        unit="kg",
        created_by=user,
    )
    harvest = Harvest.objects.create(
        cycle=cycle, date=PLANTED, quantity=1, unit="kg", created_by=user
    )
    custom = CropType.objects.create(name=f"Custom {farm.pk}", category="other", farm=farm)
    return {"cycle": cycle, "input": item, "harvest": harvest, "crop_type": custom}


@pytest.mark.parametrize("method", ["get", "post", "patch", "delete"])
def test_non_members_get_404_on_all_crop_endpoints(
    client_for, make_user, owner, farm, maize, method
) -> None:
    r = _records(farm, owner, maize)
    c = r["cycle"].pk
    paths = {
        "get": [
            url("crop-type-list", farm),
            url("cycle-list", farm),
            url("cycle-detail", farm, c),
            url("crop-input-list", farm, c),
            url("crop-input-detail", farm, c, r["input"].pk),
            url("harvest-list", farm, c),
            url("crop-summary", farm),
        ],
        "post": [
            url("crop-type-list", farm),
            url("cycle-list", farm),
            url("crop-input-list", farm, c),
            url("harvest-list", farm, c),
        ],
        "patch": [
            url("crop-type-detail", farm, r["crop_type"].pk),
            url("cycle-detail", farm, c),
            url("crop-input-detail", farm, c, r["input"].pk),
            url("harvest-detail", farm, c, r["harvest"].pk),
        ],
        "delete": [
            url("crop-type-detail", farm, r["crop_type"].pk),
            url("cycle-detail", farm, c),
            url("crop-input-detail", farm, c, r["input"].pk),
            url("harvest-detail", farm, c, r["harvest"].pk),
        ],
    }[method]
    outsider = client_for(make_user())
    for path in paths:
        response = (
            getattr(outsider, method)(path, {"name": "x"}, format="json")
            if method in ("post", "patch")
            else getattr(outsider, method)(path)
        )
        assert response.status_code == 404, (method, path)
    assert (
        PlantingCycle.objects.count() == 1
        and CropInput.objects.count() == 1
        and Harvest.objects.count() == 1
    )


def test_other_farms_record_ids_are_not_found(
    client_for, owner, farm, other_owner, other_farm, maize
) -> None:
    mine = _records(farm, owner, maize)
    theirs = _records(other_farm, other_owner, maize)
    client = client_for(owner)
    c, tc = mine["cycle"].pk, theirs["cycle"].pk
    for path in [
        url("cycle-detail", farm, tc),
        url("crop-input-list", farm, tc),
        url("harvest-list", farm, tc),
        url("crop-input-detail", farm, c, theirs["input"].pk),
        url("harvest-detail", farm, c, theirs["harvest"].pk),
        url("crop-type-detail", farm, theirs["crop_type"].pk),
    ]:
        assert client.patch(path, {"quantity": "9", "name": "x"}, format="json").status_code in (
            404,
            405,
        ), path
        assert client.delete(path).status_code in (404, 405), path
    theirs["harvest"].refresh_from_db()
    assert theirs["harvest"].quantity == 1
    assert CropInput.objects.filter(pk=theirs["input"].pk).exists()


def test_dashboard_counts_crops(client_for, owner, farm, maize) -> None:
    cycle = make_cycle(farm, maize)
    make_cycle(farm, maize, plot=cycle.plot, status="harvested")
    Harvest.objects.create(cycle=cycle, date=timezone.localdate(), quantity=1, unit="kg")
    Harvest.objects.create(
        cycle=cycle, date=timezone.localdate() - timedelta(days=40), quantity=1, unit="kg"
    )
    body = client_for(owner).get(url("farm-dashboard", farm)).json()
    assert body["crops"] == {"total_cycles": 2, "growing_cycles": 1, "harvests_last_30_days": 1}
