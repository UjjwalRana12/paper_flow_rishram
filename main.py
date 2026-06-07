"""CLI entry point.

Usage:
    python main.py "biophilic design in high-density housing"
    python main.py --domain architecture "adaptive reuse of industrial heritage"
    python main.py            # then type the topic when prompted
"""

import argparse
import datetime
import pathlib
import re
import sys
import time

from pipeline.graph import build_graph
from export.render import save_pdf
from core.paths import OUTPUT_DIR


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:60] or "paper"


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Write a smart, domain-aware research paper from a topic."
    )
    parser.add_argument(
        "topic",
        nargs="*",
        help="Research topic or brief (architecture, AI, policy, …)",
    )
    parser.add_argument(
        "--domain",
        "-d",
        help="Optional hint: architecture, computer science, medicine, …",
    )
    return parser.parse_args(argv)


def main() -> None:
    args = _parse_args(sys.argv[1:])
    topic = " ".join(args.topic).strip()
    if not topic:
        topic = input("Enter your research topic / brief: ").strip()
    if not topic:
        print("No topic provided. Exiting.")
        return

    if args.domain:
        topic = f"[{args.domain}] {topic}"

    print(f"\n📝 Smart research paper\n   Topic: {topic}\n")
    print("   The AI will design custom sections for this field.\n")

    t0 = time.perf_counter()
    app = build_graph()
    result = app.invoke({"topic": topic})
    elapsed = time.perf_counter() - t0
    paper = result["final_paper"]

    OUTPUT_DIR.mkdir(exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    base = OUTPUT_DIR / f"{stamp}-{_slugify(topic)}"

    md_path = base.with_suffix(".md")
    md_path.write_text(paper, encoding="utf-8")

    pdf_path = save_pdf(paper, base.with_suffix(".pdf"))

    domain = result.get("domain", "")
    n_sections = len(result.get("sections_plan") or [])
    ready = result.get("turnitin_ready", False)
    turnitin_status = (
        "unique — ready for similarity check (Turnitin)"
        if ready else "uniqueness issues remain — review before submitting"
    )
    print(f"\n✅ Done — {domain or 'interdisciplinary'} paper, {n_sections} sections ({elapsed:.0f}s)")
    print(f"   🛡️  Similarity: {turnitin_status}")
    print(f"   📄 PDF:      {pdf_path}")
    print(f"   📝 Markdown: {md_path}")
    print("\n   Submit the PDF to Turnitin yourself for the official similarity score.\n")


if __name__ == "__main__":
    main()
