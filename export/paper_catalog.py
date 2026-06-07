"""List generated papers available for print / preview."""

from __future__ import annotations

import pathlib
import re
from datetime import datetime

from core.paths import OUTPUT_DIR


def _parse_md_meta(text: str) -> dict:
    title = "Untitled paper"
    domain = ""
    section_count = 0
    lines = text.splitlines()
    for line in lines:
        if line.startswith("# "):
            title = line[2:].strip() or title
            break
    for line in lines:
        if line.startswith("## "):
            section_count += 1
        m = re.match(r"\*([^*]+)\s*—", line)
        if m and not domain:
            domain = m.group(1).strip()
    excerpt = ""
    for line in lines:
        if line.strip() and not line.startswith("#") and not line.startswith("*"):
            excerpt = line.strip()[:160]
            break
    words = len(text.split())
    return {
        "title": title,
        "domain": domain,
        "section_count": section_count,
        "excerpt": excerpt,
        "word_count": words,
    }


def paper_from_md_path(md_path: pathlib.Path, *, job_id: str | None = None, extra: dict | None = None) -> dict:
    text = md_path.read_text(encoding="utf-8")
    meta = _parse_md_meta(text)
    stat = md_path.stat()
    pdf_candidates = list(md_path.parent.glob(f"{md_path.stem}*.pdf"))
    pdf_path = str(pdf_candidates[0]) if pdf_candidates else None
    payload = {
        "id": job_id or md_path.stem,
        "job_id": job_id,
        "title": meta["title"],
        "domain": meta["domain"] or (extra or {}).get("domain", ""),
        "section_count": meta["section_count"] or (extra or {}).get("sections", 0),
        "word_count": meta["word_count"],
        "excerpt": meta["excerpt"],
        "turnitin_ready": (extra or {}).get("turnitin_ready"),
        "elapsed": (extra or {}).get("elapsed"),
        "created_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
        "md_path": str(md_path),
        "has_pdf": bool(pdf_path),
        "revision": (extra or {}).get("revision", 1),
    }
    return payload


def _job_like_from_row(row: dict):
    """Minimal namespace for DB job rows."""
    from types import SimpleNamespace

    fields = row
    return SimpleNamespace(
        id=fields.get("id"),
        status=fields.get("status"),
        md_path=fields.get("md_path"),
        result=fields.get("result"),
        elapsed=fields.get("elapsed"),
        revision=fields.get("revision") or 1,
    )


def list_printable_papers(jobs: dict, user_id: str | None = None) -> list[dict]:
    """Merge in-memory completed jobs, Supabase jobs, and papers on disk."""
    from storage.supabase_store import list_completed_jobs

    seen_job_ids: set[str] = set()
    seen_md: set[str] = set()
    papers: list[dict] = []

    all_jobs = list(jobs.values())
    for row in list_completed_jobs(user_id):
        if row.get("id") not in jobs:
            all_jobs.append(_job_like_from_row(row))

    for job in all_jobs:
        if getattr(job, "status", None) != "completed" or not getattr(job, "md_path", None):
            continue
        jid = getattr(job, "id", None)
        if jid and jid in seen_job_ids:
            continue
        if jid:
            seen_job_ids.add(jid)
        p = pathlib.Path(job.md_path)
        if not p.exists():
            continue
        seen_md.add(str(p.resolve()))
        papers.append(
            paper_from_md_path(p, job_id=job.id, extra={
                **(job.result or {}),
                "elapsed": job.elapsed,
                "revision": getattr(job, "revision", 1),
                "turnitin_ready": (job.result or {}).get("turnitin_ready"),
            })
        )

    for md in sorted(OUTPUT_DIR.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True):
        resolved = str(md.resolve())
        if resolved in seen_md:
            continue
        papers.append(paper_from_md_path(md))

    papers.sort(key=lambda x: x["created_at"], reverse=True)
    return papers
