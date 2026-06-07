import { useCallback, useRef, useState } from "react";
import type { FlowEdge, FlowNode } from "../types/flow";

const MAX_HISTORY = 50;

export type FlowSnapshot = {
  nodes: FlowNode[];
  edges: FlowEdge[];
};

function cloneSnapshot(nodes: FlowNode[], edges: FlowEdge[]): FlowSnapshot {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
  };
}

export function useFlowHistory() {
  const pastRef = useRef<FlowSnapshot[]>([]);
  const futureRef = useRef<FlowSnapshot[]>([]);
  const applyingRef = useRef(false);
  const [meta, setMeta] = useState({ canUndo: false, canRedo: false });

  const syncMeta = useCallback(() => {
    setMeta({
      canUndo: pastRef.current.length > 0,
      canRedo: futureRef.current.length > 0,
    });
  }, []);

  const record = useCallback(
    (nodes: FlowNode[], edges: FlowEdge[]) => {
      if (applyingRef.current) return;
      pastRef.current.push(cloneSnapshot(nodes, edges));
      if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
      futureRef.current = [];
      syncMeta();
    },
    [syncMeta],
  );

  const undo = useCallback(
    (current: FlowSnapshot): FlowSnapshot | null => {
      if (!pastRef.current.length) return null;
      futureRef.current.push(cloneSnapshot(current.nodes, current.edges));
      const prev = pastRef.current.pop()!;
      applyingRef.current = true;
      queueMicrotask(() => {
        applyingRef.current = false;
      });
      syncMeta();
      return prev;
    },
    [syncMeta],
  );

  const redo = useCallback(
    (current: FlowSnapshot): FlowSnapshot | null => {
      if (!futureRef.current.length) return null;
      pastRef.current.push(cloneSnapshot(current.nodes, current.edges));
      const next = futureRef.current.pop()!;
      applyingRef.current = true;
      queueMicrotask(() => {
        applyingRef.current = false;
      });
      syncMeta();
      return next;
    },
    [syncMeta],
  );

  const clear = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    syncMeta();
  }, [syncMeta]);

  return { record, undo, redo, clear, ...meta };
}
