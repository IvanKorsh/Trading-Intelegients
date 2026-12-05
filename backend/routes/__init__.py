from backend.routes.accounts import router as accounts_router
from backend.routes.attachments import router as attachments_router
from backend.routes.drafts import router as drafts_router
from backend.routes.journal import router as journal_router
from backend.routes.backups import router as backups_router
from backend.routes.catalogs import router as catalogs_router
from backend.routes.analytics import router as analytics_router
from backend.routes.challenge_rules import router as challenge_rules_router
from backend.routes.delayed_review import router as delayed_review_router
from backend.routes.ai import router as ai_router
from backend.routes.import_batch import router as import_router
from backend.routes.daily_notes import router as daily_notes_router
from backend.routes.post_exit import router as post_exit_router
from backend.routes.sandbox import router as sandbox_router

__all__ = [
    "accounts_router",
    "attachments_router",
    "drafts_router",
    "journal_router",
    "backups_router",
    "catalogs_router",
    "analytics_router",
    "challenge_rules_router",
    "delayed_review_router",
    "ai_router",
    "import_router",
    "daily_notes_router",
    "post_exit_router",
    "sandbox_router",
]


