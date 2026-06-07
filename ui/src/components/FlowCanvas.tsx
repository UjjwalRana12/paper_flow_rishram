import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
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
import { Link2Off, Loader2, Play, Printer, Redo2, Trash2, Undo2, Workflow, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchNodeTypes,
  fetchSettings,
  fetchTemplate,
  fetchWorkflowTemplate,
  fetchJob,
  loadSharedWorkflow,
  reeditSection,
  resumeJob,
  startRun,
  subscribeJobEvents,
  type AppSettings,
} from "../api/client";
import { duplicateWorkflow } from "../utils/duplicateWorkflow";
import { useFlowHistory } from "../utils/useFlowHistory";
import { useAuth } from "../context/AuthContext";
import QualityBadge from "./QualityBadge";
import UserMenu from "./UserMenu";
import WelcomeGuide from "./WelcomeGuide";
import { estimateRun } from "../utils/runEstimate";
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
  animated: true,
  style: { stroke: EDGE_COLOR, strokeWidth: 2 },
};

function FlowCanvasInner({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const { user, profile, refreshProfile } = useAuth();
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);
  const [palette, setPalette] = useState<Awaited<ReturnType<typeof fetchNodeTypes>>>([]);
  const [running, setRunning] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [showPanel, setShowPanel] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [lastJobId, setLastJobId] = useState<string | null>(null);
  const [reeditProgress, setReeditProgress] = useState<ReeditProgress | null>(null);
  const [lastReedit, setLastReedit] = useState<LastReedit | null>(null);
  const [previewRevision, setPreviewRevision] = useState(1);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [currentStage, setCurrentStage] = useState<string | undefined>();
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [runHint, setRunHint] = useState<string | null>(null);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [selection, setSelection] = useState<OnSelectionChangeParams>({ nodes: [], edges: [] });
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const history = useFlowHistory();
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<FlowNode[]>([]);
  const edgesRef = useRef<FlowEdge[]>([]);
  const edgeReconnectSuccessful = useRef(true);
  const completedNodesRef = useRef<Set<string>>(new Set());
  const prevActiveRef = useRef<string | null>(null);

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
      setNodes((nds) =>
        nds.map((n) => ({
          ...n,
          data: {
            ...n.data,
            executionStatus:
              n.id === activeId ? "running" : completed.has(n.id) ? "done" : "idle",
          },
        })),
      );
      setEdges((eds) =>
        eds.map((e) => ({
          ...e,
          animated: e.target === activeId || completed.has(e.target),
          style: {
            stroke:
              e.target === activeId ? "#ff6d5a" : completed.has(e.target) ? "#10b981" : EDGE_COLOR,
            strokeWidth: e.target === activeId ? 3 : 2,
          },
        })),
      );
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
      setNodes(snapshot.nodes);
      setEdges(snapshot.edges.map((e) => ({ ...e, ...defaultEdge, selectable: true })) as FlowEdge[]);
      setSelection({ nodes: [], edges: [] });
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
            },
          };
        }),
      );
    },
    [setNodes],
  );

  const onJobCompleted = useCallback(
    (j: JobStatus, opts?: { fromReedit?: boolean }) => {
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
        }
      } else if (opts?.fromReedit) {
        setReeditProgress(null);
      }
    },
    [finishExecutionState, linkNodesToJob],
  );

  const handleReedit = useCallback(
    async (nodeId: string, jobId: string) => {
      const sectionNode = nodes.find((n) => n.id === nodeId);
      const sectionTitle =
        (sectionNode?.data as { title?: string; label?: string })?.title ||
        (sectionNode?.data as { label?: string })?.label ||
        "section";

      setShowPanel(true);
      setShowExport(true);
      setRunning(true);
      setReeditProgress({
        active: true,
        nodeId,
        sectionTitle,
        message: "Starting section re-edit…",
      });
      resetExecutionState();
      try {
        const reeditJobId = await reeditSection(jobId, nodeId, nodes, edges);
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
            fetchJob(reeditJobId).then(setJob).catch(() => {});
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
        alert(err instanceof Error ? err.message : "Re-edit failed");
        setRunning(false);
        setReeditProgress(null);
      }
    },
    [nodes, edges, resetExecutionState, handleExecutionEvent, onJobCompleted],
  );

  useEffect(() => {
    const handler = (e: Event) => {
      const { nodeId, jobId } = (e as CustomEvent).detail as { nodeId: string; jobId: string };
      if (nodeId && jobId) handleReedit(nodeId, jobId);
    };
    window.addEventListener("paper-reedit", handler);
    return () => window.removeEventListener("paper-reedit", handler);
  }, [handleReedit]);

  const applyWorkflow = useCallback(
    (wfNodes: FlowNode[], wfEdges: FlowEdge[], opts?: { saveHistory?: boolean; clearHistory?: boolean }) => {
      if (opts?.saveHistory !== false && nodesRef.current.length > 0) {
        saveHistory();
      }
      setNodes(wfNodes);
      setEdges(wfEdges.map((e) => ({ ...e, ...defaultEdge, selectable: true })) as FlowEdge[]);
      setSelection({ nodes: [], edges: [] });
      resetExecutionState();
      if (opts?.clearHistory) history.clear();
    },
    [setNodes, setEdges, resetExecutionState, saveHistory, history],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get("share");
    const openJob = params.get("job");

    const loadInitial = async () => {
      const [tpl, types, settings] = await Promise.all([
        fetchTemplate(),
        fetchNodeTypes(),
        fetchSettings(),
      ]);
      setPalette(types);
      setAppSettings(settings);

      if (shareId) {
        try {
          const shared = await loadSharedWorkflow(shareId);
          applyWorkflow(shared.nodes as FlowNode[], shared.edges as FlowEdge[], {
            saveHistory: false,
            clearHistory: true,
          });
        } catch {
          applyWorkflow(tpl.nodes as FlowNode[], tpl.edges as FlowEdge[], {
            saveHistory: false,
            clearHistory: true,
          });
        }
      } else {
        applyWorkflow(tpl.nodes as FlowNode[], tpl.edges as FlowEdge[], {
          saveHistory: false,
          clearHistory: true,
        });
      }

      if (openJob) {
        setLastJobId(openJob);
        setShowExport(true);
      }
    };

    loadInitial();
  }, [applyWorkflow]);

  const onSelectionChange = useCallback((params: OnSelectionChangeParams) => {
    setSelection(params);
  }, []);

  const onConnect = useCallback(
    (conn: Connection) => {
      saveHistory();
      setEdges((eds) =>
        addEdge(
          { ...conn, ...defaultEdge, selectable: true, style: { stroke: EDGE_ACTIVE, strokeWidth: 2 } },
          eds,
        ),
      );
    },
    [setEdges, saveHistory],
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
    const nodeIds = new Set(selection.nodes.map((n) => n.id));
    const edgeIds = new Set(selection.edges.map((e) => e.id));
    if (!nodeIds.size && !edgeIds.size) return;

    saveHistory();
    setNodes((nds) => nds.filter((n) => !nodeIds.has(n.id)));
    setEdges((eds) =>
      eds.filter(
        (e) =>
          !edgeIds.has(e.id) && !nodeIds.has(e.source) && !nodeIds.has(e.target),
      ),
    );
    setSelection({ nodes: [], edges: [] });
  }, [selection, setNodes, setEdges, saveHistory]);

  const disconnectSelectedEdges = useCallback(() => {
    if (!selection.edges.length) return;
    saveHistory();
    const ids = new Set(selection.edges.map((e) => e.id));
    setEdges((eds) => eds.filter((e) => !ids.has(e.id)));
    setSelection((s) => ({ ...s, edges: [] }));
  }, [selection.edges, setEdges, saveHistory]);

  const onLoadWorkflow = useCallback(
    async (templateId: string) => {
      const wf = await fetchWorkflowTemplate(templateId);
      applyWorkflow(wf.nodes as FlowNode[], wf.edges as FlowEdge[]);
    },
    [applyWorkflow],
  );

  const onDuplicateWorkflow = useCallback(() => {
    saveHistory();
    const dup = duplicateWorkflow(nodes, edges);
    setNodes((nds) => [...nds, ...dup.nodes]);
    setEdges((eds) => [
      ...eds,
      ...dup.edges.map((e) => ({ ...e, ...defaultEdge, selectable: true })) as FlowEdge[],
    ]);
  }, [nodes, edges, setNodes, setEdges, saveHistory]);

  const onAddNode = useCallback(
    (type: NodeKind) => {
      saveHistory();
      const id = newNodeId(type);
      const x = 120 + Math.random() * 400;
      const y = 80 + Math.random() * 320;
      setNodes((nds) => [
        ...nds,
        { id, type, position: { x, y }, data: defaultDataForType(type) },
      ]);
    },
    [setNodes, saveHistory],
  );

  const onAddSectionPreset = useCallback(
    (preset: { title: string; purpose: string; targetWords: number; includeFigure: boolean }) => {
      saveHistory();
      const id = newNodeId("section");
      const x = 120 + Math.random() * 400;
      const y = 80 + Math.random() * 320;
      setNodes((nds) => [
        ...nds,
        {
          id,
          type: "section",
          position: { x, y },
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
    [setNodes, saveHistory],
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

  const subscribeToJob = useCallback(
    (jobId: string) => {
      subscribeJobEvents(
        jobId,
        (ev) => {
          handleExecutionEvent(ev);
          fetchJob(jobId).then(setJob).catch(() => {});
        },
        () => fetchJob(jobId).then(onJobCompleted),
      );
      fetchJob(jobId).then(setJob).catch(() => {});
    },
    [handleExecutionEvent, onJobCompleted],
  );

  const onRun = useCallback(async () => {
    const topicNode = nodes.find((n) => n.type === "topic");
    const topic = String((topicNode?.data as { topic?: string })?.topic ?? "").trim();
    if (!topic) {
      setRunHint("Enter your research topic in the first node before executing.");
      flagTopicValidation(true);
      setShowPanel(true);
      return;
    }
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
      subscribeToJob(jobId);
      refreshProfile();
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
  }, [nodes, edges, notifyEmail, referralCode, resetExecutionState, subscribeToJob, flagTopicValidation, refreshProfile]);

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

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selection.nodes.length || selection.edges.length) {
          e.preventDefault();
          deleteSelected();
        }
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !running) {
        e.preventDefault();
        onRun();
      }
    },
    [selection, deleteSelected, running, onRun, handleUndo, handleRedo],
  );

  const runEstimate = useMemo(() => estimateRun(nodes, appSettings), [nodes, appSettings]);
  const topicEmpty = useMemo(() => {
    const t = nodes.find((n) => n.type === "topic");
    return !String((t?.data as { topic?: string })?.topic ?? "").trim();
  }, [nodes]);

  const minimapNodeColor = useCallback((node: Node) => {
    const kind = node.type as NodeKind;
    return NODE_THEME[kind]?.accent ?? "#94a3b8";
  }, []);

  const sectionCount = useMemo(() => nodes.filter((n) => n.type === "section").length, [nodes]);
  const hasSelection = selection.nodes.length > 0 || selection.edges.length > 0;
  const activeNode = useMemo(
    () => nodes.find((n) => n.id === activeNodeId),
    [nodes, activeNodeId],
  );
  const activeLabel =
    (activeNode?.data as { label?: string; title?: string })?.title ||
    (activeNode?.data as { label?: string })?.label ||
    null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas">
      <Sidebar
        nodeTypes={palette}
        onAddNode={onAddNode}
        onAddSectionPreset={onAddSectionPreset}
        onLoadWorkflow={onLoadWorkflow}
        estimateLabel={runEstimate.label}
      />

      <div
        ref={canvasRef}
        className="relative flex flex-1 flex-col outline-none"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <header className="panel z-10 flex h-14 items-center justify-between border-b px-5 shadow-panel">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-n8n-coral to-orange-400 shadow-sm">
              <Workflow className="h-[18px] w-[18px] text-white" strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="text-[15px] font-bold tracking-tight text-gray-800">Paper Flow</h1>
              {running && activeLabel ? (
                <p className="flex items-center gap-1.5 text-[10px] font-semibold text-n8n-coral">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Running: {activeLabel}
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-[10px] text-gray-400">
                  <Zap className="h-3 w-3" />
                  {nodes.length} nodes · {edges.length} connections · {sectionCount} sections
                </p>
              )}
            </div>
            <QualityBadge settings={appSettings} />
          </div>

          <div className="flex items-center gap-2">
            {!running && (
              <span
                className="hidden rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-1 text-[10px] font-medium text-gray-500 lg:inline"
                title="Quality mode — longer runs are expected"
              >
                {runEstimate.label}
              </span>
            )}
            {runHint && (
              <span className="max-w-[200px] truncate rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">
                {runHint}
              </span>
            )}
            {hasSelection && (
              <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 shadow-sm">
                <span className="px-1 text-[10px] font-medium text-gray-400">
                  {selection.nodes.length
                    ? `${selection.nodes.length} node${selection.nodes.length === 1 ? "" : "s"} selected`
                    : `${selection.edges.length} link${selection.edges.length === 1 ? "" : "s"} selected`}
                </span>
                {selection.edges.length > 0 && (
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
            <div className="flex items-center gap-0.5 rounded-lg border border-gray-200 bg-white p-0.5 shadow-sm">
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
            <WorkflowSaveLoad
              nodes={nodes}
              edges={edges}
              onDuplicate={onDuplicateWorkflow}
              onLoad={(n, e) => applyWorkflow(n, e)}
            />
            <button
              type="button"
              onClick={() => setShowExport(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm transition hover:bg-gray-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print papers
            </button>
            <button
              type="button"
              onClick={() => setShowPanel((v) => !v)}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm transition hover:bg-gray-50"
            >
              {showPanel ? "Hide panel" : "Executions"}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={onRun}
              className="btn-n8n flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm shadow-sm"
            >
              <Play className="h-3.5 w-3.5" fill="currentColor" />
              {running ? "Executing…" : "Execute"}
            </button>
            <UserMenu onAdmin={onOpenAdmin} />
          </div>
        </header>

        <div className="relative flex-1">
          <WelcomeGuide topicEmpty={topicEmpty && !running} onLoadLinear={() => onLoadWorkflow("quality-linear")} />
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
            nodeTypes={nodeTypes}
            edgesReconnectable
            elementsSelectable
            selectionOnDrag
            selectionMode={SelectionMode.Partial}
            panOnDrag={[1, 2]}
            panActivationKeyCode="Space"
            selectNodesOnDrag
            fitView
            fitViewOptions={{ padding: 0.25 }}
            defaultEdgeOptions={{ ...defaultEdge, selectable: true, focusable: true }}
            connectionLineStyle={{ stroke: EDGE_ACTIVE, strokeWidth: 2 }}
            proOptions={{ hideAttribution: true }}
            deleteKeyCode={null}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} color="#d1d5db" />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              nodeColor={minimapNodeColor}
              nodeStrokeWidth={2}
              maskColor="rgba(249, 250, 251, 0.75)"
              style={{ width: 150, height: 100, marginBottom: 20, marginRight: 20 }}
            />
            <Panel position="bottom-center" className="!mb-2">
              {running && activeLabel ? (
                <p className="flex items-center justify-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-1.5 text-[10px] font-semibold text-n8n-coral shadow-sm">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Executing node: {activeLabel}
                </p>
              ) : (
                <p className="rounded-full border border-gray-200 bg-white/95 px-4 py-1.5 text-[10px] text-gray-500 shadow-sm">
                  Drag to select · Delete to remove · Ctrl+Z undo · Space+drag to pan · ⌘/Ctrl+Enter to run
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
            notifyEmail={notifyEmail}
            notificationsEnabled={appSettings?.notifications_enabled}
            onNotifyEmailChange={setNotifyEmail}
            referralCode={referralCode}
            onReferralCodeChange={setReferralCode}
            walletBalance={profile?.wallet_balance}
            userEmail={user?.email ?? profile?.email}
            userName={profile?.full_name}
            onWalletRefresh={refreshProfile}
            onRun={onRun}
            onResume={onResume}
            onClose={() => setShowPanel(false)}
            onOpenExport={() => setShowExport(true)}
          />
        )}
        {showExport && (
          <PaperExportModal
            initialPaperId={lastJobId ?? undefined}
            jobId={lastJobId}
            reeditProgress={reeditProgress}
            lastReedit={lastReedit}
            previewRevision={previewRevision}
            onReeditSection={(nodeId) => lastJobId && handleReedit(nodeId, lastJobId)}
            onDismissCompare={() => setLastReedit(null)}
            onClose={() => setShowExport(false)}
          />
        )}
      </div>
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
