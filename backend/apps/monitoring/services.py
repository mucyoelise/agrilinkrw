"""Data for the system administrator portal (DEC-60, DEC-61).

``overview`` and ``report`` return totals only. ``accounts`` and ``farms`` list who is
registered and which farms exist, never finance, notes, activities or messages.
"""

import logging
from datetime import datetime, time, timedelta
from time import perf_counter

from django.conf import settings
from django.db import connection, transaction
from django.db.models import Count, IntegerField, OuterRef, Prefetch, Q, Subquery, Sum
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone

from apps.accounts.models import ApprovalStatus, PlatformRole, RoleRequest, User, UserRole
from apps.commerce.models import Order, OrderStatus
from apps.community.models import Article, ArticleStatus, Question, Report, ReportStatus
from apps.cooperatives.models import (
    Announcement,
    CollectionCentre,
    Cooperative,
    CooperativeMembership,
    CooperativeStatus,
    MemberRole,
    MembershipStatus,
)
from apps.crops.models import CycleStatus, PlantingCycle
from apps.farms.models import Farm, FarmMembership, FarmRole, FarmType, Plot
from apps.livestock.models import Animal, AnimalBatch, AnimalStatus, LivestockMovement
from apps.marketplace.models import (
    Inquiry,
    InquiryStatus,
    Listing,
    ListingStatus,
    SellerProfile,
)
from apps.monitoring.reviews import WAITING
from apps.transport.models import OPEN_STATUSES, TransportProvider, TransportRequest

SIGNUP_DAYS = 14
audit = logging.getLogger("agrilink.audit")


def _by(queryset, field: str, choices) -> dict[str, int]:
    """Count per choice, including choices with no rows."""
    counts = dict(queryset.order_by().values_list(field).annotate(n=Count("pk")))
    return {value: counts.get(value, 0) for value in choices.values}


def _system() -> dict:
    started = perf_counter()
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        cursor.fetchone()
        latency = perf_counter() - started
        cursor.execute("SELECT pg_database_size(current_database())")
        size = cursor.fetchone()[0]
    return {
        "version": settings.SPECTACULAR_SETTINGS["VERSION"],
        "database_latency_ms": round(latency * 1000, 1),
        "database_size_bytes": size,
        "debug": settings.DEBUG,
        "email_provider": settings.EMAIL_PROVIDER,
        "media_storage": settings.MEDIA_STORAGE,
        "registration_restricted": settings.REGISTRATION_RESTRICTED,
    }


def _signups(today) -> list[dict]:
    first = today - timedelta(days=SIGNUP_DAYS - 1)
    start = timezone.make_aware(datetime.combine(first, time.min))
    counts = dict(
        User.objects.filter(date_joined__gte=start)
        .annotate(day=TruncDate("date_joined"))
        .order_by()
        .values_list("day")
        .annotate(n=Count("pk"))
    )
    days = (first + timedelta(days=i) for i in range(SIGNUP_DAYS))
    return [{"date": day, "count": counts.get(day, 0)} for day in days]


def overview() -> dict:
    now = timezone.now()
    week_ago, month_ago = now - timedelta(days=7), now - timedelta(days=30)
    users = User.objects.aggregate(
        total=Count("pk"),
        new_last_7_days=Count("pk", filter=Q(date_joined__gte=week_ago)),
        signed_in_last_30_days=Count("pk", filter=Q(last_login__gte=month_ago)),
        unconfirmed_email=Count("pk", filter=Q(email_verified_at__isnull=True, is_active=True)),
        pending=Count("pk", filter=Q(approval_status=ApprovalStatus.PENDING)),
        deactivated=Count("pk", filter=Q(is_active=False, approval_status=ApprovalStatus.APPROVED)),
        administrators=Count("pk", filter=Q(is_superuser=True, is_active=True)),
    )
    users["role_requests"] = RoleRequest.objects.filter(status=ApprovalStatus.PENDING).count()
    farms = Farm.objects.filter(archived_at__isnull=True)
    shops = SellerProfile.objects.aggregate(
        total=Count("pk"),
        not_reviewed=Count("pk", filter=WAITING),
        suspended=Count("pk", filter=Q(suspended_at__isnull=False)),
    )
    providers = TransportProvider.objects.aggregate(
        total=Count("pk"),
        not_reviewed=Count("pk", filter=WAITING),
        suspended=Count("pk", filter=Q(suspended_at__isnull=False)),
    )
    return {
        "generated_at": now,
        "system": _system(),
        "users": {**users, "by_role": _by(UserRole.objects.all(), "role", PlatformRole)},
        "signups": _signups(timezone.localdate()),
        "farms": {
            "total": farms.count(),
            "new_last_7_days": farms.filter(created_at__gte=week_ago).count(),
            "by_type": _by(farms, "farm_type", FarmType),
            "growing_cycles": PlantingCycle.objects.filter(
                farm__archived_at__isnull=True, status=CycleStatus.GROWING
            ).count(),
            "tracked_animals": Animal.objects.filter(
                farm__archived_at__isnull=True, status=AnimalStatus.ACTIVE
            ).count(),
            "animal_batches": AnimalBatch.objects.filter(farm__archived_at__isnull=True).count(),
        },
        "marketplace": {
            "shops": shops,
            "published_listings": Listing.objects.filter(
                status=ListingStatus.PUBLISHED, seller__suspended_at__isnull=True
            ).count(),
            "inquiries_waiting": Inquiry.objects.filter(status=InquiryStatus.OPEN).count(),
            "orders": _by(Order.objects.all(), "status", OrderStatus),
        },
        "transport": {
            "providers": providers,
            "open_requests": TransportRequest.objects.filter(status__in=OPEN_STATUSES).count(),
            "total_requests": TransportRequest.objects.count(),
        },
        "community": {
            "published_articles": Article.objects.filter(
                status=ArticleStatus.PUBLISHED, hidden_at__isnull=True
            ).count(),
            "questions": Question.objects.filter(hidden_at__isnull=True).count(),
            "open_reports": Report.objects.filter(status=ReportStatus.OPEN).count(),
        },
        "cooperatives": _cooperative_totals(week_ago),
    }


# --- Registered accounts ------------------------------------------------------------------------
def accounts():
    """All accounts, newest first, with roles and the active farms they belong to."""
    memberships = FarmMembership.objects.filter(farm__archived_at__isnull=True).select_related(
        "farm"
    )
    return User.objects.prefetch_related(
        "platform_roles", Prefetch("farm_memberships", queryset=memberships, to_attr="active_farms")
    ).order_by("-date_joined", "-pk")


def decide_registration(user_id: int, approve: bool, admin: User) -> User | None:
    """Approve or reject a registration. ``None`` when that change isn't possible.

    Pending can go either way and a rejection can be reversed; an approved account isn't
    changed here. The row lock stops two administrators from deciding at the same time.
    """
    allowed = [ApprovalStatus.PENDING] + ([ApprovalStatus.REJECTED] if approve else [])
    with transaction.atomic():
        user = (
            User.objects.select_for_update().filter(pk=user_id, approval_status__in=allowed).first()
        )
        if user is None:
            return None
        user.approval_status = ApprovalStatus.APPROVED if approve else ApprovalStatus.REJECTED
        user.is_active = approve
        user.approval_decided_at = timezone.now()
        user.approval_decided_by = admin
        user.save(
            update_fields=[
                "approval_status",
                "is_active",
                "approval_decided_at",
                "approval_decided_by",
            ]
        )
    audit.info("account.%s user=%s by=%s", user.approval_status, user.pk, admin.pk)
    return user


# --- Registered farms and the report ------------------------------------------------------------
def _cooperative_totals(since) -> dict:
    """``approved`` includes suspended ones. Someone in two cooperatives is one member."""
    approved = Q(status=CooperativeStatus.APPROVED)
    totals = Cooperative.objects.aggregate(
        approved=Count("pk", filter=approved),
        new_last_7_days=Count("pk", filter=approved & Q(decided_at__gte=since)),
        districts=Count("district", filter=approved, distinct=True),
        pending=Count("pk", filter=Q(status=CooperativeStatus.PENDING)),
        suspended=Count("pk", filter=Q(suspended_at__isnull=False)),
    )
    members = CooperativeMembership.objects.filter(status=MembershipStatus.ACTIVE)
    return {
        **totals,
        "members": members.aggregate(n=Count("user", distinct=True))["n"],
        "centres": CollectionCentre.objects.filter(archived_at__isnull=True).count(),
    }


def cooperatives():
    """Cooperatives with totals only: administrators never see who the members are."""
    members = CooperativeMembership.objects.filter(status=MembershipStatus.ACTIVE)
    requests = CooperativeMembership.objects.filter(status=MembershipStatus.PENDING)
    centres = CollectionCentre.objects.filter(archived_at__isnull=True)
    announcements = Announcement.objects.filter(archived_at__isnull=True)

    def per(queryset):
        return _per_farm(queryset, Count("pk"), owner="cooperative")

    return Cooperative.objects.select_related(
        "district__parent", "applicant", "decided_by"
    ).annotate(
        members=per(members),
        managers=per(members.filter(role=MemberRole.MANAGER)),
        join_requests=per(requests),
        centre_count=per(centres),
        announcement_count=per(announcements),
    )


def _per_farm(queryset, aggregate, owner="farm"):
    """One number per farm as a subquery, so several counts never multiply each other."""
    rows = queryset.filter(**{owner: OuterRef("pk")}).order_by().values(owner).annotate(n=aggregate)
    return Coalesce(Subquery(rows.values("n"), output_field=IntegerField()), 0)


def farms():
    owners = FarmMembership.objects.filter(role=FarmRole.OWNER).select_related("user")
    return (
        Farm.objects.filter(archived_at__isnull=True)
        .select_related("district__parent")
        .prefetch_related(Prefetch("memberships", queryset=owners, to_attr="owner_memberships"))
        .annotate(
            member_total=_per_farm(FarmMembership.objects.all(), Count("pk")),
            plot_total=_per_farm(Plot.objects.filter(archived_at__isnull=True), Count("pk")),
            growing_total=_per_farm(
                PlantingCycle.objects.filter(status=CycleStatus.GROWING), Count("pk")
            ),
            animal_total=_per_farm(Animal.objects.filter(status=AnimalStatus.ACTIVE), Count("pk"))
            + _per_farm(LivestockMovement.objects.filter(batch__isnull=False), Sum("count_change")),
        )
        .order_by("-created_at", "-pk")
    )


def report() -> dict:
    active = {"farm__archived_at__isnull": True}
    animals = dict(
        Animal.objects.filter(status=AnimalStatus.ACTIVE, **active)
        .order_by()
        .values_list("species__name")
        .annotate(n=Count("pk"))
    )
    batches = dict(
        LivestockMovement.objects.filter(batch__isnull=False, **active)
        .order_by()
        .values_list("batch__species__name")
        .annotate(n=Sum("count_change"))
    )
    livestock = [
        {
            "species": name,
            "animals": animals.get(name, 0),
            "in_batches": batches.get(name, 0),
            "total": animals.get(name, 0) + batches.get(name, 0),
        }
        for name in animals.keys() | batches.keys()
    ]
    crops = (
        PlantingCycle.objects.filter(status=CycleStatus.GROWING, **active)
        .order_by()
        .values("crop_type__name")
        .annotate(cycles=Count("pk"), farms=Count("farm", distinct=True))
    )
    farm_rows = Farm.objects.filter(archived_at__isnull=True)
    districts = (
        farm_rows.order_by()
        .values("district__name", "district__parent__name")
        .annotate(
            farms=Count("pk"),
            crop=Count("pk", filter=Q(farm_type=FarmType.CROP)),
            livestock=Count("pk", filter=Q(farm_type=FarmType.LIVESTOCK)),
            mixed=Count("pk", filter=Q(farm_type=FarmType.MIXED)),
        )
    )
    return {
        "generated_at": timezone.now(),
        "farm_count": farm_rows.count(),
        "livestock": sorted(
            (row for row in livestock if row["total"]), key=lambda r: (-r["total"], r["species"])
        ),
        "crops": sorted(
            (
                {"crop": r["crop_type__name"], "cycles": r["cycles"], "farms": r["farms"]}
                for r in crops
            ),
            key=lambda r: (-r["cycles"], r["crop"]),
        ),
        "districts": sorted(
            (
                {
                    "district": r["district__name"],
                    "province": r["district__parent__name"],
                    **{k: r[k] for k in ("farms", "crop", "livestock", "mixed")},
                }
                for r in districts
            ),
            key=lambda r: (-r["farms"], r["district"]),
        ),
    }
