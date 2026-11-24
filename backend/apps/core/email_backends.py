"""Email backends that deliver over HTTPS (port 443) instead of SMTP.

Some hosts (for example Render's free tier) block outbound SMTP ports 25, 465 and 587. These
backends call a transactional email provider's HTTPS API with the standard library only, so
no provider SDK is installed. Select one with ``DJANGO_EMAIL_PROVIDER`` (see settings).

Not part of the MVP until a provider is chosen and approved (DEC-54, docs/production-readiness.md).
"""

import json
import urllib.error
import urllib.request

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.mail.backends.base import BaseEmailBackend
from django.core.mail.message import EmailMessage


class EmailDeliveryError(Exception):
    """A provider rejected or could not receive a message. The text never holds credentials."""


class ResendEmailBackend(BaseEmailBackend):
    """Send through the Resend HTTP API (https://resend.com/docs/api-reference/emails).

    Settings: ``RESEND_API_KEY`` (required) and ``EMAIL_TIMEOUT``. The sender address in
    ``DEFAULT_FROM_EMAIL`` must belong to a domain verified in the Resend account.
    Each successful message gets a ``provider_message_id`` attribute with Resend's id.
    """

    api_url = "https://api.resend.com/emails"

    def __init__(self, api_key: str | None = None, timeout: float | None = None, **kwargs):
        super().__init__(**kwargs)
        self.api_key = api_key if api_key is not None else settings.RESEND_API_KEY
        self.timeout = timeout or settings.EMAIL_TIMEOUT or 15

    def send_messages(self, email_messages) -> int:
        if not email_messages:
            return 0
        if not self.api_key:
            if self.fail_silently:
                return 0
            raise ImproperlyConfigured("RESEND_API_KEY is not set.")
        sent = 0
        for message in email_messages:
            try:
                message.provider_message_id = self._post(self._payload(message))
            except Exception:
                if not self.fail_silently:
                    raise
            else:
                sent += 1
        return sent

    @staticmethod
    def _payload(message: EmailMessage) -> dict:
        if message.attachments:
            raise EmailDeliveryError("Attachments are not supported by ResendEmailBackend.")
        payload: dict = {
            "from": message.from_email or settings.DEFAULT_FROM_EMAIL,
            "to": list(message.to),
            "subject": message.subject,
        }
        if message.content_subtype == "html":
            payload["html"] = message.body
        else:
            payload["text"] = message.body
        for content, mimetype in getattr(message, "alternatives", []):
            if mimetype == "text/html":
                payload["html"] = content
        if message.cc:
            payload["cc"] = list(message.cc)
        if message.bcc:
            payload["bcc"] = list(message.bcc)
        if message.reply_to:
            payload["reply_to"] = list(message.reply_to)
        if message.extra_headers:
            payload["headers"] = {k: str(v) for k, v in message.extra_headers.items()}
        return payload

    def _post(self, payload: dict) -> str:
        request = urllib.request.Request(  # noqa: S310 - fixed https:// URL
            self.api_url,
            data=json.dumps(payload).encode(),
            method="POST",
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "agrilink-rwanda-backend",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:  # noqa: S310
                body = json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as exc:
            raise EmailDeliveryError(
                f"Resend API returned HTTP {exc.code}: {_provider_reason(exc)}"
            ) from None
        except (urllib.error.URLError, TimeoutError) as exc:
            reason = getattr(exc, "reason", exc)
            raise EmailDeliveryError(f"Could not reach the Resend API ({reason})") from None
        return str(body.get("id", ""))


def _provider_reason(exc: urllib.error.HTTPError) -> str:
    """The provider's short error text (e.g. 'domain not verified'), truncated."""
    try:
        data = json.loads(exc.read() or b"{}")
        reason = data.get("message") or data.get("name") or exc.reason
    except (ValueError, OSError, AttributeError):
        reason = exc.reason
    return str(reason)[:200]
