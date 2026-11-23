"""Report listings whose available quantity differs from their stock ledger (DEC-41).

Read-only: it never changes data. Exit code 1 when a mismatch is found, so it can run in CI or
a scheduled check.
"""

from django.core.management.base import BaseCommand

from apps.commerce.stock import reconcile


class Command(BaseCommand):
    help = "Compare each listing's quantity with the sum of its stock movements (read-only)."

    def handle(self, *args, **options):
        mismatches = reconcile()
        if not mismatches:
            self.stdout.write(self.style.SUCCESS("All listings match their stock ledger."))
            return
        for row in mismatches:
            self.stdout.write(
                f"Listing {row['listing']}: quantity {row['quantity']} but ledger {row['ledger']}"
            )
        self.stderr.write(self.style.ERROR(f"{len(mismatches)} listing(s) do not match."))
        raise SystemExit(1)
