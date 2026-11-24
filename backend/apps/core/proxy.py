"""Visitor address behind Netlify's signed proxy (DEC-59).

The frontend on Netlify forwards ``/api/*`` to the API on Render, so every request reaches
Django from Netlify's servers. Without help, all visitors would share one anonymous rate limit
(including the 10/min login limit). Netlify can sign proxied requests: an ``x-nf-sign`` header
holding an HS256 JWS made with a secret shared with this app (``NETLIFY_PROXY_SECRET``).

Only for requests with a valid, unexpired signature does this middleware trust the visitor
address Netlify reports (``x-nf-client-connection-ip``), and it puts that address where DRF's
throttles look for it (the last ``X-Forwarded-For`` entry, ``NUM_PROXIES=1``). Unsigned
requests (for example sent straight to the Render address) are left alone, so clients cannot
forge an identity. ``/api/v1/health/client/`` (staff only) shows the result after deployment.
"""

import base64
import binascii
import hashlib
import hmac
import ipaddress
import json
import time

from django.conf import settings

ORIGINAL_XFF = "agrilink.original_x_forwarded_for"


def _b64decode(part: str) -> bytes:
    return base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))


def verify_netlify_signature(token: str, secret: str, now: float | None = None) -> bool:
    try:
        header_b64, payload_b64, signature_b64 = token.split(".")
        header = json.loads(_b64decode(header_b64))
        payload = json.loads(_b64decode(payload_b64))
        signature = _b64decode(signature_b64)
    except (ValueError, binascii.Error, UnicodeDecodeError):
        return False
    if not isinstance(header, dict) or not isinstance(payload, dict):
        return False
    if header.get("alg") != "HS256":
        return False
    expected = hmac.new(
        secret.encode(), f"{header_b64}.{payload_b64}".encode(), hashlib.sha256
    ).digest()
    if not hmac.compare_digest(expected, signature):
        return False
    exp = payload.get("exp")
    if payload.get("iss") != "netlify" or not isinstance(exp, int | float):
        return False
    return exp > (time.time() if now is None else now)


def _valid_ip(value: str) -> str | None:
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        return None


class SignedProxyClientIPMiddleware:
    def __init__(self, get_response) -> None:
        self.get_response = get_response

    def __call__(self, request):
        request.via_signed_proxy = False
        request.META[ORIGINAL_XFF] = request.META.get("HTTP_X_FORWARDED_FOR", "")
        secret = settings.NETLIFY_PROXY_SECRET
        token = request.META.get("HTTP_X_NF_SIGN", "")
        if secret and token and verify_netlify_signature(token, secret):
            request.via_signed_proxy = True
            client = _valid_ip(request.META.get("HTTP_X_NF_CLIENT_CONNECTION_IP", ""))
            if client:
                request.META["HTTP_X_FORWARDED_FOR"] = client
        return self.get_response(request)
