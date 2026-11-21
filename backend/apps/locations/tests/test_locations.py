from io import StringIO

import pytest
from django.core.management import CommandError, call_command
from django.urls import reverse

from apps.locations.models import AdministrativeArea

URL = reverse("v1:location-list")


@pytest.mark.django_db
def test_seeded_provinces_and_districts() -> None:
    assert AdministrativeArea.objects.filter(level="province").count() == 5
    assert AdministrativeArea.objects.filter(level="district").count() == 30
    kigali = AdministrativeArea.objects.get(level="province", name="Kigali City")
    assert sorted(kigali.children.values_list("name", flat=True)) == [
        "Gasabo",
        "Kicukiro",
        "Nyarugenge",
    ]


@pytest.mark.django_db
def test_location_api_is_public_reference_data(api) -> None:
    """Public since Phase 4 (DEC-38): the marketplace filters by province/district."""
    response = api.get(URL, {"level": "province"})
    assert response.status_code == 200 and len(response.json()) == 5
    assert api.get(URL).status_code == 400  # still requires a filter


@pytest.mark.django_db
def test_list_provinces_and_children(make_user, client_for) -> None:
    client = client_for(make_user())

    provinces = client.get(URL, {"level": "province"}).json()
    assert len(provinces) == 5
    assert all(p["has_children"] for p in provinces)

    north = next(p for p in provinces if p["name"] == "Northern Province")
    districts = client.get(URL, {"parent": north["id"]}).json()
    assert [d["name"] for d in districts] == ["Burera", "Gakenke", "Gicumbi", "Musanze", "Rulindo"]
    assert all(d["level"] == "district" and d["has_children"] is False for d in districts)


@pytest.mark.django_db
@pytest.mark.parametrize("params", [{}, {"level": "village"}, {"parent": "abc"}])
def test_list_requires_a_bounded_filter(make_user, client_for, params) -> None:
    assert client_for(make_user()).get(URL, params).status_code == 400


def write_csv(tmp_path, rows: list[str]):
    path = tmp_path / "locations.csv"
    path.write_text("province,district,sector,cell,village,village_code\n" + "\n".join(rows))
    return path


@pytest.mark.django_db
def test_import_command_creates_hierarchy_idempotently(tmp_path) -> None:
    path = write_csv(
        tmp_path,
        [
            "Northern Province,Musanze,Test Sector,Test Cell,Village A,T-001",
            "northern province,MUSANZE,Test Sector,Test Cell,Village B,T-002",
        ],
    )
    out = StringIO()
    call_command("import_rwanda_locations", str(path), stdout=out)
    assert "1 sectors, 1 cells, 2 villages" in out.getvalue()

    call_command("import_rwanda_locations", str(path), stdout=StringIO())
    assert AdministrativeArea.objects.filter(level="village").count() == 2
    village = AdministrativeArea.objects.get(official_code="T-001")
    assert village.parent.parent.parent.name == "Musanze"


@pytest.mark.django_db
def test_import_dry_run_saves_nothing(tmp_path) -> None:
    path = write_csv(tmp_path, ["Northern Province,Musanze,S,C,V,"])
    call_command("import_rwanda_locations", str(path), "--dry-run", stdout=StringIO())
    assert not AdministrativeArea.objects.filter(level="sector").exists()


@pytest.mark.django_db
def test_import_rejects_unknown_district_and_rolls_back(tmp_path) -> None:
    path = write_csv(
        tmp_path,
        ["Northern Province,Musanze,S,C,V,", "Northern Province,Atlantis,S,C,V,"],
    )
    with pytest.raises(CommandError, match="unknown district 'Atlantis'"):
        call_command("import_rwanda_locations", str(path), stdout=StringIO())
    assert not AdministrativeArea.objects.filter(level="sector").exists()
