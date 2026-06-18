import type { Edge, Node } from "@xyflow/react";

export type ExecutionStatus = "idle" | "running" | "done";

export type NodeKind =
  | "topic"
  | "outline"
  | "section"
  | "bibliography"
  | "smart_sections"
  | "abstract"
  | "figures"
  | "originality"
  | "compile";

export interface ReeditLimitInfo {
  allowed: boolean;
  remaining: number;
  used: number;
  max: number;
  retry_after_seconds: number;
  cooldown_seconds: number;
}

export interface SectionNodeData {
  label: string;
  title: string;
  purpose: string;
  includeFigure: boolean;
  /** Custom prompt for AI figure generation when includeFigure is true */
  figurePrompt?: string;
  targetWords: number;
  domain?: string;
  linkedJobId?: string;
  linkedSectionId?: string;
  canReedit?: boolean;
  reeditLimit?: ReeditLimitInfo;
  [key: string]: unknown;
}

export interface PaperAuthor {
  name: string;
  email: string;
}

export interface TopicNodeData {
  label: string;
  topic: string;
  /** Locked after a paper completes — change via section re-edits or Start new paper */
  topicLocked?: boolean;
  /** Up to 6 author name + email pairs */
  authors?: PaperAuthor[];
  [key: string]: unknown;
}

export interface AgentNodeData {
  label: string;
  includeFigure?: boolean;
  /** Custom prompt for AI figure generation when includeFigure is true */
  figurePrompt?: string;
  [key: string]: unknown;
}

export type FlowNodeData = SectionNodeData | TopicNodeData | AgentNodeData;

export type FlowNode = Node<FlowNodeData, NodeKind>;
export type FlowEdge = Edge;

export interface NodeTypeMeta {
  type: NodeKind;
  label: string;
  color: string;
  icon: string;
}

export interface JobEvent {
  t: number;
  stage: string;
  message: string;
  node_id?: string;
  section_id?: string;
  result?: Record<string, unknown>;
  error?: string;
}

export interface LastReedit {
  node_id: string;
  section_id: string;
  title: string;
  revision: number;
  before: string;
  after: string;
}

export interface ReeditProgress {
  active: boolean;
  nodeId?: string;
  sectionTitle?: string;
  message?: string;
  stage?: string;
  mode?: "rewrite" | "deai" | "figure";
}

export interface JobStatus {
  id: string;
  status: string;
  events: JobEvent[];
  result?: {
    domain?: string;
    title?: string;
    turnitin_ready?: boolean;
    sections?: number;
    revision?: number;
    section_titles?: Array<{
      node_id: string;
      section_id: string;
      title: string;
      has_content: boolean;
    }>;
    parent_job_id?: string;
    reedited_node?: string;
    last_reedit?: LastReedit;
  };
  revision?: number;
  last_reedit?: LastReedit;
  node_section_map?: Record<string, string>;
  section_titles?: Array<{
    node_id: string;
    section_id: string;
    title: string;
    has_content: boolean;
  }>;
  error?: string;
  elapsed?: number;
  template_id?: string;
  downloads?: { pdf?: string; md?: string };
  completed_node_ids?: string[];
  failed_node_id?: string | null;
  can_resume?: boolean;
  notify_email?: string | null;
  reedit_limits?: Record<string, ReeditLimitInfo>;
  topic?: string | null;
  flow_nodes?: FlowNode[];
  flow_edges?: FlowEdge[];
}
