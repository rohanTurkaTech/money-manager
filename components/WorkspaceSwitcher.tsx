"use client";

import { useState, useEffect, useRef } from "react";

interface WorkspaceItem {
  _id: string;
  name: string;
  slug: string;
  isActive: boolean;
  memberCount: number;
  role: string;
  isMember: boolean;
  isCurrent: boolean;
}

interface WorkspaceSwitcherProps {
  darkMode?: boolean;
  collapsed?: boolean;
  onSwitched?: () => void;
}

export default function WorkspaceSwitcher({
  darkMode = false,
  collapsed = false,
  onSwitched,
}: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [activeWorkspaceName, setActiveWorkspaceName] = useState("Workspace");
  const [currentRole, setCurrentRole] = useState("admin");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const fetchWorkspaces = async () => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setWorkspaces(data.workspaces || []);
        setActiveWorkspaceName(data.activeWorkspaceName || "Workspace");
        setCurrentRole(data.currentRole || "admin");
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowCreate(false);
        setError("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSwitch = async (workspaceId: string) => {
    if (switchingId) return;
    setSwitchingId(workspaceId);
    setError("");
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        try {
          sessionStorage.removeItem("mm_cached_user");
        } catch {}
        setOpen(false);
        if (onSwitched) onSwitched();
        else window.location.reload();
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || "Failed to switch workspace");
      }
    } finally {
      setSwitchingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim() || creating) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWsName.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        try {
          sessionStorage.removeItem("mm_cached_user");
        } catch {}
        setNewWsName("");
        setShowCreate(false);
        setOpen(false);
        if (onSwitched) onSwitched();
        else window.location.reload();
      } else {
        setError(data.error || "Could not create workspace");
      }
    } finally {
      setCreating(false);
    }
  };

  const initialLetter = (activeWorkspaceName || "W").charAt(0).toUpperCase();
  const myWorkspaces = workspaces.filter((w) => w.isMember);
  const otherAdminWorkspaces = isSuperAdmin ? workspaces.filter((w) => !w.isMember) : [];
  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={`Workspace: ${activeWorkspaceName} (${currentRole})`}
        className={
          "w-full flex items-center justify-between gap-2 rounded-xl border transition cursor-pointer " +
          (collapsed ? "p-2 justify-center " : "px-3 py-2.5 ") +
          (darkMode
            ? "bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-100"
            : "bg-white hover:bg-stone-50 border-stone-200/90 text-stone-800 shadow-2xs")
        }
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-teal-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
            {initialLetter}
          </div>
          {!collapsed && (
            <div className="text-left min-w-0">
              <div className="text-xs font-bold truncate leading-tight">
                {loading ? "Loading..." : activeWorkspaceName}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] uppercase font-semibold tracking-wider text-teal-600 dark:text-teal-400">
                  {currentRole}
                </span>
                {isSuperAdmin && (
                  <span className="text-[9px] px-1.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">
                    SUPER ADMIN
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        {!collapsed && (
          <span className="text-xs text-slate-400">{open ? "▲" : "▼"}</span>
        )}
      </button>

      {open && (
        <div
          className={
            "absolute left-0 mt-2 w-72 rounded-xl border shadow-xl z-50 overflow-hidden " +
            (darkMode
              ? "bg-slate-900 border-slate-700 text-slate-100"
              : "bg-white border-stone-200 text-stone-800")
          }
        >
          <div className="px-3 py-2 border-b border-slate-200/60 dark:border-slate-800">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Your Workspaces ({myWorkspaces.length})
            </span>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {myWorkspaces.map((ws) => (
              <button
                key={ws._id}
                type="button"
                disabled={ws.isCurrent || switchingId === ws._id}
                onClick={() => handleSwitch(ws._id)}
                className={
                  "w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer " +
                  (ws.isCurrent
                    ? darkMode ? "bg-teal-950/50" : "bg-teal-50/70"
                    : darkMode ? "hover:bg-slate-800" : "hover:bg-stone-50")
                }
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{ws.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"} •{" "}
                    <span className="uppercase">{ws.role}</span>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-teal-600 shrink-0">
                  {switchingId === ws._id ? "..." : ws.isCurrent ? "Active" : "Switch →"}
                </span>
              </button>
            ))}

            {otherAdminWorkspaces.length > 0 && (
              <>
                <div className="px-3 py-1.5 bg-amber-500/10 text-[10px] font-bold uppercase text-amber-600">
                  All Workspaces (Super Admin)
                </div>
                {otherAdminWorkspaces.map((ws) => (
                  <button
                    key={ws._id}
                    type="button"
                    disabled={switchingId === ws._id}
                    onClick={() => handleSwitch(ws._id)}
                    className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{ws.name}</div>
                      <div className="text-[11px] text-slate-400">{ws.memberCount} members</div>
                    </div>
                    <span className="text-[10px] text-amber-600 font-semibold">Inspect →</span>
                  </button>
                ))}
              </>
            )}
          </div>

          {error && <div className="px-3 py-1.5 text-[11px] text-red-500">{error}</div>}

          <div className="p-2 border-t border-slate-200/60 dark:border-slate-800">
            {!showCreate ? (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 cursor-pointer"
              >
                + Create New Workspace
              </button>
            ) : (
              <form onSubmit={handleCreate} className="space-y-2">
                <input
                  type="text"
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="Workspace name..."
                  autoFocus
                  className={
                    "w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none " +
                    (darkMode
                      ? "bg-slate-800 border-slate-700 text-white"
                      : "bg-stone-50 border-stone-300 text-stone-900")
                  }
                />
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    disabled={creating || newWsName.trim().length < 2}
                    className="flex-1 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {creating ? "Creating..." : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCreate(false); setError(""); }}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
