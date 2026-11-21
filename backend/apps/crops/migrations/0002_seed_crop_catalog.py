"""Seed the platform crop catalog (DEC-26). Data is frozen here, not imported from the app."""

from django.db import migrations

CROPS = [
    ('Maize', 'cereal'),
    ('Rice', 'cereal'),
    ('Sorghum', 'cereal'),
    ('Wheat', 'cereal'),
    ('Beans', 'legume'),
    ('Climbing beans', 'legume'),
    ('Soybean', 'legume'),
    ('Groundnut', 'legume'),
    ('Peas', 'legume'),
    ('Irish potato', 'root_tuber'),
    ('Sweet potato', 'root_tuber'),
    ('Cassava', 'root_tuber'),
    ('Yam', 'root_tuber'),
    ('Banana (cooking)', 'fruit'),
    ('Banana (dessert)', 'fruit'),
    ('Avocado', 'fruit'),
    ('Pineapple', 'fruit'),
    ('Passion fruit', 'fruit'),
    ('Tree tomato', 'fruit'),
    ('Mango', 'fruit'),
    ('Tomato', 'vegetable'),
    ('Cabbage', 'vegetable'),
    ('Onion', 'vegetable'),
    ('Carrot', 'vegetable'),
    ('Amaranth (dodo)', 'vegetable'),
    ('Eggplant', 'vegetable'),
    ('Sweet pepper', 'vegetable'),
    ('Chili pepper', 'vegetable'),
    ('French beans', 'vegetable'),
    ('Coffee', 'cash_crop'),
    ('Tea', 'cash_crop'),
    ('Pyrethrum', 'cash_crop'),
    ('Napier grass', 'fodder'),
]


def seed(apps, schema_editor):
    CropType = apps.get_model("crops", "CropType")
    for name, category in CROPS:
        CropType.objects.get_or_create(name=name, farm=None, defaults={"category": category})


def unseed(apps, schema_editor):
    CropType = apps.get_model("crops", "CropType")
    CropType.objects.filter(farm=None, name__in=[name for name, _ in CROPS], cycles=None).delete()


class Migration(migrations.Migration):
    dependencies = [("crops", "0001_initial")]

    operations = [migrations.RunPython(seed, unseed)]
