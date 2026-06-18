const LAST_JOB_KEY = "paper_flow_last_job";

export function getStoredJobId(): string | null {
  try {
    return localStorage.getItem(LAST_JOB_KEY);
  } catch {
    return null;
  }
}

export function setStoredJobId(jobId: string | null): void {
  try {
    if (jobId) localStorage.setItem(LAST_JOB_KEY, jobId);
    else localStorage.removeItem(LAST_JOB_KEY);
  } catch {
    /* ignore */
  }
}

export function syncJobUrl(jobId: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (jobId) url.searchParams.set("job", jobId);
    else url.searchParams.delete("job");
    window.history.replaceState({}, "", url);
  } catch {
    /* ignore */
  }
}
