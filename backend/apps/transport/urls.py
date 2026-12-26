from django.urls import path

from apps.transport import views

urlpatterns = [
    path("providers/", views.ProviderDirectoryView.as_view(), name="transport-providers"),
    path(
        "providers/<int:provider_id>/",
        views.ProviderPublicView.as_view(),
        name="transport-provider",
    ),
    path(
        "providers/<int:provider_id>/requests/",
        views.CreateRequestView.as_view(),
        name="transport-create-request",
    ),
    path(
        "providers/<int:provider_id>/messages/",
        views.StartChatView.as_view(),
        name="transport-start-chat",
    ),
    path("chats/", views.ChatListView.as_view(), name="transport-chats"),
    path("chats/<int:chat_id>/", views.ChatDetailView.as_view(), name="transport-chat"),
    path(
        "chats/<int:chat_id>/messages/",
        views.ChatMessageView.as_view(),
        name="transport-chat-messages",
    ),
    path(
        "chats/<int:chat_id>/messages/<int:message_id>/reaction/",
        views.ChatReactionView.as_view(),
        name="transport-chat-reaction",
    ),
    path("me/provider/", views.MyProviderView.as_view(), name="transport-my-provider"),
    path("me/dashboard/", views.MyDashboardView.as_view(), name="transport-my-dashboard"),
    path("requests/", views.RequestListView.as_view(), name="transport-requests"),
    path("requests/<int:request_id>/", views.RequestDetailView.as_view(), name="transport-request"),
    path("requests/<int:request_id>/quote/", views.QuoteView.as_view(), name="transport-quote"),
    path(
        "requests/<int:request_id>/decline/",
        views.DeclineView.as_view(),
        name="transport-decline",
    ),
    path("requests/<int:request_id>/accept/", views.AcceptView.as_view(), name="transport-accept"),
    path("requests/<int:request_id>/pickup/", views.PickupView.as_view(), name="transport-pickup"),
    path(
        "requests/<int:request_id>/deliver/",
        views.DeliverView.as_view(),
        name="transport-deliver",
    ),
    path("requests/<int:request_id>/cancel/", views.CancelView.as_view(), name="transport-cancel"),
    path(
        "requests/<int:request_id>/finance/",
        views.FinanceView.as_view(),
        name="transport-finance",
    ),
    path(
        "notifications/",
        views.TransportNotificationsView.as_view(),
        name="transport-notifications",
    ),
]
