"""
Vercel Serverless Function entrypoint exposing our existing FastAPI app.
Keeps local development (backend/main.py via uvicorn) completely unchanged.
"""

from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402, F401
