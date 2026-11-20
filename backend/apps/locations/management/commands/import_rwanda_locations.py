"""Import sectors, cells and villages from an authoritative CSV file.

Expected header (one row per village; code columns are optional):

    province,district,sector,cell,village[,sector_code,cell_code,village_code]

Province and district names must match the seeded records (case-insensitive), which guards
against typos creating parallel hierarchies. The import is idempotent and transactional.
"""

import csv
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.locations.models import AdministrativeArea, AreaLevel

REQUIRED_COLUMNS = ["province", "district", "sector", "cell", "village"]


class Command(BaseCommand):
    help = "Import Rwanda sectors/cells/villages from a CSV file (see module docstring)."

    def add_arguments(self, parser):
        parser.add_argument("csv_path", type=Path)
        parser.add_argument(
            "--dry-run", action="store_true", help="Validate and report without saving."
        )

    def handle(self, *args, csv_path: Path, dry_run: bool, **options):
        if not csv_path.is_file():
            raise CommandError(f"File not found: {csv_path}")

        with csv_path.open(newline="", encoding="utf-8-sig") as handle:
            reader = csv.DictReader(handle)
            header = [h.strip().lower() for h in reader.fieldnames or []]
            missing = [c for c in REQUIRED_COLUMNS if c not in header]
            if missing:
                raise CommandError(f"Missing columns: {', '.join(missing)}")
            rows = [
                {k.strip().lower(): (v or "").strip() for k, v in row.items()} for row in reader
            ]

        created = {AreaLevel.SECTOR: 0, AreaLevel.CELL: 0, AreaLevel.VILLAGE: 0}
        try:
            with transaction.atomic():
                cache: dict[tuple, AdministrativeArea] = {}
                for line_no, row in enumerate(rows, start=2):
                    self._import_row(row, line_no, cache, created)
                if dry_run:
                    transaction.set_rollback(True)
        except CommandError:
            raise

        summary = ", ".join(f"{count} {level}s" for level, count in created.items())
        prefix = "Dry run: would create" if dry_run else "Created"
        self.stdout.write(self.style.SUCCESS(f"{prefix} {summary} from {len(rows)} rows."))

    def _import_row(self, row, line_no, cache, created):
        if any(not row.get(col) for col in REQUIRED_COLUMNS):
            raise CommandError(
                f"Line {line_no}: all of {', '.join(REQUIRED_COLUMNS)} are required."
            )

        province = self._existing(AreaLevel.PROVINCE, row["province"], None, line_no, cache)
        district = self._existing(AreaLevel.DISTRICT, row["district"], province, line_no, cache)
        parent = district
        for level in (AreaLevel.SECTOR, AreaLevel.CELL, AreaLevel.VILLAGE):
            key = (level, row[level].casefold(), parent.pk)
            area = cache.get(key)
            if area is None:
                area = AdministrativeArea.objects.filter(
                    level=level, parent=parent, name__iexact=row[level]
                ).first()
                if area is None:
                    area = AdministrativeArea.objects.create(
                        level=level,
                        parent=parent,
                        name=row[level],
                        official_code=row.get(f"{level}_code") or None,
                    )
                    created[level] += 1
                cache[key] = area
            parent = area

    def _existing(self, level, name, parent, line_no, cache):
        key = (level, name.casefold(), parent.pk if parent else None)
        if key not in cache:
            area = AdministrativeArea.objects.filter(
                level=level, parent=parent, name__iexact=name
            ).first()
            if area is None:
                raise CommandError(f"Line {line_no}: unknown {level} '{name}'.")
            cache[key] = area
        return cache[key]
