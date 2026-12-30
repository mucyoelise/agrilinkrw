"""Server messages and emails in Kinyarwanda (locale/rw)."""

import ast
import gettext
import re
from pathlib import Path

import pytest
from django.conf import settings
from django.core import mail
from django.utils.translation import override
from django.utils.translation.template import templatize

from apps.accounts.emails import send_password_reset_email, send_role_decision_email
from apps.accounts.models import ApprovalStatus, RoleRequest
from apps.marketplace.services import notify

LOCALE = Path(settings.BASE_DIR) / "locale" / "rw" / "LC_MESSAGES"
APPS = Path(settings.BASE_DIR) / "apps"


def _compiled() -> dict:
    with (LOCALE / "django.mo").open("rb") as file:
        return gettext.GNUTranslations(file)._catalog


def _used_texts() -> set[str]:
    texts = set()
    for path in APPS.rglob("*.py"):
        if {"tests", "migrations"} & set(path.parts):
            continue
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and getattr(node.func, "id", "") in ("_", "ngettext"):
                texts.add(ast.literal_eval(node.args[0]))
    call = re.compile(r"""\b(?:_|gettext)\(('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*\)""")
    for path in APPS.glob("*/templates/**/*.*"):
        source = templatize(path.read_text(), origin=str(path))
        texts.update(ast.literal_eval(match) for match in call.findall(source))
    return texts


def _source_entries() -> dict:
    """The .po file as the keys and values gettext compiles it to."""
    entries = {}
    for block in (LOCALE / "django.po").read_text().split("\n\n")[1:]:
        fields = {}
        for line in block.splitlines():
            if not line or line.startswith("#"):
                continue
            if not line.startswith('"'):
                name, line = line.split(" ", 1)
                fields[name] = ""
            fields[name] += ast.literal_eval(line)
        if "msgid_plural" in fields:
            entries[(fields["msgid"], 0)] = fields["msgstr[0]"]
            entries[(fields["msgid"], 1)] = fields["msgstr[1]"]
        else:
            entries[fields["msgid"]] = fields["msgstr"]
    return entries


def test_every_text_has_a_translation():
    compiled = _compiled()
    missing = [t for t in _used_texts() if t not in compiled and (t, 0) not in compiled]
    assert missing == []


def test_compiled_file_matches_its_source():
    """If this fails after editing django.po, run ``manage.py compilemessages -l rw``."""
    compiled = {key: text for key, text in _compiled().items() if key != ""}
    assert compiled == _source_entries()


def test_translations_only_use_known_placeholders():
    pattern = re.compile(r"\{\w*\}|%\(\w+\)[sd]|%d")
    for key, text in _source_entries().items():
        english = key[0] if isinstance(key, tuple) else key
        assert set(pattern.findall(text)) <= set(pattern.findall(english)), english


@pytest.mark.django_db
def test_messages_follow_the_language_of_the_request(client):
    body = {"email": "nobody@example.com", "password": "wrong-password"}
    english = client.post("/api/v1/auth/login/", body, headers={"Accept-Language": "en"})
    kinyarwanda = client.post("/api/v1/auth/login/", body, headers={"Accept-Language": "rw"})
    assert "Invalid email or password." in english.content.decode()
    assert "Imeyili cyangwa ijambobanga si byo." in kinyarwanda.content.decode()
    # A message of the framework itself.
    empty = client.post("/api/v1/auth/login/", {}, headers={"Accept-Language": "rw"})
    assert empty.json()["email"] == ["Aha hagomba kuzuzwa."]


@pytest.mark.django_db
def test_emails_follow_the_language_of_the_recipient(django_user_model):
    reader = django_user_model.objects.create_user(
        email="reader@example.com", password="x", first_name="Aline", preferred_language="rw"
    )
    # Whoever causes the email uses English.
    with override("en"):
        send_password_reset_email(reader)
        send_role_decision_email(
            RoleRequest(user=reader, role="transporter", status=ApprovalStatus.APPROVED)
        )
        notify(reader, "x", "y")
    reset, role, _notification = mail.outbox
    assert reset.subject == "Hindura ijambobanga ryawe rya AgriLink Rwanda"
    assert "Muraho Aline," in reset.body
    assert "amasaha 2" in reset.body
    html = reset.alternatives[0][0]
    assert '<html lang="rw">' in html
    assert "Hitamo ijambobanga rishya" in html
    assert "Ikigo cy'ubwikorezi" in role.body
    for message in mail.outbox:
        for english in ("Hello", "Please", "If the", "You "):
            assert english not in message.body + message.alternatives[0][0]


@pytest.mark.django_db
def test_emails_stay_english_for_english_readers(django_user_model):
    reader = django_user_model.objects.create_user(email="reader@example.com", password="x")
    with override("rw"):
        send_password_reset_email(reader)
    assert mail.outbox[0].subject == "Reset your AgriLink Rwanda password"
    assert "Hello," in mail.outbox[0].body
    assert "2 hours" in mail.outbox[0].body
