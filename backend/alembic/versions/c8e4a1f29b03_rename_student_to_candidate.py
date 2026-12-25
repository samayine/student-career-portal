"""Rename student role and references to candidate."""

from alembic import op

revision = "c8e4a1f29b03"
down_revision = "b71d6c029ea4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TYPE userrole RENAME VALUE 'STUDENT' TO 'CANDIDATE'")
    op.rename_table("student_profiles", "candidate_profiles")
    op.alter_column("job_applications", "student_id", new_column_name="candidate_id")
    op.execute("ALTER INDEX ix_job_applications_student_id RENAME TO ix_job_applications_candidate_id")
    op.execute(
        "ALTER TABLE job_applications RENAME CONSTRAINT "
        "uq_application_job_student TO uq_application_job_candidate"
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE job_applications RENAME CONSTRAINT "
        "uq_application_job_candidate TO uq_application_job_student"
    )
    op.execute("ALTER INDEX ix_job_applications_candidate_id RENAME TO ix_job_applications_student_id")
    op.alter_column("job_applications", "candidate_id", new_column_name="student_id")
    op.rename_table("candidate_profiles", "student_profiles")
    op.execute("ALTER TYPE userrole RENAME VALUE 'CANDIDATE' TO 'STUDENT'")
