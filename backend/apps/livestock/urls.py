from django.urls import path

from apps.livestock import care_views, views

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
    # Phase 3c: animal care
    path("health-records/", care_views.HealthListView.as_view(), name="health-list"),
    path(
        "health-records/<int:record_id>/",
        care_views.HealthDetailView.as_view(),
        name="health-detail",
    ),
    path(
        "health-records/<int:record_id>/resolve-reminder/",
        care_views.ResolveHealthReminderView.as_view(),
        name="health-resolve",
    ),
    path("feeding-records/", care_views.FeedingListView.as_view(), name="feeding-list"),
    path(
        "feeding-records/<int:record_id>/",
        care_views.FeedingDetailView.as_view(),
        name="feeding-detail",
    ),
    path("production-records/", care_views.ProductionListView.as_view(), name="production-list"),
    path(
        "production-records/<int:record_id>/",
        care_views.ProductionDetailView.as_view(),
        name="production-detail",
    ),
    path("breeding-records/", care_views.BreedingListView.as_view(), name="breeding-list"),
    path(
        "breeding-records/<int:record_id>/",
        care_views.BreedingDetailView.as_view(),
        name="breeding-detail",
    ),
    path(
        "breeding-records/<int:record_id>/resolve-reminder/",
        care_views.ResolveBirthReminderView.as_view(),
        name="breeding-resolve",
    ),
    path("care-reminders/", care_views.CareRemindersView.as_view(), name="care-reminders"),
    path("care-summary/", care_views.CareSummaryView.as_view(), name="care-summary"),
]
