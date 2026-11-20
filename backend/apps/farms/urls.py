from django.urls import path

from apps.farms import views

urlpatterns = [
    path("", views.FarmListCreateView.as_view(), name="farm-list"),
    path("<int:farm_id>/", views.FarmDetailView.as_view(), name="farm-detail"),
    path("<int:farm_id>/members/", views.FarmMemberListView.as_view(), name="farm-member-list"),
    path(
        "<int:farm_id>/members/<int:member_id>/",
        views.FarmMemberDetailView.as_view(),
        name="farm-member-detail",
    ),
]
