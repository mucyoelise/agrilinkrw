"""Chats between customers and transport companies (DEC-68)."""

from datetime import timedelta
from importlib import import_module

import pytest
from django.apps import apps
from django.core import mail
from django.utils import timezone

from apps.transport.models import TransportChat, TransportMessage, TransportProvider
from apps.transport.tests.test_transport_api import (  # noqa: F401 (fixtures)
    _mail,
    driver,
    far_district,
    farmer,
    provider,
    request_payload,
    stranger,
    u,
)

pytestmark = pytest.mark.django_db


def start(client, provider, text="Can you carry 20 bags on Friday?"):  # noqa: F811
    return client.post(u("transport-start-chat", provider["id"]), {"message": text}, format="json")


def test_customer_and_company_write_to_each_other(
    api,
    client_for,
    driver,  # noqa: F811
    farmer,  # noqa: F811
    stranger,  # noqa: F811
    provider,  # noqa: F811
    django_capture_on_commit_callbacks,
) -> None:
    customer, company = client_for(farmer), client_for(driver)
    with django_capture_on_commit_callbacks(execute=True):
        started = start(customer, provider)
    assert started.status_code == 201, started.json()
    chat = started.json()
    assert chat["role"] == "requester" and chat["counterpart"] == "Musanze Movers"
    # Short email to the company, without the text, opening the chat in the company portal.
    [message] = mail.outbox
    assert message.to == ["driver@example.com"] and "20 bags" not in message.body
    assert f"/messages/transport/{chat['id']}?role=provider" in message.body

    waiting = company.get(u("transport-notifications")).json()["messages"]
    assert waiting == {"requester": 0, "provider": 1}
    [row] = company.get(u("transport-chats") + "?role=provider").json()["results"]
    assert row["counterpart"] == "Aline U." and row["unread"] is True
    assert row["preview"]["text"].startswith("Can you carry")
    thread = company.get(u("transport-chat", chat["id"])).json()
    assert "aline@example.com" not in str(thread) and thread["messages"][0]["sender"] == "Aline U."
    assert company.get(u("transport-notifications")).json()["messages"]["provider"] == 0

    reply = company.post(
        u("transport-chat-messages", chat["id"]), {"message": "Yes, 25,000 RWF."}, format="json"
    )
    assert reply.status_code == 201 and len(reply.json()["messages"]) == 2
    assert customer.get(u("transport-notifications")).json()["messages"]["requester"] == 1
    mine = customer.get(u("transport-chats") + f"?provider={provider['id']}").json()["results"]
    assert [c["id"] for c in mine] == [chat["id"]] and mine[0]["unread"] is True

    # Writing from the company page again continues the same chat.
    assert start(customer, provider, "Great").json()["id"] == chat["id"]
    assert TransportChat.objects.count() == 1

    outsider = client_for(stranger)
    assert outsider.get(u("transport-chats")).json()["count"] == 0
    assert outsider.get(u("transport-chat", chat["id"])).status_code == 404
    path = u("transport-chat-messages", chat["id"])
    assert outsider.post(path, {"message": "x"}, format="json").status_code == 404
    assert api.get(u("transport-chat", chat["id"])).status_code == 403


def test_who_can_start_a_chat(
    api,
    client_for,
    make_user,
    driver,  # noqa: F811
    farmer,  # noqa: F811
    provider,  # noqa: F811
) -> None:
    assert start(api, provider).status_code == 403
    unconfirmed = make_user(verified=False)
    assert start(client_for(unconfirmed), provider).status_code == 403
    assert start(client_for(driver), provider).status_code == 400  # own company
    assert start(client_for(farmer), provider, "  ").status_code == 400
    assert start(client_for(farmer), {"id": 999999}).status_code == 404
    # A company that pauses new requests can still be asked a question.
    TransportProvider.objects.update(accepting_requests=False)
    chat = start(client_for(farmer), provider).json()

    TransportProvider.objects.update(suspended_at=timezone.now())
    assert start(client_for(farmer), provider).status_code == 404
    for user in (farmer, driver):
        client = client_for(user)
        path = u("transport-chat-messages", chat["id"])
        assert client.post(path, {"message": "x"}, format="json").status_code == 403
        assert client.get(u("transport-chat", chat["id"])).json()["provider"]["suspended"] is True


def test_requests_and_quotes_appear_in_the_chat(
    client_for,
    driver,  # noqa: F811
    farmer,  # noqa: F811
    provider,  # noqa: F811
    district,
    other_district,
) -> None:
    customer, company = client_for(farmer), client_for(driver)
    req = customer.post(
        u("transport-create-request", provider["id"]),
        request_payload(district, other_district),
        format="json",
    ).json()
    [row] = company.get(u("transport-chats")).json()["results"]
    assert row["id"] == req["chat"] and row["unread"] is True
    assert row["preview"] == {"kind": "request", "from_me": False, "text": ""}
    company.get(u("transport-chat", row["id"]))
    company.post(u("transport-quote", req["id"]), {"price_rwf": "25000"}, format="json")

    assert customer.get(u("transport-notifications")).json()["messages"]["requester"] == 1
    chat = customer.get(u("transport-chat", row["id"])).json()
    [card] = chat["requests"]
    assert card["id"] == req["id"] and card["quote_rwf"] == "25000.00"
    assert card["actions"] == ["accept", "cancel"] and chat["messages"] == []
    company_view = company.get(u("transport-chat", row["id"])).json()["requests"][0]
    assert company_view["actions"] == ["quote", "decline"] and company_view["order"] is None


def test_one_email_per_unread_stretch(
    client_for,
    driver,  # noqa: F811
    farmer,  # noqa: F811
    provider,  # noqa: F811
    django_capture_on_commit_callbacks,
) -> None:
    customer, company = client_for(farmer), client_for(driver)
    chat = start(customer, provider).json()
    path = u("transport-chat-messages", chat["id"])

    def emails(client) -> int:
        before = len(mail.outbox)
        with django_capture_on_commit_callbacks(execute=True):
            assert client.post(path, {"message": "x"}, format="json").status_code == 201
        return len(mail.outbox) - before

    assert emails(customer) == 0  # not opened since the first email
    company.get(u("transport-chat", chat["id"]))
    assert emails(customer) == 0  # reading along
    past = timezone.now() - timedelta(hours=1)
    TransportMessage.objects.update(created_at=past)
    TransportChat.objects.update(provider_read_at=past)
    assert emails(customer) == 1
    assert emails(customer) == 0


def test_migration_gives_earlier_requests_a_read_chat(
    client_for,
    driver,  # noqa: F811
    farmer,  # noqa: F811
    provider,  # noqa: F811
    district,
    other_district,
) -> None:
    for _ in range(2):
        client_for(farmer).post(
            u("transport-create-request", provider["id"]),
            request_payload(district, other_district),
            format="json",
        )
    TransportChat.objects.all().delete()
    import_module("apps.transport.migrations.0003_open_transport_chats").open_chats(apps, None)
    chat = TransportChat.objects.get()
    assert (chat.customer, chat.provider_id) == (farmer, provider["id"])
    assert client_for(driver).get(u("transport-notifications")).json()["messages"]["provider"] == 0
