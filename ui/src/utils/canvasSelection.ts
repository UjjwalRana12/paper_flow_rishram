import type { FlowNode } from "../types/flow";

/** Approximate rendered node size on canvas (matches SectionNode / NodeShell). */
export const CANVAS_NODE_W = 320;
export const CANVAS_NODE_H = 200;
export const CANVAS_NODE_GAP = 56;

export function selectedNodes(nodes: FlowNode[]): FlowNode[] {
  return nodes.filter((n) => n.selected);
}

export function selectedNodeIds(nodes: FlowNode[]): Set<string> {
  return new Set(selectedNodes(nodes).map((n) => n.id));
}

/** Push overlapping selected nodes apart horizontally (preserves row layout). */
export function separateOverlappingSelected(
  nodes: FlowNode[],
  selectedIds: Set<string>,
): FlowNode[] {
  if (selectedIds.size < 2) return nodes;

  const selected = nodes
    .filter((n) => selectedIds.has(n.id))
    .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);

  const positions = new Map(selected.map((n) => [n.id, { ...n.position }]));
  let changed = false;

  for (let i = 1; i < selected.length; i += 1) {
    const prevId = selected[i - 1].id;
    const curId = selected[i].id;
    const prev = positions.get(prevId)!;
    const cur = positions.get(curId)!;
    const sameRow = Math.abs(cur.y - prev.y) < CANVAS_NODE_H * 0.65;
    const minX = prev.x + CANVAS_NODE_W + CANVAS_NODE_GAP;
    if (sameRow && cur.x < minX) {
      positions.set(curId, { x: minX, y: cur.y });
      changed = true;
    }
  }

  if (!changed) return nodes;
  return nodes.map((n) => {
    const p = positions.get(n.id);
    return p ? { ...n, position: p } : n;
  });
}

export function clearNodeSelection(nodes: FlowNode[]): FlowNode[] {
  return nodes.map((n) => (n.selected ? { ...n, selected: false } : n));
}
