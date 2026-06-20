import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  SelectionMode,
  addEdge,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { AlertTriangle, Link2Off, Loader2, Menu, Play, Printer, Redo2, Trash2, Undo2, Workflow, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MobileBottomBar from "./MobileBottomBar";
import ActiveRunStrip from "./ActiveRunStrip";
import NodeNavigator from "./NodeNavigator";
import StudioSteps, { type StudioStep } from "./StudioSteps";
import {
  fetchNodeTypes,
  fetchSettings,
  fetchTemplate,
  fetchWorkflowTemplate,
  fetchJob,
  fetchJobHistory,
  loadSharedWorkflow,
  pauseJob,
  reeditSection,
  resumeJob,
  startRun,
  subscribeJobEvents,
  type AppSettings,
  type JobHistoryItem,
  type ReeditMode,
} from "../api/client";
import { duplicateWorkflow } from "../utils/duplicateWorkflow";
import {
  clearNodeSelection,
  separateOverlappingSelected,
  selectedNodes,
} from "../utils/canvasSelection";
import { layoutTemplateNodes } from "../utils/layoutWorkflow";
import { useFlowHistory } from "../utils/useFlowHistory";
import { useAuth } from "../context/AuthContext";
import QualityBadge from "./QualityBadge";
import UserMenu from "./UserMenu";
import WelcomeGuide from "./WelcomeGuide";
import { estimateRun } from "../utils/runEstimate";
import { getStoredJobId, setStoredJobId, syncJobUrl } from "../utils/activeJobStorage";
import {
  getStoredActiveRunId,
  isActiveRunStatus,
  setStoredActiveRunId,
} from "../utils/activeRunStorage";
import { loadWorkflowDraft, saveWorkflowDraft, clearWorkflowDraft } from "../utils/workflowDraft";
import type {
  FlowEdge,
  FlowNode,
  FlowNodeData,
  JobStatus,
  LastReedit,
  NodeKind,
  ReeditProgress,
} from "../types/flow";
import PaperExportModal from "./PaperExportModal";
import RunConfirmModal from "./RunConfirmModal";
import RunPanel from "./RunPanel";
import Sidebar from "./Sidebar";
import WorkflowSaveLoad from "./WorkflowSaveLoad";
import AgentNode from "./nodes/AgentNode";
import SectionNode from "./nodes/SectionNode";
import TopicNode from "./nodes/TopicNode";
import { EDGE_ACTIVE, EDGE_COLOR, NODE_THEME } from "./nodes/nodeStyles";

function newNodeId(type: string) {
  return `${type}-${crypto.randomUUID().slice(0, 8)}`;
}

function defaultDataForType(type: NodeKind): FlowNodeData {
  switch (type) {
    case "topic":
      return {
        label: "Research Topic",
        topic: "",
        authors: [{ name: "", email: "" }],
      };
    case "section":
      return {
        label: "New Section",
        title: "New Section",
        purpose: "",
        includeFigure: false,
        figurePrompt: "",
        targetWords: 500,
      };
    case "outline":
      return { label: "Smart Outline" };
    case "bibliography":
      return { label: "Bibliography" };
    case "smart_sections":
      return { label: "Write All Sections" };
    case "abstract":
      return { label: "Abstract" };
    case "figures":
      return { label: "Figures", includeFigure: true, figurePrompt: "" };
    case "originality":
      return { label: "Uniqueness Pass" };
    case "compile":
      return { label: "Export PDF" };
    default:
      return { label: type };
  }
}

const nodeTypes = {
  topic: TopicNode,
  section: SectionNode,
  outline: AgentNode,
  bibliography: AgentNode,
  smart_sections: AgentNode,
  abstract: AgentNode,
  figures: AgentNode,
  originality: AgentNode,
  compile: AgentNode,
};

const defaultEdge = {
  type: "smoothstep" as const,
  animated: false,
  style: { stroke: EDGE_COLOR, strokeWidth: 2 },
};

const defaultEdgeOptions = {
  ...defaultEdge,
  selectable: true,
  focusable: true,
} as const;

/** Fit viewport once after the workflow loads — avoid `fitView` prop (re-runs every render). */
function FitViewOnce({ ready }: { ready: boolean }) {
  const { fitView } = useReactFlow();
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    const id = requestAnimationFrame(() => {
      fitView({ padding: 0.25, duration: 200 });
      done.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, [ready, fitView]);
  return null;
}

function FlowCanvasInner({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const { user, profile, pricing, refreshProfile, isAdmin } = useAuth();
  const { screenToFlowPosition, setCenter } = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);
  const [palette, setPalette] = useState<Awaited<ReturnType<typeof fetchNodeTypes>>>([]);
  const [running, setRunning] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [showPanel, setShowPanel] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [showRunConfirm, setShowRunConfirm] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [studioStep, setStudioStep] = useState<StudioStep>("build");
  const [lastJobId, setLastJobId] = useState<string | null>(null);
  // True once a full paper has finished — locks new runs; only section re-edits allowed.
  const [paperCompleted, setPaperCompleted] = useState(false);
  const [reeditProgress, setReeditProgress] = useState<ReeditProgress | null>(null);
  const [lastReedit, setLastReedit] = useState<LastReedit | null>(null);
  const [previewRevision, setPreviewRevision] = useState(1);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [currentStage, setCurrentStage] = useState<string | undefined>();
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [runHint, setRunHint] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [jobHistory, setJobHistory] = useState<JobHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const history = useFlowHistory();
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<FlowNode[]>([]);
  const edgesRef = useRef<FlowEdge[]>([]);
  const edgeReconnectSuccessful = useRef(true);
  const completedNodesRef = useRef<Set<string>>(new Set());
  const prevActiveRef = useRef<string | null>(null);
  const paperCompletedRef = useRef(paperCompleted);
  const applyWorkflowRef = useRef<
    (wfNodes: FlowNode[], wfEdges: FlowEdge[], opts?: { saveHistory?: boolean; clearHistory?: boolean; force?: boolean }) => void
  >(() => {});
  const linkNodesToJobRef = useRef<(job: JobStatus) => void>(() => {});
  const attachToJobRef = useRef<
    (jobId: string, options?: { restoreCanvas?: boolean; initialReconnect?: boolean }) => void
  >(() => {});
  const viewingJobIdRef = useRef<string | null>(null);
  const liveRunIdRef = useRef<string | null>(null);
  const sseCleanupRef = useRef<(() => void) | null>(null);
  const selectionSpreadKey = useRef("");
  const [viewingJobId, setViewingJobId] = useState<string | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);

  paperCompletedRef.current = paperCompleted;

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  const saveHistory = useCallback(() => {
    history.record(nodesRef.current, edgesRef.current);
  }, [history]);

  const applyExecutionState = useCallback(
    (activeId: string | null, completed: Set<string>) => {
      setNodes((nds) => {
        let changed = false;
        const next = nds.map((n) => {
          const executionStatus =
            n.id === activeId ? "running" : completed.has(n.id) ? "done" : "idle";
          if ((n.data as { executionStatus?: string }).executionStatus === executionStatus) {
            return n;
          }
          changed = true;
          return { ...n, data: { ...n.data, executionStatus } };
        });
        return changed ? next : nds;
      });
      setEdges((eds) => {
        let changed = false;
        const next = eds.map((e) => {
          const isActive = e.target === activeId;
          const isDone = completed.has(e.target);
          const stroke = isActive ? "#ff6d5a" : isDone ? "#10b981" : EDGE_COLOR;
          const strokeWidth = isActive ? 3 : 2;
          const animated = isActive || isDone;
          if (
            e.animated === animated
            && e.style?.stroke === stroke
            && e.style?.strokeWidth === strokeWidth
          ) {
            return e;
          }
          changed = true;
          return {
            ...e,
            animated,
            style: { stroke, strokeWidth },
          };
        });
        return changed ? next : eds;
      });
    },
    [setNodes, setEdges],
  );

  const resetExecutionState = useCallback(() => {
    completedNodesRef.current = new Set();
    prevActiveRef.current = null;
    setActiveNodeId(null);
    setCompletedCount(0);
    setCurrentStage(undefined);
    applyExecutionState(null, new Set());
  }, [applyExecutionState]);

  const restoreSnapshot = useCallback(
    (snapshot: { nodes: FlowNode[]; edges: FlowEdge[] }) => {
      setNodes(clearNodeSelection(snapshot.nodes));
      setEdges(snapshot.edges.map((e) => ({ ...e, ...defaultEdge, selectable: true, selected: false })) as FlowEdge[]);
      resetExecutionState();
    },
    [setNodes, setEdges, resetExecutionState],
  );

  const handleUndo = useCallback(() => {
    const snapshot = history.undo({ nodes: nodesRef.current, edges: edgesRef.current });
    if (snapshot) restoreSnapshot(snapshot);
  }, [history, restoreSnapshot]);

  const handleRedo = useCallback(() => {
    const snapshot = history.redo({ nodes: nodesRef.current, edges: edgesRef.current });
    if (snapshot) restoreSnapshot(snapshot);
  }, [history, restoreSnapshot]);

  const handleExecutionEvent = useCallback(
    (ev: Record<string, unknown>) => {
      const nodeId = typeof ev.node_id === "string" ? ev.node_id : null;
      const stage = typeof ev.stage === "string" ? ev.stage : "";
      if (!nodeId) return;

      if (stage === "skipped") {
        completedNodesRef.current.add(nodeId);
        setCompletedCount(completedNodesRef.current.size);
        applyExecutionState(null, completedNodesRef.current);
        return;
      }

      if (prevActiveRef.current && prevActiveRef.current !== nodeId) {
        completedNodesRef.current.add(prevActiveRef.current);
      }
      prevActiveRef.current = nodeId;
      setActiveNodeId(nodeId);
      setCompletedCount(completedNodesRef.current.size);
      if (stage) setCurrentStage(stage);
      applyExecutionState(nodeId, completedNodesRef.current);
    },
    [applyExecutionState],
  );

  const finishExecutionState = useCallback(() => {
    if (prevActiveRef.current) {
      completedNodesRef.current.add(prevActiveRef.current);
    }
    setActiveNodeId(null);
    setCompletedCount(completedNodesRef.current.size);
    applyExecutionState(null, completedNodesRef.current);
  }, [applyExecutionState]);

  const linkNodesToJob = useCallback(
    (job: JobStatus) => {
      const map = job.node_section_map ?? {};
      const limits = job.reedit_limits ?? {};
      const parentId = job.id.replace(/-re-.*$/, "") || job.id;
      setLastJobId(parentId);
      setNodes((nds) =>
        nds.map((n) => {
          if (n.type !== "section") return n;
          const sid = map[n.id];
          return {
            ...n,
            data: {
              ...n.data,
              linkedJobId: parentId,
              linkedSectionId: sid,
              canReedit: Boolean(sid),
              reeditLimit: limits[n.id],
            },
          };
        }),
      );
    },
    [setNodes],
  );
  linkNodesToJobRef.current = linkNodesToJob;

  const onJobCompleted = useCallback(
    (j: JobStatus, opts?: { fromReedit?: boolean }) => {
      if (liveRunIdRef.current === j.id) {
        liveRunIdRef.current = null;
        setStoredActiveRunId(null);
      }
      setJob(j);
      setRunning(false);
      setRunStartedAt(null);
      if (j.status === "completed") {
        finishExecutionState();
        if (opts?.fromReedit) {
          setReeditProgress(null);
          const compare = j.last_reedit ?? j.result?.last_reedit ?? null;
          if (compare) setLastReedit(compare);
          setPreviewRevision(j.revision ?? j.result?.revision ?? 1);
        } else {
          linkNodesToJob(j);
          const pid = j.result?.parent_job_id ?? j.id;
          setLastJobId(pid.replace(/-re-.*$/, ""));
          setPreviewRevision(j.revision ?? j.result?.revision ?? 1);
          setLastReedit(null);
          setShowExport(true);
          setPaperCompleted(true);
        }
      } else if (j.status === "paused") {
        finishExecutionState();
        setRunHint("Paused — resume from the run panel when ready.");
      } else if (opts?.fromReedit) {
        setReeditProgress(null);
      }
    },
    [finishExecutionState, linkNodesToJob],
  );

  const handleReedit = useCallback(
    async (nodeId: string, jobId: string, mode: ReeditMode = "rewrite") => {
      const sectionNode = nodes.find((n) => n.id === nodeId);
      const sectionTitle =
        (sectionNode?.data as { title?: string; label?: string })?.title ||
        (sectionNode?.data as { label?: string })?.label ||
        "section";

      const startMessage =
        mode === "deai"
          ? "Removing AI-sounding text…"
          : mode === "figure"
            ? "Generating image…"
            : "Starting section re-edit…";

      setShowPanel(true);
      setShowExport(true);
      setRunning(true);
      setReeditProgress({
        active: true,
        nodeId,
        sectionTitle,
        message: startMessage,
        mode,
      });
      resetExecutionState();
      try {
        const reeditJobId = await reeditSection(jobId, nodeId, nodes, edges, mode);
        let lastJobFetch = 0;
        subscribeJobEvents(
          reeditJobId,
          (ev) => {
            handleExecutionEvent(ev);
            const stage = typeof ev.stage === "string" ? ev.stage : "";
            const message = typeof ev.message === "string" ? ev.message : "Working…";
            setReeditProgress((prev) =>
              prev?.active
                ? { ...prev, stage, message }
                : prev,
            );
            const now = Date.now();
            if (now - lastJobFetch > 2000) {
              lastJobFetch = now;
              fetchJob(reeditJobId).then(setJob).catch(() => {});
            }
          },
          () => {
            fetchJob(jobId)
              .then((parent) => onJobCompleted(parent, { fromReedit: true }))
              .catch(() => {
                setRunning(false);
                setReeditProgress(null);
              });
          },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Re-edit failed";
        alert(msg);
        setRunning(false);
        setReeditProgress(null);
        if (jobId) {
          fetchJob(jobId)
            .then((j) => {
              setJob(j);
              if (j.reedit_limits) {
                setNodes((nds) =>
                  nds.map((n) => {
                    if (n.type !== "section") return n;
                    const lim = j.reedit_limits?.[n.id];
                    if (!lim) return n;
                    return { ...n, data: { ...n.data, reeditLimit: lim } };
                  }),
                );
              }
            })
            .catch(() => {});
        }
      }
    },
    [nodes, edges, resetExecutionState, handleExecutionEvent, onJobCompleted],
  );

  useEffect(() => {
    const handler = (e: Event) => {
      const { nodeId, jobId, mode } = (e as CustomEvent).detail as {
        nodeId: string;
        jobId: string;
        mode?: ReeditMode;
      };
      if (nodeId && jobId) handleReedit(nodeId, jobId, mode ?? "rewrite");
    };
    window.addEventListener("paper-reedit", handler);
    return () => window.removeEventListener("paper-reedit", handler);
  }, [handleReedit]);

  const applyWorkflow = useCallback(
    (wfNodes: FlowNode[], wfEdges: FlowEdge[], opts?: { saveHistory?: boolean; clearHistory?: boolean; force?: boolean }) => {
      if (paperCompletedRef.current && !opts?.force) {
        setRunHint("Start a new paper before loading another workflow.");
        setShowPanel(true);
        return;
      }
      if (opts?.saveHistory !== false && nodesRef.current.length > 0) {
        saveHistory();
      }
      setNodes(layoutTemplateNodes(wfNodes));
      setEdges(wfEdges.map((e) => ({ ...e, ...defaultEdge, selectable: true, selected: false })) as FlowEdge[]);
      resetExecutionState();
      if (!opts?.force) {
        setPaperCompleted(false);
      }
      if (opts?.clearHistory) history.clear();
    },
    [setNodes, setEdges, resetExecutionState, saveHistory, history],
  );
  applyWorkflowRef.current = applyWorkflow;

  useEffect(() => {
    setNodes((nds) =>
      nds.map((n) =>
        n.type === "topic"
          ? { ...n, data: { ...n.data, topicLocked: running } }
          : n,
      ),
    );
  }, [running, setNodes]);

  useEffect(() => {
    if (!job?.reedit_limits) return;
    const limits = job.reedit_limits;
    setNodes((nds) =>
      nds.map((n) => {
        if (n.type !== "section") return n;
        const lim = limits[n.id];
        if (!lim) return n;
        return { ...n, data: { ...n.data, reeditLimit: lim } };
      }),
    );
  }, [job?.reedit_limits, setNodes]);

  useEffect(() => {
    if (!paperCompleted) return;

    const tick = window.setInterval(() => {
      setNodes((nds) => {
        let changed = false;
        const next = nds.map((n) => {
          if (n.type !== "section") return n;
          const lim = (n.data as {
            reeditLimit?: { retry_after_seconds?: number; remaining?: number; allowed?: boolean; max?: number; used?: number; cooldown_seconds?: number };
          }).reeditLimit;
          if (!lim || (lim.retry_after_seconds ?? 0) <= 0) return n;
          const nextSec = (lim.retry_after_seconds ?? 0) - 1;
          changed = true;
          return {
            ...n,
            data: {
              ...n.data,
              reeditLimit: {
                ...lim,
                retry_after_seconds: nextSec,
                allowed: nextSec <= 0 && (lim.remaining ?? 0) > 0,
              },
            },
          };
        });
        return changed ? next : nds;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [paperCompleted, setNodes]);

  useEffect(() => {
    if (!canvasReady || nodes.length === 0) return;
    const topicNode = nodes.find((n) => n.type === "topic");
    const topic = String((topicNode?.data as { topic?: string })?.topic ?? "").trim();
    const timer = window.setTimeout(() => {
      saveWorkflowDraft(nodes, edges, { jobId: lastJobId, topic: topic || null });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [nodes, edges, canvasReady, lastJobId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get("share");

    let cancelled = false;

    const loadInitial = async () => {
      const [tpl, types, settings] = await Promise.all([
        fetchTemplate(),
        fetchNodeTypes(),
        fetchSettings(),
      ]);
      if (cancelled) return;
      setPalette(types);
      setAppSettings(settings);

      if (shareId) {
        try {
          const shared = await loadSharedWorkflow(shareId);
          applyWorkflowRef.current(shared.nodes as FlowNode[], shared.edges as FlowEdge[], {
            saveHistory: false,
            clearHistory: true,
          });
        } catch {
          applyWorkflowRef.current(tpl.nodes as FlowNode[], tpl.edges as FlowEdge[], {
            saveHistory: false,
            clearHistory: true,
          });
        }
      } else {
        const draft = loadWorkflowDraft();
        if (draft?.nodes?.length) {
          applyWorkflowRef.current(draft.nodes as FlowNode[], draft.edges as FlowEdge[], {
            saveHistory: false,
            clearHistory: true,
          });
          if (draft.jobId) setLastJobId(draft.jobId);
        } else {
          applyWorkflowRef.current(tpl.nodes as FlowNode[], tpl.edges as FlowEdge[], {
            saveHistory: false,
            clearHistory: true,
          });
        }
      }
      setCanvasReady(true);

      const openJob = params.get("job") || getStoredJobId();
      if (openJob) {
        attachToJobRef.current(openJob, { restoreCanvas: true, initialReconnect: true });
      }
      fetchJobHistory()
        .then((rows) => {
          if (!cancelled) setJobHistory(rows);
        })
        .catch(() => {});
    };

    loadInitial().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const onSelectionChange = useCallback(
    (params: OnSelectionChangeParams) => {
      if (params.nodes.length < 2) {
        selectionSpreadKey.current = "";
        return;
      }
      const ids = new Set(params.nodes.map((n) => n.id));
      const key = [...ids].sort().join(",");
      if (selectionSpreadKey.current === key) return;
      selectionSpreadKey.current = key;
      setNodes((nds) => {
        const next = separateOverlappingSelected(nds, ids);
        return next === nds ? nds : next;
      });
    },
    [setNodes],
  );

  const selected = useMemo(() => selectedNodes(nodes), [nodes]);
  const selectedEdgeList = useMemo(() => edges.filter((e) => e.selected), [edges]);
  const hasSelection = selected.length > 0 || selectedEdgeList.length > 0;

  const onConnect = useCallback(
    (conn: Connection) => {
      if (running) return;
      saveHistory();
      setEdges((eds) =>
        addEdge(
          { ...conn, ...defaultEdge, selectable: true, style: { stroke: EDGE_ACTIVE, strokeWidth: 2 } },
          eds,
        ),
      );
    },
    [setEdges, saveHistory, running],
  );

  const onReconnectStart = useCallback(() => {
    edgeReconnectSuccessful.current = false;
  }, []);

  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      edgeReconnectSuccessful.current = true;
      saveHistory();
      setEdges((eds) => reconnectEdge(oldEdge, newConnection, eds));
    },
    [setEdges, saveHistory],
  );

  const onReconnectEnd = useCallback(
    (_: unknown, edge: Edge) => {
      if (!edgeReconnectSuccessful.current) {
        saveHistory();
        setEdges((eds) => eds.filter((e) => e.id !== edge.id));
      }
      edgeReconnectSuccessful.current = true;
    },
    [setEdges, saveHistory],
  );

  const onBeforeDelete = useCallback(async () => {
    saveHistory();
    return true;
  }, [saveHistory]);

  const dragHistorySaved = useRef(false);

  const markDragHistory = useCallback(() => {
    if (!dragHistorySaved.current) {
      saveHistory();
      dragHistorySaved.current = true;
    }
  }, [saveHistory]);

  const clearDragHistory = useCallback(() => {
    dragHistorySaved.current = false;
  }, []);

  const onNodeDragStart = useCallback(() => {
    markDragHistory();
  }, [markDragHistory]);

  const onNodeDragStop = useCallback(() => {
    clearDragHistory();
  }, [clearDragHistory]);

  const onSelectionDragStart = useCallback(() => {
    markDragHistory();
  }, [markDragHistory]);

  const onSelectionDragStop = useCallback(() => {
    clearDragHistory();
  }, [clearDragHistory]);

  const deleteSelected = useCallback(() => {
    const nodeIds = new Set(selected.map((n) => n.id));
    const edgeIds = new Set(selectedEdgeList.map((e) => e.id));
    if (!nodeIds.size && !edgeIds.size) return;

    saveHistory();
    setNodes((nds) => nds.filter((n) => !nodeIds.has(n.id)));
    setEdges((eds) =>
      eds.filter(
        (e) =>
          !edgeIds.has(e.id) && !nodeIds.has(e.source) && !nodeIds.has(e.target),
      ),
    );
  }, [selected, selectedEdgeList, setNodes, setEdges, saveHistory]);

  const selectAllNodes = useCallback(() => {
    setNodes((nds) => nds.map((n) => ({ ...n, selected: true })));
    setEdges((eds) => eds.map((e) => ({ ...e, selected: false })));
  }, [setNodes, setEdges]);

  const disconnectSelectedEdges = useCallback(() => {
    if (!selectedEdgeList.length) return;
    saveHistory();
    const ids = new Set(selectedEdgeList.map((e) => e.id));
    setEdges((eds) => eds.filter((e) => !ids.has(e.id)));
  }, [selectedEdgeList, setEdges, saveHistory]);

  const onLoadWorkflow = useCallback(
    async (templateId: string) => {
      const wf = await fetchWorkflowTemplate(templateId);
      applyWorkflow(wf.nodes as FlowNode[], wf.edges as FlowEdge[]);
    },
    [applyWorkflow],
  );

  const onDuplicateWorkflow = useCallback(() => {
    if (paperCompleted) {
      setRunHint("Start a new paper before duplicating the workflow.");
      setShowPanel(true);
      return;
    }
    saveHistory();
    const dup = duplicateWorkflow(nodes, edges, { x: 80, y: 80 });
    setNodes((nds) => [...nds, ...dup.nodes]);
    setEdges((eds) => [
      ...eds,
      ...dup.edges.map((e) => ({ ...e, ...defaultEdge, selectable: true })) as FlowEdge[],
    ]);
  }, [nodes, edges, setNodes, setEdges, saveHistory, paperCompleted]);

  const onAddNode = useCallback(
    (type: NodeKind, position?: { x: number; y: number }) => {
      if (running) return;
      if (
        !isAdmin &&
        type === "topic" &&
        nodesRef.current.some((n) => n.type === "topic")
      ) {
        setRunHint("One paper = one topic. Add Section nodes for each chapter.");
        setShowPanel(false);
        return;
      }
      if (paperCompleted && type === "topic") {
        setRunHint("Topic is locked for this paper. Use Start new paper for a different topic.");
        setShowPanel(true);
        return;
      }
      saveHistory();
      const id = newNodeId(type);
      const pos = position ?? { x: 120 + Math.random() * 400, y: 80 + Math.random() * 320 };
      setNodes((nds) => [
        ...nds,
        { id, type, position: pos, data: defaultDataForType(type) },
      ]);
    },
    [setNodes, saveHistory, paperCompleted, isAdmin, running],
  );

  const onAddSectionPreset = useCallback(
    (
      preset: { title: string; purpose: string; targetWords: number; includeFigure: boolean },
      position?: { x: number; y: number },
    ) => {
      if (running) return;
      saveHistory();
      const id = newNodeId("section");
      const pos = position ?? { x: 120 + Math.random() * 400, y: 80 + Math.random() * 320 };
      setNodes((nds) => [
        ...nds,
        {
          id,
          type: "section",
          position: pos,
          data: {
            label: preset.title,
            title: preset.title,
            purpose: preset.purpose,
            includeFigure: preset.includeFigure,
            figurePrompt: "",
            targetWords: preset.targetWords,
          },
        },
      ]);
    },
    [setNodes, saveHistory, running],
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("application/paperflow")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (running) {
        setRunHint("Pause or finish the run before editing the workflow.");
        return;
      }
      const raw = e.dataTransfer.getData("application/paperflow");
      if (!raw) return;
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      try {
        const payload = JSON.parse(raw) as
          | { kind: "node"; type: NodeKind }
          | { kind: "preset"; preset: { title: string; purpose: string; targetWords: number; includeFigure: boolean } };
        if (payload.kind === "node") onAddNode(payload.type, position);
        else if (payload.kind === "preset") onAddSectionPreset(payload.preset, position);
      } catch {
        /* ignore malformed drops */
      }
    },
    [running, screenToFlowPosition, onAddNode, onAddSectionPreset],
  );

  const flagTopicValidation = useCallback(
    (needs: boolean) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.type === "topic" ? { ...n, data: { ...n.data, needsTopic: needs } } : n,
        ),
      );
    },
    [setNodes],
  );

  const refreshJobHistory = useCallback(() => {
    setHistoryLoading(true);
    return fetchJobHistory()
      .then((rows) => {
        setJobHistory(rows);
        return rows;
      })
      .catch(() => {
        setJobHistory([]);
        return [] as JobHistoryItem[];
      })
      .finally(() => setHistoryLoading(false));
  }, []);

  const stopLiveSubscription = useCallback(() => {
    sseCleanupRef.current?.();
    sseCleanupRef.current = null;
  }, []);

  const subscribeToJob = useCallback(
    (jobId: string) => {
      if (liveRunIdRef.current === jobId && sseCleanupRef.current) {
        return;
      }
      stopLiveSubscription();
      liveRunIdRef.current = jobId;
      setStoredActiveRunId(jobId);

      let lastJobFetch = 0;
      sseCleanupRef.current = subscribeJobEvents(
        jobId,
        (ev) => {
          if (viewingJobIdRef.current === jobId) {
            handleExecutionEvent(ev);
            const now = Date.now();
            if (now - lastJobFetch > 2000) {
              lastJobFetch = now;
              fetchJob(jobId).then(setJob).catch(() => {});
            }
          }
          refreshJobHistory();
        },
        () => {
          if (liveRunIdRef.current === jobId) {
            liveRunIdRef.current = null;
            setStoredActiveRunId(null);
          }
          fetchJob(jobId).then((j) => {
            if (viewingJobIdRef.current === jobId) {
              onJobCompleted(j);
            } else {
              refreshJobHistory();
            }
          });
        },
      );
      if (viewingJobIdRef.current === jobId) {
        fetchJob(jobId).then(setJob).catch(() => {});
      }
    },
    [handleExecutionEvent, onJobCompleted, refreshJobHistory, stopLiveSubscription],
  );

  const attachToJob = useCallback(
    async (
      jobId: string,
      options?: { restoreCanvas?: boolean; initialReconnect?: boolean },
    ) => {
      const restoreCanvas = options?.restoreCanvas ?? false;
      const initialReconnect = options?.initialReconnect ?? false;
      setShowPanel(true);
      setRunHint(null);
      try {
        const j = await fetchJob(jobId);
        const parentId = jobId.replace(/-(re|fix)-.*$/, "") || jobId;
        setLastJobId(parentId);
        setViewingJobId(parentId);
        viewingJobIdRef.current = parentId;
        setJob(j);
        setStoredJobId(parentId);
        syncJobUrl(parentId);

        const draft = loadWorkflowDraft();
        let shouldRestoreCanvas = false;
        if (restoreCanvas && j.flow_nodes && j.flow_nodes.length > 0) {
          if (initialReconnect) {
            shouldRestoreCanvas = !draft?.nodes?.length;
          } else {
            shouldRestoreCanvas = true;
          }
        }

        if (shouldRestoreCanvas) {
          applyWorkflowRef.current(
            j.flow_nodes as FlowNode[],
            (j.flow_edges ?? []) as FlowEdge[],
            { saveHistory: false, clearHistory: true },
          );
          saveWorkflowDraft(
            j.flow_nodes as FlowNode[],
            (j.flow_edges ?? []) as FlowEdge[],
            { jobId: parentId, topic: j.topic ?? null },
          );
        }

        const isActive = isActiveRunStatus(j.status);

        if (isActive) {
          setRunning(true);
          setRunStartedAt(Date.now());
          subscribeToJob(jobId);
          if (shouldRestoreCanvas) {
            resetExecutionState();
            const done = new Set(j.completed_node_ids ?? []);
            completedNodesRef.current = done;
            setCompletedCount(done.size);
            applyExecutionState(null, done);
          }
        } else if (j.status === "completed") {
          setRunning(false);
          setRunStartedAt(null);
          if (shouldRestoreCanvas) {
            setPaperCompleted(true);
            finishExecutionState();
            linkNodesToJob(j);
            setPreviewRevision(j.revision ?? j.result?.revision ?? 1);
          }
        } else if (j.status === "failed" && j.can_resume) {
          setRunning(false);
          setRunStartedAt(null);
          if (shouldRestoreCanvas) {
            resetExecutionState();
            const done = new Set(j.completed_node_ids ?? []);
            completedNodesRef.current = done;
            setCompletedCount(done.size);
            applyExecutionState(null, done);
          }
        } else {
          setRunning(false);
          setRunStartedAt(null);
        }
        if (!shouldRestoreCanvas && j.flow_nodes?.length) {
          setRunHint("Viewing this run — your canvas draft is unchanged.");
        }

        refreshJobHistory();
      } catch {
        setRunHint("Could not open that run.");
      }
    },
    [
      subscribeToJob,
      resetExecutionState,
      applyExecutionState,
      finishExecutionState,
      linkNodesToJob,
      refreshJobHistory,
    ],
  );
  attachToJobRef.current = attachToJob;

  useEffect(() => {
    if (!canvasReady) return;
    refreshJobHistory().then((rows) => {
      const active = rows.filter((r) => isActiveRunStatus(r.status));
      if (active.length === 0) return;
      if (liveRunIdRef.current) return;
      const stored = getStoredActiveRunId();
      const pick =
        (stored && active.some((r) => r.id === stored) && stored) ||
        active[0].id;
      attachToJobRef.current(pick, { restoreCanvas: false, initialReconnect: true });
    });
    const id = window.setInterval(() => {
      refreshJobHistory();
    }, 10000);
    return () => window.clearInterval(id);
  }, [canvasReady, refreshJobHistory]);

  useEffect(() => {
    return () => stopLiveSubscription();
  }, [stopLiveSubscription]);

  const onRun = useCallback(async () => {
    const topicNode = nodes.find((n) => n.type === "topic");
    const topic = String((topicNode?.data as { topic?: string })?.topic ?? "").trim();
    if (!topic) {
      setRunError(
        topicNode
          ? "Your Research Topic node is empty — type a topic before executing."
          : "Add a Research Topic node and enter a topic before executing.",
      );
      flagTopicValidation(true);
      setShowPanel(true);
      return;
    }
    setRunError(null);
    flagTopicValidation(false);
    setRunHint(null);
    setShowPanel(true);
    setRunning(true);
    setJob(null);
    setRunStartedAt(Date.now());
    resetExecutionState();
    try {
      const jobId = await startRun(nodes, edges, notifyEmail || null, referralCode || null);
      setLastJobId(jobId);
      setStoredJobId(jobId);
      syncJobUrl(jobId);
      subscribeToJob(jobId);
      refreshProfile();
      refreshJobHistory();
    } catch (err) {
      setJob({
        id: "",
        status: "failed",
        events: [],
        error: err instanceof Error ? err.message : "Run failed",
      });
      setRunning(false);
      resetExecutionState();
    }
  }, [nodes, edges, notifyEmail, referralCode, resetExecutionState, subscribeToJob, flagTopicValidation, refreshProfile, refreshJobHistory]);

  // Open the pre-run confirmation popup (cost + discount) instead of running directly.
  const requestRun = useCallback(() => {
    const topicNode = nodesRef.current.find((n) => n.type === "topic");
    const topic = String((topicNode?.data as { topic?: string })?.topic ?? "").trim();
    if (!topic) {
      setRunError(
        topicNode
          ? "Your Research Topic node is empty — type a topic before executing."
          : "Add a Research Topic node and enter a topic before executing.",
      );
      flagTopicValidation(true);
      // Bring the offending node into view so the pulsing highlight is visible.
      if (topicNode) {
        const w = (topicNode as { measured?: { width?: number }; width?: number }).measured?.width
          ?? (topicNode as { width?: number }).width ?? 260;
        const h = (topicNode as { measured?: { height?: number }; height?: number }).measured?.height
          ?? (topicNode as { height?: number }).height ?? 160;
        setCenter(topicNode.position.x + w / 2, topicNode.position.y + h / 2, {
          zoom: 1.1,
          duration: 500,
        });
      }
      return;
    }
    setRunError(null);
    setRunHint(null);
    setShowRunConfirm(true);
  }, [flagTopicValidation, setCenter]);

  const confirmRun = useCallback(() => {
    setShowRunConfirm(false);
    onRun();
  }, [onRun]);

  const onResume = useCallback(async () => {
    if (!job?.id || !job.can_resume) return;
    setShowPanel(true);
    setRunning(true);
    setRunStartedAt(Date.now());
    const done = new Set(job.completed_node_ids ?? []);
    completedNodesRef.current = done;
    setCompletedCount(done.size);
    prevActiveRef.current = null;
    setActiveNodeId(null);
    applyExecutionState(null, done);
    try {
      await resumeJob(job.id, nodes, edges, notifyEmail || null);
      setLastJobId(job.id);
      subscribeToJob(job.id);
    } catch (err) {
      setJob({
        ...job,
        status: "failed",
        error: err instanceof Error ? err.message : "Resume failed",
      });
      setRunning(false);
    }
  }, [job, nodes, edges, notifyEmail, applyExecutionState, subscribeToJob]);

  const onPause = useCallback(async () => {
    const id = liveRunIdRef.current ?? viewingJobId ?? job?.id ?? lastJobId;
    if (!id) return;
    try {
      await pauseJob(id);
      setRunHint("Pausing — will stop cleanly after the current step…");
    } catch (err) {
      setRunHint(err instanceof Error ? err.message : "Could not pause this run.");
    }
  }, [viewingJobId, job?.id, lastJobId]);

  const onNewPaper = useCallback(() => {
    // Unlock and clear the finished run so the user can enter a new topic.
    // Keeps the node layout so the same workflow can be reused on a fresh topic.
    setPaperCompleted(false);
    setJob(null);
    setLastJobId(null);
    setStoredJobId(null);
    syncJobUrl(null);
    clearWorkflowDraft();
    stopLiveSubscription();
    liveRunIdRef.current = null;
    setStoredActiveRunId(null);
    setViewingJobId(null);
    viewingJobIdRef.current = null;
    setLastReedit(null);
    setShowExport(false);
    setRunHint(null);
    setReeditProgress(null);
    resetExecutionState();
    setNodes((nds) =>
      nds.map((n) =>
        n.type === "topic" ? { ...n, data: { ...n.data, topic: "" } } : n,
      ),
    );
    setShowPanel(true);
  }, [resetExecutionState, setNodes, stopLiveSubscription]);

  const canvasTopic = useMemo(() => {
    const t = nodes.find((n) => n.type === "topic");
    return String((t?.data as { topic?: string })?.topic ?? "").trim() || null;
  }, [nodes]);

  const sortedJobHistory = useMemo(() => {
    return [...jobHistory].sort((a, b) => {
      const aLive = isActiveRunStatus(a.status) ? 1 : 0;
      const bLive = isActiveRunStatus(b.status) ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      return 0;
    });
  }, [jobHistory]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const inField =
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.isContentEditable;
      if (inField) return;

      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "a") {
        e.preventDefault();
        selectAllNodes();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selected.length || selectedEdgeList.length) {
          e.preventDefault();
          deleteSelected();
        }
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !running) {
        e.preventDefault();
        requestRun();
      }
    },
    [selected, selectedEdgeList, deleteSelected, selectAllNodes, running, requestRun, handleUndo, handleRedo],
  );

  const runEstimate = useMemo(() => estimateRun(nodes, appSettings), [nodes, appSettings]);
  const topicEmpty = useMemo(() => {
    const t = nodes.find((n) => n.type === "topic");
    return !String((t?.data as { topic?: string })?.topic ?? "").trim();
  }, [nodes]);
  const hasTopicNode = useMemo(() => nodes.some((n) => n.type === "topic"), [nodes]);

  // Clear the empty-topic error once the user fills the topic in.
  useEffect(() => {
    if (!topicEmpty && runError) {
      setRunError(null);
      flagTopicValidation(false);
    }
  }, [topicEmpty, runError, flagTopicValidation]);

  // Auto-dismiss the error toast after a few seconds.
  useEffect(() => {
    if (!runError) return;
    const t = window.setTimeout(() => setRunError(null), 6000);
    return () => window.clearTimeout(t);
  }, [runError]);

  const minimapNodeColor = useCallback((node: Node) => {
    const kind = node.type as NodeKind;
    return NODE_THEME[kind]?.accent ?? "#94a3b8";
  }, []);

  const sectionCount = useMemo(() => nodes.filter((n) => n.type === "section").length, [nodes]);
  const runNodeSteps = useMemo(
    () =>
      nodes.map((n) => {
        const d = n.data as { title?: string; label?: string; topic?: string };
        return {
          id: n.id,
          type: n.type,
          label:
            d.title ||
            d.label ||
            (n.type === "topic" ? String(d.topic || "Research Topic") : "") ||
            String(n.type || "Node"),
        };
      }),
    [nodes],
  );
  const completedNodeIdsList = useMemo(
    () => job?.completed_node_ids ?? Array.from(completedNodesRef.current),
    [job?.completed_node_ids, completedCount],
  );
  const activeNode = useMemo(
    () => nodes.find((n) => n.id === activeNodeId),
    [nodes, activeNodeId],
  );
  const activeLabel =
    (activeNode?.data as { label?: string; title?: string })?.title ||
    (activeNode?.data as { label?: string })?.label ||
    null;

  const handleStudioStep = useCallback(
    (step: StudioStep) => {
      setStudioStep(step);
      if (step === "build") {
        setSidebarOpen(true);
        return;
      }
      if (step === "run") {
        setShowPanel(true);
        setSidebarOpen(false);
        return;
      }
      if (step === "preview") {
        setShowExport(true);
        setSidebarOpen(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (running) setStudioStep("run");
    else if (paperCompleted) setStudioStep("preview");
  }, [running, paperCompleted]);

  const sidebar = (
    <Sidebar
      nodeTypes={palette}
      hasTopicNode={hasTopicNode}
      isAdmin={isAdmin}
      onAddNode={onAddNode}
      onAddSectionPreset={onAddSectionPreset}
      onLoadWorkflow={onLoadWorkflow}
      estimateLabel={runEstimate.label}
      locked={running}
      onClose={() => setSidebarOpen(false)}
    />
  );

  return (
    <div className="flex h-[100dvh] w-screen overflow-hidden bg-canvas">
      <div className="hidden shrink-0 lg:flex">{sidebar}</div>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close build panel"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebar}</div>
        </div>
      )}

      <div
        ref={canvasRef}
        className="relative flex flex-1 flex-col outline-none"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <header className="panel z-10 flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 shadow-panel sm:px-5 lg:flex-nowrap">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-gray-200 bg-white p-2 text-gray-600 shadow-sm lg:hidden"
              aria-label="Open build panel"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-n8n-coral to-orange-400 shadow-sm">
              <Workflow className="h-[18px] w-[18px] text-white" strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-gray-800 sm:text-[15px]">Paper Flow</h1>
              {running && activeLabel ? (
                <p className="flex items-center gap-1.5 truncate text-[10px] font-semibold text-n8n-coral">
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  Running: {activeLabel}
                </p>
              ) : (
                <p className="hidden truncate text-[10px] text-gray-400 sm:flex sm:items-center sm:gap-1.5">
                  <Zap className="h-3 w-3 shrink-0" />
                  {nodes.length} nodes · {sectionCount} sections
                </p>
              )}
            </div>
            <div className="hidden md:block">
              <QualityBadge settings={appSettings} />
            </div>
          </div>

            <div className="order-3 flex w-full justify-center lg:order-2 lg:w-auto">
            <StudioSteps
              active={studioStep}
              previewReady={paperCompleted || Boolean(lastJobId)}
              onChange={handleStudioStep}
            />
          </div>

          <div className="order-2 flex shrink-0 items-center gap-1.5 sm:gap-2 lg:order-3">
            {!running && (
              <span
                className="hidden rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-1 text-[10px] font-medium text-gray-500 lg:inline"
                title="Quality mode — longer runs are expected"
              >
                {runEstimate.label}
              </span>
            )}
            {runHint && (
              <span className="hidden max-w-[180px] truncate rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 xl:inline">
                {runHint}
              </span>
            )}
            {hasSelection && (
              <div className="hidden items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 shadow-sm md:flex">
                <span className="px-1 text-[10px] font-medium text-gray-400">
                  {selected.length
                    ? `${selected.length} node${selected.length === 1 ? "" : "s"} selected`
                    : `${selectedEdgeList.length} link${selectedEdgeList.length === 1 ? "" : "s"} selected`}
                </span>
                {selectedEdgeList.length > 0 && (
                  <button
                    type="button"
                    onClick={disconnectSelectedEdges}
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
                  >
                    <Link2Off className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                )}
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            )}
            <div className="hidden items-center gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5 shadow-sm sm:flex">
              <button
                type="button"
                title="Undo (Ctrl+Z)"
                disabled={!history.canUndo || running}
                onClick={handleUndo}
                className="flex items-center rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Redo (Ctrl+Shift+Z)"
                disabled={!history.canRedo || running}
                onClick={handleRedo}
                className="flex items-center rounded-md p-1.5 text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="hidden items-center gap-1.5 xl:flex">
              <WorkflowSaveLoad
                nodes={nodes}
                edges={edges}
                onDuplicate={onDuplicateWorkflow}
                onLoad={(n, e) => applyWorkflow(n, e)}
              />
            </div>
            <button
              type="button"
              onClick={() => setShowExport(true)}
              className="hidden items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm transition hover:bg-gray-50 sm:flex"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPanel((v) => !v)}
              className="hidden rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm transition hover:bg-gray-50 md:inline-flex"
            >
              {showPanel ? "Hide run" : "Run panel"}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={requestRun}
              className="btn-n8n hidden items-center gap-1.5 rounded-lg px-4 py-2 text-sm shadow-sm disabled:opacity-60 lg:inline-flex"
            >
              <Play className="h-3.5 w-3.5" fill="currentColor" />
              {running ? "Executing…" : "Execute"}
            </button>
            <UserMenu
              onAdmin={onOpenAdmin}
              referralCode={referralCode}
              onReferralCodeChange={setReferralCode}
              running={running}
            />
          </div>
        </header>

        <ActiveRunStrip
          runs={jobHistory}
          viewingJobId={viewingJobId}
          canvasTopic={canvasTopic}
          isAdmin={isAdmin}
          onOpenRun={(id) => attachToJob(id, { restoreCanvas: false })}
        />

        <div className="relative min-h-0 flex-1 pb-[4.5rem] lg:pb-0">
          <WelcomeGuide topicEmpty={topicEmpty && !running} onLoadLinear={() => onLoadWorkflow("quality-linear")} />
          {runError && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-30 flex w-[min(92vw,460px)] -translate-x-1/2 justify-center">
              <div
                role="alert"
                className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 shadow-lg ring-1 ring-red-100"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                <p className="text-[12px] font-semibold leading-snug text-red-700">{runError}</p>
                <button
                  type="button"
                  onClick={() => setRunError(null)}
                  className="-mr-1 -mt-0.5 rounded-md p-1 text-red-400 transition hover:bg-red-100 hover:text-red-600"
                  aria-label="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onSelectionChange={onSelectionChange}
            onReconnectStart={onReconnectStart}
            onReconnect={onReconnect}
            onReconnectEnd={onReconnectEnd}
            onBeforeDelete={onBeforeDelete}
            onNodeDragStart={onNodeDragStart}
            onNodeDragStop={onNodeDragStop}
            onSelectionDragStart={onSelectionDragStart}
            onSelectionDragStop={onSelectionDragStop}
            onPaneClick={() => canvasRef.current?.focus()}
            onDrop={onDrop}
            onDragOver={onDragOver}
            nodeTypes={nodeTypes}
            nodesDraggable={!running}
            nodesConnectable={!running}
            edgesReconnectable={!running}
            elementsSelectable
            selectionOnDrag
            selectionMode={SelectionMode.Partial}
            panOnScroll
            panOnDrag={[1, 2]}
            panActivationKeyCode="Space"
            selectNodesOnDrag={false}
            elevateNodesOnSelect
            snapToGrid
            snapGrid={[20, 20]}
            multiSelectionKeyCode="Shift"
            defaultEdgeOptions={defaultEdgeOptions}
            connectionLineStyle={{ stroke: EDGE_ACTIVE, strokeWidth: 2 }}
            proOptions={{ hideAttribution: true }}
            deleteKeyCode={null}
          >
            <FitViewOnce ready={canvasReady} />
            <Panel position="top-center" className="!mt-2 max-w-full">
              <NodeNavigator
                steps={runNodeSteps}
                activeId={activeNodeId}
                completedIds={completedNodeIdsList}
              />
            </Panel>
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} color="#d1d5db" />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              nodeColor={minimapNodeColor}
              nodeStrokeWidth={2}
              maskColor="rgba(249, 250, 251, 0.75)"
              className="!hidden md:!block"
              style={{ width: 150, height: 100, marginBottom: 20, marginRight: 20 }}
            />
            <Panel position="bottom-center" className="!mb-2 hidden sm:block">
              {running && activeLabel ? (
                <p className="flex items-center justify-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-1.5 text-[10px] font-semibold text-n8n-coral shadow-sm">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Executing node: {activeLabel}
                </p>
              ) : (
                <p className="rounded-full border border-gray-200 bg-white/95 px-4 py-1.5 text-[10px] text-gray-500 shadow-sm">
                  Scroll to pan · ⌘/Ctrl+scroll to zoom · drag to select · Space+drag to pan · tap a chip above to jump to a node
                </p>
              )}
            </Panel>
          </ReactFlow>
        </div>

        {showPanel && (
          <RunPanel
            running={running}
            job={job}
            activeNodeId={activeNodeId}
            currentStage={currentStage}
            completedNodes={completedCount}
            totalNodes={nodes.length}
            runStartedAt={runStartedAt}
            runEstimateLabel={runEstimate.label}
            jobHistory={sortedJobHistory}
            activeJobId={viewingJobId ?? job?.id ?? lastJobId}
            historyLoading={historyLoading}
            onOpenJob={(id) => attachToJob(id, { restoreCanvas: false })}
            onRestoreJob={(id) => attachToJob(id, { restoreCanvas: true })}
            notifyEmail={notifyEmail}
            notificationsEnabled={appSettings?.notifications_enabled}
            onNotifyEmailChange={setNotifyEmail}
            walletBalance={profile?.wallet_balance}
            paperCostInr={pricing?.effective_cost_inr ?? pricing?.sale_price_inr ?? pricing?.paper_cost_inr}
            isAdmin={isAdmin}
            userEmail={user?.email ?? profile?.email}
            userName={profile?.full_name}
            onWalletRefresh={refreshProfile}
            onRun={onRun}
            onResume={onResume}
            onPause={onPause}
            paperCompleted={paperCompleted}
            onNewPaper={onNewPaper}
            onClose={() => setShowPanel(false)}
            onOpenExport={() => setShowExport(true)}
            runNodeSteps={runNodeSteps}
            completedNodeIds={completedNodeIdsList}
          />
        )}
        {showExport && (
          <PaperExportModal
            initialPaperId={lastJobId ?? undefined}
            jobId={lastJobId}
            reeditProgress={reeditProgress}
            lastReedit={lastReedit}
            previewRevision={previewRevision}
            onReeditSection={(nodeId, mode) =>
              lastJobId && handleReedit(nodeId, lastJobId, mode ?? "rewrite")
            }
            onFixComplete={() => {
              setPreviewRevision((r) => r + 1);
              if (lastJobId) fetchJob(lastJobId).then(setJob).catch(() => {});
            }}
            onDismissCompare={() => setLastReedit(null)}
            onClose={() => setShowExport(false)}
          />
        )}
        <RunConfirmModal
          open={showRunConfirm}
          topic={canvasTopic}
          nodeCount={nodes.length}
          sectionCount={sectionCount}
          estimateLabel={runEstimate.label}
          pricing={pricing}
          walletBalance={profile?.wallet_balance}
          isAdmin={isAdmin}
          referralCode={referralCode}
          onReferralCodeChange={setReferralCode}
          running={running}
          onConfirm={confirmRun}
          onClose={() => setShowRunConfirm(false)}
        />
      </div>

      <MobileBottomBar
        running={running}
        paperCompleted={paperCompleted || Boolean(lastJobId)}
        topicEmpty={topicEmpty}
        showPanel={showPanel}
        onBuild={() => {
          setStudioStep("build");
          setSidebarOpen(true);
        }}
        onToggleRun={() => {
          setStudioStep("run");
          setShowPanel((v) => !v);
        }}
        onExecute={requestRun}
        onPreview={() => {
          setStudioStep("preview");
          setShowExport(true);
        }}
      />
    </div>
  );
}

export default function FlowCanvas({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner onOpenAdmin={onOpenAdmin} />
    </ReactFlowProvider>
  );
}
