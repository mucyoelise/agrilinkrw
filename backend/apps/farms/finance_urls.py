from django.urls import path

from apps.farms import record_views

# Included under /api/v1/finance/
urlpatterns = [
    path("transactions/", record_views.MyTransactionListView.as_view(), name="my-transaction-list"),
    path("summary/", record_views.MyFinancialSummaryView.as_view(), name="my-financial-summary"),
]
