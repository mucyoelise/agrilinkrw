"""Rwandan mobile phone number normalisation (no external dependency).

Numbers are stored in E.164 form: ``+2507XXXXXXXX``. Accepted inputs include
``0788 123 456``, ``788123456``, ``250788123456`` and ``+250 788-123-456``.
Only the ``+2507`` mobile range is accepted; operator prefixes are not hard-coded because
they change over time.
"""

import re

from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

_E164_RWANDA_MOBILE = re.compile(r"^\+2507\d{8}$")
_SEPARATORS = re.compile(r"[\s\-().]")


def normalize_rwanda_phone(value: str) -> str:
    raw = _SEPARATORS.sub("", value or "")
    if raw.startswith("00"):
        raw = "+" + raw[2:]
    if raw.startswith("+"):
        candidate = raw
    elif raw.startswith("250"):
        candidate = "+" + raw
    elif raw.startswith("07"):
        candidate = "+250" + raw[1:]
    elif raw.startswith("7"):
        candidate = "+250" + raw
    else:
        candidate = raw
    if not _E164_RWANDA_MOBILE.match(candidate):
        raise ValidationError(
            _("Enter a valid Rwandan mobile number, for example 078 123 4567."),
            code="invalid_phone",
        )
    return candidate
