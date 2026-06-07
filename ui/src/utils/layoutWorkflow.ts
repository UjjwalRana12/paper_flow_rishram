import type { FlowNode } from "../types/flow";
import { CANVAS_NODE_GAP, CANVAS_NODE_W } from "./canvasSelection";

const COL = 360;

/** Ensure workflow template nodes do not overlap (wide section cards). */
export function layoutTemplateNodes(nodes: FlowNode[]): FlowNode[] {
  if (nodes.length < 2) return nodes;

  const sorted = [...nodes].sort(
    (a, b) => a.position.x - b.position.x || a.position.y - b.position.y,
  );
  const positions = new Map(sorted.map((n) => [n.id, { ...n.position }]));

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = positions.get(sorted[i - 1].id)!;
    const cur = positions.get(sorted[i].id)!;
    const sameRow = Math.abs(cur.y - prev.y) < 120;
    const minX = prev.x + (sameRow ? CANVAS_NODE_W + CANVAS_NODE_GAP : COL * 0.55);
    if (cur.x < minX) {
      positions.set(sorted[i].id, { x: minX, y: cur.y });
    }
  }

  return nodes.map((n) => {
    const p = positions.get(n.id);
    return p ? { ...n, position: p, selected: false } : { ...n, selected: false };
  });
}
