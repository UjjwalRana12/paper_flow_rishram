"""Server-side workflow validation — linear workflow only."""

from __future__ import annotations

from collections import defaultdict

from core.config import settings
from core.topics import display_topic, normalize_topic

MIN_TARGET_WORDS = 200
MAX_TARGET_WORDS = 5000
MAX_FIGURE_PROMPT_CHARS = 4000
MAX_PURPOSE_CHARS = 8000

FORBIDDEN_NODE_TYPES = frozenset({"outline", "smart_sections", "figures"})
LINEAR_PIPELINE_TYPES = frozenset(
    {"topic", "bibliography", "section", "abstract", "originality", "compile"}
)


def extract_topic(nodes: list[dict]) -> str:
    for n in nodes:
        if n.get("type") == "topic":
            data = n.get("data") or {}
            raw = str(data.get("topic") or data.get("label") or "")
            if normalize_topic(raw):
                return display_topic(raw)
    return display_topic("")


def sanitize_section_data(data: dict) -> dict:
    out = dict(data)
    try:
        words = int(out.get("targetWords") or 500)
    except (TypeError, ValueError):
        words = 500
    out["targetWords"] = max(MIN_TARGET_WORDS, min(MAX_TARGET_WORDS, words))
    fp = str(out.get("figurePrompt") or "").strip()
    out["figurePrompt"] = fp[:MAX_FIGURE_PROMPT_CHARS]
    purpose = str(out.get("purpose") or out.get("topic") or "").strip()
    out["purpose"] = purpose[:MAX_PURPOSE_CHARS]
    out["includeFigure"] = bool(out.get("includeFigure", False))
    return out


def _validate_linear_chain(nodes: list[dict], edges: list[dict]) -> None:
    by_id = {n["id"]: n for n in nodes}
    indegree: dict[str, int] = defaultdict(int)
    outdegree: dict[str, int] = defaultdict(int)
    adj: dict[str, list[str]] = defaultdict(list)

    for edge in edges:
        src, tgt = edge.get("source"), edge.get("target")
        if src not in by_id or tgt not in by_id:
            continue
        adj[src].append(tgt)
        indegree[tgt] += 1
        outdegree[src] += 1

    for nid in by_id:
        if indegree[nid] > 1 or outdegree[nid] > 1:
            raise ValueError(
                "Linear workflow only — each node connects to at most one next step. "
                "Remove branches and wire left → right."
            )

    starts = [nid for nid in by_id if indegree[nid] == 0]
    if len(starts) != 1:
        raise ValueError(
            "Linear workflow only — start with one Research Topic node and one chain to Export."
        )
    if by_id[starts[0]].get("type") != "topic":
        raise ValueError("The workflow must begin with the Research Topic node.")

    chain: list[str] = []
    cur: str | None = starts[0]
    while cur:
        if cur in chain:
            raise ValueError("Linear workflow only — remove loops in the chain.")
        chain.append(cur)
        nxt = adj.get(cur) or []
        cur = nxt[0] if nxt else None

    if len(chain) != len(nodes):
        raise ValueError(
            "Linear workflow only — connect every node in one chain left → right."
        )

    if by_id[chain[-1]].get("type") != "compile":
        raise ValueError("End the chain with the Export PDF node.")


def validate_flow_for_run(
    nodes: list[dict],
    edges: list[dict],
    *,
    admin: bool = False,
) -> str:
    """Return canonical topic or raise ValueError."""
    if not nodes:
        raise ValueError("Add at least one node to the canvas.")

    topic_nodes = [n for n in nodes if n.get("type") == "topic"]
    if not admin and len(topic_nodes) != 1:
        raise ValueError("Use exactly one Research Topic node at the start of the chain.")
    if admin and len(topic_nodes) == 0:
        raise ValueError("Add at least one Research Topic node.")

    topic = extract_topic(nodes)
    if not normalize_topic(topic):
        raise ValueError("Enter a research topic in the Topic node before running.")

    types = {str(n.get("type") or "") for n in nodes}
    forbidden = types & FORBIDDEN_NODE_TYPES
    if forbidden:
        labels = ", ".join(sorted(forbidden))
        raise ValueError(
            f"Remove unsupported nodes ({labels}). Use Section nodes only — "
            "each Section node becomes one paper chapter."
        )

    unknown = types - LINEAR_PIPELINE_TYPES
    if unknown:
        raise ValueError(
            f"Unknown node type(s): {', '.join(sorted(unknown))}. "
            "Use the linear workflow: Topic → Bibliography → Sections → Abstract → Uniqueness → Export."
        )

    section_count = sum(1 for n in nodes if n.get("type") == "section")
    if section_count == 0:
        raise ValueError(
            "Add at least one Section node — each Section node writes one chapter of the paper."
        )

    if settings.enable_originality_polish and "originality" not in types:
        raise ValueError(
            "Workflow must include a Uniqueness Pass node before Export."
        )

    if "compile" not in types:
        raise ValueError("Workflow must end with an Export PDF node.")

    if not edges and len(nodes) > 1:
        raise ValueError("Connect your workflow nodes left → right before running.")

    _validate_linear_chain(nodes, edges)

    return topic


def merge_reedit_section_node(stored: dict | None, client: dict) -> dict:
    """Prefer stored job node; overlay only editable section fields from client."""
    if not stored or stored.get("type") != "section":
        return client
    node = dict(stored)
    data = sanitize_section_data(dict(node.get("data") or {}))
    client_data = (client.get("data") or {}) if client.get("type") == "section" else {}
    for key in ("purpose", "title", "label", "targetWords", "includeFigure", "figurePrompt"):
        if key in client_data:
            data[key] = client_data[key]
    node["data"] = sanitize_section_data(data)
    return node
