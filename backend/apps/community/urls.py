from django.urls import path

from apps.community import views

urlpatterns = [
    path("me/", views.CommunityMeView.as_view(), name="community-me"),
    path("articles/", views.ArticleListView.as_view(), name="community-articles"),
    path("articles/<int:article_id>/", views.ArticleDetailView.as_view(), name="community-article"),
    path("me/articles/", views.MyArticlesView.as_view(), name="community-my-articles"),
    path(
        "me/articles/<int:article_id>/",
        views.MyArticleDetailView.as_view(),
        name="community-my-article",
    ),
    path("questions/", views.QuestionListView.as_view(), name="community-questions"),
    path(
        "questions/<int:question_id>/",
        views.QuestionDetailView.as_view(),
        name="community-question",
    ),
    path(
        "questions/<int:question_id>/answers/",
        views.AnswerCreateView.as_view(),
        name="community-answer-create",
    ),
    path("answers/<int:answer_id>/", views.AnswerDetailView.as_view(), name="community-answer"),
    path("<str:kind>s/<int:item_id>/report/", views.ReportView.as_view(), name="community-report"),
    path("moderation/queue/", views.ModerationQueueView.as_view(), name="community-mod-queue"),
    path("moderation/log/", views.ModerationLogView.as_view(), name="community-mod-log"),
    path(
        "moderation/<str:kind>/<int:item_id>/",
        views.ModerationActionView.as_view(),
        name="community-moderate",
    ),
]
