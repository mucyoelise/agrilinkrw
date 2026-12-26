"""Replying, reacting and forwarding in product and transport chats (DEC-71)."""

import pytest
from django.core import mail
from django.utils import timezone

from apps.marketplace.models import Inquiry, InquiryReaction
from apps.marketplace.tests.test_marketplace_api import make_profile, publish
from apps.transport.models import TransportChat, TransportProvider
from apps.transport.tests.test_transport_api import (  # noqa: F401 (fixtures)
    driver,
    far_district,
    farmer,
    provider,
    stranger,
    u,
)

pytestmark = pytest.mark.django_db

HEART, THUMB = "❤️", "👍"


@pytest.fixture
def seller(make_user, district):
    user = make_user(email="jean@example.com", first_name="Jean", last_name="Habimana")
    make_profile(user, district)
    return user


@pytest.fixture
def product_chat(client_for, seller, farmer, district):  # noqa: F811
    listing = publish(client_for(seller), district)
    path = u("market-start-inquiry", listing["id"])
    return client_for(farmer).post(path, {"message": "Is it fresh?"}, format="json").json()


@pytest.fixture
def transport_chat(client_for, farmer, provider):  # noqa: F811
    path = u("transport-start-chat", provider["id"])
    return client_for(farmer).post(path, {"message": "Friday?"}, format="json").json()


@pytest.fixture(params=["product", "transport"])
def chat(request, seller, driver):  # noqa: F811
    """Either kind of chat, started by the farmer: (kind, data, the other person)."""
    data = request.getfixturevalue(f"{request.param}_chat")
    return request.param, data, seller if request.param == "product" else driver


ROUTES = {
    "product": ("market-inquiry", "market-inquiry-messages", "market-inquiry-reaction"),
    "transport": ("transport-chat", "transport-chat-messages", "transport-chat-reaction"),
}


def send(client, kind, chat_id, **body):
    return client.post(u(ROUTES[kind][1], chat_id), body, format="json")


def react(client, kind, chat_id, message_id, emoji):
    return client.post(u(ROUTES[kind][2], chat_id, message_id), {"emoji": emoji}, format="json")


def test_reply_quotes_the_message(client_for, farmer, chat) -> None:  # noqa: F811
    kind, data, other = chat
    first = data["messages"][0]
    assert first["reply_to"] is None and first["reactions"] == [] and first["forwarded"] is False
    answer = send(client_for(other), kind, data["id"], message="Yes", reply_to=first["id"])
    assert answer.status_code == 201, answer.json()
    assert answer.json()["messages"][-1]["reply_to"] == {
        "id": first["id"],
        "from_me": False,
        "sender": "Aline U.",
        "body": first["body"],
    }
    # Replying to one's own message works too.
    mine = send(client_for(farmer), kind, data["id"], message="Hello?", reply_to=first["id"])
    assert mine.json()["messages"][-1]["reply_to"]["from_me"] is True


def test_reply_only_within_the_same_chat(
    client_for,
    make_user,
    seller,
    farmer,  # noqa: F811
    product_chat,
    district,
) -> None:
    other = publish(client_for(seller), district, title="Maize")
    path = u("market-start-inquiry", other["id"])
    elsewhere = client_for(farmer).post(path, {"message": "Hi"}, format="json").json()
    wrong = elsewhere["messages"][0]["id"]
    response = send(client_for(farmer), "product", product_chat["id"], message="x", reply_to=wrong)
    assert response.status_code == 400 and "reply_to" in response.json()


def test_reactions(
    client_for,
    farmer,  # noqa: F811
    stranger,  # noqa: F811
    chat,
    django_capture_on_commit_callbacks,
) -> None:
    kind, data, other = chat
    message = data["messages"][0]["id"]
    mail.outbox.clear()
    before = client_for(farmer).get(u(ROUTES[kind][0], data["id"])).json()
    with django_capture_on_commit_callbacks(execute=True):
        reacted = react(client_for(other), kind, data["id"], message, THUMB)
    assert reacted.status_code == 200, reacted.json()
    assert reacted.json()["messages"][0]["reactions"] == [{"emoji": THUMB, "from_me": True}]
    # A reaction is not a message: no email, not unread, and the chat keeps its place.
    assert mail.outbox == []
    after = client_for(farmer).get(u(ROUTES[kind][0], data["id"])).json()
    assert after["last_message_at"] == before["last_message_at"] and after["unread"] is False
    assert after["messages"][0]["reactions"] == [{"emoji": THUMB, "from_me": False}]

    # Another emoji replaces mine; both people can react; null removes only mine.
    react(client_for(other), kind, data["id"], message, HEART)
    both = react(client_for(farmer), kind, data["id"], message, THUMB).json()
    assert {(r["emoji"], r["from_me"]) for r in both["messages"][0]["reactions"]} == {
        (HEART, False),
        (THUMB, True),
    }
    left = react(client_for(farmer), kind, data["id"], message, None).json()
    assert left["messages"][0]["reactions"] == [{"emoji": HEART, "from_me": False}]

    assert react(client_for(farmer), kind, data["id"], message, "x").status_code == 400
    assert react(client_for(farmer), kind, data["id"], 999999, HEART).status_code == 404
    assert react(client_for(stranger), kind, data["id"], message, HEART).status_code == 404


def test_no_reactions_in_ended_chats(
    client_for,
    farmer,  # noqa: F811
    product_chat,
    transport_chat,
) -> None:
    client = client_for(farmer)
    client.post(u("market-inquiry-close", product_chat["id"]))
    message = product_chat["messages"][0]["id"]
    assert react(client, "product", product_chat["id"], message, HEART).status_code == 400
    TransportProvider.objects.update(suspended_at=timezone.now())
    message = transport_chat["messages"][0]["id"]
    assert react(client, "transport", transport_chat["id"], message, HEART).status_code == 403
    assert not InquiryReaction.objects.exists()


def test_forward_between_chats(
    client_for,
    farmer,  # noqa: F811
    driver,  # noqa: F811
    product_chat,
    transport_chat,
) -> None:
    client = client_for(farmer)
    source = {"chat": "product", "message": product_chat["messages"][0]["id"]}
    sent = send(client, "transport", transport_chat["id"], forward=source)
    assert sent.status_code == 201, sent.json()
    copy = sent.json()["messages"][-1]
    assert copy["body"] == "Is it fresh?" and copy["forwarded"] is True
    # The receiver sees who forwarded it, and nothing about the chat it came from.
    seen = client_for(driver).get(u("transport-chat", transport_chat["id"])).json()
    assert seen["messages"][-1]["sender"] == "Aline U." and "Fresh Farm" not in str(seen)

    source = {"chat": "transport", "message": transport_chat["messages"][0]["id"]}
    back = send(client, "product", product_chat["id"], forward=source)
    assert back.status_code == 201 and back.json()["messages"][-1]["body"] == "Friday?"


def test_forward_can_start_a_chat(
    client_for,
    seller,
    farmer,  # noqa: F811
    provider,  # noqa: F811
    product_chat,
    district,
) -> None:
    client = client_for(farmer)
    body = {"forward": {"chat": "product", "message": product_chat["messages"][0]["id"]}}
    started = client.post(u("transport-start-chat", provider["id"]), body, format="json")
    assert started.status_code == 201 and started.json()["messages"][0]["forwarded"] is True
    listing = publish(client_for(seller), district, title="Maize")
    asked = client.post(u("market-start-inquiry", listing["id"]), body, format="json")
    assert asked.status_code == 201 and asked.json()["messages"][0]["forwarded"] is True


def test_cannot_forward_what_i_cannot_read(
    client_for,
    stranger,  # noqa: F811
    provider,  # noqa: F811
    product_chat,
    transport_chat,
) -> None:
    client = client_for(stranger)
    path = u("transport-start-chat", provider["id"])
    for kind, message in [
        ("product", product_chat["messages"][0]["id"]),
        ("transport", transport_chat["messages"][0]["id"]),
        ("product", 999999),
    ]:
        body = {"forward": {"chat": kind, "message": message}}
        response = client.post(path, body, format="json")
        assert response.status_code == 400
        assert response.json() == {"forward": ["This message was not found."]}
    source = {"chat": "product", "message": product_chat["messages"][0]["id"]}
    assert client.post(path, {}, format="json").status_code == 400
    both = client.post(path, {"message": "x", "forward": source}, format="json")
    assert both.status_code == 400
    assert TransportChat.objects.count() == 1 and Inquiry.objects.count() == 1


def test_messages_do_not_add_queries(
    client_for,
    farmer,  # noqa: F811
    chat,
) -> None:
    from django.db import connection
    from django.test.utils import CaptureQueriesContext

    kind, data, other = chat
    first = data["messages"][0]["id"]

    def count() -> int:
        client = client_for(farmer)
        with CaptureQueriesContext(connection) as ctx:
            client.get(u(ROUTES[kind][0], data["id"]))
        return len(ctx)

    send(client_for(other), kind, data["id"], message="a", reply_to=first)
    react(client_for(other), kind, data["id"], first, HEART)
    few = count()
    for _ in range(5):
        latest = send(client_for(other), kind, data["id"], message="b", reply_to=first).json()
        react(client_for(other), kind, data["id"], latest["messages"][-1]["id"], HEART)
    assert count() == few
