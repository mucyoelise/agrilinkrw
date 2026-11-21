from django.urls import path

from apps.livestock import views

# Included under /api/v1/farms/<farm_id>/
urlpatterns = [
    path("species/", views.SpeciesListView.as_view(), name="species-list"),
    path("species/<int:species_id>/", views.SpeciesDetailView.as_view(), name="species-detail"),
    path("animals/", views.AnimalListView.as_view(), name="animal-list"),
    path("animals/<int:animal_id>/", views.AnimalDetailView.as_view(), name="animal-detail"),
    path(
        "animals/<int:animal_id>/movements/",
        views.AnimalMovementListView.as_view(),
        name="animal-movement-list",
    ),
    path(
        "animals/<int:animal_id>/movements/<int:movement_id>/",
        views.AnimalMovementDetailView.as_view(),
        name="animal-movement-detail",
    ),
    path("batches/", views.BatchListView.as_view(), name="batch-list"),
    path("batches/<int:batch_id>/", views.BatchDetailView.as_view(), name="batch-detail"),
    path(
        "batches/<int:batch_id>/movements/",
        views.BatchMovementListView.as_view(),
        name="batch-movement-list",
    ),
    path(
        "batches/<int:batch_id>/movements/<int:movement_id>/",
        views.BatchMovementDetailView.as_view(),
        name="batch-movement-detail",
    ),
    path("livestock-summary/", views.LivestockSummaryView.as_view(), name="livestock-summary"),
]
