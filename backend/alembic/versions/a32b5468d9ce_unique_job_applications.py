"""Keep one application per student and job."""

from alembic import op
import sqlalchemy as sa

revision = "a32b5468d9ce"
down_revision = "756b13c12894"
branch_labels = None
depends_on = None


def upgrade() -> None:
    duplicates = op.get_bind().scalar(sa.text("""
        SELECT EXISTS (
            SELECT 1 FROM job_applications
            GROUP BY job_id, student_id HAVING COUNT(*) > 1
        )
    """))
    if duplicates:
        raise RuntimeError(
            "Duplicate applications found. Review job_applications grouped by "
            "job_id and student_id before retrying. No applications were removed."
        )
    op.create_unique_constraint(
        "uq_application_job_student", "job_applications", ["job_id", "student_id"]
    )


def downgrade() -> None:
    op.drop_constraint("uq_application_job_student", "job_applications", type_="unique")
