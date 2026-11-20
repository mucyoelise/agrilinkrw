from django.contrib.auth.models import AbstractUser


class User(AbstractUser):
    """Project user model.

    Defined in Phase 0 so that ``AUTH_USER_MODEL`` never needs to be swapped after the first
    migration (DEC-09). It intentionally adds no fields yet; login identifiers, roles and
    profiles are designed in Phase 1 (see docs/decisions.md DEC-04 and question 1).
    """

    class Meta:
        db_table = "accounts_user"
        verbose_name = "user"
        verbose_name_plural = "users"
