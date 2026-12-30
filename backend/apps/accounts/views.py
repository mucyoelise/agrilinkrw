from django.conf import settings
from django.contrib.auth import (
    authenticate,
    login,
    logout,
    password_validation,
    update_session_auth_hash,
)
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.translation import gettext_lazy as _
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle, UserRateThrottle
from rest_framework.views import APIView

from apps.accounts import emails, roles
from apps.accounts.models import ApprovalStatus, User
from apps.accounts.serializers import (
    CurrentUserSerializer,
    DetailSerializer,
    EmailVerifySerializer,
    LoginSerializer,
    PasswordChangeSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    RoleRequestSerializer,
)
from apps.accounts.tokens import decode_uid, password_reset_tokens, read_email_verification_token
from apps.core.emails import SendResult

AUTH_THROTTLES = [AnonRateThrottle, UserRateThrottle, ScopedRateThrottle]


def registration_allowed(email: str) -> bool:
    """Restricted staging (DEC-59): only listed addresses or @domains may register.

    With ``DJANGO_REGISTRATION_RESTRICTED=true`` an empty allowlist closes registration (fail
    safe). Otherwise an empty ``DJANGO_REGISTRATION_ALLOWLIST`` leaves it open (development).
    """
    allowlist = settings.REGISTRATION_ALLOWLIST
    if not allowlist:
        return not settings.REGISTRATION_RESTRICTED
    email = email.lower()
    domain = "@" + email.rpartition("@")[2]
    return email in allowlist or domain in allowlist


def _detail(message: str, code: int = status.HTTP_200_OK) -> Response:
    return Response({"detail": message}, status=code)


class CsrfView(APIView):
    """Sets the ``csrftoken`` cookie so the SPA can send ``X-CSRFToken`` on unsafe requests."""

    permission_classes = [AllowAny]

    @extend_schema(summary="Issue CSRF cookie", responses=DetailSerializer)
    @method_decorator(ensure_csrf_cookie)
    def get(self, request: Request) -> Response:
        return _detail("CSRF cookie set.")


# Anonymous POSTs are CSRF-exempt in DRF by default; protect login/registration explicitly
# to prevent login-CSRF (attacker signing a victim into the attacker's account).
@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(
        summary="Register with email (waits for approval)",
        request=RegisterSerializer,
        responses={201: DetailSerializer},
    )
    def post(self, request: Request) -> Response:
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not registration_allowed(serializer.validated_data["email"]):
            return _detail(
                _("Registration is limited to invited testers during staging."),
                status.HTTP_403_FORBIDDEN,
            )
        user = serializer.save()
        emails.send_verification_email(user)
        return _detail(
            _("Your registration was received. An administrator will review it."),
            status.HTTP_201_CREATED,
        )


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(summary="Sign in", request=LoginSerializer, responses=CurrentUserSerializer)
    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(
            request,
            username=serializer.validated_data["email"].strip().lower(),
            password=serializer.validated_data["password"],
        )
        if user is None:
            return self._refusal(serializer.validated_data)
        login(request, user)
        return Response(CurrentUserSerializer(user).data)

    def _refusal(self, data: dict) -> Response:
        """Explain a pending or rejected registration, but only to someone with its password."""
        user = (
            User.objects.filter(email__iexact=data["email"].strip())
            .exclude(approval_status=ApprovalStatus.APPROVED)
            .first()
        )
        if user is None or not user.check_password(data["password"]):
            return _detail(_("Invalid email or password."), status.HTTP_400_BAD_REQUEST)
        message = (
            _(
                "Your account is waiting for approval by an administrator. "
                "We will email you when it is approved."
            )
            if user.approval_status == ApprovalStatus.PENDING
            else _("Your registration was not approved.")
        )
        return _detail(message, status.HTTP_403_FORBIDDEN)


class LogoutView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(summary="Sign out", request=None, responses={204: None})
    def post(self, request: Request) -> Response:
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(summary="Current user profile", responses=CurrentUserSerializer)
    def get(self, request: Request) -> Response:
        return Response(CurrentUserSerializer(request.user).data)

    @extend_schema(
        summary="Update current user profile",
        request=CurrentUserSerializer,
        responses=CurrentUserSerializer,
    )
    def patch(self, request: Request) -> Response:
        serializer = CurrentUserSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(CurrentUserSerializer(user).data)


class RoleRequestView(APIView):
    permission_classes = [IsAuthenticated]

    def get_throttles(self):
        # Only asking is limited; reading my own requests isn't.
        if self.request.method == "POST":
            self.throttle_scope = "role_requests"
            return [*super().get_throttles(), ScopedRateThrottle()]
        return super().get_throttles()

    @extend_schema(
        summary="My role requests, newest first", responses=RoleRequestSerializer(many=True)
    )
    def get(self, request: Request) -> Response:
        return Response(RoleRequestSerializer(request.user.role_requests.all(), many=True).data)

    @extend_schema(
        summary="Ask for one more role (a system admin decides)",
        request=RoleRequestSerializer,
        responses={201: RoleRequestSerializer},
    )
    def post(self, request: Request) -> Response:
        serializer = RoleRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        created = roles.request_role(request.user, data["role"], data.get("reason", ""))
        return Response(RoleRequestSerializer(created).data, status=status.HTTP_201_CREATED)


class PasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(
        summary="Change password", request=PasswordChangeSerializer, responses=DetailSerializer
    )
    def post(self, request: Request) -> Response:
        serializer = PasswordChangeSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        # Keep this session; other sessions are invalidated by the new password hash.
        update_session_auth_hash(request, request.user)
        return _detail(_("Password changed."))


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(
        summary="Request a password reset email",
        request=PasswordResetRequestSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request) -> Response:
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user is not None and user.has_usable_password():
            emails.send_password_reset_email(user)
        # Same response whether or not the account exists (no account enumeration).
        return _detail(_("If an account exists for this email, a reset link has been sent."))


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(
        summary="Set a new password from a reset link",
        request=PasswordResetConfirmSerializer,
        responses=DetailSerializer,
    )
    def post(self, request: Request) -> Response:
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        uid = decode_uid(data["uid"])
        user = (
            User.objects.filter(pk=uid, is_active=True).first() if uid and uid.isdigit() else None
        )
        if user is None or not password_reset_tokens.check_token(user, data["token"]):
            return _detail(
                _("This reset link is invalid or has expired."), status.HTTP_400_BAD_REQUEST
            )
        try:
            password_validation.validate_password(data["new_password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": exc.messages}) from exc
        user.set_password(data["new_password"])
        fields = ["password"]
        if user.email_verified_at is None:
            # Opening the emailed link proves control of the address.
            user.email_verified_at = timezone.now()
            fields.append("email_verified_at")
        user.save(update_fields=fields)
        return _detail(_("Your password has been reset. You can now sign in."))


class EmailVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(
        summary="Confirm email address", request=EmailVerifySerializer, responses=DetailSerializer
    )
    def post(self, request: Request) -> Response:
        serializer = EmailVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = read_email_verification_token(serializer.validated_data["token"])
        # People can confirm their email while the registration waits for approval.
        may_confirm = Q(is_active=True) | Q(approval_status=ApprovalStatus.PENDING)
        user = User.objects.filter(may_confirm, pk=data["uid"]).first() if data else None
        if user is None or user.email.lower() != str(data["email"]).lower():
            return _detail(
                _("This verification link is invalid or has expired."), status.HTTP_400_BAD_REQUEST
            )
        if user.email_verified_at is None:
            user.email_verified_at = timezone.now()
            user.save(update_fields=["email_verified_at"])
        return _detail(_("Your email address is confirmed."))


class EmailVerifyResendView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = AUTH_THROTTLES
    throttle_scope = "auth"

    @extend_schema(summary="Resend verification email", request=None, responses=DetailSerializer)
    def post(self, request: Request) -> Response:
        if request.user.is_email_verified:
            return _detail(_("Your email address is already confirmed."))
        result = emails.send_verification_email(request.user)
        if result == SendResult.LIMITED:
            return _detail(
                _("A verification email was sent recently. Please wait a minute and try again."),
                status.HTTP_429_TOO_MANY_REQUESTS,
            )
        if result == SendResult.FAILED:
            # The user's own account, so no enumeration risk; details stay in the server log.
            return _detail(
                _("We could not send the email right now. Please try again later."),
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return _detail(_("Verification email sent."))
