"""Shared pipeline runner for CLI and web UI."""

from __future__ import annotations

import datetime
import pathlib
import re
import time
from typing import Callable

from .flow_runner import run_custom_flow
from .graph import build_graph
from export.render import save_pdf
from storage.state_storage import save_paper_state

from core.paths import OUTPUT_DIR


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:60] or "paper"


ProgressFn = Callable[[str, str, dict], None]


def run_auto_pipeline(
    topic: str,
    *,
    progress: ProgressFn | None = None,
) -> tuple[dict, pathlib.Path, pathlib.Path, float]:
    """Original linear LangGraph pipeline (CLI default)."""
    t0 = time.perf_counter()

    def _wrap(stage: str, msg: str, extra: dict) -> None:
        if progress:
            progress(stage, msg, extra)

    _wrap("start", f"Starting: {topic[:80]}", {})
    app = build_graph()
    result = app.invoke({"topic": topic})
    _wrap("done", "Pipeline complete", {})

    elapsed = time.perf_counter() - t0
    md_path, pdf_path = save_outputs(result, topic)
    return result, md_path, pdf_path, elapsed


def run_flow_pipeline(
    nodes: list[dict],
    edges: list[dict],
    *,
    progress: ProgressFn | None = None,
    initial_state: dict | None = None,
    initial_meta: dict | None = None,
    skip_node_ids: set[str] | None = None,
    on_checkpoint=None,
    should_pause=None,
) -> tuple[dict, pathlib.Path, pathlib.Path, float, dict]:
    """User-designed node graph from the visual UI."""
    t0 = time.perf_counter()
    result, meta = run_custom_flow(
        nodes,
        edges,
        progress=progress,
        initial_state=initial_state,
        initial_meta=initial_meta,
        skip_node_ids=skip_node_ids,
        on_checkpoint=on_checkpoint,
        should_pause=should_pause,
    )
    elapsed = time.perf_counter() - t0
    topic = result.get("topic") or result.get("title") or "paper"
    md_path, pdf_path = save_outputs(result, topic)
    return result, md_path, pdf_path, elapsed, meta


def update_paper_files(
    result: dict,
    md_path: pathlib.Path,
    *,
    template_id: str = "classic",
) -> pathlib.Path:
    """Overwrite markdown + PDF after a section re-edit."""
    paper = result.get("final_paper") or ""
    md_path.write_text(paper, encoding="utf-8")
    pdf_path = md_path.with_suffix(".pdf")
    save_pdf(paper, pdf_path, template_id=template_id)
    return pdf_path


def persist_job_state(
    job_id: str,
    result: dict,
    meta: dict,
    nodes: list,
    edges: list,
) -> None:
    save_paper_state(job_id, result, {
        **meta,
        "nodes": nodes,
        "edges": edges,
    })


def save_outputs(
    result: dict,
    topic: str,
    *,
    template_id: str = "classic",
) -> tuple[pathlib.Path, pathlib.Path]:
    paper = result.get("final_paper") or ""
    OUTPUT_DIR.mkdir(exist_ok=True)
    (OUTPUT_DIR / "figures").mkdir(exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    base = OUTPUT_DIR / f"{stamp}-{_slugify(topic)}"
    md_path = base.with_suffix(".md")
    md_path.write_text(paper, encoding="utf-8")
    pdf_path = save_pdf(paper, base.with_suffix(".pdf"), template_id=template_id)
    return md_path, pdf_path
