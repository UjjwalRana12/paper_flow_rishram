"""Single linear workflow preset — one section node = one paper chapter."""

from __future__ import annotations

from typing import Any

LINEAR_WORKFLOW_ID = "quality-linear"

_TAIL_NODES = [
    {"id": "abstract-1", "type": "abstract", "position": {"x": 3180, "y": 260},
     "data": {"label": "Abstract"}},
    {"id": "orig-1", "type": "originality", "position": {"x": 3540, "y": 260},
     "data": {"label": "Uniqueness Pass"}},
    {"id": "compile-1", "type": "compile", "position": {"x": 3900, "y": 260},
     "data": {"label": "Export PDF"}},
]

_TAIL_EDGES = [
    {"id": "e-abs-orig", "source": "abstract-1", "target": "orig-1"},
    {"id": "e-orig-comp", "source": "orig-1", "target": "compile-1"},
]

# Topic → Bibliography → one Section node per chapter → Abstract → Uniqueness → Compile
_LINEAR_NODES: list[dict] = [
    {"id": "topic-1", "type": "topic", "position": {"x": 60, "y": 260},
     "data": {"label": "Research Topic", "topic": "",
              "authors": [{"name": "", "email": ""}]}},
    {"id": "bib-1", "type": "bibliography", "position": {"x": 420, "y": 260},
     "data": {"label": "Bibliography"}},
    {"id": "s-intro", "type": "section", "position": {"x": 780, "y": 260},
     "data": {"label": "Introduction", "title": "Introduction",
              "purpose": "Motivate the problem, survey context, and state the thesis.",
              "includeFigure": False, "figurePrompt": "", "targetWords": 600}},
    {"id": "s-related", "type": "section", "position": {"x": 1140, "y": 260},
     "data": {"label": "Related Work", "title": "Related Work",
              "purpose": "Critically review prior literature and identify the research gap.",
              "includeFigure": False, "figurePrompt": "", "targetWords": 550}},
    {"id": "s-method", "type": "section", "position": {"x": 1500, "y": 260},
     "data": {"label": "Methodology", "title": "Methodology",
              "purpose": "Explain methods, data, and analytical framework.",
              "includeFigure": False, "figurePrompt": "", "targetWords": 600}},
    {"id": "s-results", "type": "section", "position": {"x": 1860, "y": 260},
     "data": {"label": "Results", "title": "Results",
              "purpose": "Present findings with evidence and analysis.",
              "includeFigure": False, "figurePrompt": "", "targetWords": 600}},
    {"id": "s-discuss", "type": "section", "position": {"x": 2220, "y": 260},
     "data": {"label": "Discussion", "title": "Discussion",
              "purpose": "Interpret results, limitations, and implications.",
              "includeFigure": False, "figurePrompt": "", "targetWords": 550}},
    *_TAIL_NODES,
]

_LINEAR_EDGES: list[dict] = [
    {"id": "e1", "source": "topic-1", "target": "bib-1"},
    {"id": "e2", "source": "bib-1", "target": "s-intro"},
    {"id": "e3", "source": "s-intro", "target": "s-related"},
    {"id": "e4", "source": "s-related", "target": "s-method"},
    {"id": "e5", "source": "s-method", "target": "s-results"},
    {"id": "e6", "source": "s-results", "target": "s-discuss"},
    {"id": "e7", "source": "s-discuss", "target": "abstract-1"},
    *_TAIL_EDGES,
]

WORKFLOW_TEMPLATES: dict[str, dict[str, Any]] = {
    LINEAR_WORKFLOW_ID: {
        "id": LINEAR_WORKFLOW_ID,
        "name": "Linear paper workflow",
        "description": "One topic, one chain left → right. Each Section node = one chapter in the paper.",
        "domain": "general",
        "nodes": _LINEAR_NODES,
        "edges": _LINEAR_EDGES,
    },
}


def list_workflow_templates() -> list[dict]:
    t = WORKFLOW_TEMPLATES[LINEAR_WORKFLOW_ID]
    return [
        {
            "id": t["id"],
            "name": t["name"],
            "description": t["description"],
            "domain": t["domain"],
        }
    ]


def get_workflow_template(template_id: str) -> dict:
    tid = LINEAR_WORKFLOW_ID if template_id not in WORKFLOW_TEMPLATES else template_id
    t = WORKFLOW_TEMPLATES[tid]
    return {
        "nodes": t["nodes"],
        "edges": t["edges"],
        "meta": {
            "id": t["id"],
            "name": t["name"],
            "description": t["description"],
            "domain": t["domain"],
        },
    }
