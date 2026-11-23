from django.urls import path

from apps.commerce import views

urlpatterns = [
    path(
        "inquiries/<int:inquiry_id>/offers/",
        views.MakeOfferView.as_view(),
        name="market-make-offer",
    ),
    path(
        "offers/<int:offer_id>/accept/", views.AcceptOfferView.as_view(), name="market-offer-accept"
    ),
    path(
        "offers/<int:offer_id>/decline/",
        views.DeclineOfferView.as_view(),
        name="market-offer-decline",
    ),
    path(
        "offers/<int:offer_id>/withdraw/",
        views.WithdrawOfferView.as_view(),
        name="market-offer-withdraw",
    ),
    path("orders/", views.OrderListView.as_view(), name="market-orders"),
    path("orders/<int:order_id>/", views.OrderDetailView.as_view(), name="market-order"),
    path(
        "orders/<int:order_id>/fulfil/", views.OrderFulfilView.as_view(), name="market-order-fulfil"
    ),
    path(
        "orders/<int:order_id>/complete/",
        views.OrderCompleteView.as_view(),
        name="market-order-complete",
    ),
    path(
        "orders/<int:order_id>/cancel/", views.OrderCancelView.as_view(), name="market-order-cancel"
    ),
    path("orders/<int:order_id>/paid/", views.OrderPaidView.as_view(), name="market-order-paid"),
    path(
        "orders/<int:order_id>/finance/",
        views.OrderFinanceView.as_view(),
        name="market-order-finance",
    ),
    path(
        "me/listings/<int:listing_id>/stock/",
        views.ListingStockView.as_view(),
        name="market-my-stock",
    ),
]
