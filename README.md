# Paper Flow

Standalone research-paper studio (separate from `allo_backend`).

A **smart, domain-aware** LangGraph multi-agent that writes a full research
paper from a single topic and exports it as a **PDF**.

Unlike a fixed IMRaD template, the **outline agent designs custom sections**
for your field — architecture might get *Site Analysis*, *Design Framework*,
*Spatial Programme*; a CS paper gets *Method*, *Experiments*; humanities gets
*Theoretical Lens*, *Close Reading*, and so on.

```
outline → bibliography → smart_sections → abstract → figures
        → originality (Turnitin-safe) → compile → PDF

          each section:  draft → reviewer judges → revise → ↺
```

**Built to pass Turnitin:** no similarity API inside this tool — you upload the
PDF to Turnitin for the official score. The pipeline is optimised for low overlap:
writers never see source titles, strict phrase guards, reviewer checks, and a
mandatory humanize pass on every section before export.

## Setup

```bash
cd paper_flow
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then fill in keys
```

## Visual Flow UI (node editor)

Drag-and-connect pipeline builder — design your own paper flow, write topics
inside each node, tick **Figure** on sections for AI diagrams.

```bash
# Terminal 1 — API + built UI
cd paper_flow
source .venv/bin/activate
cd ui && npm install && npm run build && cd ..
python server.py
# open http://localhost:8765

# Dev mode (hot reload UI)
# Terminal 1: python server.py
# Terminal 2: cd ui && npm run dev   → http://localhost:5173
```

**Node types:** Research Topic · Smart Outline · Section (editable title + brief) ·
Bibliography · Abstract · Figures · Uniqueness Pass · Export PDF

Connect nodes left → right to set execution order (e.g. Introduction → Bibliography → Methodology).

## CLI Run

```bash
# Any topic — AI picks the structure
python main.py "sparse attention for long-context language models"

# Optional domain hint (architecture, medicine, policy, …)
python main.py --domain architecture "biophilic design in tropical high-rises"
python main.py -d urban planning "15-minute city equity in post-industrial districts"
```

Output: `output/<timestamp>-<slug>.pdf` and `.md`

## Project layout

```
paper_flow/
├── server.py              # FastAPI entry (UI + API)
├── main.py                # CLI entry
├── run_migrations.py      # Apply SQL in migrations/
├── agents/                # LLM agents (outline, sections, figures, …)
├── core/                  # Config, state, sections plan, LLM client, paths
├── writing/               # Bibliography, originality, uniqueness, image gen
├── pipeline/              # Graph, flow runner, re-edit, job runner
├── export/                # Markdown → PDF, print templates, paper catalog
├── storage/               # Supabase, workflows, checkpoints, templates
├── services/              # Auth, billing, referrals, notifications, profiles
├── migrations/            # schema.sql, schema_auth.sql, …
├── ui/                    # React flow canvas (Vite)
└── output/                # Generated papers, figures, state (gitignored)
```

## How smart sections work

1. **Outline agent** returns JSON: `title`, `domain`, `thesis`, and a list of
   `sections` (each with `id`, `title`, `purpose`, `target_words`, `include_figure`).
2. **Smart section agent** writes each section in order with a domain-specific persona.
3. **Abstract** summarises the full dynamic body (written last).
4. **Figures** attach to sections flagged `include_figure: true`.
5. **Bibliography** searches Crossref using domain-aware queries.

## Key modules

| Path | Role |
|------|------|
| `core/sections.py` | Section plan parsing + domain fallbacks |
| `core/state.py` | Shared `PaperState` |
| `core/config.py` | Settings from `.env` |
| `agents/outline_agent.py` | AI-designed paper structure |
| `agents/smart_section_agent.py` | Writes all planned sections |
| `pipeline/graph.py` | LangGraph pipeline wiring |
| `pipeline/flow_runner.py` | Visual node-graph execution |
| `writing/originality.py` | Turnitin + AI-detector guards |
| `export/render.py` | Markdown → PDF |

## Configuration (`.env`)

| Variable | Default |
|----------|---------|
| `OPENROUTER_API_KEY` | — |
| `RESEARCH_MODEL` | `anthropic/claude-sonnet-4.5` |
| `REVISION_ROUNDS` | `2` |
| `MAX_SOURCES` | `10` |
| `ENABLE_IMAGES` | `true` |
| `ENABLE_ORIGINALITY_POLISH` | `true` |
| `ORIGINALITY_ROUNDS` | `2` |
| `TURNITIN_STRICT` | `true` |
| `FAST_REVIEW` | `true` |
| `JUDGE_MODEL` | optional cheaper review model |
| `CONTEXT_CHARS_PER_SECTION` | `1800` |
