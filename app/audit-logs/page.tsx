"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface WorkspaceOption {
  _id: string;
  name: string;
}

interface LogItem {
  _id: string;
  action: "CREATE" | "UPDATE" | "DELETE" | "AUTH";
  summary: string;
  beforeData?: string;
  afterData?: string;
  actorName: string;
  actorRole: string;
  visitorId?: string;
  workspaceId?: string;
  workspaceLabel?: string;
  createdAt: string;
}

const BADGE_STYLES: Record<string, string> = {
  CREATE: "bg-teal-100 text-teal-800 border-teal-200",
  UPDATE: "bg-amber-100 text-amber-800 border-amber-200",
  DELETE: "bg-rose-100 text-rose-800 border-rose-200",
};

export default function AuditLogsPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [availableWorkspaces, setAvailableWorkspaces] = useState<WorkspaceOption[]>([]);
  const [activeWorkspaceName, setActiveWorkspaceName] = useState<string>("");
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>("ALL");
  const [currentRole, setCurrentRole] = useState<string>("");
  const [isMasterAdmin, setIsMasterAdmin] = useState<boolean>(false);
  const [actionFilter, setActionFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const isAdmin = currentRole === "admin" || isMasterAdmin;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === "KeyB" || e.key.toLowerCase() === "b" || e.key === "∫")) {
        e.preventDefault();
        e.stopPropagation();
        router.push("/");
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [router]);

  useEffect(() => {
    const loadLogs = async () => {
      try {
        const res = await fetch("/api/audit-logs?action=ACTIVITY", { cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          router.replace("/");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setLogs(data.logs || []);
          setAvailableWorkspaces(data.availableWorkspaces || []);
          setActiveWorkspaceName(data.activeWorkspaceName || "");
          setCurrentRole(data.currentRole || "");
          setIsMasterAdmin(Boolean(data.isMasterAdmin));
        }
      } finally {
        setLoading(false);
      }
    };
    loadLogs();
  }, [router]);

  const handleDeleteLog = async (id: string) => {
    if (!isAdmin) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/audit-logs?id=${id}`, { method: "DELETE" });
      if (res.ok) setLogs((prev) => prev.filter((item) => item._id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAllLogs = async () => {
    if (!isAdmin || logs.length === 0) return;
    if (!window.confirm("Are you sure you want to permanently clear all activity history records?")) return;
    setClearingAll(true);
    try {
      const res = await fetch("/api/audit-logs?all=true", { method: "DELETE" });
      if (res.ok) setLogs([]);
    } finally {
      setClearingAll(false);
    }
  };

  const filteredLogs = logs.filter((l) => {
    const matchesAction = actionFilter === "ALL" ? true : l.action === actionFilter;
    const matchesWs = !isMasterAdmin || selectedWorkspaceId === "ALL" ? true : l.workspaceId === selectedWorkspaceId;
    return matchesAction && matchesWs;
  });
  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-stone-800 px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
      <div className="mx-auto w-full max-w-[1440px] space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-teal-700">Workspace activity</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-stone-800 sm:text-3xl">Edit & activity history</h1>
              <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-teal-100 text-teal-800 border border-teal-200">
                {isMasterAdmin ? "Global View (All Workspaces)" : activeWorkspaceName || "Active Workspace"}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-1">
              {isMasterAdmin
                ? "Master Admin view: inspecting audit logs across all created workspaces."
                : `Showing activity strictly for ${activeWorkspaceName || "your current workspace"}.`}
            </p>
          </div>
          {isAdmin && logs.length > 0 && (
            <button
              type="button"
              disabled={clearingAll}
              onClick={handleClearAllLogs}
              className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer"
            >
              {clearingAll ? "Clearing..." : "Clear activity history"}
            </button>
          )}
        </header>

        <div className="bg-white border border-stone-200/80 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-stone-800">History Records ({filteredLogs.length})</h2>
              {isMasterAdmin && availableWorkspaces.length > 0 && (
                <div className="relative min-w-48">
                  <select
                    value={selectedWorkspaceId}
                    onChange={(e) => { setSelectedWorkspaceId(e.target.value); setPage(1); }}
                    className="w-full appearance-none rounded-xl border border-stone-200 bg-white py-2 pl-3 pr-9 text-xs font-semibold text-stone-700 outline-none cursor-pointer focus:border-teal-500"
                  >
                    <option value="ALL">All Workspaces ({availableWorkspaces.length})</option>
                    {availableWorkspaces.map((ws) => (
                      <option key={ws._id} value={ws._id}>{ws.name}</option>
                    ))}
                  </select>
                  <svg aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" /></svg>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: "All activity" },
                  { id: "CREATE", label: "Added" },
                  { id: "UPDATE", label: "Edited" },
                  { id: "DELETE", label: "Deleted" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => { setActionFilter(tab.id); setPage(1); }}
                  className={
                    "px-3 py-1 text-xs font-semibold rounded-lg transition cursor-pointer " +
                    (actionFilter === tab.id ? "bg-teal-700 text-white" : "bg-stone-200/80 text-stone-700 hover:bg-stone-200")
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-stone-500 py-8 text-center">Loading history...</p>
          ) : filteredLogs.length === 0 ? (
            <p className="text-xs text-stone-500 py-8 text-center">No activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-stone-200/80">
              {visibleLogs.map((log) => (
                <div key={log._id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 text-[10px] font-bold uppercase border rounded-md ${BADGE_STYLES[log.action] || "bg-stone-200 text-stone-700"}`}>
                        {log.action}
                      </span>
                      <p className={"text-sm font-semibold " + (log.summary.toLowerCase().includes("failed") || log.summary.toLowerCase().includes("blocked") ? "text-rose-700" : "text-stone-800")}>
                        {log.summary}
                      </p>
                    </div>

                    {log.action === "UPDATE" && (log.beforeData || log.afterData) && (
                      <div className="text-xs bg-stone-100 border border-stone-200/80 rounded-xl px-3 py-2 space-y-1">
                        {log.beforeData && <p className="text-rose-600"><span className="font-bold">Before:</span> {log.beforeData}</p>}
                        {log.afterData && <p className="text-teal-700"><span className="font-bold">After:</span> {log.afterData}</p>}
                      </div>
                    )}

                    <p className="text-xs text-stone-500">
                      By <strong className="text-stone-700">{log.actorName}</strong> ({log.actorRole})
                      {log.visitorId && log.visitorId !== "unavailable" ? ` • Device: ${log.visitorId.slice(0, 14)}` : ""}
                      {log.workspaceLabel ? ` • Workspace: ${log.workspaceLabel}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] font-medium text-stone-400">
                      {new Date(log.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={deletingId === log._id}
                        onClick={() => handleDeleteLog(log._id)}
                        title="Remove history record (Admin only)"
                        className="p-1.5 rounded-lg border border-rose-200/80 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs transition disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === log._id ? "..." : "🗑"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {!loading && filteredLogs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/70 pt-3">
              <p className="text-xs text-stone-500">Showing <strong className="text-stone-700">{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredLogs.length)}</strong> of <strong className="text-stone-700">{filteredLogs.length}</strong> records</p>
              <div className="flex items-center gap-2">
                <button type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
                <span className="min-w-20 text-center text-xs font-semibold tabular-nums text-stone-500">Page {currentPage} of {pageCount}</span>
                <button type="button" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
