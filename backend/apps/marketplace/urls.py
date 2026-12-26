from django.urls import path

from apps.marketplace import views

urlpatterns = [
    # Public
    path("listings/", views.ListingSearchView.as_view(), name="market-listings"),
    path(
        "listings/<int:listing_id>/",
        views.ListingPublicDetailView.as_view(),
        name="market-listing",
    ),
    path("sellers/<int:seller_id>/", views.SellerPublicView.as_view(), name="market-seller"),
    # Selling
    path("me/profile/", views.MyProfileView.as_view(), name="market-my-profile"),
    path("me/listings/", views.MyListingsView.as_view(), name="market-my-listings"),
    path(
        "me/listings/<int:listing_id>/",
        views.MyListingDetailView.as_view(),
        name="market-my-listing",
    ),
    path(
        "me/listings/<int:listing_id>/photos/",
        views.MyListingPhotosView.as_view(),
        name="market-my-photos",
    ),
    path(
        "me/listings/<int:listing_id>/photos/<int:photo_id>/",
        views.MyListingPhotoDetailView.as_view(),
        name="market-my-photo",
    ),
    path("me/listing-sources/", views.ListingSourcesView.as_view(), name="market-sources"),
    # Inquiries
    path(
        "listings/<int:listing_id>/inquiries/",
        views.StartInquiryView.as_view(),
        name="market-start-inquiry",
    ),
    path("inquiries/", views.InquiryListView.as_view(), name="market-inquiries"),
    path("inquiries/<int:inquiry_id>/", views.InquiryDetailView.as_view(), name="market-inquiry"),
    path(
        "inquiries/<int:inquiry_id>/messages/",
        views.InquiryMessageView.as_view(),
        name="market-inquiry-messages",
    ),
    path(
        "inquiries/<int:inquiry_id>/messages/<int:message_id>/reaction/",
        views.InquiryReactionView.as_view(),
        name="market-inquiry-reaction",
    ),
    path(
        "inquiries/<int:inquiry_id>/close/",
        views.InquiryCloseView.as_view(),
        name="market-inquiry-close",
    ),
    path("notifications/", views.NotificationsView.as_view(), name="market-notifications"),
]
