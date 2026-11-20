import pytest
from django.core.exceptions import ValidationError

from apps.accounts.phone import normalize_rwanda_phone


@pytest.mark.parametrize(
    "raw",
    [
        "0788123456",
        "788123456",
        "250788123456",
        "+250788123456",
        "+250 788-123-456",
        "00250788123456",
        "(078) 812 3456",
    ],
)
def test_accepts_common_rwandan_formats(raw: str) -> None:
    assert normalize_rwanda_phone(raw) == "+250788123456"


@pytest.mark.parametrize(
    "raw", ["", "12345", "+254712345678", "0288123456", "07881234567", "+25078812345", "phone"]
)
def test_rejects_invalid_numbers(raw: str) -> None:
    with pytest.raises(ValidationError):
        normalize_rwanda_phone(raw)
