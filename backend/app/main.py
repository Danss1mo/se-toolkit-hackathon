from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import os

from .database import engine, Base
from .routes import transactions, rates, budget, analytics, recurring, goals, debts, import_export, auth, notifications, admin, receipt

# Create tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Budget Tracker API")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routes with /api prefix
app.include_router(auth.router, prefix="/api/auth")
app.include_router(transactions.router, prefix="/api")
app.include_router(rates.router, prefix="/api")
app.include_router(budget.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(recurring.router, prefix="/api")
app.include_router(goals.router, prefix="/api")
app.include_router(debts.router, prefix="/api")
app.include_router(import_export.router, prefix="/api")
app.include_router(notifications.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
app.include_router(receipt.router, prefix="/api")

# Serve static files
static_dir = os.path.join(os.path.dirname(__file__), "..", "frontend")
if os.path.exists(static_dir):
    app.mount("/static", StaticFiles(directory=static_dir), name="static")

@app.get("/")
async def root():
    frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend", "index.html")
    if os.path.exists(frontend_path):
        return FileResponse(frontend_path)
    return {"message": "Budget Tracker API"}

@app.get("/health")
async def health():
    return {"status": "healthy"}