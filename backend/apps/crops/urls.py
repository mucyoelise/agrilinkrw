from django.urls import path

from apps.crops import views

# Included under /api/v1/farms/<farm_id>/
urlpatterns = [
    path("crop-types/", views.CropTypeListView.as_view(), name="crop-type-list"),
    path(
        "crop-types/<int:crop_type_id>/",
        views.CropTypeDetailView.as_view(),
        name="crop-type-detail",
    ),
    path("planting-cycles/", views.PlantingCycleListView.as_view(), name="cycle-list"),
    path(
        "planting-cycles/<int:cycle_id>/",
        views.PlantingCycleDetailView.as_view(),
        name="cycle-detail",
    ),
    path(
        "planting-cycles/<int:cycle_id>/inputs/",
        views.CropInputListView.as_view(),
        name="crop-input-list",
    ),
    path(
        "planting-cycles/<int:cycle_id>/inputs/<int:input_id>/",
        views.CropInputDetailView.as_view(),
        name="crop-input-detail",
    ),
    path(
        "planting-cycles/<int:cycle_id>/harvests/",
        views.HarvestListView.as_view(),
        name="harvest-list",
    ),
    path(
        "planting-cycles/<int:cycle_id>/harvests/<int:harvest_id>/",
        views.HarvestDetailView.as_view(),
        name="harvest-detail",
    ),
    path("crop-summary/", views.CropSummaryView.as_view(), name="crop-summary"),
]
