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
]
