from contextlib import asynccontextmanager
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import applications, auth, jobs, uploads, users



@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    yield


app = FastAPI(
    title="Career Portal API",
    description="Web-Based Student Career Development and Job Portal",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",         # Swagger UI
    redoc_url="/redoc",       # ReDoc (alternative docs)
    openapi_url="/openapi.json",
)



app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Total-Count"],
)

# ── Health Check Endpoint ─────────────────────────────────────
@app.get("/", tags=["Health"])
async def health_check():
    """Health check endpoint — confirms the API is running."""
    return {
        "status": "healthy",
        "message": "🎓 Career Portal API is running!",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["Health"])
async def api_health():
    """API-prefixed health check for frontend connectivity tests."""
    return {"status": "ok"}

for router in (
    auth.router, users.router, jobs.router, jobs.company_router,
    jobs.me_router, applications.router, uploads.router,
):
    app.include_router(router, prefix="/api")
