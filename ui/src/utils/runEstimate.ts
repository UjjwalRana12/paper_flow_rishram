import type { AppSettings } from "../api/client";
import type { FlowNode } from "../types/flow";

export interface RunEstimate {
  minMinutes: number;
  maxMinutes: number;
  label: string;
  sectionCount: number;
  figureCount: number;
}

/** Rough quality-mode duration — sets expectations while the user waits. */
export function estimateRun(nodes: FlowNode[], settings: AppSettings | null): RunEstimate {
  const sections = nodes.filter((n) => n.type === "section");
  const sectionCount = sections.length;
  const figureCount = sections.filter((n) => Boolean((n.data as { includeFigure?: boolean }).includeFigure)).length
    + nodes.filter((n) => n.type === "figures").length;

  const rounds = settings?.revision_rounds ?? 4;
  const origRounds = settings?.originality_rounds ?? 3;
  const images = settings?.enable_images ?? true;

  const pipelineBase = 3;
  const perSection = rounds * 1.4;
  const figExtra = images ? figureCount * 2.5 : 0;
  const polish = origRounds * 1.2;

  const minMinutes = Math.max(5, Math.round(pipelineBase + sectionCount * perSection * 0.75 + figExtra * 0.8));
  const maxMinutes = Math.max(
    minMinutes + 3,
    Math.round(pipelineBase + sectionCount * perSection * 1.2 + figExtra + polish),
  );

  return {
    minMinutes,
    maxMinutes,
    label: `~${minMinutes}–${maxMinutes} min`,
    sectionCount,
    figureCount,
  };
}
