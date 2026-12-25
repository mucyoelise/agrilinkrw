"""Automatic sign-out after inactivity (DEC-69).

The session remembers when its user was last active. The web app also asks for new messages and
counters by itself, so a request alone does not prove that someone is there: the app sends
``X-Idle-Seconds``, the time since the last key press, tap or mouse movement. Requests without
the header (the Django admin) count as activity.
"""

import time

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout
from django.contrib.auth.signals import user_logged_in
from django.dispatch import receiver

LAST_ACTIVE = "last_active"
# Don't write the session to the database for every request.
WRITE_INTERVAL_SECONDS = 30


@receiver(user_logged_in, dispatch_uid="accounts.start_idle_clock")
def start_idle_clock(sender, request, user, **kwargs) -> None:
    if hasattr(request, "session"):
        request.session[LAST_ACTIVE] = int(time.time())


def _reported_idle_seconds(request) -> int | None:
    """Seconds since the user last did something; None if the header is unusable."""
    value = request.headers.get("X-Idle-Seconds")
    if value is None:
        return 0
    # Digits only, so the header can't move the last activity into the future.
    return int(value) if value.isascii() and value.isdigit() and len(value) <= 10 else None


class IdleSessionMiddleware:
    """Ends sessions whose user has been inactive for ``SESSION_IDLE_TIMEOUT`` seconds."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Without a session cookie there is nothing to end (and no reason to vary by cookie).
        if settings.SESSION_COOKIE_NAME in request.COOKIES and SESSION_KEY in request.session:
            self._check(request)
        return self.get_response(request)

    def _check(self, request) -> None:
        now = int(time.time())
        # Sessions from before this feature have no time and end too: their age is unknown.
        last_active = request.session.get(LAST_ACTIVE, 0)
        # Checked before looking at the header: reopening the app can't revive an old session.
        if now - last_active >= settings.SESSION_IDLE_TIMEOUT:
            logout(request)
            return
        idle = _reported_idle_seconds(request)
        if idle is not None and now - idle - last_active >= WRITE_INTERVAL_SECONDS:
            request.session[LAST_ACTIVE] = now - idle
