"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
  AUTH: "bg-indigo-100 text-indigo-800 border-indigo-200",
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
        const res = await fetch("/api/audit-logs", { cache: "no-store" });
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
    if (!window.confirm("Are you sure you want to permanently clear all audit history logs?")) return;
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
  return (
    <div className="min-h-screen bg-[#F3F4F1] text-stone-800 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-stone-800">📜 Edit & Activity History</h1>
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
          <div className="flex items-center gap-2">
            {isAdmin && logs.length > 0 && (
              <button
                type="button"
                disabled={clearingAll}
                onClick={handleClearAllLogs}
                className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer"
              >
                {clearingAll ? "Clearing..." : "Clear All History"}
              </button>
            )}
            <Link
              href="/"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition"
            >
              ← Back to Dashboard
            </Link>
          </div>
        </div>

        <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-stone-800">History Records ({filteredLogs.length})</h2>
              {isMasterAdmin && availableWorkspaces.length > 0 && (
                <select
                  value={selectedWorkspaceId}
                  onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-stone-300 bg-white text-stone-700 outline-none cursor-pointer"
                >
                  <option value="ALL">All Workspaces ({availableWorkspaces.length})</option>
                  {availableWorkspaces.map((ws) => (
                    <option key={ws._id} value={ws._id}>{ws.name}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "CREATE", label: "Added" },
                  { id: "UPDATE", label: "Edited" },
                  { id: "DELETE", label: "Deleted" },
                  { id: "AUTH", label: "Security / Auth" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActionFilter(tab.id)}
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
              {filteredLogs.map((log) => (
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
        </div>
      </div>
    </div>
  );
}
