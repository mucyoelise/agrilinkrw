from django.db import migrations

# Frozen copy of apps/locations/seed.py at the time of this migration.
PROVINCES_AND_DISTRICTS: dict[str, list[str]] = {
    "Kigali City": ["Gasabo", "Kicukiro", "Nyarugenge"],
    "Eastern Province": [
        "Bugesera",
        "Gatsibo",
        "Kayonza",
        "Kirehe",
        "Ngoma",
        "Nyagatare",
        "Rwamagana",
    ],
    "Northern Province": ["Burera", "Gakenke", "Gicumbi", "Musanze", "Rulindo"],
    "Southern Province": [
        "Gisagara",
        "Huye",
        "Kamonyi",
        "Muhanga",
        "Nyamagabe",
        "Nyanza",
        "Nyaruguru",
        "Ruhango",
    ],
    "Western Province": [
        "Karongi",
        "Ngororero",
        "Nyabihu",
        "Nyamasheke",
        "Rubavu",
        "Rusizi",
        "Rutsiro",
    ],
}


def seed(apps, schema_editor):
    Area = apps.get_model("locations", "AdministrativeArea")
    for province_name, districts in PROVINCES_AND_DISTRICTS.items():
        province, _ = Area.objects.get_or_create(level="province", name=province_name, parent=None)
        for district_name in districts:
            Area.objects.get_or_create(level="district", name=district_name, parent=province)


def unseed(apps, schema_editor):
    Area = apps.get_model("locations", "AdministrativeArea")
    Area.objects.filter(level="district", children__isnull=True).delete()
    Area.objects.filter(level="province", children__isnull=True).delete()


class Migration(migrations.Migration):
    dependencies = [("locations", "0001_initial")]

    operations = [migrations.RunPython(seed, unseed)]
