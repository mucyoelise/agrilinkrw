"""Phase 2: plots, activities, transactions, financial summary and dashboard."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.farms.models import FarmActivity, FinancialTransaction, Plot

pytestmark = pytest.mark.django_db


# --- Helpers and fixtures ---------------------------------------------------------------------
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
def manager(make_user, add_member, farm):
    user = make_user(first_name="Manager")
    add_member(farm, user, "manager")
    return user


@pytest.fixture
def worker(make_user, add_member, farm):
    user = make_user(first_name="Worker")
    add_member(farm, user, "worker")
    return user


def make_plot(farm, name="North plot", area="1.5", unit="hectare", **extra) -> Plot:
    return Plot.objects.create(
        farm=farm, name=name, area_value=Decimal(area), area_unit=unit, **extra
    )


def make_activity(farm, user=None, **extra) -> FarmActivity:
    defaults = {
        "title": "Weed the beans",
        "category": "weeding",
        "date": timezone.localdate(),
        "status": "planned",
    }
    return FarmActivity.objects.create(farm=farm, created_by=user, **{**defaults, **extra})


def make_txn(farm, user=None, **extra) -> FinancialTransaction:
    defaults = {
        "kind": "expense",
        "category": "seeds",
        "amount_rwf": Decimal("10000"),
        "date": timezone.localdate(),
    }
    return FinancialTransaction.objects.create(farm=farm, created_by=user, **{**defaults, **extra})


# --- Plots ------------------------------------------------------------------------------------
def test_owner_registers_plot_with_exact_hectares(client_for, owner, farm) -> None:
    response = client_for(owner).post(
        url("plot-list", farm),
        {"name": "  Valley plot ", "area_value": "50", "area_unit": "are", "notes": "Beans"},
        format="json",
    )
    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Valley plot"
    assert body["area_value"] == "50.0000"
    assert body["area_unit"] == "are"
    assert body["area_hectares"] == "0.5000"
    plot = Plot.objects.get(pk=body["id"])
    assert plot.farm == farm and plot.created_by == owner


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"name": "P", "area_value": "0", "area_unit": "hectare"}, "area_value"),
        ({"name": "P", "area_value": "-2", "area_unit": "hectare"}, "area_value"),
        ({"name": "P", "area_value": "abc", "area_unit": "hectare"}, "area_value"),
        ({"name": "P", "area_value": "1"}, "area_unit"),
        ({"name": "P", "area_value": "1", "area_unit": "acre"}, "area_unit"),
        ({"name": "   ", "area_value": "1", "area_unit": "hectare"}, "name"),
        ({"area_value": "1", "area_unit": "hectare"}, "name"),
    ],
)
def test_plot_validation(client_for, owner, farm, payload, field) -> None:
    response = client_for(owner).post(url("plot-list", farm), payload, format="json")
    assert response.status_code == 400
    assert field in response.json()
    assert not Plot.objects.exists()


def test_plot_names_unique_per_farm_among_active_plots(client_for, owner, farm, other_farm) -> None:
    existing = make_plot(farm, name="Hill")
    make_plot(other_farm, name="Hill")  # other farms may reuse names
    client = client_for(owner)
    payload = {"name": "hill", "area_value": "1", "area_unit": "hectare"}

    assert client.post(url("plot-list", farm), payload, format="json").status_code == 400
    client.delete(url("plot-detail", farm, existing.pk))
    assert client.post(url("plot-list", farm), payload, format="json").status_code == 201


def test_plot_rename_to_own_name_is_allowed(client_for, owner, farm) -> None:
    plot = make_plot(farm, name="Hill")
    response = client_for(owner).patch(
        url("plot-detail", farm, plot.pk), {"name": "HILL", "area_value": "3"}, format="json"
    )
    assert response.status_code == 200
    assert response.json()["name"] == "HILL"
    assert response.json()["area_hectares"] == "3.0000"


def test_deleting_plot_archives_it(client_for, owner, farm) -> None:
    plot = make_plot(farm)
    client = client_for(owner)

    assert client.delete(url("plot-detail", farm, plot.pk)).status_code == 204
    plot.refresh_from_db()
    assert plot.archived_at is not None
    assert client.get(url("plot-list", farm)).json()["count"] == 0
    assert client.get(url("plot-detail", farm, plot.pk)).status_code == 404


def test_manager_manages_plots(client_for, manager, farm) -> None:
    client = client_for(manager)
    created = client.post(
        url("plot-list", farm), {"name": "M", "area_value": "2", "area_unit": "hectare"}
    )
    assert created.status_code == 201
    plot_id = created.json()["id"]
    assert client.patch(url("plot-detail", farm, plot_id), {"notes": "x"}).status_code == 200
    assert client.delete(url("plot-detail", farm, plot_id)).status_code == 204


def test_worker_reads_but_cannot_change_plots(client_for, worker, farm) -> None:
    plot = make_plot(farm)
    client = client_for(worker)

    assert client.get(url("plot-list", farm)).json()["count"] == 1
    assert client.get(url("plot-detail", farm, plot.pk)).status_code == 200
    payload = {"name": "W", "area_value": "1", "area_unit": "hectare"}
    assert client.post(url("plot-list", farm), payload).status_code == 403
    assert client.patch(url("plot-detail", farm, plot.pk), {"name": "X"}).status_code == 403
    assert client.delete(url("plot-detail", farm, plot.pk)).status_code == 403
    plot.refresh_from_db()
    assert plot.name == "North plot" and plot.archived_at is None


# --- Activities -------------------------------------------------------------------------------
def test_record_activity_on_own_plot(client_for, owner, farm) -> None:
    plot = make_plot(farm)
    response = client_for(owner).post(
        url("activity-list", farm),
        {
            "title": " Plant maize ",
            "category": "planting",
            "date": "2026-11-21",
            "status": "done",
            "plot": plot.pk,
            "details": "Row spacing 75 cm",
        },
        format="json",
    )
    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "Plant maize"
    assert body["plot"] == {"id": plot.pk, "name": "North plot", "archived": False}
    assert body["completed_at"] is not None
    assert body["created_by"] == {"id": owner.pk, "full_name": owner.full_name}


def test_activity_defaults_to_planned(client_for, owner, farm) -> None:
    response = client_for(owner).post(
        url("activity-list", farm),
        {"title": "Spray", "category": "crop_protection", "date": "2026-12-01"},
        format="json",
    )
    assert response.status_code == 201
    assert response.json()["status"] == "planned"
    assert response.json()["completed_at"] is None


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"category": "weeding", "date": "2026-11-21"}, "title"),
        ({"title": "T", "date": "2026-11-21"}, "category"),
        ({"title": "T", "category": "dancing", "date": "2026-11-21"}, "category"),
        ({"title": "T", "category": "weeding"}, "date"),
        ({"title": "T", "category": "weeding", "date": "21/11/2026"}, "date"),
        ({"title": "T", "category": "weeding", "date": "2026-11-21", "status": "x"}, "status"),
    ],
)
def test_activity_validation(client_for, owner, farm, payload, field) -> None:
    response = client_for(owner).post(url("activity-list", farm), payload, format="json")
    assert response.status_code == 400
    assert field in response.json()


def test_activity_rejects_plot_from_another_farm(client_for, owner, farm, other_farm) -> None:
    foreign = make_plot(other_farm)
    response = client_for(owner).post(
        url("activity-list", farm),
        {"title": "T", "category": "weeding", "date": "2026-11-21", "plot": foreign.pk},
        format="json",
    )
    assert response.status_code == 400
    assert "plot" in response.json()
    assert not FarmActivity.objects.exists()


def test_activity_rejects_archived_plot(client_for, owner, farm) -> None:
    plot = make_plot(farm, archived_at=timezone.now())
    response = client_for(owner).post(
        url("activity-list", farm),
        {"title": "T", "category": "weeding", "date": "2026-11-21", "plot": plot.pk},
        format="json",
    )
    assert response.status_code == 400


def test_marking_done_and_planned_again(client_for, owner, farm) -> None:
    activity = make_activity(farm, owner)
    client = client_for(owner)
    done = client.patch(url("activity-detail", farm, activity.pk), {"status": "done"})
    assert done.status_code == 200 and done.json()["completed_at"] is not None
    again = client.patch(url("activity-detail", farm, activity.pk), {"status": "planned"})
    assert again.status_code == 200 and again.json()["completed_at"] is None


def test_worker_activity_rules(client_for, owner, worker, farm) -> None:
    client = client_for(worker)
    created = client.post(
        url("activity-list", farm),
        {"title": "Feed goats", "category": "animal_care", "date": "2026-11-21"},
        format="json",
    )
    assert created.status_code == 201
    own_id = created.json()["id"]
    assert client.patch(url("activity-detail", farm, own_id), {"title": "Feed"}).status_code == 200
    assert client.delete(url("activity-detail", farm, own_id)).status_code == 204

    others = make_activity(farm, owner)
    detail = url("activity-detail", farm, others.pk)
    assert client.get(detail).status_code == 200
    assert client.patch(detail, {"title": "Hijack"}).status_code == 403
    assert client.patch(detail, {"status": "done", "title": "Hijack"}).status_code == 403
    assert client.patch(detail, {}, format="json").status_code == 403
    assert client.delete(detail).status_code == 403
    # Marking someone else's task done is allowed.
    assert client.patch(detail, {"status": "done"}).status_code == 200
    others.refresh_from_db()
    assert others.title == "Weed the beans" and others.status == "done"


def test_manager_edits_and_deletes_any_activity(client_for, owner, manager, farm) -> None:
    activity = make_activity(farm, owner)
    client = client_for(manager)
    assert (
        client.patch(url("activity-detail", farm, activity.pk), {"title": "X"}).status_code == 200
    )
    assert client.delete(url("activity-detail", farm, activity.pk)).status_code == 204
    assert not FarmActivity.objects.exists()


def test_activity_filters_and_ordering(client_for, owner, farm) -> None:
    plot = make_plot(farm)
    today = timezone.localdate()
    early = make_activity(farm, owner, title="Early", date=today - timedelta(days=5))
    mid = make_activity(farm, owner, title="Mid", date=today, plot=plot, status="done")
    late = make_activity(farm, owner, title="Late", date=today + timedelta(days=5))
    client = client_for(owner)
    base = url("activity-list", farm)

    def ids(query):
        return [row["id"] for row in client.get(base + query).json()["results"]]

    assert ids("") == [late.pk, mid.pk, early.pk]
    assert ids("?ordering=date") == [early.pk, mid.pk, late.pk]
    assert ids("?status=planned") == [late.pk, early.pk]
    assert ids(f"?plot={plot.pk}") == [mid.pk]
    assert ids(f"?date_from={today}&date_to={today}") == [mid.pk]
    assert ids("?category=planting") == []


@pytest.mark.parametrize(
    "query",
    [
        "?date_from=yesterday",
        "?date_from=2026-11-21&date_to=2026-11-01",
        "?status=archived",
        "?plot=abc",
        "?ordering=title",
    ],
)
def test_activity_filter_validation(client_for, owner, farm, query) -> None:
    assert client_for(owner).get(url("activity-list", farm) + query).status_code == 400


# --- Transactions -----------------------------------------------------------------------------
def test_record_expense_with_exact_decimal(client_for, owner, farm) -> None:
    plot = make_plot(farm)
    response = client_for(owner).post(
        url("transaction-list", farm),
        {
            "kind": "expense",
            "category": "fertilizer",
            "amount_rwf": "15000.50",
            "date": "2026-11-20",
            "description": " NPK 17-17-17, 2 bags ",
            "plot": plot.pk,
        },
        format="json",
    )
    assert response.status_code == 201
    body = response.json()
    assert body["amount_rwf"] == "15000.50"
    assert body["description"] == "NPK 17-17-17, 2 bags"
    assert body["plot"]["id"] == plot.pk
    assert FinancialTransaction.objects.get().amount_rwf == Decimal("15000.50")


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({"kind": "income", "category": "seeds", "amount_rwf": "1"}, "category"),
        ({"kind": "expense", "category": "crop_sale", "amount_rwf": "1"}, "category"),
        ({"kind": "expense", "category": "seeds", "amount_rwf": "0"}, "amount_rwf"),
        ({"kind": "expense", "category": "seeds", "amount_rwf": "-5"}, "amount_rwf"),
        ({"kind": "expense", "category": "seeds", "amount_rwf": "1.005"}, "amount_rwf"),
        ({"kind": "expense", "category": "seeds", "amount_rwf": "1e20"}, "amount_rwf"),
        ({"kind": "gift", "category": "seeds", "amount_rwf": "1"}, "kind"),
        ({"kind": "expense", "category": "seeds"}, "amount_rwf"),
    ],
)
def test_transaction_validation(client_for, owner, farm, payload, field) -> None:
    response = client_for(owner).post(
        url("transaction-list", farm), {"date": "2026-11-20", **payload}, format="json"
    )
    assert response.status_code == 400
    assert field in response.json()
    assert not FinancialTransaction.objects.exists()


def test_transaction_rejects_plot_from_another_farm(client_for, owner, farm, other_farm) -> None:
    foreign = make_plot(other_farm)
    response = client_for(owner).post(
        url("transaction-list", farm),
        {
            "kind": "income",
            "category": "crop_sale",
            "amount_rwf": "100",
            "date": "2026-11-20",
            "plot": foreign.pk,
        },
        format="json",
    )
    assert response.status_code == 400
    assert "plot" in response.json()


def test_partial_update_keeps_kind_and_category_consistent(client_for, owner, farm) -> None:
    txn = make_txn(farm, owner)  # expense / seeds
    client = client_for(owner)
    detail = url("transaction-detail", farm, txn.pk)

    assert client.patch(detail, {"kind": "income"}).status_code == 400
    ok = client.patch(detail, {"kind": "income", "category": "crop_sale", "amount_rwf": "250"})
    assert ok.status_code == 200
    txn.refresh_from_db()
    assert (txn.kind, txn.category, txn.amount_rwf) == ("income", "crop_sale", Decimal("250"))


def test_deleting_transaction_voids_it(client_for, owner, farm) -> None:
    txn = make_txn(farm, owner)
    client = client_for(owner)

    assert client.delete(url("transaction-detail", farm, txn.pk)).status_code == 204
    txn.refresh_from_db()
    assert txn.voided_at is not None and txn.voided_by == owner
    assert client.get(url("transaction-list", farm)).json()["count"] == 0
    assert client.get(url("transaction-detail", farm, txn.pk)).status_code == 404
    assert (
        client.patch(url("transaction-detail", farm, txn.pk), {"amount_rwf": "1"}).status_code
        == 404
    )


def test_manager_records_finance(client_for, manager, farm) -> None:
    response = client_for(manager).post(
        url("transaction-list", farm),
        {"kind": "income", "category": "crop_sale", "amount_rwf": "1000", "date": "2026-11-20"},
    )
    assert response.status_code == 201


def test_worker_has_no_access_to_finance(client_for, owner, worker, farm) -> None:
    txn = make_txn(farm, owner)
    client = client_for(worker)
    payload = {"kind": "expense", "category": "seeds", "amount_rwf": "1", "date": "2026-11-20"}

    assert client.get(url("transaction-list", farm)).status_code == 403
    assert client.post(url("transaction-list", farm), payload).status_code == 403
    assert client.get(url("transaction-detail", farm, txn.pk)).status_code == 403
    assert (
        client.patch(url("transaction-detail", farm, txn.pk), {"amount_rwf": "2"}).status_code
        == 403
    )
    assert client.delete(url("transaction-detail", farm, txn.pk)).status_code == 403
    assert client.get(url("financial-summary", farm)).status_code == 403
    txn.refresh_from_db()
    assert txn.amount_rwf == Decimal("10000") and txn.voided_at is None
    assert FinancialTransaction.objects.count() == 1


def test_transaction_filters(client_for, owner, farm) -> None:
    today = timezone.localdate()
    seeds = make_txn(farm, owner, date=today - timedelta(days=3))
    sale = make_txn(farm, owner, kind="income", category="crop_sale", date=today)
    client = client_for(owner)
    base = url("transaction-list", farm)

    def ids(query):
        return [row["id"] for row in client.get(base + query).json()["results"]]

    assert ids("") == [sale.pk, seeds.pk]
    assert ids("?kind=income") == [sale.pk]
    assert ids("?category=seeds") == [seeds.pk]
    assert ids(f"?date_to={today - timedelta(days=1)}") == [seeds.pk]
    assert client.get(base + "?kind=gift").status_code == 400


# --- Financial summary ------------------------------------------------------------------------
def test_financial_summary_totals_are_exact_and_exclude_voided(client_for, owner, farm) -> None:
    today = timezone.localdate()
    make_txn(farm, owner, kind="income", category="crop_sale", amount_rwf=Decimal("0.10"))
    make_txn(farm, owner, kind="income", category="crop_sale", amount_rwf=Decimal("0.20"))
    make_txn(farm, owner, category="seeds", amount_rwf=Decimal("0.05"))
    make_txn(farm, owner, category="feed", amount_rwf=Decimal("999"), voided_at=timezone.now())
    make_txn(farm, owner, category="feed", amount_rwf=Decimal("7"), date=today - timedelta(days=30))

    body = client_for(owner).get(url("financial-summary", farm)).json()

    assert body["currency"] == "RWF"
    assert body["date_from"] == str(today - timedelta(days=29))
    assert body["date_to"] == str(today)
    assert body["income"] == "0.30"
    assert body["expense"] == "0.05"
    assert body["net"] == "0.25"
    assert body["transaction_count"] == 3
    assert body["by_category"] == [
        {"kind": "expense", "category": "seeds", "total": "0.05", "count": 1},
        {"kind": "income", "category": "crop_sale", "total": "0.30", "count": 2},
    ]


def test_financial_summary_custom_range_and_validation(client_for, owner, farm) -> None:
    make_txn(farm, owner, amount_rwf=Decimal("5"), date=datetime(2025, 1, 15).date())
    client = client_for(owner)
    base = url("financial-summary", farm)

    body = client.get(base + "?date_from=2025-01-01&date_to=2025-01-31").json()
    assert body["expense"] == "5.00" and body["net"] == "-5.00"
    assert client.get(base + "?date_from=2015-01-01&date_to=2025-01-31").status_code == 400
    assert client.get(base + "?date_to=2025-13-01").status_code == 400


# --- Dashboard --------------------------------------------------------------------------------
def test_dashboard_for_new_farm_is_empty(client_for, owner, farm) -> None:
    body = client_for(owner).get(url("farm-dashboard", farm)).json()
    assert body["today"] == str(timezone.localdate())
    assert body["my_role"] == "owner"
    assert body["plots"] == {"count": 0, "total_area_hectares": "0.0000"}
    assert body["activities"] == {
        "total": 0,
        "due_today": 0,
        "overdue": 0,
        "upcoming": 0,
        "done_last_30_days": 0,
    }
    assert body["agenda"] == [] and body["overdue"] == []
    assert body["finance"]["income"] == "0.00"
    assert body["finance"]["all_time_transaction_count"] == 0


def test_dashboard_figures_derive_from_records(client_for, owner, farm) -> None:
    today = timezone.localdate()
    make_plot(farm, name="A", area="1.25", unit="hectare")
    make_plot(farm, name="B", area="50", unit="are")
    make_plot(farm, name="C", area="2500", unit="square_metre")
    make_plot(farm, name="Old", area="9", archived_at=timezone.now())
    due = make_activity(farm, owner, title="Due", date=today)
    late = make_activity(farm, owner, title="Late", date=today - timedelta(days=2))
    soon = make_activity(farm, owner, title="Soon", date=today + timedelta(days=6))
    make_activity(farm, owner, title="Beyond", date=today + timedelta(days=7))
    make_activity(farm, owner, title="Done", date=today, status="done")
    make_txn(farm, owner, kind="income", category="crop_sale", amount_rwf=Decimal("120000"))
    make_txn(farm, owner, category="labour", amount_rwf=Decimal("45000.50"))
    make_txn(farm, owner, category="labour", amount_rwf=Decimal("1"), voided_at=timezone.now())

    body = client_for(owner).get(url("farm-dashboard", farm)).json()

    assert body["plots"] == {"count": 3, "total_area_hectares": "2.0000"}
    assert body["activities"] == {
        "total": 5,
        "due_today": 1,
        "overdue": 1,
        "upcoming": 1,
        "done_last_30_days": 1,
    }
    assert [a["id"] for a in body["agenda"]] == [due.pk, soon.pk]
    assert [a["id"] for a in body["overdue"]] == [late.pk]
    assert body["agenda_end"] == str(today + timedelta(days=6))
    finance = body["finance"]
    assert (finance["income"], finance["expense"], finance["net"]) == (
        "120000.00",
        "45000.50",
        "74999.50",
    )
    assert finance["all_time_transaction_count"] == 2


def test_dashboard_hides_finance_from_workers(client_for, owner, worker, farm) -> None:
    make_txn(farm, owner)
    body = client_for(worker).get(url("farm-dashboard", farm)).json()
    assert body["finance"] is None
    assert body["my_role"] == "worker"
    assert "10000" not in str(body)


def test_dashboard_today_uses_kigali_date(client_for, owner, farm, monkeypatch) -> None:
    # 22:30 UTC on 31 Dec is already 00:30 on 1 Jan in Kigali (UTC+2).
    instant = datetime(2026, 12, 31, 22, 30, tzinfo=UTC)
    make_activity(farm, owner, title="New year", date=datetime(2027, 1, 1).date())
    monkeypatch.setattr(timezone, "now", lambda: instant)

    body = client_for(owner).get(url("farm-dashboard", farm)).json()

    assert body["today"] == "2027-01-01"
    assert body["activities"]["due_today"] == 1


# --- Farm isolation (applies to every Phase 2 endpoint) ---------------------------------------
def _records(farm, user):
    return {
        "plot": make_plot(farm, name=f"P{farm.pk}"),
        "activity": make_activity(farm, user),
        "transaction": make_txn(farm, user),
    }


ENDPOINTS = [
    ("farm-dashboard", None, ["get"]),
    ("financial-summary", None, ["get"]),
    ("plot-list", None, ["get", "post"]),
    ("activity-list", None, ["get", "post"]),
    ("transaction-list", None, ["get", "post"]),
    ("plot-detail", "plot", ["get", "patch", "delete"]),
    ("activity-detail", "activity", ["get", "patch", "delete"]),
    ("transaction-detail", "transaction", ["get", "patch", "delete"]),
]


def _call(client, method, path):
    if method in ("post", "patch"):
        return getattr(client, method)(path, {"name": "x", "title": "x"}, format="json")
    return getattr(client, method)(path)


@pytest.mark.parametrize(("name", "record", "methods"), ENDPOINTS)
def test_non_members_get_404_everywhere(
    client_for, make_user, owner, farm, name, record, methods
) -> None:
    records = _records(farm, owner)
    outsider = client_for(make_user())
    args = [records[record].pk] if record else []
    for method in methods:
        response = _call(outsider, method, url(name, farm, *args))
        assert response.status_code == 404, (name, method)
    assert Plot.objects.filter(archived_at__isnull=True).count() == 1
    assert FarmActivity.objects.count() == 1
    assert FinancialTransaction.objects.active().count() == 1


@pytest.mark.parametrize(("name", "record", "methods"), [e for e in ENDPOINTS if e[1] is not None])
def test_record_ids_from_another_farm_are_not_found(
    client_for, owner, farm, other_owner, other_farm, name, record, methods
) -> None:
    """An owner of farm A cannot reach farm B's records through farm A's URLs."""
    _records(farm, owner)
    foreign = _records(other_farm, other_owner)
    client = client_for(owner)
    for method in methods:
        response = _call(client, method, url(name, farm, foreign[record].pk))
        assert response.status_code == 404, (name, method)
    foreign["plot"].refresh_from_db()
    foreign["activity"].refresh_from_db()
    foreign["transaction"].refresh_from_db()
    assert foreign["plot"].archived_at is None and foreign["plot"].name == f"P{other_farm.pk}"
    assert foreign["activity"].title == "Weed the beans"
    assert foreign["transaction"].voided_at is None


def test_list_endpoints_only_return_own_farm_records(
    client_for, owner, farm, other_owner, other_farm
) -> None:
    mine = _records(farm, owner)
    _records(other_farm, other_owner)
    client = client_for(owner)
    for name, key in [
        ("plot-list", "plot"),
        ("activity-list", "activity"),
        ("transaction-list", "transaction"),
    ]:
        rows = client.get(url(name, farm)).json()["results"]
        assert [row["id"] for row in rows] == [mine[key].pk], name


def test_archived_farm_records_are_unreachable(client_for, owner, farm) -> None:
    records = _records(farm, owner)
    farm.archived_at = timezone.now()
    farm.save()
    client = client_for(owner)
    assert client.get(url("farm-dashboard", farm)).status_code == 404
    assert client.get(url("plot-detail", farm, records["plot"].pk)).status_code == 404
    assert client.get(url("transaction-list", farm)).status_code == 404


def test_removed_member_loses_access(client_for, owner, worker, farm) -> None:
    client = client_for(worker)
    assert client.get(url("activity-list", farm)).status_code == 200
    farm.memberships.filter(user=worker).delete()
    assert client.get(url("activity-list", farm)).status_code == 404


def test_signed_out_requests_are_rejected(api, owner, farm) -> None:
    for name in ("farm-dashboard", "plot-list", "activity-list", "transaction-list"):
        assert api.get(url(name, farm)).status_code == 403
