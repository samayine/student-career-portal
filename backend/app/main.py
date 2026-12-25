import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import applications, auth, jobs, uploads, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    yield


app = FastAPI(
    title="Ascent API",
    description="Job discovery and hiring platform API for candidates and employers.",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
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


@app.get("/", tags=["Health"])
async def health_check():
    """Confirm the API process is running."""
    return {
        "status": "healthy",
        "message": "Ascent API is running",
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
