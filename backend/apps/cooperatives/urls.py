from django.urls import path

from apps.cooperatives import views

_MANAGE = "<int:cooperative_id>/manage/"

urlpatterns = [
    path("", views.CooperativeListView.as_view(), name="coop-list"),
    path("mine/", views.MyCooperativesView.as_view(), name="coop-mine"),
    path("<int:cooperative_id>/", views.CooperativeDetailView.as_view(), name="coop-detail"),
    path("<int:cooperative_id>/join/", views.JoinView.as_view(), name="coop-join"),
    path("<int:cooperative_id>/leave/", views.LeaveView.as_view(), name="coop-leave"),
    path(
        "<int:cooperative_id>/announcements/",
        views.AnnouncementListView.as_view(),
        name="coop-announcements",
    ),
    path(_MANAGE, views.ManageOverviewView.as_view(), name="coop-manage"),
    path(f"{_MANAGE}members/", views.ManageMembersView.as_view(), name="coop-manage-members"),
    path(
        f"{_MANAGE}members/<int:membership_id>/",
        views.ManageMemberView.as_view(),
        name="coop-manage-member",
    ),
    path(
        f"{_MANAGE}members/<int:membership_id>/decision/",
        views.ManageRequestView.as_view(),
        name="coop-manage-request",
    ),
    path(f"{_MANAGE}centres/", views.ManageCentresView.as_view(), name="coop-manage-centres"),
    path(
        f"{_MANAGE}centres/<int:centre_id>/",
        views.ManageCentreView.as_view(),
        name="coop-manage-centre",
    ),
    path(
        f"{_MANAGE}announcements/",
        views.ManageAnnouncementsView.as_view(),
        name="coop-manage-announcements",
    ),
    path(
        f"{_MANAGE}announcements/<int:announcement_id>/",
        views.ManageAnnouncementView.as_view(),
        name="coop-manage-announcement",
    ),
]
