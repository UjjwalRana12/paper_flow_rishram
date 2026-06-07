import { Check, Copy, FolderOpen, Link2, Save, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  fetchSavedWorkflows,
  loadSavedWorkflow,
  saveWorkflow,
  shareWorkflow,
  type SavedWorkflowMeta,
} from "../api/client";
import type { FlowEdge, FlowNode } from "../types/flow";

interface WorkflowSaveLoadProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  onLoad: (nodes: FlowNode[], edges: FlowEdge[]) => void;
  onDuplicate: () => void;
}

export default function WorkflowSaveLoad({ nodes, edges, onLoad, onDuplicate }: WorkflowSaveLoadProps) {
  const [showLoad, setShowLoad] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [saved, setSaved] = useState<SavedWorkflowMeta[]>([]);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (showLoad) fetchSavedWorkflows().then(setSaved).catch(() => {});
  }, [showLoad]);

  const handleSave = async () => {
    const name = window.prompt("Workflow name:", "My research workflow");
    if (!name?.trim()) return;
    setSaving(true);
    try {
      await saveWorkflow(name.trim(), nodes, edges);
      alert("Workflow saved.");
    } catch {
      alert("Could not save workflow.");
    } finally {
      setSaving(false);
    }
  };

  const handleLoad = async (id: string) => {
    try {
      const wf = await loadSavedWorkflow(id);
      onLoad(wf.nodes as FlowNode[], wf.edges as FlowEdge[]);
      setShowLoad(false);
    } catch {
      alert("Could not load workflow.");
    }
  };

  const handleShare = async () => {
    const name = window.prompt("Share name:", "Shared research workflow");
    if (!name?.trim()) return;
    setSharing(true);
    try {
      const res = await shareWorkflow(name.trim(), nodes, edges);
      setShareUrl(res.share_url);
      setShowShare(true);
    } catch {
      alert("Could not create share link.");
    } finally {
      setSharing(false);
    }
  };

  const copyShare = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm hover:bg-gray-50"
      >
        <Save className="h-3.5 w-3.5" />
        Save
      </button>
      <button
        type="button"
        onClick={() => setShowLoad(true)}
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm hover:bg-gray-50"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        Load
      </button>
      <button
        type="button"
        onClick={onDuplicate}
        title="Duplicate workflow on canvas (branch)"
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm hover:bg-gray-50"
      >
        <Copy className="h-3.5 w-3.5" />
        Duplicate
      </button>
      <button
        type="button"
        disabled={sharing}
        onClick={handleShare}
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm hover:bg-gray-50"
      >
        <Link2 className="h-3.5 w-3.5" />
        Share
      </button>

      {showLoad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="panel w-full max-w-md rounded-xl border p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-800">Load saved workflow</h3>
              <button type="button" onClick={() => setShowLoad(false)} className="text-gray-400 hover:text-gray-600">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {saved.length === 0 && (
                <p className="py-4 text-center text-xs text-gray-500">No saved workflows yet.</p>
              )}
              {saved.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => handleLoad(wf.id)}
                  className="w-full rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-left hover:border-indigo-200 hover:bg-indigo-50/50"
                >
                  <p className="text-xs font-semibold text-gray-800">{wf.name}</p>
                  <p className="text-[10px] text-gray-500">
                    {wf.node_count} nodes · {new Date(wf.updated_at).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showShare && shareUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="panel w-full max-w-md rounded-xl border p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-800">Share workflow</h3>
              <button type="button" onClick={() => setShowShare(false)} className="text-gray-400 hover:text-gray-600">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-2 text-[11px] text-gray-500">
              Anyone with this link can load your canvas layout into their editor.
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-gray-700"
              />
              <button
                type="button"
                onClick={copyShare}
                className="btn-n8n flex items-center gap-1 rounded-lg px-3 py-2 text-xs"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
