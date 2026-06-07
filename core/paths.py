"""Project root and output directories."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_DIR = ROOT / "output"
FIGURES_DIR = OUTPUT_DIR / "figures"
STATE_DIR = OUTPUT_DIR / "state"
WORKFLOWS_DIR = OUTPUT_DIR / "workflows"
SHARED_DIR = OUTPUT_DIR / "shared"
MIGRATIONS_DIR = ROOT / "migrations"
