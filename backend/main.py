from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from backend.config import settings
from backend.database import engine, Base
import backend.models  # Ensure all models are registered
from backend.routes import (
    accounts_router,
    attachments_router,
    drafts_router,
    journal_router,
    backups_router,
    catalogs_router,
    analytics_router,
    challenge_rules_router,
    delayed_review_router,
    ai_router,
    import_router,
    daily_notes_router,
    post_exit_router,
    sandbox_router,
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    yield

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan
)

# CORS for local frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers under /api/v1
app.include_router(accounts_router, prefix="/api/v1")
app.include_router(attachments_router, prefix="/api/v1")
app.include_router(drafts_router, prefix="/api/v1")
app.include_router(journal_router, prefix="/api/v1")
app.include_router(backups_router, prefix="/api/v1")
app.include_router(catalogs_router, prefix="/api/v1")
app.include_router(analytics_router, prefix="/api/v1")
app.include_router(challenge_rules_router, prefix="/api/v1")
app.include_router(delayed_review_router, prefix="/api/v1")
app.include_router(ai_router, prefix="/api/v1")
app.include_router(import_router, prefix="/api/v1")
app.include_router(daily_notes_router, prefix="/api/v1")
app.include_router(post_exit_router, prefix="/api/v1")
app.include_router(sandbox_router, prefix="/api/v1")
app.include_router(sandbox_router, prefix="/api")

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION
    }

from fastapi import HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from backend.config import get_frontend_dist_dir

frontend_dist = get_frontend_dist_dir()
if frontend_dist and frontend_dist.is_dir():
    assets_dir = frontend_dist / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        # Never route API endpoints to index.html
        if full_path.startswith("api/") or full_path.startswith("docs") or full_path.startswith("openapi.json"):
            raise HTTPException(status_code=404, detail="API route not found")
        
        file_path = frontend_dist / full_path
        if full_path and file_path.is_file():
            return FileResponse(file_path)
            
        index_file = frontend_dist / "index.html"
        if index_file.is_file():
            return FileResponse(
                index_file,
                headers={
                    "Cache-Control": "no-cache, no-store, must-revalidate",
                    "Pragma": "no-cache",
                    "Expires": "0",
                },
            )
            
        raise HTTPException(status_code=404, detail="Frontend asset not found")
