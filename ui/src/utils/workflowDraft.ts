import type { FlowEdge, FlowNode } from "../types/flow";

const DRAFT_KEY = "paper_flow_workflow_draft";

export interface WorkflowDraft {
  nodes: FlowNode[];
  edges: FlowEdge[];
  savedAt: number;
  jobId?: string | null;
  topic?: string | null;
}

export function loadWorkflowDraft(): WorkflowDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkflowDraft;
    if (!parsed?.nodes?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveWorkflowDraft(
  nodes: FlowNode[],
  edges: FlowEdge[],
  meta?: { jobId?: string | null; topic?: string | null },
): void {
  try {
    const payload: WorkflowDraft = {
      nodes,
      edges,
      savedAt: Date.now(),
      jobId: meta?.jobId ?? null,
      topic: meta?.topic ?? null,
    };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearWorkflowDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
