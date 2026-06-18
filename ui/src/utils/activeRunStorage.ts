const ACTIVE_RUN_KEY = "paper_flow_active_run";

export function getStoredActiveRunId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_RUN_KEY);
  } catch {
    return null;
  }
}

export function setStoredActiveRunId(jobId: string | null): void {
  try {
    if (jobId) localStorage.setItem(ACTIVE_RUN_KEY, jobId);
    else localStorage.removeItem(ACTIVE_RUN_KEY);
  } catch {
    /* ignore */
  }
}

export function isActiveRunStatus(status: string): boolean {
  return status === "queued" || status === "running";
}
