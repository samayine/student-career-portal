"""Record status changes and support withdrawal."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "b71d6c029ea4"
down_revision = "a32b5468d9ce"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TYPE applicationstatus ADD VALUE 'WITHDRAWN'")
    op.create_table(
        "application_changes",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("application_id", sa.UUID(), sa.ForeignKey("job_applications.id", ondelete="CASCADE"),
                  nullable=False, index=True),
        sa.Column("status", postgresql.ENUM(name="applicationstatus", create_type=False), nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=True),
    )
    # applied_at already records submission. Earlier transition dates are unknown.
    op.execute("""
        INSERT INTO application_changes (application_id, status)
        SELECT id, status FROM job_applications WHERE status <> 'APPLIED'
    """)


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM application_changes WHERE status = 'WITHDRAWN')")):
        raise RuntimeError("Downgrade would reopen withdrawn applications. Preserve these records first.")
    op.drop_table("application_changes")
    op.execute("ALTER TYPE applicationstatus RENAME TO applicationstatus_old")
    op.execute("CREATE TYPE applicationstatus AS ENUM ('APPLIED','REVIEWED','SHORTLISTED','REJECTED','ACCEPTED')")
    op.execute("ALTER TABLE job_applications ALTER COLUMN status TYPE applicationstatus USING status::text::applicationstatus")
    op.execute("DROP TYPE applicationstatus_old")
