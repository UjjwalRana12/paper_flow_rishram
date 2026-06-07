import type { FlowEdge, FlowNode } from "../types/flow";

function newId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/** Clone nodes/edges with fresh IDs and a position offset (for branching). */
export function duplicateWorkflow(
  nodes: FlowNode[],
  edges: FlowEdge[],
  offset = { x: 48, y: 48 },
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const idMap = new Map<string, string>();

  const dupNodes: FlowNode[] = nodes.map((n) => {
    const newNodeId = newId(n.type ?? "node");
    idMap.set(n.id, newNodeId);
    return {
      ...n,
      id: newNodeId,
      position: {
        x: n.position.x + offset.x,
        y: n.position.y + offset.y,
      },
      data: {
        ...n.data,
        executionStatus: "idle",
        linkedJobId: undefined,
        linkedSectionId: undefined,
        canReedit: undefined,
        needsTopic: undefined,
      },
      selected: false,
    };
  });

  const dupEdges: FlowEdge[] = edges
    .map((e) => {
      const source = idMap.get(e.source);
      const target = idMap.get(e.target);
      if (!source || !target) return null;
      return {
        ...e,
        id: newId("e"),
        source,
        target,
        selected: false,
      };
    })
    .filter(Boolean) as FlowEdge[];

  return { nodes: dupNodes, edges: dupEdges };
}
