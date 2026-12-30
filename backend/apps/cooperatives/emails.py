from django.utils.translation import gettext_lazy as _

from apps.cooperatives.models import Cooperative, CooperativeStatus
from apps.core.emails import SendResult, frontend_link, send_to_user


def send_decision_email(cooperative: Cooperative) -> SendResult | None:
    """Tell the applicant about the decision on their cooperative."""
    if cooperative.applicant is None:
        return None
    approved = cooperative.status == CooperativeStatus.APPROVED
    return send_to_user(
        cooperative.applicant,
        kind="cooperative_decision",
        subject=_("Your cooperative on AgriLink Rwanda"),
        template="cooperatives/email/decision",
        context={
            "cooperative": cooperative,
            "approved": approved,
            "link": frontend_link("/coop" if approved else "/cooperatives"),
        },
    )
