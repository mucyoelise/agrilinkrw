"""Phase 6b: articles, questions and answers, reports and moderation."""

import pytest
from django.core import mail
from django.urls import reverse

from apps.community.models import Article, ExpertProfile, ModerationAction, Report

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _mail(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


def u(name, *args):
    return reverse(f"v1:{name}", args=args)


@pytest.fixture
def expert(make_user):
    user = make_user(first_name="Grace", last_name="Mukamana", email="grace@example.com")
    ExpertProfile.objects.create(user=user, field="agronomist")
    return user


@pytest.fixture
def farmer(make_user):
    return make_user(first_name="Aline", last_name="Uwase", email="aline@example.com")


@pytest.fixture
def neighbour(make_user):
    return make_user(first_name="Eric", last_name="Habimana")


@pytest.fixture
def moderator(make_user):
    return make_user(first_name="Mod", last_name="Erator", is_staff=True)


def article_payload(**extra):
    return {
        "title": "Managing late blight in Irish potatoes",
        "summary": "Spot it early and act.",
        "body": "Check leaves twice a week.\n\nRemove infected plants.",
        "topics": ["pests", "crops", "crops"],
        "language": "en",
        "status": "published",
        **extra,
    }


@pytest.fixture
def article(client_for, expert) -> dict:
    response = client_for(expert).post(u("community-my-articles"), article_payload(), format="json")
    assert response.status_code == 201, response.json()
    return response.json()


@pytest.fixture
def question(client_for, farmer) -> dict:
    response = client_for(farmer).post(
        u("community-questions"),
        {
            "title": "Yellow leaves on beans?",
            "body": "After rain, leaves turn yellow.",
            "topics": ["crops"],
        },
        format="json",
    )
    assert response.status_code == 201, response.json()
    return response.json()


# --- Articles ---------------------------------------------------------------------------------
def test_only_experts_write_articles(client_for, farmer, expert, article) -> None:
    assert (
        client_for(farmer)
        .post(u("community-my-articles"), article_payload(), format="json")
        .status_code
        == 403
    )
    assert article["topics"] == ["crops", "pests"]  # de-duplicated, sorted
    assert article["author"] == {"name": "Grace M.", "expert_field": "agronomist"}
    # Revoked experts can't write any more.
    ExpertProfile.objects.filter(user=expert).update(revoked_at="2026-11-23T00:00:00Z")
    assert (
        client_for(expert)
        .post(u("community-my-articles"), article_payload(), format="json")
        .status_code
        == 403
    )


def test_article_validation(client_for, expert) -> None:
    client = client_for(expert)
    for bad in (
        {"topics": []},
        {"topics": ["crops", "soil", "pests", "markets"]},  # max 3
        {"topics": ["astrology"]},
        {"title": "   "},
        {"language": "fr"},
    ):
        response = client.post(u("community-my-articles"), article_payload(**bad), format="json")
        assert response.status_code == 400, bad


def test_public_articles_and_drafts(api, client_for, expert, article) -> None:
    draft = (
        client_for(expert)
        .post(
            u("community-my-articles"),
            article_payload(status="draft", title="Draft"),
            format="json",
        )
        .json()
    )
    listing = api.get(u("community-articles")).json()
    assert [a["id"] for a in listing["results"]] == [article["id"]]
    body = api.get(u("community-article", article["id"])).json()
    assert "grace@example.com" not in str(body) and "Mukamana" not in str(body)
    assert api.get(u("community-article", draft["id"])).status_code == 404
    # Filters
    assert api.get(u("community-articles") + "?topic=pests").json()["count"] == 1
    assert api.get(u("community-articles") + "?topic=soil").json()["count"] == 0
    assert api.get(u("community-articles") + "?q=blight potatoes").json()["count"] == 1
    assert api.get(u("community-articles") + "?q=blight cattle").json()["count"] == 0
    assert api.get(u("community-articles") + "?language=rw").json()["count"] == 0
    # Only the author sees their own drafts.
    mine = client_for(expert).get(u("community-my-articles")).json()
    assert {a["status"] for a in mine["results"]} == {"draft", "published"}


def test_other_users_cannot_edit_article(client_for, expert, make_user, article) -> None:
    other = make_user()
    ExpertProfile.objects.create(user=other, field="veterinarian")
    response = client_for(other).patch(
        u("community-my-article", article["id"]), {"title": "Mine now"}, format="json"
    )
    assert response.status_code == 404


# --- Questions and answers --------------------------------------------------------------------
def test_questions_and_answers(
    api,
    client_for,
    make_user,
    farmer,
    neighbour,
    expert,
    question,
    django_capture_on_commit_callbacks,
) -> None:
    assert (
        client_for(make_user(verified=False))
        .post(
            u("community-questions"),
            {"title": "x", "body": "y", "topics": ["crops"]},
            format="json",
        )
        .status_code
        == 403
    )
    assert api.post(u("community-questions"), {}, format="json").status_code in (401, 403)

    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        response = client_for(expert).post(
            u("community-answer-create", question["id"]),
            {"body": "Likely nitrogen shortage; check drainage too."},
            format="json",
        )
    assert response.status_code == 201
    body = response.json()
    assert body["answer_count"] == 1
    assert body["answers"][0]["author"] == {"name": "Grace M.", "expert_field": "agronomist"}
    # The asker is emailed, without the answer text.
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["aline@example.com"]
    assert "nitrogen" not in mail.outbox[0].body

    client_for(neighbour).post(
        u("community-answer-create", question["id"]), {"body": "Same here."}, format="json"
    )
    public = api.get(u("community-question", question["id"])).json()
    assert [a["author"]["name"] for a in public["answers"]] == ["Grace M.", "Eric H."]
    assert public["author"] == {"name": "Aline U.", "expert_field": None}
    assert api.get(u("community-questions") + "?unanswered=1").json()["count"] == 0

    # Editing: own only.
    own = client_for(farmer).patch(
        u("community-question", question["id"]), {"title": "Yellow bean leaves"}, format="json"
    )
    assert own.status_code == 200 and own.json()["title"] == "Yellow bean leaves"
    assert (
        client_for(neighbour)
        .patch(u("community-question", question["id"]), {"title": "Hacked"}, format="json")
        .status_code
        == 403
    )
    answer_id = public["answers"][1]["id"]
    assert (
        client_for(farmer)
        .patch(u("community-answer", answer_id), {"body": "Edited"}, format="json")
        .status_code
        == 403
    )


# --- Reports and moderation -------------------------------------------------------------------
def test_report_and_hide_flow(api, client_for, farmer, neighbour, moderator, question) -> None:
    path = u("community-report", "question", question["id"])
    assert client_for(farmer).post(path, {"reason": "spam"}).status_code == 400  # own post
    first = client_for(neighbour).post(path, {"reason": "spam", "note": "Advert"})
    assert first.status_code == 201
    again = client_for(neighbour).post(path, {"reason": "spam"})
    assert again.status_code == 200 and again.json()["id"] == first.json()["id"]
    assert Report.objects.count() == 1
    assert client_for(neighbour).post(path, {"reason": "nonsense"}).status_code == 400

    # Only staff see and act on the queue.
    assert client_for(neighbour).get(u("community-mod-queue")).status_code == 403
    hide_path = u("community-moderate", "question", question["id"])
    assert (
        client_for(neighbour).post(hide_path, {"action": "hide", "reason": "x"}).status_code == 403
    )
    queue = client_for(moderator).get(u("community-mod-queue")).json()["results"]
    assert queue[0]["kind"] == "question" and queue[0]["open_reports"] == 1
    assert queue[0]["reports"][0]["note"] == "Advert"
    assert client_for(moderator).get(u("community-me")).json()["open_reports"] == 1

    assert client_for(moderator).post(hide_path, {"action": "hide"}).status_code == 400  # reason
    hidden = client_for(moderator).post(hide_path, {"action": "hide", "reason": "Advertising"})
    assert hidden.status_code == 200 and hidden.json()["item"]["hidden"] is True
    # Gone from public pages, answers refused, reports closed, queue empty.
    assert api.get(u("community-question", question["id"])).status_code == 404
    assert api.get(u("community-questions")).json()["count"] == 0
    assert (
        client_for(neighbour)
        .post(u("community-answer-create", question["id"]), {"body": "Hi"}, format="json")
        .status_code
        == 404
    )
    assert Report.objects.get().status == "actioned"
    assert client_for(moderator).get(u("community-mod-queue")).json()["results"] == []
    # Repeating the hide adds nothing; restore brings it back; everything is logged.
    client_for(moderator).post(hide_path, {"action": "hide", "reason": "Advertising"})
    client_for(moderator).post(hide_path, {"action": "restore", "reason": "Appeal accepted"})
    assert api.get(u("community-question", question["id"])).status_code == 200
    log = client_for(moderator).get(u("community-mod-log")).json()["results"]
    assert [e["action"] for e in log] == ["restore", "hide"]
    assert ModerationAction.objects.count() == 2


def test_dismiss_reports(client_for, neighbour, moderator, question) -> None:
    client_for(neighbour).post(
        u("community-report", "question", question["id"]), {"reason": "wrong"}
    )
    path = u("community-moderate", "question", question["id"])
    assert client_for(moderator).post(path, {"action": "dismiss"}).status_code == 200
    assert Report.objects.get().status == "dismissed"
    # Nothing left to dismiss: no second log entry.
    client_for(moderator).post(path, {"action": "dismiss"})
    assert ModerationAction.objects.filter(action="dismiss").count() == 1


def test_hidden_article_cannot_be_edited(client_for, expert, moderator, article) -> None:
    client_for(moderator).post(
        u("community-moderate", "article", article["id"]),
        {"action": "hide", "reason": "Unsafe dosage"},
    )
    mine = client_for(expert).get(u("community-my-article", article["id"])).json()
    assert mine["hidden"] is True and mine["hidden_reason"] == "Unsafe dosage"
    response = client_for(expert).patch(
        u("community-my-article", article["id"]), {"title": "Fixed"}, format="json"
    )
    assert response.status_code == 403


def test_kinyarwanda_review(api, client_for, expert, moderator, article) -> None:
    path = u("community-moderate", "article", article["id"])
    response = client_for(moderator).post(path, {"action": "language_reviewed"})
    assert response.status_code == 400  # English article
    rw = (
        client_for(expert)
        .post(
            u("community-my-articles"),
            article_payload(language="rw", title="Kurwanya indwara y'ibirayi"),
            format="json",
        )
        .json()
    )
    assert rw["language_reviewed"] is False
    rw_path = u("community-moderate", "article", rw["id"])
    assert client_for(moderator).post(rw_path, {"action": "language_reviewed"}).status_code == 200
    assert api.get(u("community-article", rw["id"])).json()["language_reviewed"] is True
    # Editing the text clears the review.
    client_for(expert).patch(
        u("community-my-article", rw["id"]), {"body": "Ibishya"}, format="json"
    )
    assert Article.objects.get(pk=rw["id"]).language_reviewed_at is None


def test_community_me(client_for, farmer, expert, moderator) -> None:
    assert client_for(farmer).get(u("community-me")).json() == {
        "is_moderator": False,
        "expert_field": None,
        "open_reports": None,
    }
    assert client_for(expert).get(u("community-me")).json()["expert_field"] == "agronomist"
    assert client_for(moderator).get(u("community-me")).json()["is_moderator"] is True


def test_unknown_kind_is_404(client_for, neighbour, moderator) -> None:
    assert (
        client_for(neighbour).post(u("community-report", "farm", 1), {"reason": "spam"}).status_code
        == 404
    )
    assert (
        client_for(moderator)
        .post(u("community-moderate", "farm", 1), {"action": "hide", "reason": "x"})
        .status_code
        == 404
    )
