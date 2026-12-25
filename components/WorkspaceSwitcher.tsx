"use client";

import { useState, useEffect, useRef } from "react";

interface WorkspaceItem {
  _id: string;
  name: string;
  memberCount: number;
  role: string;
  isMember: boolean;
  isCurrent: boolean;
}

interface Props {
  darkMode?: boolean;
  collapsed?: boolean;
  onSwitched?: () => void;
}

export default function WorkspaceSwitcher({ darkMode = false, collapsed = false, onSwitched }: Props) {
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [activeId, setActiveId] = useState("");
  const [activeName, setActiveName] = useState("Workspace");
  const [role, setRole] = useState("admin");
  const [canCreate, setCanCreate] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [creating, setCreating] = useState(false);

  const [showRename, setShowRename] = useState(false);
  const [renameVal, setRenameVal] = useState("");
  const [renaming, setRenaming] = useState(false);

  const [showNameModal, setShowNameModal] = useState(false);
  const [modalName, setModalName] = useState("");
  const [error, setError] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const fetchWorkspaces = async () => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setWorkspaces(d.workspaces || []);
        setActiveId(d.activeWorkspaceId || "");
        setActiveName(d.activeWorkspaceName || "Workspace");
        setRole(d.currentRole || "admin");
        setCanCreate(Boolean(d.canCreateWorkspace));
        setIsSuperAdmin(Boolean(d.isSuperAdmin));

        if (
          d.currentRole === "admin" &&
          typeof d.activeWorkspaceName === "string" &&
          d.activeWorkspaceName.endsWith("'s Workspace") &&
          typeof window !== "undefined"
        ) {
          const key = `mm_ws_named_${d.activeWorkspaceId}`;
          if (!localStorage.getItem(key)) setShowNameModal(true);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowCreate(false);
        setShowRename(false);
        setError("");
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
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
        try { sessionStorage.removeItem("mm_cached_user"); } catch {}
        setOpen(false);
        if (onSwitched) onSwitched();
        else window.location.reload();
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || "Switch failed");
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
      const d = await res.json();
      if (res.ok) {
        try { sessionStorage.removeItem("mm_cached_user"); } catch {}
        setNewWsName("");
        setShowCreate(false);
        setOpen(false);
        if (onSwitched) onSwitched();
        else window.location.reload();
      } else {
        setError(d.error || "Create failed");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRename = async (val?: string) => {
    const clean = (val ?? renameVal).trim();
    if (clean.length < 2 || renaming) return;
    setRenaming(true);
    setError("");
    try {
      const res = await fetch("/api/workspaces", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: activeId, name: clean }),
      });
      if (res.ok) {
        if (typeof window !== "undefined" && activeId) {
          localStorage.setItem(`mm_ws_named_${activeId}`, "1");
        }
        setActiveName(clean);
        setShowRename(false);
        setShowNameModal(false);
        fetchWorkspaces();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Rename failed");
      }
    } finally {
      setRenaming(false);
    }
  };

  const initial = (activeName || "W").charAt(0).toUpperCase();
  const myWorkspaces = workspaces.filter((w) => w.isMember);
  const adminOtherWorkspaces = isSuperAdmin ? workspaces.filter((w) => !w.isMember) : [];
  return (
    <>
      <div ref={dropdownRef} className="relative w-full min-w-0">
        {!collapsed && (
          <div className="flex items-center justify-between px-1 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
              Active Workspace
            </span>
            {myWorkspaces.length > 1 && (
              <span className="text-[10px] font-medium text-slate-400">
                {myWorkspaces.length} available
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title={`Active Workspace: ${activeName} (${role}) — Click to switch`}
          className={
            "w-full min-w-0 flex items-center justify-between gap-2 rounded-xl border-2 transition cursor-pointer " +
            (collapsed ? "p-2 justify-center " : "px-3 py-2.5 ") +
            (darkMode
              ? "bg-slate-800/90 hover:bg-slate-800 border-teal-500/40 text-slate-100"
              : "bg-teal-50/40 hover:bg-teal-50/80 border-teal-600/30 text-stone-800 shadow-2xs")
          }
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white font-bold text-xs flex items-center justify-center shrink-0">
              {initial}
            </div>
            {!collapsed && (
              <div className="text-left min-w-0 flex-1">
                <div className="text-xs font-extrabold truncate leading-tight">
                  {loading ? "Loading..." : activeName}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 rounded bg-teal-600/15 text-teal-700 dark:text-teal-300">
                    {role}
                  </span>
                  {isSuperAdmin && (
                    <span className="text-[9px] px-1.5 rounded bg-amber-500/15 text-amber-600 font-bold">
                      SUPER ADMIN
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-700 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-slate-600 shrink-0">
              {open ? "Close ▲" : "Switch ⇅"}
            </span>
          )}
        </button>

        {open && (
          <div
            className={
              "mt-2 rounded-xl border shadow-xl z-50 overflow-hidden box-border " +
              (collapsed ? "fixed left-20 top-16 w-64 " : "absolute left-0 top-full w-full min-w-[240px] ") +
              (darkMode
                ? "bg-slate-900 border-slate-700 text-slate-100"
                : "bg-white border-stone-200 text-stone-800")
            }
          >
            <div className="px-3 py-2 border-b border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 bg-stone-50/80 dark:bg-slate-800/50">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                Switch Workspace ({myWorkspaces.length})
              </span>
              {role === "admin" && !showRename && (
                <button
                  type="button"
                  onClick={() => { setRenameVal(activeName); setShowRename(true); }}
                  className="text-[10px] font-semibold text-teal-600 hover:underline shrink-0 cursor-pointer"
                >
                  Rename
                </button>
              )}
            </div>

            {showRename && (
              <div className="p-2.5 border-b border-slate-200/60 dark:border-slate-800 bg-teal-50/40 dark:bg-slate-800/60 space-y-1.5">
                <input
                  type="text"
                  value={renameVal}
                  onChange={(e) => setRenameVal(e.target.value)}
                  placeholder="New workspace name..."
                  autoFocus
                  className={
                    "w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none " +
                    (darkMode ? "bg-slate-900 border-slate-700 text-white" : "bg-white border-stone-300 text-stone-900")
                  }
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={renaming || renameVal.trim().length < 2}
                    onClick={() => handleRename()}
                    className="flex-1 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {renaming ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRename(false)}
                    className="px-2 py-1 rounded-lg text-[11px] text-slate-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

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
                      ? darkMode ? "bg-teal-950/60 border-l-4 border-teal-500" : "bg-teal-50 border-l-4 border-teal-600"
                      : darkMode ? "hover:bg-slate-800" : "hover:bg-stone-50")
                  }
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">{ws.name}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"} •{" "}
                      <span className="uppercase font-semibold">{ws.role}</span>
                    </div>
                  </div>
                  {switchingId === ws._id ? (
                    <span className="text-[10px] font-bold text-teal-600 shrink-0">Switching...</span>
                  ) : ws.isCurrent ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-600 text-white shrink-0">
                      ✓ Active
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                      Switch →
                    </span>
                  )}
                </button>
              ))}
              {adminOtherWorkspaces.length > 0 && (
                <>
                  <div className="px-3 py-1.5 bg-amber-500/10 text-[10px] font-bold uppercase text-amber-600">
                    All Workspaces (Super Admin)
                  </div>
                  {adminOtherWorkspaces.map((ws) => (
                    <button
                      key={ws._id}
                      type="button"
                      disabled={switchingId === ws._id}
                      onClick={() => handleSwitch(ws._id)}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{ws.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"}
                        </div>
                      </div>
                      <span className="text-[10px] text-amber-600 font-semibold shrink-0">Inspect →</span>
                    </button>
                  ))}
                </>
              )}
            </div>

            {error && <div className="px-3 py-1.5 text-[11px] text-red-500">{error}</div>}

            {canCreate && (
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
                      placeholder="Enter workspace name..."
                      autoFocus
                      className={
                        "w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none " +
                        (darkMode ? "bg-slate-800 border-slate-700 text-white" : "bg-stone-50 border-stone-300 text-stone-900")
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
            )}
          </div>
        )}
      </div>

      {showNameModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={
              "w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-4 " +
              (darkMode ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-stone-200 text-stone-800")
            }
          >
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-teal-600">
                Welcome to Money Manager
              </span>
              <h2 className="text-lg font-bold mt-1">Name Your Workspace</h2>
              <p className="text-xs text-slate-400 mt-1">
                Give your workspace a name (e.g., your company, team, or personal budget).
              </p>
            </div>
            <input
              type="text"
              value={modalName}
              onChange={(e) => setModalName(e.target.value)}
              placeholder="e.g. Turka Tech, Personal Finance..."
              autoFocus
              className={
                "w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none " +
                (darkMode ? "bg-slate-800 border-slate-700 text-white" : "bg-stone-50 border-stone-300 text-stone-900")
              }
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined" && activeId) {
                    localStorage.setItem(`mm_ws_named_${activeId}`, "1");
                  }
                  setShowNameModal(false);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Keep Default
              </button>
              <button
                type="button"
                disabled={renaming || modalName.trim().length < 2}
                onClick={() => handleRename(modalName)}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {renaming ? "Saving..." : "Save Workspace Name"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
