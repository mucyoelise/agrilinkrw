from django.urls import path

from apps.farms import record_views, views

urlpatterns = [
    path("", views.FarmListCreateView.as_view(), name="farm-list"),
    path("<int:farm_id>/", views.FarmDetailView.as_view(), name="farm-detail"),
    path("<int:farm_id>/members/", views.FarmMemberListView.as_view(), name="farm-member-list"),
    path(
        "<int:farm_id>/members/<int:member_id>/",
        views.FarmMemberDetailView.as_view(),
        name="farm-member-detail",
    ),
    path("<int:farm_id>/dashboard/", record_views.DashboardView.as_view(), name="farm-dashboard"),
    path("<int:farm_id>/plots/", record_views.PlotListView.as_view(), name="plot-list"),
    path(
        "<int:farm_id>/plots/<int:plot_id>/",
        record_views.PlotDetailView.as_view(),
        name="plot-detail",
    ),
    path(
        "<int:farm_id>/activities/", record_views.ActivityListView.as_view(), name="activity-list"
    ),
    path(
        "<int:farm_id>/activities/<int:activity_id>/",
        record_views.ActivityDetailView.as_view(),
        name="activity-detail",
    ),
    path(
        "<int:farm_id>/transactions/",
        record_views.TransactionListView.as_view(),
        name="transaction-list",
    ),
    path(
        "<int:farm_id>/transactions/<int:transaction_id>/",
        record_views.TransactionDetailView.as_view(),
        name="transaction-detail",
    ),
    path(
        "<int:farm_id>/financial-summary/",
        record_views.FinancialSummaryView.as_view(),
        name="financial-summary",
    ),
]
