from django.urls import path

from apps.monitoring import views

urlpatterns = [
    path("overview/", views.MonitoringOverviewView.as_view(), name="monitoring-overview"),
    path("report/", views.MonitoringReportView.as_view(), name="monitoring-report"),
    path("accounts/", views.AccountListView.as_view(), name="monitoring-accounts"),
    path(
        "accounts/<int:user_id>/decision/",
        views.RegistrationDecisionView.as_view(),
        name="monitoring-decision",
    ),
    path("farms/", views.FarmListView.as_view(), name="monitoring-farms"),
    path("cooperatives/", views.CooperativeListView.as_view(), name="monitoring-cooperatives"),
    path(
        "cooperatives/<int:cooperative_id>/decision/",
        views.CooperativeDecisionView.as_view(),
        name="monitoring-cooperative-decision",
    ),
    path(
        "cooperatives/<int:cooperative_id>/suspension/",
        views.CooperativeSuspensionView.as_view(),
        name="monitoring-cooperative-suspension",
    ),
    path("role-requests/", views.RoleRequestListView.as_view(), name="monitoring-role-requests"),
    path(
        "role-requests/<int:request_id>/decision/",
        views.RoleRequestDecisionView.as_view(),
        name="monitoring-role-request-decision",
    ),
    path("reviews/", views.ReviewListView.as_view(), name="monitoring-reviews"),
    path(
        "reviews/<str:kind>/<int:profile_id>/decision/",
        views.ReviewDecisionView.as_view(),
        name="monitoring-review-decision",
    ),
]
